// Mirrors hooks/Diary/__tests__/useOfflineDiary.test.tsx's setup/rationale —
// a real QueryClient exercises the online/offline branching and cache
// invalidation, while placeRepository is mocked wholesale (already covered
// by its own repository test suite).
jest.mock("../../../services/api", () => ({
  get: jest.fn(),
  post: jest.fn(),
  patch: jest.fn(),
  delete: jest.fn(),
}));
jest.mock("../../../store/language-context", () => ({ useLanguage: jest.fn() }));
jest.mock("../../../services/sync/networkStatus", () => ({ isConnected: jest.fn() }));
jest.mock("../../../services/sync/placeSync", () => ({ runPlaceSync: jest.fn() }));
jest.mock("../../../services/placeReminders", () => ({
  schedulePlaceReminder: jest.fn(),
  cancelPlaceReminder: jest.fn(),
}));
jest.mock("../../repositories/placeRepository", () => ({
  getPlace: jest.fn(),
  toServerId: jest.fn((id: number) => id),
  upsertFromServer: jest.fn(),
  makeClientRequestId: jest.fn(() => "client-request-id"),
  createLocal: jest.fn(),
  updateLocal: jest.fn(),
  removeLocal: jest.fn(),
  deleteLocal: jest.fn(),
  replaceLocalWithServer: jest.fn(),
  withPendingObservationCount: jest.fn((item) => ({ ...item, pendingCount: 0 })),
}));
jest.mock("../../useApiError", () => ({ useApiError: () => ({ showErrorToast: mockShowErrorToast }) }));

import { QueryClient, QueryClientProvider, notifyManager } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import api from "../../../services/api";
import { useLanguage } from "../../../store/language-context";
import { isConnected } from "../../../services/sync/networkStatus";
import { runPlaceSync } from "../../../services/sync/placeSync";
import * as placeRepository from "../../repositories/placeRepository";
import { schedulePlaceReminder, cancelPlaceReminder } from "../../../services/placeReminders";
import {
  usePlaceItem,
  useCreatePlace,
  useUpdatePlace,
  useDeletePlace,
  useMergePlaces,
} from "../useOfflinePlace";

// See useOfflineDiary.test.tsx's comment on this — keeps state updates
// inside the same act() as the awaited mutation/query instead of a tick later.
notifyManager.setScheduler((callback) => callback());

const mockShowErrorToast = jest.fn();

const networkError = (): Error & { isNetworkError: boolean } =>
  Object.assign(new Error("network down"), { isNetworkError: true });
const validationError = (): Error & { status: number; response: { data: Record<string, unknown> } } =>
  Object.assign(new Error("bad request"), { status: 400, response: { data: { name: ["required"] } } });

let queryClient: QueryClient;
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

beforeEach(() => {
  jest.clearAllMocks();
  queryClient = new QueryClient({
    // gcTime: 0 on mutations is load-bearing — see useOfflineDiary.test.tsx.
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false, gcTime: 0 },
    },
  });
  (useLanguage as jest.Mock).mockReturnValue({ language: "en" });
  (isConnected as jest.Mock).mockReturnValue(true);
  (placeRepository.toServerId as jest.Mock).mockImplementation((id: number) => id);
});

afterEach(() => {
  queryClient.clear();
});

describe("usePlaceItem", () => {
  it("reads a not-yet-synced local place (negative id) straight from the repository, folding in the pending-observation count", async () => {
    (placeRepository.getPlace as jest.Mock).mockReturnValue({ id: -1, name: "Local place" });
    const { result } = await renderHook(() => usePlaceItem(-1), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({ id: -1, name: "Local place", pendingCount: 0 });
    expect(api.get).not.toHaveBeenCalled();
  });

  it("throws when a negative id has no local record", async () => {
    (placeRepository.getPlace as jest.Mock).mockReturnValue(null);
    const { result } = await renderHook(() => usePlaceItem(-1), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
  });

  it("fetches from the server (forwarding params) and folds in the pending-observation count even on a live fetch", async () => {
    (api.get as jest.Mock).mockResolvedValue({ data: { id: 5, name: "Server place" } });
    const { result } = await renderHook(() => usePlaceItem(5, { date: "2026-01-01" }), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.get).toHaveBeenCalledWith("/myapi/place2/5/", { params: { date: "2026-01-01" } });
    expect(placeRepository.upsertFromServer).toHaveBeenCalledWith({ id: 5, name: "Server place" });
    expect(result.current.data).toEqual({ id: 5, name: "Server place", pendingCount: 0 });
  });

  it("falls back to the cached local copy (still folding in pending count) when the fetch fails", async () => {
    (api.get as jest.Mock).mockRejectedValue(new Error("boom"));
    (placeRepository.getPlace as jest.Mock).mockReturnValue({ id: 5, name: "Cached place" });
    const { result } = await renderHook(() => usePlaceItem(5), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({ id: 5, name: "Cached place", pendingCount: 0 });
  });

  it("surfaces the fetch error via showErrorToast when there's no cached fallback", async () => {
    (api.get as jest.Mock).mockRejectedValue(new Error("boom"));
    (placeRepository.getPlace as jest.Mock).mockReturnValue(null);
    const { result } = await renderHook(() => usePlaceItem(5), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(mockShowErrorToast).toHaveBeenCalledWith(expect.any(Error), "usePlaceItem");
  });

  it("accepts a matching initial item as a seed, without it blocking the real background refetch", async () => {
    const initialItem = { id: 5, name: "Seeded" };
    (api.get as jest.Mock).mockResolvedValue({ data: { id: 5, name: "Server-fresh" } });
    const { result } = await renderHook(() => usePlaceItem(5, undefined, initialItem as never), { wrapper });

    // initialDataUpdatedAt: 0 makes the seed count as stale, so react-query
    // still kicks off (and here, awaits) a background refetch that
    // supersedes it — proving the seed doesn't accidentally skip the fetch.
    await waitFor(() => expect(result.current.data).toEqual({ id: 5, name: "Server-fresh", pendingCount: 0 }));
    expect(api.get).toHaveBeenCalledWith("/myapi/place2/5/", { params: undefined });
  });

  // Regression: a place's territory_data.name is localized by the request's
  // Accept-Language, so reopening a place after a language switch used to serve
  // the day-long stale previous-language copy. The language must be part of the
  // query key.
  it("refetches under a new key when the language changes, instead of serving the stale previous-language copy", async () => {
    (api.get as jest.Mock)
      .mockResolvedValueOnce({ data: { id: 5, territory_data: { name: "Germany" } } })
      .mockResolvedValueOnce({ data: { id: 5, territory_data: { name: "Германия" } } });

    (useLanguage as jest.Mock).mockReturnValue({ language: "en" });
    const { result, rerender } = await renderHook(() => usePlaceItem(5), { wrapper });
    await waitFor(() =>
      expect(result.current.data?.territory_data?.name).toBe("Germany"),
    );

    (useLanguage as jest.Mock).mockReturnValue({ language: "ru" });
    await act(async () => {
      rerender({});
    });

    await waitFor(() =>
      expect(result.current.data?.territory_data?.name).toBe("Германия"),
    );
    expect(api.get).toHaveBeenCalledTimes(2);
  });
});

describe("useCreatePlace", () => {
  // #90, counted like observation_created.
  it("tracks place_created once the record is saved", async () => {
    const { logEvent } = jest.requireMock("@react-native-firebase/analytics");
    (api.post as jest.Mock).mockResolvedValue({ data: { id: 5 } });
    const { result } = await renderHook(() => useCreatePlace(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({ name: "New place" } as never);
    });

    expect(logEvent).toHaveBeenCalledWith(expect.anything(), "place_created", undefined);
  });

  it("posts to the server and caches the result when online", async () => {
    (api.post as jest.Mock).mockResolvedValue({ data: { id: 5, name: "New place" } });
    const { result } = await renderHook(() => useCreatePlace(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({ name: "New place" } as never);
    });

    expect(api.post).toHaveBeenCalledWith("/myapi/place2/", {
      name: "New place",
      client_request_id: "client-request-id",
    });
    expect(placeRepository.upsertFromServer).toHaveBeenCalledWith({ id: 5, name: "New place" });
    expect(placeRepository.createLocal).not.toHaveBeenCalled();
  });

  it("falls back to a local draft and triggers sync when the server is unreachable", async () => {
    (api.post as jest.Mock).mockRejectedValue(networkError());
    (placeRepository.createLocal as jest.Mock).mockReturnValue({ id: -1, name: "Offline place" });
    const { result } = await renderHook(() => useCreatePlace(), { wrapper });

    let created: unknown;
    await act(async () => {
      created = await result.current.mutateAsync({ name: "Offline place" } as never);
    });

    expect(placeRepository.createLocal).toHaveBeenCalledWith({ name: "Offline place" }, "client-request-id");
    expect(runPlaceSync).toHaveBeenCalledTimes(1);
    expect(created).toEqual({ id: -1, name: "Offline place" });
  });

  it("skips the network call entirely when already offline", async () => {
    (isConnected as jest.Mock).mockReturnValue(false);
    (placeRepository.createLocal as jest.Mock).mockReturnValue({ id: -1 });
    const { result } = await renderHook(() => useCreatePlace(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({} as never);
    });

    expect(api.post).not.toHaveBeenCalled();
    expect(placeRepository.createLocal).toHaveBeenCalledTimes(1);
  });

  it("does not toast a 400 validation error, but does toast other errors", async () => {
    (api.post as jest.Mock).mockRejectedValue(validationError());
    const { result: validationResult } = await renderHook(() => useCreatePlace(), { wrapper });
    await act(async () => {
      await expect(validationResult.current.mutateAsync({} as never)).rejects.toThrow();
    });
    expect(mockShowErrorToast).not.toHaveBeenCalled();

    (api.post as jest.Mock).mockRejectedValue(Object.assign(new Error("server exploded"), { status: 500 }));
    const { result: serverResult } = await renderHook(() => useCreatePlace(), { wrapper });
    await act(async () => {
      await expect(serverResult.current.mutateAsync({} as never)).rejects.toThrow();
    });
    expect(mockShowErrorToast).toHaveBeenCalledWith(expect.objectContaining({ message: "server exploded" }));
  });

  it("invalidates the Place-related caches on settle", async () => {
    const invalidateSpy = jest.spyOn(queryClient, "invalidateQueries");
    (api.post as jest.Mock).mockResolvedValue({ data: { id: 5 } });
    const { result } = await renderHook(() => useCreatePlace(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({} as never);
    });

    const invalidatedKeys = invalidateSpy.mock.calls.map((call) => call[0]?.queryKey);
    expect(invalidatedKeys).toEqual(
      expect.arrayContaining([["Places"], ["Place"], ["Observations"], ["Diaries"], ["DashboardStat"]]),
    );
  });
});

describe("useUpdatePlace", () => {
  it("rejects immediately when there's no id to update", async () => {
    const { result } = await renderHook(() => useUpdatePlace(null), { wrapper });
    await act(async () => {
      await expect(result.current.mutateAsync({} as never)).rejects.toThrow("Missing place id");
    });
    expect(placeRepository.updateLocal).not.toHaveBeenCalled();
  });

  it("patches the server for an already-synced place when online", async () => {
    (api.patch as jest.Mock).mockResolvedValue({ data: { id: 5, name: "Patched" } });
    const { result } = await renderHook(() => useUpdatePlace(5), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({ name: "Patched" } as never);
    });

    expect(api.patch).toHaveBeenCalledWith("/myapi/place2/5/", { name: "Patched" });
    expect(placeRepository.upsertFromServer).toHaveBeenCalledWith({ id: 5, name: "Patched" });
    expect(placeRepository.updateLocal).not.toHaveBeenCalled();
  });

  it("reads the authoritative local snapshot (not the react-query cache) as the merge base when falling back locally", async () => {
    (api.patch as jest.Mock).mockRejectedValue(networkError());
    (placeRepository.getPlace as jest.Mock).mockReturnValue({ id: 5, name: "Local snapshot" });
    (placeRepository.updateLocal as jest.Mock).mockReturnValue({ id: 5, name: "Merged" });
    const { result } = await renderHook(() => useUpdatePlace(5), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({ name: "Local edit" } as never);
    });

    expect(placeRepository.getPlace).toHaveBeenCalledWith(5);
    expect(placeRepository.updateLocal).toHaveBeenCalledWith(5, { name: "Local edit" }, { id: 5, name: "Local snapshot" });
    expect(runPlaceSync).toHaveBeenCalledTimes(1);
  });

  it("amends a still-local (never synced) place without touching the network or sync", async () => {
    (placeRepository.getPlace as jest.Mock).mockReturnValue({ id: -1, name: "Draft" });
    (placeRepository.updateLocal as jest.Mock).mockReturnValue({ id: -1, name: "Amended" });
    const { result } = await renderHook(() => useUpdatePlace(-1), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({ name: "Amended" } as never);
    });

    expect(api.patch).not.toHaveBeenCalled();
    expect(runPlaceSync).not.toHaveBeenCalled();
  });

  // The screen still holds the temp id until its params graduate on the next
  // refetch — the edit must reach the real place, not PATCH /place2/-1/.
  it("redirects a temp id whose create already synced to the real place", async () => {
    (placeRepository.toServerId as jest.Mock).mockImplementation((id: number) => (id === -1 ? 5 : id));
    (api.patch as jest.Mock).mockResolvedValue({ data: { id: 5, favourite: true } });
    const { result } = await renderHook(() => useUpdatePlace(-1), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({ favourite: true } as never);
    });

    expect(api.patch).toHaveBeenCalledWith("/myapi/place2/5/", { favourite: true });
    expect(placeRepository.updateLocal).not.toHaveBeenCalled();
  });
});

describe("useUpdatePlace reminders", () => {
  it("reschedules the reminder from the server's copy when online", async () => {
    const saved = { id: 5, name: "P", want_to_visit: true, visit_reminder_at: "2099-01-01T08:00:00Z" };
    (api.patch as jest.Mock).mockResolvedValue({ data: saved });
    const { result } = await renderHook(() => useUpdatePlace(5), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({ visit_reminder_at: saved.visit_reminder_at });
    });

    expect(schedulePlaceReminder).toHaveBeenCalledWith(saved);
  });

  // The point of a local notification: a reminder set in the field, with no
  // signal, must not wait for the sync to be scheduled.
  it("schedules from the local merge when the edit is queued offline", async () => {
    (isConnected as jest.Mock).mockReturnValue(false);
    const merged = { id: 5, name: "P", want_to_visit: true, visit_reminder_at: "2099-01-01T08:00:00Z" };
    (placeRepository.updateLocal as jest.Mock).mockReturnValue(merged);
    const { result } = await renderHook(() => useUpdatePlace(5), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({ visit_reminder_at: merged.visit_reminder_at });
    });

    expect(api.patch).not.toHaveBeenCalled();
    expect(schedulePlaceReminder).toHaveBeenCalledWith(merged);
  });
});

describe("useDeletePlace", () => {
  it("cancels the place's reminder", async () => {
    (isConnected as jest.Mock).mockReturnValue(false);
    const { result } = await renderHook(() => useDeletePlace(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(7);
    });

    expect(cancelPlaceReminder).toHaveBeenCalledWith(7);
  });

  it("deletes on the server for an already-synced place when online", async () => {
    (api.delete as jest.Mock).mockResolvedValue({});
    const { result } = await renderHook(() => useDeletePlace(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(5);
    });

    expect(api.delete).toHaveBeenCalledWith("/myapi/place2/5/");
    expect(placeRepository.removeLocal).toHaveBeenCalledWith(5);
    expect(placeRepository.deleteLocal).not.toHaveBeenCalled();
  });

  it("deletes locally and re-triggers sync when the server delete fails over the network", async () => {
    (api.delete as jest.Mock).mockRejectedValue(networkError());
    const { result } = await renderHook(() => useDeletePlace(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(5);
    });

    expect(placeRepository.deleteLocal).toHaveBeenCalledWith(5);
    expect(runPlaceSync).toHaveBeenCalledTimes(1);
  });

  it("deletes a still-local (never synced) place without touching the network or sync", async () => {
    const { result } = await renderHook(() => useDeletePlace(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(-1);
    });

    expect(api.delete).not.toHaveBeenCalled();
    expect(placeRepository.deleteLocal).toHaveBeenCalledWith(-1);
    expect(runPlaceSync).not.toHaveBeenCalled();
  });

  it("skips the network call entirely when already offline, but still re-triggers sync for a synced place", async () => {
    (isConnected as jest.Mock).mockReturnValue(false);
    const { result } = await renderHook(() => useDeletePlace(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(5);
    });

    expect(api.delete).not.toHaveBeenCalled();
    expect(placeRepository.deleteLocal).toHaveBeenCalledWith(5);
    expect(runPlaceSync).toHaveBeenCalledTimes(1);
  });

  it("redirects a temp id whose create already synced to the real place", async () => {
    (placeRepository.toServerId as jest.Mock).mockImplementation((id: number) => (id === -1 ? 5 : id));
    (api.delete as jest.Mock).mockResolvedValue({});
    const { result } = await renderHook(() => useDeletePlace(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(-1);
    });

    expect(api.delete).toHaveBeenCalledWith("/myapi/place2/5/");
    expect(cancelPlaceReminder).toHaveBeenCalledWith(5);
  });
});

it("reads the place that stayed when asked for one merged into it", async () => {
  (placeRepository.toServerId as jest.Mock).mockReturnValue(8);
  (api.get as jest.Mock).mockResolvedValue({ data: { id: 8, name: "Kept" } });

  const { result } = await renderHook(() => usePlaceItem(7), { wrapper });
  await waitFor(() => expect(result.current.data?.id).toBe(8));

  expect(api.get).toHaveBeenCalledWith("/myapi/place2/8/", { params: undefined });
});

describe("useMergePlaces", () => {
  const KEPT = { id: 1, name: "Kept" };
  const merge = async () => {
    const { result } = await renderHook(() => useMergePlaces(), { wrapper });
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current
        .mutateAsync({ targetId: 1, mergeIds: [2, 3] })
        .catch((e) => e);
    });
    return outcome;
  };

  it("merges, aliases the merged ids and moves the reminders", async () => {
    (api.post as jest.Mock).mockResolvedValue({ data: KEPT });
    const invalidate = jest.spyOn(queryClient, "invalidateQueries");

    expect(await merge()).toEqual(KEPT);

    expect(api.post).toHaveBeenCalledWith("/myapi/place2/1/merge/", { place_ids: [2, 3] });
    expect(placeRepository.replaceLocalWithServer).toHaveBeenCalledWith(2, KEPT);
    expect(placeRepository.replaceLocalWithServer).toHaveBeenCalledWith(3, KEPT);
    expect((cancelPlaceReminder as jest.Mock).mock.calls.map(([id]) => id)).toEqual([2, 3]);
    expect(schedulePlaceReminder).toHaveBeenCalledWith(KEPT);
    for (const key of ["Places", "PlacesDropdown", "Observations", "Diaries", "Stat"]) {
      expect(invalidate).toHaveBeenCalledWith(expect.objectContaining({ queryKey: [key] }));
    }
  });

  // Asking again would be refused: the merged places are already gone.
  it("recognizes a merge whose response got lost", async () => {
    (api.post as jest.Mock).mockRejectedValue(networkError());
    (api.get as jest.Mock)
      .mockResolvedValueOnce({ data: { pagination: { count: 0 } } })
      .mockResolvedValueOnce({ data: KEPT });

    expect(await merge()).toEqual(KEPT);

    expect(api.post).toHaveBeenCalledTimes(1);
    expect(placeRepository.replaceLocalWithServer).toHaveBeenCalledTimes(2);
    expect(mockShowErrorToast).not.toHaveBeenCalled();
  });

  it.each([
    ["the places are still there", () => Promise.resolve({ data: { pagination: { count: 1 } } })],
    ["the check fails as well", () => Promise.reject(networkError())],
  ])("fails when the request did not get through and %s", async (_case, answer) => {
    (api.post as jest.Mock).mockRejectedValue(networkError());
    (api.get as jest.Mock).mockImplementation(answer);

    expect(await merge()).toMatchObject({ isNetworkError: true });

    expect(placeRepository.replaceLocalWithServer).not.toHaveBeenCalled();
    expect(mockShowErrorToast).toHaveBeenCalledTimes(1);
  });

  it("does not second-guess a refusal", async () => {
    (api.post as jest.Mock).mockRejectedValue(validationError());

    expect(await merge()).toMatchObject({ status: 400 });

    expect(api.get).not.toHaveBeenCalled();
    expect(placeRepository.replaceLocalWithServer).not.toHaveBeenCalled();
  });
});

// useList wraps @tanstack/react-query's useInfiniteQuery directly — the
// query-key derivation (filters/sort/search/tabsMode/location merge) and
// pagination cursor IS the thing under test, so a real QueryClient is used.
jest.mock("../../store/language-context", () => ({ useLanguage: jest.fn() }));

// The upstream NetInfo-backed subscribeToReconnect isn't what's under test
// here (see services/sync/__tests__/networkStatus.test.ts for that) — this is
// just a controllable stand-in that tracks registered callbacks so a test can
// fire a simulated reconnect, mirroring hooks/__tests__/useDropdownQuery.test.tsx.
jest.mock("../../services/sync/networkStatus", () => {
  let listeners: Array<() => void> = [];
  return {
    subscribeToReconnect: jest.fn((cb: () => void) => {
      listeners.push(cb);
      return () => {
        listeners = listeners.filter((l) => l !== cb);
      };
    }),
    __emitReconnect: () => listeners.forEach((l) => l()),
    __resetReconnectListeners: () => {
      listeners = [];
    },
  };
});

// useFocusEffect needs a navigation tree this hook test deliberately does not
// build. The stand-in keeps the real contract that matters here — the effect
// runs once when the screen mounts focused — and exposes a trigger for the
// case the revalidation is actually about: coming back to a screen that stayed
// mounted the whole time.
jest.mock("@react-navigation/native", () => {
  const React = require("react");
  let callbacks: Array<() => void | (() => void)> = [];
  return {
    useFocusEffect: (cb: () => void | (() => void)) => {
      React.useEffect(() => {
        callbacks.push(cb);
        const cleanup = cb();
        return () => {
          callbacks = callbacks.filter((c) => c !== cb);
          if (typeof cleanup === "function") cleanup();
        };
      }, [cb]);
    },
    __emitFocus: () => callbacks.forEach((cb) => cb()),
    __resetFocusCallbacks: () => {
      callbacks = [];
    },
  };
});

import { QueryClient, QueryClientProvider, notifyManager } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";

notifyManager.setScheduler((callback) => callback());

import { useLanguage } from "../../store/language-context";
import * as networkStatusMock from "../../services/sync/networkStatus";
import * as navigationMock from "@react-navigation/native";
import { useList } from "../useList";
import { Filters, PaginatedResponse } from "../../types";

const mockFetchFunction = jest.fn();

let queryClient: QueryClient;
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

type ListProps = Parameters<typeof useList>[0];

// See hooks/__tests__/useItem.test.tsx's comment: react-query v5 only
// re-renders subscribers for fields actually read during render, so spread
// the result to opt every field into tracking (matching how a real screen
// destructuring `{ data, isLoading, fetchNextPage, ... }` would). A
// props-based render function (rather than a closure over captured args)
// is required for `rerender(newProps)` to actually take effect.
const renderUseList = (props: ListProps) =>
  renderHook((p: ListProps) => ({ ...useList(p) }), { initialProps: props, wrapper });

const page = (overrides: Partial<PaginatedResponse<unknown>["pagination"]> = {}): PaginatedResponse<unknown> => ({
  results: [{ id: 1 }],
  pagination: { count: 1, per_page: 20, current: 1, final: 1, next: null, previous: null, ...overrides },
});

const baseArgs = (overrides: Record<string, unknown> = {}) => ({
  screenName: "Diaries",
  fetchFunction: mockFetchFunction,
  filters: {} as Filters,
  sort: null as string | null,
  enabled: true,
  ...overrides,
});

beforeEach(() => {
  jest.clearAllMocks();
  (networkStatusMock as unknown as { __resetReconnectListeners: () => void }).__resetReconnectListeners();
  (navigationMock as unknown as { __resetFocusCallbacks: () => void }).__resetFocusCallbacks();
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  (useLanguage as jest.Mock).mockReturnValue({ language: "en" });
  mockFetchFunction.mockResolvedValue(page());
});

afterEach(() => {
  queryClient.clear();
});

it("fetches page 1 with the merged filters/sort/search on mount", async () => {
  const { result } = await renderUseList(
    baseArgs({ filters: { territory: 5 }, sort: "-date_time", search: "robin" }),
  );

  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(mockFetchFunction).toHaveBeenCalledWith({ territory: 5 }, "-date_time", "robin", 1);
});

it("defaults search to an empty string when omitted", async () => {
  const { result } = await renderUseList(baseArgs());
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(mockFetchFunction).toHaveBeenCalledWith({}, null, "", 1);
});

it("does not fetch while disabled", async () => {
  const { result } = await renderUseList(baseArgs({ enabled: false }));
  expect(result.current.fetchStatus).toBe("idle");
  expect(mockFetchFunction).not.toHaveBeenCalled();
});

describe("mergedFilters", () => {
  it("overlays extraFilters on top of filters", async () => {
    const { result } = await renderUseList(
      baseArgs({ filters: { territory: 5, place: 9 }, extraFilters: { place: 12 } }),
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockFetchFunction).toHaveBeenCalledWith({ territory: 5, place: 12 }, null, "", 1);
  });

  it("treats a null filters/extraFilters as empty objects", async () => {
    const { result } = await renderUseList(baseArgs({ filters: null, extraFilters: null }));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockFetchFunction).toHaveBeenCalledWith({}, null, "", 1);
  });
});

describe("pagination cursor", () => {
  it("exposes a next page when current < final", async () => {
    mockFetchFunction.mockResolvedValue(page({ current: 1, final: 3 }));
    const { result } = await renderUseList(baseArgs());

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.hasNextPage).toBe(true);

    await act(async () => {
      await result.current.fetchNextPage();
    });
    await waitFor(() => expect(mockFetchFunction).toHaveBeenCalledTimes(2));
    expect(mockFetchFunction).toHaveBeenLastCalledWith({}, null, "", 2);
  });

  it("reports no next page once current reaches final", async () => {
    mockFetchFunction.mockResolvedValue(page({ current: 3, final: 3 }));
    const { result } = await renderUseList(baseArgs());

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.hasNextPage).toBe(false);
  });
});

describe("query key sensitivity — a changed input triggers a refetch", () => {
  const rerenderWith = async (overrides: Record<string, unknown>) => {
    const { result, rerender } = await renderUseList(baseArgs());
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockFetchFunction).toHaveBeenCalledTimes(1);

    await rerender({ ...baseArgs(overrides) } as never);
    await waitFor(() => expect(mockFetchFunction).toHaveBeenCalledTimes(2));
  };

  it("refetches when filters change", async () => {
    await rerenderWith({ filters: { territory: 5 } });
    expect(mockFetchFunction).toHaveBeenCalledTimes(2);
  });

  it("refetches when sort changes", async () => {
    await rerenderWith({ sort: "date_time" });
    expect(mockFetchFunction).toHaveBeenCalledTimes(2);
  });

  it("refetches when search changes", async () => {
    await rerenderWith({ search: "wren" });
    expect(mockFetchFunction).toHaveBeenCalledTimes(2);
  });

  it("refetches when tabsMode changes", async () => {
    await rerenderWith({ tabsMode: "seen" });
    expect(mockFetchFunction).toHaveBeenCalledTimes(2);
  });

  it("refetches when the screen's own extra key changes", async () => {
    // What the fetch function varies by beyond filters/sort/search — the
    // checklist's tree/list layout, for one.
    await rerenderWith({ queryKeyExtra: "flat" });
    expect(mockFetchFunction).toHaveBeenCalledTimes(2);
  });

  it("refetches when the language changes", async () => {
    const { result, rerender } = await renderUseList(baseArgs());
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockFetchFunction).toHaveBeenCalledTimes(1);

    (useLanguage as jest.Mock).mockReturnValue({ language: "ru" });
    await rerender({ ...baseArgs() } as never);
    await waitFor(() => expect(mockFetchFunction).toHaveBeenCalledTimes(2));
  });

  it("refetches when only the latitude changes (locationKey covers both coords, not just longitude)", async () => {
    const { result, rerender } = await renderUseList(baseArgs({ locationCoords: [1, 50] }));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockFetchFunction).toHaveBeenCalledTimes(1);

    await rerender({ ...baseArgs({ locationCoords: [2, 50] }) } as never);
    await waitFor(() => expect(mockFetchFunction).toHaveBeenCalledTimes(2));
  });

  // Regression test for GPS jitter defeating the cache: two fixes for
  // "the same spot" that differ only past the 4th decimal (~10m, well below
  // GPS noise) must not look like a new query — see roundCoords in
  // util/helpers.ts and its use in locationKey below.
  it("does not refetch when coords change only past the 4th decimal (GPS jitter)", async () => {
    const { result, rerender } = await renderUseList(
      baseArgs({ locationCoords: [27.12413523716059, 53.67784851150585] }),
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockFetchFunction).toHaveBeenCalledTimes(1);

    await rerender({
      ...baseArgs({ locationCoords: [27.124135237740607, 53.67784851149391] }),
    } as never);

    // Nothing to wait on for a non-event, so just assert no extra call happened.
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockFetchFunction).toHaveBeenCalledTimes(1);
  });
});

describe("staleTime", () => {
  it("defaults to 60s when not passed, and is overridden when passed", async () => {
    const { result } = await renderUseList(baseArgs({ staleTime: 5_000 }));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const cacheEntry = queryClient
      .getQueryCache()
      .findAll()
      .find((q) => q.queryKey[0] === "Diaries");
    expect((cacheEntry?.options as { staleTime?: number })?.staleTime).toBe(5_000);
  });

  it("falls back to the 60s default when omitted", async () => {
    const { result } = await renderUseList(baseArgs());
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const cacheEntry = queryClient
      .getQueryCache()
      .findAll()
      .find((q) => q.queryKey[0] === "Diaries");
    expect((cacheEntry?.options as { staleTime?: number })?.staleTime).toBe(
      1000 * 60,
    );
  });
});

describe("refetchOnMount", () => {
  // Regression test: this hook used to hardcode refetchOnMount: false, which
  // meant a query restored from a persisted (AsyncStorage-backed) cache on
  // app cold start — see services/queryPersist.ts — would sit there stale
  // forever with nothing to trigger a background refresh. Dropping that
  // override (back to React Query's default of true) means a new observer
  // mounting on invalidated/stale data revalidates automatically.
  it("refetches when a new observer mounts on invalidated data", async () => {
    const { result, unmount } = await renderUseList(baseArgs());
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockFetchFunction).toHaveBeenCalledTimes(1);
    await unmount();

    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: ["Diaries"] });
    });

    await renderUseList(baseArgs());
    await waitFor(() => expect(mockFetchFunction).toHaveBeenCalledTimes(2));
  });
});

describe("reconnect refetch", () => {
  // Regression test: offline, page 1 can come back from the cache's
  // "relaxed match" fallback in util/fetches.ts — the nearest-100-by-distance
  // resorted client-side into name order, rather than the true first-100-by-
  // name. Concatenating that with pages fetched for real once back online
  // produced a list sorted within each page but not across the boundary.
  // Refetching on reconnect replaces the approximated page(s) with the real
  // server order.
  it("refetches on reconnect", async () => {
    const { result } = await renderUseList(baseArgs());
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockFetchFunction).toHaveBeenCalledTimes(1);

    await act(async () => {
      (networkStatusMock as unknown as { __emitReconnect: () => void }).__emitReconnect();
    });
    await waitFor(() => expect(mockFetchFunction).toHaveBeenCalledTimes(2));
  });

  it("does not refetch on reconnect while disabled", async () => {
    const { result } = await renderUseList(baseArgs({ enabled: false }));
    expect(result.current.fetchStatus).toBe("idle");

    await act(async () => {
      (networkStatusMock as unknown as { __emitReconnect: () => void }).__emitReconnect();
    });
    expect(mockFetchFunction).not.toHaveBeenCalled();
  });

  it("stops refetching on reconnect after unmount", async () => {
    const { result, unmount } = await renderUseList(baseArgs());
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockFetchFunction).toHaveBeenCalledTimes(1);

    await unmount();

    (networkStatusMock as unknown as { __emitReconnect: () => void }).__emitReconnect();
    expect(mockFetchFunction).toHaveBeenCalledTimes(1);
  });
});

describe("focus refetch", () => {
  // Regression test: a list screen stays mounted while you navigate on top of
  // it, so nothing used to refresh it for the rest of the session — the rating
  // kept showing the avatars and species counts other users had when it was
  // first opened.
  const emitFocus = () =>
    (navigationMock as unknown as { __emitFocus: () => void }).__emitFocus();

  it("refetches when the screen is focused again and the data is stale", async () => {
    const { result } = await renderUseList(baseArgs({ staleTime: 0 }));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockFetchFunction).toHaveBeenCalledTimes(1);

    await act(async () => {
      emitFocus();
    });
    await waitFor(() => expect(mockFetchFunction).toHaveBeenCalledTimes(2));
  });

  it("does not refetch on focus while the data is still fresh", async () => {
    const { result } = await renderUseList(baseArgs({ staleTime: 60_000 }));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockFetchFunction).toHaveBeenCalledTimes(1);

    await act(async () => {
      emitFocus();
    });
    expect(mockFetchFunction).toHaveBeenCalledTimes(1);
  });

  it("does not refetch on focus while disabled", async () => {
    const { result } = await renderUseList(baseArgs({ enabled: false, staleTime: 0 }));
    expect(result.current.fetchStatus).toBe("idle");

    await act(async () => {
      emitFocus();
    });
    expect(mockFetchFunction).not.toHaveBeenCalled();
  });
});

// MainScreen's widgets (util/whileFocused): out of focus the list has no
// observer, so an invalidation only marks it stale; coming back refetches it
// exactly once — the re-subscription does it, the focus effect stays out.
describe("focusOptions", () => {
  const emitFocus = () =>
    (navigationMock as unknown as { __emitFocus: () => void }).__emitFocus();
  const focused = (subscribed: boolean) =>
    baseArgs({ focusOptions: { subscribed, gcTime: 60_000 } });

  it("leaves an invalidated list alone while unsubscribed and refetches it once on re-subscribe", async () => {
    const { result, rerender } = await renderUseList(focused(true));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockFetchFunction).toHaveBeenCalledTimes(1);

    await rerender(focused(false));
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: ["Diaries"] });
    });
    expect(mockFetchFunction).toHaveBeenCalledTimes(1);

    await act(async () => {
      emitFocus();
    });
    await rerender(focused(true));
    await waitFor(() => expect(mockFetchFunction).toHaveBeenCalledTimes(2));
    // No second request from the focus effect racing the re-subscription.
    await act(async () => {
      await Promise.resolve();
    });
    expect(mockFetchFunction).toHaveBeenCalledTimes(2);
  });

  it("does not refetch on re-subscribe while the data is still fresh", async () => {
    const { result, rerender } = await renderUseList(
      baseArgs({ staleTime: 60_000, focusOptions: { subscribed: true, gcTime: 60_000 } }),
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    await rerender(baseArgs({ staleTime: 60_000, focusOptions: { subscribed: false, gcTime: 60_000 } }));
    await rerender(baseArgs({ staleTime: 60_000, focusOptions: { subscribed: true, gcTime: 60_000 } }));
    emitFocus();

    expect(mockFetchFunction).toHaveBeenCalledTimes(1);
  });
});

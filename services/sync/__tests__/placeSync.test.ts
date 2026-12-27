jest.mock("../../api", () => ({
  __esModule: true,
  default: { post: jest.fn(), patch: jest.fn(), delete: jest.fn() },
}));
jest.mock("../../queryClient", () => ({
  queryClient: { invalidateQueries: jest.fn() },
}));
// Covered by its own suite; the queryClient mock above has no query cache.
jest.mock("../../deletedEntities", () => ({ forgetDeletedEntity: jest.fn() }));
jest.mock("../../../hooks/repositories/placeRepository", () => ({
  claimNextMutation: jest.fn(),
  recoverInflightMutations: jest.fn(),
  completeMutation: jest.fn(),
  replaceLocalWithServer: jest.fn(),
  upsertFromServer: jest.fn(),
  removeLocal: jest.fn(),
  requeuePendingMutation: jest.fn(),
  requeueFailedMutation: jest.fn(),
}));
jest.mock("../networkStatus", () => ({
  isConnected: jest.fn(() => true),
  waitForNetworkState: jest.fn(() => Promise.resolve()),
}));
jest.mock("../observationSync", () => ({
  runObservationSync: jest.fn(),
}));
jest.mock("../diarySync", () => ({
  runDiarySync: jest.fn(),
}));
jest.mock("../../placeReminders", () => ({
  cancelPlaceReminder: jest.fn(),
  schedulePlaceReminder: jest.fn(),
}));
jest.mock("../../../util/invalidationMap", () => ({
  INVALIDATION_MAP: { Place: { update: [["Places"]] } },
}));

import api from "../../api";
import { queryClient } from "../../queryClient";
import { forgetDeletedEntity } from "../../deletedEntities";
import * as placeRepository from "../../../hooks/repositories/placeRepository";
import { isConnected, waitForNetworkState } from "../networkStatus";
import { runObservationSync } from "../observationSync";
import { runDiarySync } from "../diarySync";
import { runPlaceSync, stopPlaceSyncRetries } from "../placeSync";
import { cancelPlaceReminder, schedulePlaceReminder } from "../../placeReminders";

const claimNextMutation = placeRepository.claimNextMutation as jest.Mock;
const replaceLocalWithServer = placeRepository.replaceLocalWithServer as jest.Mock;
const upsertFromServer = placeRepository.upsertFromServer as jest.Mock;
const removeLocal = placeRepository.removeLocal as jest.Mock;
const requeuePendingMutation = placeRepository.requeuePendingMutation as jest.Mock;
const requeueFailedMutation = placeRepository.requeueFailedMutation as jest.Mock;
const completeMutation = placeRepository.completeMutation as jest.Mock;
const recoverInflightMutations = placeRepository.recoverInflightMutations as jest.Mock;
const apiPost = api.post as jest.Mock;
const apiPatch = api.patch as jest.Mock;
const apiDelete = api.delete as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  (isConnected as jest.Mock).mockReturnValue(true);
  stopPlaceSyncRetries();
});

afterEach(() => {
  jest.useRealTimers();
});

// id mirrors createdAt so a test can tell its mutations apart by either.
const mutation = (payload: unknown, overrides: Partial<{ createdAt: number; attempts: number }> = {}) => ({
  id: overrides.createdAt ?? 1,
  payload,
  createdAt: overrides.createdAt ?? 1,
  attempts: overrides.attempts ?? 0,
});

describe("offline", () => {
  it("does nothing and never claims a mutation", async () => {
    (isConnected as jest.Mock).mockReturnValue(false);
    await runPlaceSync();
    expect(claimNextMutation).not.toHaveBeenCalled();
  });

  // Leftover "inflight" rows from a killed process are put back first thing,
  // online or not — see hooks/repositories/mutationQueue.ts (Notion #492).
  it("checks connectivity only after the real network state is known", async () => {
    const order: string[] = [];
    (waitForNetworkState as jest.Mock).mockImplementationOnce(async () => {
      order.push("wait");
    });
    (isConnected as jest.Mock).mockImplementation(() => {
      order.push("check");
      return false;
    });

    await runPlaceSync();

    expect(order).toEqual(["wait", "check"]);
  });

  it("still recovers rows a previous pass left inflight", async () => {
    (isConnected as jest.Mock).mockReturnValue(false);
    await runPlaceSync();
    expect(recoverInflightMutations).toHaveBeenCalledTimes(1);
  });
});

describe("create", () => {
  it("posts, replaces local with the server row, invalidates caches, and wakes both observation and diary sync", async () => {
    claimNextMutation
      .mockReturnValueOnce(
        mutation({ op: "create", localId: -1, data: { name: "My spot" }, clientRequestId: "r1" }),
      )
      .mockReturnValueOnce(null);
    apiPost.mockResolvedValueOnce({ data: { id: 55, name: "My spot" } });

    await runPlaceSync();

    expect(apiPost).toHaveBeenCalledWith("/myapi/place2/", {
      name: "My spot",
      client_request_id: "r1",
    });
    expect(replaceLocalWithServer).toHaveBeenCalledWith(-1, { id: 55, name: "My spot" });
    expect(completeMutation).toHaveBeenCalledWith(1);
    // A reminder set on the offline draft moves from its temp id to the server one.
    expect(cancelPlaceReminder).toHaveBeenCalledWith(-1);
    expect(schedulePlaceReminder).toHaveBeenCalledWith({ id: 55, name: "My spot" });
    expect(queryClient.invalidateQueries).toHaveBeenCalled();
    expect(runObservationSync).toHaveBeenCalled();
    expect(runDiarySync).toHaveBeenCalled();
  });
});

describe("update", () => {
  it("patches and upserts the server response, without waking dependent queues", async () => {
    claimNextMutation
      .mockReturnValueOnce(mutation({ op: "update", localId: 777, data: { favourite: true } }))
      .mockReturnValueOnce(null);
    apiPatch.mockResolvedValueOnce({ data: { id: 777, favourite: true } });

    await runPlaceSync();

    expect(apiPatch).toHaveBeenCalledWith("/myapi/place2/777/", { favourite: true });
    expect(upsertFromServer).toHaveBeenCalledWith({ id: 777, favourite: true });
    expect(completeMutation).toHaveBeenCalledWith(1);
    expect(runObservationSync).not.toHaveBeenCalled();
    expect(runDiarySync).not.toHaveBeenCalled();
  });
});

describe("delete", () => {
  it("deletes on the server and removes the local row", async () => {
    claimNextMutation
      .mockReturnValueOnce(mutation({ op: "delete", localId: 777 }))
      .mockReturnValueOnce(null);
    apiDelete.mockResolvedValueOnce({});

    await runPlaceSync();

    expect(apiDelete).toHaveBeenCalledWith("/myapi/place2/777/");
    expect(removeLocal).toHaveBeenCalledWith(777);
    // Otherwise the queued ["Place", 777] invalidation refetches it → 404.
    expect(forgetDeletedEntity).toHaveBeenCalledWith(queryClient, "Place", 777);
    expect(completeMutation).toHaveBeenCalledWith(1);
  });
});

describe("failure handling", () => {
  it("on a network error: requeues the mutation and stops the pass early", async () => {
    claimNextMutation.mockReturnValueOnce(
      mutation({ op: "create", localId: -1, data: { name: "My spot" }, clientRequestId: "r1" }),
    );
    apiPost.mockRejectedValueOnce({ isNetworkError: true, message: "Network Error" });

    await runPlaceSync();

    expect(requeuePendingMutation).toHaveBeenCalledWith(1);
    expect(completeMutation).not.toHaveBeenCalled();
    expect(claimNextMutation).toHaveBeenCalledTimes(1);
  });

  it("on a real (non-network) error: fails just that mutation and continues to the next one", async () => {
    claimNextMutation
      .mockReturnValueOnce(
        mutation({ op: "create", localId: -1, data: { name: "A" }, clientRequestId: "r1" }),
      )
      .mockReturnValueOnce(
        mutation({ op: "create", localId: -2, data: { name: "B" }, clientRequestId: "r2" }, { createdAt: 2 }),
      )
      .mockReturnValueOnce(null);
    apiPost
      .mockRejectedValueOnce({ isNetworkError: false, isTimeout: false, message: "Validation error" })
      .mockResolvedValueOnce({ data: { id: 60 } });

    await runPlaceSync();

    expect(requeueFailedMutation).toHaveBeenCalledWith(1, -1, "Validation error");
    expect(replaceLocalWithServer).toHaveBeenCalledWith(-2, { id: 60 });
    expect(completeMutation).toHaveBeenCalledTimes(1);
    expect(completeMutation).toHaveBeenCalledWith(2);
    expect(claimNextMutation).toHaveBeenCalledTimes(3);
  });
});

describe("forced logout mid-pass", () => {
  it("keeps the mutation pending, never fails it, and schedules no retry", async () => {
    jest.useFakeTimers();
    claimNextMutation.mockReturnValueOnce(
      mutation({ op: "create", localId: -1, data: { name: "A" }, clientRequestId: "r1" }),
    );
    apiPost.mockRejectedValueOnce({ code: "LOGGED_OUT", message: "Logged out" });

    await runPlaceSync();

    expect(requeuePendingMutation).toHaveBeenCalledWith(1);
    expect(requeueFailedMutation).not.toHaveBeenCalled();
    jest.advanceTimersByTime(60_000);
    expect(claimNextMutation).toHaveBeenCalledTimes(1);
  });
});

describe("stopPlaceSyncRetries", () => {
  it("cancels a scheduled backoff retry so it never fires", async () => {
    jest.useFakeTimers();
    claimNextMutation.mockReturnValueOnce(
      mutation({ op: "create", localId: -1, data: { name: "A" }, clientRequestId: "r1" }),
    );
    apiPost.mockRejectedValueOnce({ isNetworkError: true, message: "boom" });

    await runPlaceSync();
    expect(claimNextMutation).toHaveBeenCalledTimes(1);

    stopPlaceSyncRetries();
    jest.advanceTimersByTime(60_000);

    expect(claimNextMutation).toHaveBeenCalledTimes(1);
  });
});

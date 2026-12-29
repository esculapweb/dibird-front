import api from "../api";
import { AppError } from "../../types";
import { isLoggedOutError } from "../errors";
import * as diaryRepository from "../../hooks/repositories/diaryRepository";
import { DiaryMutationPayload } from "../../hooks/repositories/diaryRepository";
import * as placeRepository from "../../hooks/repositories/placeRepository";
import { isConnected, waitForNetworkState } from "./networkStatus";
import { runObservationSync } from "./observationSync";
import { INVALIDATION_MAP } from "../../util/invalidationMap";
import { beginSyncPass, endSyncPass, queueInvalidation } from "./syncBatch";
import { queryClient } from "../queryClient";
import { forgetDeletedEntity } from "../deletedEntities";
import { clientTime } from "../../util/timeHelpers";

const DIARY_URL = "/myapi/diary2/";

const invalidateDiaryQueries = (...ids: (number | null | undefined)[]) => {
  // Same reasoning as observationSync.ts's invalidateObservationQueries:
  // refetchType "all" because this runs in the background regardless of which
  // screen is mounted, so the queries it touches are mostly unmounted ones and
  // marking them stale alone would leave the next open on the old data.
  //
  // Uses the same key list as the live (online) update path (useOfflineDiary's
  // invalidateDiaryCaches) — a diary's PATCH cascades private/location_private/
  // date_time/place to every observation in it server-side (see the backend's
  // DiaryBaseSerializer.update), so this must also invalidate the Observation
  // caches, not just the diary's own. Missing that left an offline-edited
  // diary's observations showing stale (pre-cascade) data forever after sync.
  //
  // Queued rather than invalidated immediately — see syncBatch.ts.
  queueInvalidation([
    ...INVALIDATION_MAP.Diary.update,
    ...ids.filter((id) => id != null).map((id) => ["Diary", id]),
  ]);
};

// Mirrors observationSync.ts's runObservationSync one-for-one — see its
// comments for the reasoning behind the inFlight dedupe and the backoff.
let inFlight: Promise<void> | null = null;

const RETRY_BASE_MS = 4000;
const RETRY_MAX_MS = 60000;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let retryDelayMs = RETRY_BASE_MS;

const clearScheduledRetry = () => {
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
};

const scheduleRetry = () => {
  clearScheduledRetry();
  retryTimer = setTimeout(() => {
    retryTimer = null;
    runDiarySync();
  }, retryDelayMs);
  retryDelayMs = Math.min(retryDelayMs * 2, RETRY_MAX_MS);
};

export const stopDiarySyncRetries = () => {
  clearScheduledRetry();
  retryDelayMs = RETRY_BASE_MS;
};

export const runDiarySync = (): Promise<void> => {
  clearScheduledRetry();
  if (inFlight) return inFlight;
  beginSyncPass();
  inFlight = runDiarySyncInternal().finally(() => {
    inFlight = null;
    endSyncPass();
  });
  return inFlight;
};

const runDiarySyncInternal = async () => {
  diaryRepository.recoverInflightMutations();
  // See waitForNetworkState: an offline cold start must not send anything.
  await waitForNetworkState();
  if (!isConnected()) return;

  // See observationSync.ts's equivalent `deferred` array for the full
  // reasoning: holding a not-yet-ready mutation here instead of stopping the
  // whole pass lets other, independent diary mutations in the same batch
  // still go through this pass instead of being blocked behind it.
  const deferred: number[] = [];

  for (;;) {
    const mutation = diaryRepository.claimNextMutation();
    if (!mutation) break;

    const payload = mutation.payload as DiaryMutationPayload;

    // A diary queued against a place created offline in the same session
    // still carries that place's temp negative id in payload.data.place —
    // resolve it fresh right before sending. See placeRepository.resolvePlaceId
    // and observationSync.ts's equivalent block.
    if (payload.op === "create" || payload.op === "update") {
      const placeId = payload.data.place;
      if (placeId != null && placeId < 0) {
        const resolved = placeRepository.resolvePlaceId(placeId);
        if (resolved == null) {
          retryDelayMs = RETRY_BASE_MS;
          diaryRepository.requeueFailedMutation(
            mutation.id,
            payload.localId,
            "Parent place could not be synced",
          );
          invalidateDiaryQueries(payload.localId);
          continue;
        }
        if (resolved < 0) {
          deferred.push(mutation.id);
          continue;
        }
        payload.data = { ...payload.data, place: resolved };
      } else if (placeId != null) {
        // The place may have been merged into another one after this was
        // queued — see placeRepository.toServerId.
        const current = placeRepository.toServerId(placeId);
        if (current !== placeId) {
          payload.data = { ...payload.data, place: current };
        }
      }
    }

    try {
      if (payload.op === "create") {
        const res = await api.post(DIARY_URL, {
          ...payload.data,
          client_request_id: payload.clientRequestId,
          // The save moment, not now — see clientTime.
          client_time: clientTime(mutation.createdAt),
        });
        diaryRepository.replaceLocalWithServer(payload.localId, res.data);
        diaryRepository.completeMutation(mutation.id);
        invalidateDiaryQueries(payload.localId, res.data.id);
        // Any observation queued against this diary's temp id while it was
        // still pending (see observationSync.ts's `resolved < 0` backoff) can
        // now resolve it — wake that queue immediately instead of leaving it
        // to its own retry timer.
        runObservationSync();
      } else if (payload.op === "update") {
        const res = await api.patch(`${DIARY_URL}${payload.localId}/`, payload.data);
        diaryRepository.upsertFromServer(res.data);
        diaryRepository.completeMutation(mutation.id);
        invalidateDiaryQueries(payload.localId);
      } else {
        await api.delete(`${DIARY_URL}${payload.localId}/`);
        diaryRepository.removeLocal(payload.localId);
        // Before the queued invalidation flushes — see services/deletedEntities.ts.
        forgetDeletedEntity(queryClient, "Diary", payload.localId);
        diaryRepository.completeMutation(mutation.id);
        invalidateDiaryQueries(payload.localId);
      }
      retryDelayMs = RETRY_BASE_MS;
    } catch (e) {
      const error = e as AppError;
      if (isLoggedOutError(error)) {
        // Forced logout mid-pass (services/api.ts): keep everything for the
        // next session, and no retry timer — nothing can sync while signed out.
        diaryRepository.requeuePendingMutation(mutation.id);
        deferred.forEach((id) => diaryRepository.requeuePendingMutation(id));
        return;
      }
      if (error.isNetworkError || error.isTimeout) {
        diaryRepository.requeuePendingMutation(mutation.id);
        deferred.forEach((id) => diaryRepository.requeuePendingMutation(id));
        scheduleRetry();
        return;
      }
      retryDelayMs = RETRY_BASE_MS;
      diaryRepository.requeueFailedMutation(mutation.id, payload.localId, error.message);
      invalidateDiaryQueries(payload.localId);
    }
  }

  if (deferred.length > 0) {
    deferred.forEach((id) => diaryRepository.requeuePendingMutation(id));
    scheduleRetry();
  } else {
    retryDelayMs = RETRY_BASE_MS;
  }
};

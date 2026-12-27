import api from "../api";
import { AppError } from "../../types";
import { isLoggedOutError } from "../errors";
import * as placeRepository from "../../hooks/repositories/placeRepository";
import { PlaceMutationPayload } from "../../hooks/repositories/placeRepository";
import { isConnected, waitForNetworkState } from "./networkStatus";
import { cancelPlaceReminder, schedulePlaceReminder } from "../placeReminders";
import { runObservationSync } from "./observationSync";
import { runDiarySync } from "./diarySync";
import { INVALIDATION_MAP } from "../../util/invalidationMap";
import { beginSyncPass, endSyncPass, queueInvalidation } from "./syncBatch";
import { queryClient } from "../queryClient";
import { forgetDeletedEntity } from "../deletedEntities";

const PLACE_URL = "/myapi/place2/";

const invalidatePlaceQueries = (...ids: (number | null | undefined)[]) => {
  // refetchType "all" (not the default "active") matters here: this sync
  // runs in the background regardless of which screen is mounted, so what it
  // touches is mostly unmounted queries. Merely marking those stale would
  // leave the next open rendering whatever they last had until the
  // revalidation lands.
  //
  // Uses the same key list as the live (online) create/update path (see
  // useOfflinePlace.ts's invalidatePlaceCaches) — a place's counts/name feed
  // into Observation/Diary cards' denormalized place_data snapshot and
  // DashboardStat, same reasoning as observationSync.ts's equivalent.
  //
  // Queued rather than invalidated immediately — see syncBatch.ts.
  queueInvalidation([
    ...INVALIDATION_MAP.Place.update,
    ...ids.filter((id) => id != null).map((id) => ["Place", id]),
  ]);
};

// Mirrors diarySync.ts's runDiarySync one-for-one — see its comments for the
// reasoning behind the inFlight dedupe and the backoff.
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
    runPlaceSync();
  }, retryDelayMs);
  retryDelayMs = Math.min(retryDelayMs * 2, RETRY_MAX_MS);
};

export const stopPlaceSyncRetries = () => {
  clearScheduledRetry();
  retryDelayMs = RETRY_BASE_MS;
};

export const runPlaceSync = (): Promise<void> => {
  clearScheduledRetry();
  if (inFlight) return inFlight;
  beginSyncPass();
  inFlight = runPlaceSyncInternal().finally(() => {
    inFlight = null;
    endSyncPass();
  });
  return inFlight;
};

const runPlaceSyncInternal = async () => {
  placeRepository.recoverInflightMutations();
  // See waitForNetworkState: an offline cold start must not send anything.
  await waitForNetworkState();
  if (!isConnected()) return;

  for (;;) {
    const mutation = placeRepository.claimNextMutation();
    if (!mutation) {
      retryDelayMs = RETRY_BASE_MS;
      return;
    }

    const payload = mutation.payload as PlaceMutationPayload;

    try {
      if (payload.op === "create") {
        const res = await api.post(PLACE_URL, {
          ...payload.data,
          client_request_id: payload.clientRequestId,
        });
        placeRepository.replaceLocalWithServer(payload.localId, res.data);
        placeRepository.completeMutation(mutation.id);
        invalidatePlaceQueries(payload.localId, res.data.id);
        // A reminder set on the offline draft is scheduled under its temp id —
        // move it to the server one, which is what the tap has to open.
        cancelPlaceReminder(payload.localId);
        schedulePlaceReminder(res.data);
        // Any observation/diary queued against this place's temp id while it
        // was still pending can now resolve it — wake both queues
        // immediately instead of leaving them to their own retry timers.
        runObservationSync();
        runDiarySync();
      } else if (payload.op === "update") {
        const res = await api.patch(`${PLACE_URL}${payload.localId}/`, payload.data);
        placeRepository.upsertFromServer(res.data);
        placeRepository.completeMutation(mutation.id);
        invalidatePlaceQueries(payload.localId);
      } else {
        await api.delete(`${PLACE_URL}${payload.localId}/`);
        placeRepository.removeLocal(payload.localId);
        // Before the queued invalidation flushes — see services/deletedEntities.ts.
        forgetDeletedEntity(queryClient, "Place", payload.localId);
        placeRepository.completeMutation(mutation.id);
        invalidatePlaceQueries(payload.localId);
      }
      retryDelayMs = RETRY_BASE_MS;
    } catch (e) {
      const error = e as AppError;
      if (isLoggedOutError(error)) {
        // Forced logout mid-pass (services/api.ts): keep everything for the
        // next session, and no retry timer — nothing can sync while signed out.
        placeRepository.requeuePendingMutation(mutation.id);
        return;
      }
      if (error.isNetworkError || error.isTimeout) {
        placeRepository.requeuePendingMutation(mutation.id);
        scheduleRetry();
        return;
      }
      retryDelayMs = RETRY_BASE_MS;
      placeRepository.requeueFailedMutation(mutation.id, payload.localId, error.message);
      invalidatePlaceQueries(payload.localId);
    }
  }
};

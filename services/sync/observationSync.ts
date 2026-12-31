import api from "../api";
import { AppError } from "../../types";
import { isLoggedOutError } from "../errors";
import * as observationRepository from "../../hooks/repositories/observationRepository";
import { ObservationMutationPayload } from "../../hooks/repositories/observationRepository";
import * as diaryRepository from "../../hooks/repositories/diaryRepository";
import * as placeRepository from "../../hooks/repositories/placeRepository";
import { runObservationPhotoSync } from "./observationPhotoSync";
import { deleteLocalPhotos } from "../../util/photoFiles";
import { isConnected, waitForNetworkState } from "./networkStatus";
import { INVALIDATION_MAP } from "../../util/invalidationMap";
import { beginSyncPass, endSyncPass, queueInvalidation } from "./syncBatch";
import { queryClient } from "../queryClient";
import { forgetDeletedEntity } from "../deletedEntities";
import { clientTime } from "../../util/timeHelpers";

const OBSERVATION_URL = "/myapi/observation2/";

const invalidateObservationQueries = (...ids: (number | null | undefined)[]) => {
  // refetchType: "all" (not the default "active") matters here: this sync runs
  // in the background on reconnect regardless of which screen is mounted, so
  // what it touches is mostly unmounted queries. Merely marking those stale
  // would leave the next open rendering the old — possibly wrong or
  // incomplete — data until the revalidation lands; refetching right away
  // means the screen opens on the synced result.
  //
  // Uses the same key list as the live (online) create/update path
  // (useOfflineObservation.ts's invalidateObservationCaches) — this used to
  // hardcode just ["Observations"], which meant a diary's card/detail screen
  // never refetched once one of its observations finished syncing in the
  // background, leaving it stuck without that observation's thumbnail.
  //
  // Queued rather than invalidated immediately — see syncBatch.ts — so a
  // pass that processes several queued observations (or wakes/is woken by
  // diarySync/placeSync) invalidates each key once for the whole cascade
  // instead of once per mutation.
  queueInvalidation([
    ...INVALIDATION_MAP.Observation.update,
    ...ids.filter((id) => id != null).map((id) => ["Observation", id]),
  ]);
};

// Drains the local mutation queue for entity "observation". Unlike profileSync
// (a singleton row), several independent offline-created/edited/deleted
// observations can be queued at once, so a real (non-network) error on one
// mutation only fails that mutation and moves on to the next — it must not
// block the rest of the batch.
//
// This is triggered from several independent places (the reconnect listener,
// app-foreground, and a focus-effect retry on both Observation screens), so
// overlapping calls are expected — e.g. reconnecting while the list screen is
// focused fires more than one of these near-simultaneously. Without a lock,
// each overlapping call would read the same still-pending "create" mutation
// before the first one resolves it and POST it again, creating duplicates on
// the server. inFlight makes every concurrent caller await the one run
// already in progress instead of starting a second pass over the same queue.
// It is also what makes recoverInflightMutations at the start of a pass safe:
// with at most one pass per queue, any "inflight" row seen there belongs to a
// pass that never finished (see hooks/repositories/mutationQueue.ts).
let inFlight: Promise<void> | null = null;

// Self-rescheduling backoff for the case NetInfo can't see: a radio that's
// "connected" the whole time (2G, poor 3G, saturated wifi) but where the
// request itself keeps timing out. That case never fires subscribeToReconnect
// (there's no disconnected->connected edge to detect) and may never get
// another screen focus or app-foreground event either, so without this a
// pending create could sit in the queue for the rest of the session. Doubles
// on each consecutive timeout/network failure, resets to the base delay as
// soon as one attempt gets an actual response (success or a real error) or
// the queue fully drains, and stays close to the flicker case's plain retry
// speed instead of assuming a request that timed out means it's hopeless.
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
    runObservationSync();
  }, retryDelayMs);
  retryDelayMs = Math.min(retryDelayMs * 2, RETRY_MAX_MS);
};

// Cancels any pending backoff retry and resets it back to the base delay —
// call on logout so a stale queue for a signed-out session doesn't keep
// waking up and retrying in the background.
export const stopObservationSyncRetries = () => {
  clearScheduledRetry();
  retryDelayMs = RETRY_BASE_MS;
};

export const runObservationSync = (): Promise<void> => {
  clearScheduledRetry();
  if (inFlight) return inFlight;
  beginSyncPass();
  inFlight = runObservationSyncInternal().finally(() => {
    inFlight = null;
    endSyncPass();
  });
  return inFlight;
};

const runObservationSyncInternal = async () => {
  observationRepository.recoverInflightMutations();
  // See waitForNetworkState: an offline cold start must not send anything.
  await waitForNetworkState();
  if (!isConnected()) return;

  // Mutations whose parent diary/place hasn't synced *yet this pass* are
  // held here (their rows stay "inflight") instead of being put straight back
  // on the queue: claimNextMutation always claims the oldest pending row
  // first, so immediately re-queuing a
  // not-yet-ready mutation would just make the very next iteration reclaim
  // that exact same row again (a synchronous spin) — but stopping the whole
  // pass instead (the previous approach) meant one observation still waiting
  // on its place/diary blocked every *other*, unrelated observation queued
  // behind it from ever being attempted, sometimes indefinitely (e.g. their
  // sync badges never clearing even though nothing was actually wrong with
  // them). Holding deferred rows in memory and re-inserting them only once
  // the claimable queue is otherwise empty lets every independently-ready
  // mutation in the batch proceed on this same pass.
  const deferred: number[] = [];

  // Claims (atomically marks "inflight") one mutation at a time rather than
  // reading the whole pending list upfront — any mutation not yet claimed
  // stays untouched in the queue, so a failure partway through only needs to
  // put *that* mutation back, not everything after it.
  for (;;) {
    const mutation = observationRepository.claimNextMutation();
    if (!mutation) break;

    const payload = mutation.payload as ObservationMutationPayload;

    // An observation queued while its parent diary hadn't synced yet still
    // carries that diary's temp negative id in payload.data.diary (frozen at
    // enqueue time) — resolve it fresh right before sending, since the diary
    // may well have synced by now. See diaryRepository.resolveDiaryId.
    if (payload.op === "create" || payload.op === "update") {
      const diaryId = payload.data.diary;
      if (diaryId != null && diaryId < 0) {
        const resolved = diaryRepository.resolveDiaryId(diaryId);
        if (resolved == null) {
          // Parent diary was discarded before it ever synced, or its own
          // create permanently failed (see diaryRepository.resolveDiaryId) —
          // either way this reference can never resolve. Surface it like any
          // other real failure (via FailedEditBanner's retry/discard) instead
          // of retrying forever.
          retryDelayMs = RETRY_BASE_MS;
          observationRepository.requeueFailedMutation(
            mutation.id,
            payload.localId,
            "Parent diary could not be synced",
          );
          invalidateObservationQueries(payload.localId);
          continue;
        }
        if (resolved < 0) {
          // Parent diary hasn't synced yet. This is not rare: diarySync and
          // this sync are two independent queues that both fire on the same
          // reconnect event, so it's routine for several observations queued
          // against a diary created in the same offline session to reach this
          // branch before the diary's own create mutation has resolved. Defer
          // just this one and keep going — see the `deferred` comment above.
          deferred.push(mutation.id);
          continue;
        }
        payload.data = { ...payload.data, diary: resolved };
      }
    }

    // Same reasoning as the diary resolution above, for an observation
    // queued against a place created offline in the same session. See
    // placeRepository.resolvePlaceId.
    if (payload.op === "create" || payload.op === "update") {
      const placeId = payload.data.place;
      if (placeId != null && placeId < 0) {
        const resolved = placeRepository.resolvePlaceId(placeId);
        if (resolved == null) {
          // Same reasoning as the diary branch above, for a place created
          // offline in the same session — see placeRepository.resolvePlaceId.
          retryDelayMs = RETRY_BASE_MS;
          observationRepository.requeueFailedMutation(
            mutation.id,
            payload.localId,
            "Parent place could not be synced",
          );
          invalidateObservationQueries(payload.localId);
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
        // Same client_request_id as the original live attempt (see
        // useCreateObservation) — lets a backend that recognizes a repeat
        // return the already-created row instead of making another one.
        const res = await api.post(OBSERVATION_URL, {
          ...payload.data,
          client_request_id: payload.clientRequestId,
          // The save moment, not now — see clientTime.
          client_time: clientTime(mutation.createdAt),
        });
        observationRepository.replaceLocalWithServer(payload.localId, res.data);
        observationRepository.completeMutation(mutation.id);
        // The observation now has a real server id, which is the only thing
        // its queued photos were waiting for. Woken synchronously (no await
        // in front of it) — see the invariant in syncBatch.ts.
        runObservationPhotoSync();
        invalidateObservationQueries(payload.localId, res.data.id);
      } else if (payload.op === "update") {
        const res = await api.patch(`${OBSERVATION_URL}${payload.localId}/`, payload.data);
        observationRepository.upsertFromServer(res.data);
        observationRepository.completeMutation(mutation.id);
        invalidateObservationQueries(payload.localId);
      } else {
        await api.delete(`${OBSERVATION_URL}${payload.localId}/`);
        deleteLocalPhotos(observationRepository.removeLocal(payload.localId));
        // Before the queued invalidation flushes — see services/deletedEntities.ts.
        forgetDeletedEntity(queryClient, "Observation", payload.localId);
        observationRepository.completeMutation(mutation.id);
        invalidateObservationQueries(payload.localId);
      }
      // Got a real response (this attempt's own success) — the link is
      // working right now, so drop back to the base retry delay for
      // whatever's still ahead in the queue instead of staying backed off
      // from earlier failures.
      retryDelayMs = RETRY_BASE_MS;
    } catch (e) {
      const error = e as AppError;
      if (isLoggedOutError(error)) {
        // Forced logout mid-pass (services/api.ts): keep everything for the
        // next session, and no retry timer — nothing can sync while signed out.
        observationRepository.requeuePendingMutation(mutation.id);
        deferred.forEach((id) => observationRepository.requeuePendingMutation(id));
        return;
      }
      if (error.isNetworkError || error.isTimeout) {
        // Likely means connectivity just dropped again — every other
        // request in this pass would fail the same way, so stopping here
        // (unlike the not-yet-ready-dependency case above) is the efficient
        // choice, not a head-of-line problem. Still must put back anything
        // already deferred earlier in this same pass — those rows are still
        // "inflight" and would otherwise wait for the next pass's recovery.
        observationRepository.requeuePendingMutation(mutation.id);
        deferred.forEach((id) => observationRepository.requeuePendingMutation(id));
        scheduleRetry();
        return;
      }
      // A real (non-network) error is still a response from the server, so
      // the same reasoning applies — reset the backoff before moving on to
      // the next queued mutation.
      retryDelayMs = RETRY_BASE_MS;
      observationRepository.requeueFailedMutation(mutation.id, payload.localId, error.message);
      invalidateObservationQueries(payload.localId);
    }
  }

  if (deferred.length > 0) {
    // Everything actually claimable this pass got attempted; only
    // not-yet-ready dependencies are left. Put them back for the next pass —
    // either woken directly by the dependency's own sync success (see
    // diarySync.ts/placeSync.ts) or this backoff timer as a safety net.
    deferred.forEach((id) => observationRepository.requeuePendingMutation(id));
    scheduleRetry();
  } else {
    retryDelayMs = RETRY_BASE_MS;
  }
};

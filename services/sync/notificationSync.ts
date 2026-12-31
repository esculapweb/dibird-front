import api from "../api";
import { AppError } from "../../types";
import { isLoggedOutError } from "../errors";
import * as notificationRepository from "../../hooks/repositories/notificationRepository";
import { NotificationMutationPayload } from "../../hooks/repositories/notificationRepository";
import { isConnected, waitForNetworkState } from "./networkStatus";
import { beginSyncPass, endSyncPass, queueInvalidation } from "./syncBatch";

const NOTIFICATIONS_READ_URL = "/myapi/notifications/read/";

const invalidateNotificationQueries = () => {
  // refetchType "all": this runs in the background regardless of which screen
  // is mounted, same reasoning as diarySync.ts's invalidateDiaryQueries.
  //
  // A single call covers the ["notifications", "unread-count"] query too (see
  // hooks/useUnreadCount.ts) — it's a child of ["notifications"], and
  // invalidateQueries matches hierarchically (exact: false), so a second,
  // separate call on that key would just refetch that same query again.
  //
  // Queued rather than invalidated immediately — see syncBatch.ts.
  queueInvalidation([["notifications"]]);
};

// Mirrors diarySync.ts's runDiarySync — see its comments for the reasoning
// behind the inFlight dedupe and the backoff.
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
    runNotificationSync();
  }, retryDelayMs);
  retryDelayMs = Math.min(retryDelayMs * 2, RETRY_MAX_MS);
};

export const stopNotificationSyncRetries = () => {
  clearScheduledRetry();
  retryDelayMs = RETRY_BASE_MS;
};

export const runNotificationSync = (): Promise<void> => {
  clearScheduledRetry();
  if (inFlight) return inFlight;
  beginSyncPass();
  inFlight = runNotificationSyncInternal().finally(() => {
    inFlight = null;
    endSyncPass();
  });
  return inFlight;
};

const runNotificationSyncInternal = async () => {
  notificationRepository.recoverInflightMutations();
  // See waitForNetworkState: an offline cold start must not send anything.
  await waitForNetworkState();
  if (!isConnected()) return;

  for (;;) {
    const mutation = notificationRepository.claimNextMutation();
    if (!mutation) break;

    const payload = mutation.payload as NotificationMutationPayload;

    try {
      const body = payload.op === "markAll" ? { all: true } : { ids: payload.ids };
      await api.post(NOTIFICATIONS_READ_URL, body);
      notificationRepository.completeMutation(mutation.id);
      retryDelayMs = RETRY_BASE_MS;
    } catch (e) {
      const error = e as AppError;
      if (isLoggedOutError(error)) {
        // Forced logout mid-pass (services/api.ts): no retry timer — nothing can
        // sync while signed out. ProfileProvider drops the queue on logout.
        notificationRepository.requeuePendingMutation(mutation.id);
        return;
      }
      if (error.isNetworkError || error.isTimeout) {
        notificationRepository.requeuePendingMutation(mutation.id);
        scheduleRetry();
        invalidateNotificationQueries();
        return;
      }
      // Non-network error (e.g. a stale/removed id): nothing productive to
      // retry — the local overlay already shows it as read, so drop it
      // rather than keeping a mutation queue around with no error UI to
      // surface it against (unlike diary/observation/place).
      notificationRepository.completeMutation(mutation.id);
      retryDelayMs = RETRY_BASE_MS;
    }
  }

  invalidateNotificationQueries();
  retryDelayMs = RETRY_BASE_MS;
};

import * as Sentry from "@sentry/react-native";
import type { QueryClient, QueryKey } from "@tanstack/react-query";

import { AppError } from "../types";
import { isConnected } from "./sync/networkStatus";

// Every fetcher in util/fetches.ts is built to the pattern "try — a live
// request, catch — return the cache", and that catch catches absolutely
// everything: a dropped connection, a 500 and a 404. For the user this is the
// right offline-first design, but for us it also masks server regressions: while
// part of the users still have a cache, a breakage looks "intermittent". Here we
// separate the regular offline case (there is nothing to report to Sentry about
// it) from the cases where the cache replaced a real server response.

export type FallbackReason =
  // There is no network — the cache works exactly as intended.
  | "offline"
  // There is a network, but no HTTP response happened: a timeout, DNS, a server that went down.
  | "unreachable"
  // The server answered with a 5xx.
  | "server"
  // The server answered with a 4xx (except "the entity is gone", see assertNotGone).
  | "client";

export const classifyFallback = (e: unknown): FallbackReason => {
  const status = (e as AppError | undefined)?.status;

  // status is only set when there was an HTTP response: for a no-response
  // normalizeApiError returns TIMEOUT/NETWORK_ERROR without it (see
  // services/errors.ts). In RN a dropped connection almost always arrives as
  // TIMEOUT, so isNetworkError cannot be relied upon.
  if (status === undefined || status === 0) {
    return isConnected() ? "unreachable" : "offline";
  }

  return status >= 500 ? "server" : "client";
};

/**
 * Marks in Sentry that an error was hidden by the cache and returns the data as
 * is. Stays silent only on a regular offline — otherwise every launch without a
 * network would flood Sentry with dozens of events in which the real 5xx drown.
 */
export const serveFromCache = <T>(value: T, e: unknown, source: string): T => {
  const reason = classifyFallback(e);
  if (reason === "offline") return value;

  const status = (e as AppError | undefined)?.status;

  Sentry.captureMessage(
    `Cache fallback masked ${status ?? "no response"} in ${source}`,
    {
      level: "warning",
      // Every one of these comes from this one line, so Sentry's stack-based
      // grouping put all sources and reasons into a single issue
      // (REACT-NATIVE-T). One issue per reader and what it masked instead —
      // same idea as reportToSentry's fingerprint in services/api.ts. And the
      // same exception: "unreachable" is the connection, not the reader, so it
      // groups as one issue for all sources (`source` stays a tag).
      fingerprint:
        reason === "unreachable"
          ? ["cache-fallback", reason]
          : ["cache-fallback", source, reason, String(status ?? 0)],
      tags: {
        degraded_read: "true",
        source,
        fallback_reason: reason,
        http_status: String(status ?? 0),
      },
    },
  );

  return value;
};

/**
 * The common shape of all reading fetchers: a live request, and the cache on an
 * error. Plus the branch "there is no network and the response is already stored
 * locally" — then no request is sent at all.
 *
 * The branch is needed because an offline request does NOT fail immediately: the
 * socket hangs until the `timeout: 10000` from services/api.ts (measured on an
 * Android emulator in airplane mode — the request failed after 10.1 s, after
 * which reading the cache took 11 ms). All that time the screen sits on a
 * spinner, even though there is already something to show.
 *
 * Only when there is data: if the cache is empty the request goes to the network
 * as usual. isConnected() relies on NetInfo, and that one can be wrong (the
 * reachability probe did not pass even though our API is available) — losing 10 s
 * on a timeout is cheaper than showing an error where the data really could have
 * been fetched.
 *
 * @param readCache must return null when there is nothing to show (an empty
 *   array is "nothing", not "an empty server response")
 * @param onRequestError a hook for assertNotGone: runs before the cache is read,
 *   so that a 404/410 flies outwards instead of being replaced by the cache
 */
export const cachedRead = async <T>(
  source: string,
  readCache: () => T | null,
  request: () => Promise<T>,
  onRequestError?: (e: unknown) => void,
): Promise<T> => {
  if (!isConnected()) {
    const offline = readCache();
    // e === undefined: it never got as far as the request, there is no error.
    // classifyFallback without a status and without a network gives "offline",
    // that is, nothing flies to Sentry, just as with a caught offline error.
    if (offline !== null) return serveFromCache(offline, undefined, source);
  }

  try {
    return await request();
  } catch (e) {
    onRequestError?.(e);
    const cached = readCache();
    if (cached !== null) return serveFromCache(cached, e, source);
    throw e;
  }
};

/**
 * cachedRead for a react-query queryFn whose query keeps its data for a long
 * staleTime (the detail hooks: a day). When the answer came from the local
 * copy rather than the server, the query is marked invalidated (without a
 * refetch), so the next mount fetches again instead of treating the copy as
 * fresh for the whole staleTime.
 *
 * Without this a fallback stuck for a day: the local copy carries whatever
 * language it was last saved in, so opening a detail screen offline (or while
 * the server was unreachable) after a language switch put the previous
 * language's species and country names under the new language's key — and
 * they stayed there online too, persisted across restarts, until staleTime ran
 * out. isInvalidated is part of the persisted query state, so the mark
 * survives a restart as well.
 *
 * The mark is set on the next macrotask: the fetch's own success dispatch,
 * which lands after the queryFn's promise resolves, resets isInvalidated.
 */
export const cachedQueryRead = async <T>(
  queryClient: QueryClient,
  queryKey: QueryKey,
  source: string,
  readCache: () => T | null,
  request: () => Promise<T>,
  onRequestError?: (e: unknown) => void,
): Promise<T> => {
  let fromServer = false;
  const result = await cachedRead(
    source,
    readCache,
    async () => {
      const response = await request();
      fromServer = true;
      return response;
    },
    onRequestError,
  );

  if (!fromServer) {
    setTimeout(() => {
      queryClient.invalidateQueries({
        queryKey,
        exact: true,
        refetchType: "none",
      });
    }, 0);
  }

  return result;
};

/**
 * Rethrows a 404/410 instead of returning the cache: the entity is gone from the
 * server, and the cache would keep showing it forever.
 *
 * Call ONLY where a negative temp id of a locally created entity
 * (Place/Observation/Diary) cannot arrive — for those a 404 from the server is
 * regular, and the fallback to the repository is the only way to open the record.
 */
export const assertNotGone = (e: unknown): void => {
  const status = (e as AppError | undefined)?.status;
  if (status === 404 || status === 410) throw e;
};

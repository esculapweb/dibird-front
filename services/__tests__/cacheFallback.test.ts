jest.mock("../sync/networkStatus", () => ({ isConnected: jest.fn() }));

import * as Sentry from "@sentry/react-native";
import { QueryClient } from "@tanstack/react-query";

import { isConnected } from "../sync/networkStatus";
import {
  classifyFallback,
  serveFromCache,
  assertNotGone,
  cachedRead,
  cachedQueryRead,
} from "../cacheFallback";
import { AppError } from "../../types";

const captureMessage = Sentry.captureMessage as jest.Mock;
const connected = isConnected as jest.Mock;

// The errors that reach the fallbacks are AppError from createTranslatedError:
// status is only there when the server actually replied.
const err = (fields: Partial<AppError>): AppError =>
  Object.assign(new Error("boom"), { code: "UNKNOWN" }, fields) as AppError;

beforeEach(() => {
  jest.clearAllMocks();
  connected.mockReturnValue(true);
});

describe("classifyFallback", () => {
  it("treats a missing status as offline when NetInfo says there's no connection", () => {
    connected.mockReturnValue(false);
    expect(classifyFallback(err({ isTimeout: true }))).toBe("offline");
    expect(classifyFallback(err({ isNetworkError: true }))).toBe("offline");
  });

  it("treats a missing status as unreachable while the connection is up", () => {
    // There is a network but no answer: a timeout, DNS, a dead server — that is
    // already a signal.
    expect(classifyFallback(err({ isTimeout: true }))).toBe("unreachable");
    expect(classifyFallback(err({ status: 0 }))).toBe("unreachable");
  });

  it("classifies by status code whenever the server did answer", () => {
    expect(classifyFallback(err({ status: 500 }))).toBe("server");
    expect(classifyFallback(err({ status: 503 }))).toBe("server");
    expect(classifyFallback(err({ status: 404 }))).toBe("client");
    expect(classifyFallback(err({ status: 403 }))).toBe("client");
  });

  it("does not depend on the connection flag once there is a status", () => {
    connected.mockReturnValue(false);
    expect(classifyFallback(err({ status: 500 }))).toBe("server");
  });
});

describe("serveFromCache", () => {
  it("stays silent for a plain offline read", () => {
    connected.mockReturnValue(false);
    expect(serveFromCache(["cached"], err({ isTimeout: true }), "fetchSpecies")).toEqual(["cached"]);
    expect(captureMessage).not.toHaveBeenCalled();
  });

  it("flags a 5xx masked by the cache, and still returns the cached data", () => {
    const value = { results: [1] };
    expect(serveFromCache(value, err({ status: 500 }), "fetchSpecies")).toBe(value);
    expect(captureMessage).toHaveBeenCalledTimes(1);
    const [message, options] = captureMessage.mock.calls[0];
    expect(message).toContain("500");
    expect(message).toContain("fetchSpecies");
    expect(options.level).toBe("warning");
    expect(options.tags).toMatchObject({
      degraded_read: "true",
      source: "fetchSpecies",
      fallback_reason: "server",
      http_status: "500",
    });
  });

  // Regression: all of these come from one captureMessage line, so Sentry's
  // stack-based grouping put every source and reason into one issue
  // (REACT-NATIVE-T).
  it("groups by source, reason and status", () => {
    serveFromCache([1], err({ status: 429 }), "fetchMyActivity");
    serveFromCache([1], err({ status: 429 }), "fetchSpecies");
    serveFromCache([1], err({ status: 500 }), "fetchSpecies");

    const fingerprints = captureMessage.mock.calls.map((c) => c[1].fingerprint);
    expect(fingerprints).toEqual([
      ["cache-fallback", "fetchMyActivity", "client", "429"],
      ["cache-fallback", "fetchSpecies", "client", "429"],
      ["cache-fallback", "fetchSpecies", "server", "500"],
    ]);
  });

  // A bad connection is not a property of the reader: split by source, one
  // flaky network became an issue per fetcher.
  it("groups a no-response fallback by reason only, keeping the source as a tag", () => {
    serveFromCache([1], err({ isTimeout: true }), "fetchUnreadCount");
    serveFromCache([1], err({ isTimeout: true }), "fetchMyActivity");

    const contexts = captureMessage.mock.calls.map((c) => c[1]);
    expect(contexts.map((c) => c.fingerprint)).toEqual([
      ["cache-fallback", "unreachable"],
      ["cache-fallback", "unreachable"],
    ]);
    expect(contexts.map((c) => c.tags.source)).toEqual(["fetchUnreadCount", "fetchMyActivity"]);
  });

  it("flags a 4xx and a no-response-while-online read too", () => {
    serveFromCache(null, err({ status: 403 }), "fetchPage");
    serveFromCache(null, err({ isTimeout: true }), "fetchPage");
    expect(captureMessage).toHaveBeenCalledTimes(2);
    expect(captureMessage.mock.calls[0][1].tags.fallback_reason).toBe("client");
    expect(captureMessage.mock.calls[1][1].tags).toMatchObject({
      fallback_reason: "unreachable",
      http_status: "0",
    });
  });
});

describe("cachedRead", () => {
  it("skips the request entirely when offline and the answer is already local", async () => {
    connected.mockReturnValue(false);
    const request = jest.fn();

    await expect(cachedRead("fetchBirdOfDay", () => "cached", request)).resolves.toBe(
      "cached",
    );
    // This is what the whole branch exists for: an offline request does not fail
    // right away but hangs until the `timeout: 10000` in api.ts.
    expect(request).not.toHaveBeenCalled();
    expect(captureMessage).not.toHaveBeenCalled();
  });

  it("still tries the network when offline with nothing local — NetInfo can be wrong", async () => {
    connected.mockReturnValue(false);
    const request = jest.fn().mockResolvedValue("live");

    await expect(cachedRead("fetchBirdOfDay", () => null, request)).resolves.toBe("live");
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("falls back to the cache when the request fails", async () => {
    const boom = err({ status: 500 });
    const request = jest.fn().mockRejectedValue(boom);

    await expect(cachedRead("fetchBirdOfDay", () => "cached", request)).resolves.toBe(
      "cached",
    );
    // There was a network and the response was replaced by the cache — that is
    // already a reason for Sentry.
    expect(captureMessage).toHaveBeenCalledTimes(1);
  });

  it("rethrows when the request fails and there is nothing cached", async () => {
    const boom = err({ status: 500 });
    await expect(
      cachedRead("fetchBirdOfDay", () => null, jest.fn().mockRejectedValue(boom)),
    ).rejects.toBe(boom);
  });

  it("runs onRequestError before the cache read, so assertNotGone still wins", async () => {
    const gone = err({ status: 404 });
    const readCache = jest.fn(() => "cached");

    await expect(
      cachedRead(
        "fetchTaxonDetail",
        readCache,
        jest.fn().mockRejectedValue(gone),
        assertNotGone,
      ),
    ).rejects.toBe(gone);
    expect(readCache).not.toHaveBeenCalled();
  });
});

describe("assertNotGone", () => {
  it("rethrows 404 and 410 so a deleted entity stops being served from cache", () => {
    const gone = err({ status: 404 });
    expect(() => assertNotGone(gone)).toThrow(gone);
    expect(() => assertNotGone(err({ status: 410 }))).toThrow();
  });

  it("lets every other failure through to the cache fallback", () => {
    expect(() => assertNotGone(err({ status: 500 }))).not.toThrow();
    expect(() => assertNotGone(err({ status: 403 }))).not.toThrow();
    expect(() => assertNotGone(err({ isTimeout: true }))).not.toThrow();
  });
});

describe("cachedQueryRead", () => {
  const key = ["Observation", 1, "en"];
  const DAY = 1000 * 60 * 60 * 24;

  // Runs the read through a real query, the way the detail hooks do, so the
  // check covers the fetch's own success dispatch (which resets isInvalidated)
  // and not just the helper in isolation.
  const run = async (readCache: () => string | null, request: () => Promise<string>) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const data = await client.fetchQuery({
      queryKey: key,
      queryFn: ({ queryKey }) =>
        cachedQueryRead(client, queryKey, "test", readCache, request),
      staleTime: DAY,
    });
    // The mark is set on the next macrotask, after the success dispatch.
    await new Promise((resolve) => setTimeout(resolve, 0));
    return { data, state: client.getQueryState(key)! };
  };

  it("keeps a server answer fresh", async () => {
    const { data, state } = await run(() => "cached", () => Promise.resolve("live"));
    expect(data).toBe("live");
    expect(state.isInvalidated).toBe(false);
  });

  it("marks an offline read of the local copy stale, so the next mount refetches", async () => {
    // The local copy may be in the previous language: holding it as fresh for
    // a day kept the old names on screen even after coming back online.
    connected.mockReturnValue(false);
    const request = jest.fn(() => Promise.resolve("live"));
    const { data, state } = await run(() => "cached", request);
    expect(data).toBe("cached");
    expect(request).not.toHaveBeenCalled();
    expect(state.isInvalidated).toBe(true);
  });

  it("marks a fallback after a failed request stale", async () => {
    const { data, state } = await run(
      () => "cached",
      () => Promise.reject(err({ isTimeout: true })),
    );
    expect(data).toBe("cached");
    expect(state.isInvalidated).toBe(true);
  });

  it("goes to the network when offline with nothing cached, and keeps that answer fresh", async () => {
    connected.mockReturnValue(false);
    const { data, state } = await run(() => null, () => Promise.resolve("live"));
    expect(data).toBe("live");
    expect(state.isInvalidated).toBe(false);
  });
});

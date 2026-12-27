// services/api.ts registers its axios interceptors once at module load, so
// this test mocks `axios` itself (create() returns a fake instance whose
// interceptors.request/response.use just record the handlers it's given)
// rather than mocking services/api.ts's own exports — there's no
// axios-mock-adapter in this project, and the whole point here is to
// exercise the real interceptor logic (401 -> refresh -> retry) directly.
jest.mock("axios", () => {
  const instance: unknown = jest.fn(async () => ({ data: "retried" }));
  (instance as { interceptors: unknown }).interceptors = {
    request: { use: jest.fn() },
    response: { use: jest.fn() },
  };
  return {
    __esModule: true,
    default: {
      create: jest.fn(() => instance),
      post: jest.fn(),
    },
  };
});
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));
// jest.setup.js's global mock only provides wrap/captureException/init —
// api.ts also calls captureMessage/addBreadcrumb (reportToSentry's non-5xx paths).
jest.mock("@sentry/react-native", () => ({
  captureException: jest.fn(),
  captureMessage: jest.fn(),
  addBreadcrumb: jest.fn(),
}));
jest.mock("../sync/networkStatus", () => ({ isConnected: jest.fn(() => true) }));

import axios, { type AxiosError } from "axios";
import * as SecureStore from "expo-secure-store";
import * as Sentry from "@sentry/react-native";
import api, { clearTokens, saveTokens, setOnUnauthorized } from "../api";
import { isConnected } from "../sync/networkStatus";
import i18n from "../i18n";

type RetryableConfig = {
  url?: string;
  headers: Record<string, string>;
  _retry?: boolean;
  _tokenUsed?: string;
};

const requestSuccess = (
  api.interceptors.request.use as unknown as jest.Mock
).mock.calls[0][0] as (config: RetryableConfig) => Promise<RetryableConfig>;
const responseError = (
  api.interceptors.response.use as unknown as jest.Mock
).mock.calls[0][1] as (error: AxiosError) => Promise<unknown>;

const apiInstance = api as unknown as jest.Mock;
const axiosPost = axios.post as jest.Mock;
const getItemAsync = SecureStore.getItemAsync as jest.Mock;

const config = (overrides: Partial<RetryableConfig> = {}): RetryableConfig => ({
  url: "/myapi/foo/",
  headers: {},
  ...overrides,
});

const error401 = (cfg: RetryableConfig): AxiosError =>
  ({
    isAxiosError: true,
    message: "Request failed with status code 401",
    response: { status: 401 },
    config: cfg,
  }) as unknown as AxiosError;

const flush = () => new Promise((resolve) => setImmediate(resolve));

const originalLanguage = i18n.language;

beforeEach(async () => {
  jest.clearAllMocks();
  getItemAsync.mockResolvedValue(null);
  apiInstance.mockResolvedValue({ data: "retried" });
  i18n.language = "en";
  // Reset the module's internal token cache / isLoggingOut flag so tests
  // don't leak state through services/api.ts's module-level closures.
  // clearTokens() no longer resets isLoggingOut itself (see the fix in
  // api.ts) — saveTokens({}) is the one call that touches only that flag,
  // with no access/refresh to also write. Then clear the call history
  // these two just generated (their mockResolvedValue defaults above
  // survive — clearAllMocks resets calls, not implementations).
  await clearTokens();
  await saveTokens({});
  jest.clearAllMocks();
});

afterEach(() => {
  i18n.language = originalLanguage;
  setOnUnauthorized(null);
});

describe("request interceptor", () => {
  it("prefixes the url with the current language when it isn't English", async () => {
    i18n.language = "ru";
    const result = await requestSuccess(config({ url: "/myapi/foo/" }));
    expect(result.url).toBe("/ru/myapi/foo/");
  });

  it("does not prefix the url for English", async () => {
    const result = await requestSuccess(config({ url: "/myapi/foo/" }));
    expect(result.url).toBe("/myapi/foo/");
  });

  it("does not attach Authorization to a public endpoint even with a token available", async () => {
    getItemAsync.mockResolvedValue("secret-token");
    const result = await requestSuccess(config({ url: "/api-auth/login/" }));
    expect(result.headers.Authorization).toBeUndefined();
  });

  it("attaches a Bearer token to a private endpoint", async () => {
    getItemAsync.mockResolvedValue("secret-token");
    const result = await requestSuccess(config({ url: "/myapi/private/" }));
    expect(result.headers.Authorization).toBe("Bearer secret-token");
    expect(result._tokenUsed).toBe("secret-token");
  });
});

describe("response interceptor: no request context", () => {
  it("rejects without attempting a refresh when the error has no config", async () => {
    await expect(
      responseError({ isAxiosError: true, message: "boom" } as unknown as AxiosError),
    ).rejects.toBeInstanceOf(Error);
    expect(axiosPost).not.toHaveBeenCalled();
  });
});

describe("response interceptor: 401 handling", () => {
  // The catalogue is browsable without an account (navigation/catalogScreens),
  // so a 401 can now reach a user who has no tokens at all. Refreshing for
  // them would fail on "No refresh token" — an error with no HTTP response,
  // which is exactly the shape reportToSentry treats as a network problem.
  it("rejects a guest's 401 without attempting a refresh", async () => {
    getItemAsync.mockResolvedValue(null);

    await expect(responseError(error401(config()))).rejects.toBeInstanceOf(
      Error,
    );

    expect(axiosPost).not.toHaveBeenCalled();
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
  });

  it("does not log a guest out on a 401", async () => {
    getItemAsync.mockResolvedValue(null);
    const onUnauthorized = jest.fn();
    setOnUnauthorized(onUnauthorized);

    await expect(responseError(error401(config()))).rejects.toBeInstanceOf(
      Error,
    );
    await flush();

    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it("retries with the latest token instead of refreshing, if another request already refreshed it", async () => {
    getItemAsync.mockResolvedValue("newer-token");
    const cfg = config({ _tokenUsed: "stale-token" });

    await responseError(error401(cfg));

    expect(axiosPost).not.toHaveBeenCalled();
    expect(cfg.headers.Authorization).toBe("Bearer newer-token");
    expect(apiInstance).toHaveBeenCalledWith(cfg);
  });

  it("refreshes the token and retries the original request on success", async () => {
    getItemAsync.mockImplementation(async (key: string) =>
      key === "access" ? "shared-token" : "old-refresh",
    );
    axiosPost.mockResolvedValueOnce({ data: { access: "new-access", refresh: "new-refresh" } });
    const cfg = config({ _tokenUsed: "shared-token" });

    await responseError(error401(cfg));

    expect(axiosPost).toHaveBeenCalledTimes(1);
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith("access", "new-access");
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith("refresh", "new-refresh");
    expect(cfg.headers.Authorization).toBe("Bearer new-access");
    expect(apiInstance).toHaveBeenCalledWith(cfg);
  });

  it("single-flights concurrent 401s onto one refresh call", async () => {
    getItemAsync.mockImplementation(async (key: string) =>
      key === "access" ? "shared-token" : "old-refresh",
    );
    axiosPost.mockResolvedValueOnce({ data: { access: "new-shared", refresh: "new-shared-r" } });
    const cfg1 = config({ url: "/myapi/a/", _tokenUsed: "shared-token" });
    const cfg2 = config({ url: "/myapi/b/", _tokenUsed: "shared-token" });

    await Promise.all([responseError(error401(cfg1)), responseError(error401(cfg2))]);

    expect(axiosPost).toHaveBeenCalledTimes(1);
    expect(cfg1.headers.Authorization).toBe("Bearer new-shared");
    expect(cfg2.headers.Authorization).toBe("Bearer new-shared");
  });

  it("on a refresh network error: rejects without forcing a logout", async () => {
    getItemAsync.mockImplementation(async (key: string) =>
      key === "access" ? "shared-token" : "old-refresh",
    );
    axiosPost.mockRejectedValueOnce({ message: "Network Error" });
    const onUnauthorized = jest.fn(async () => {});
    setOnUnauthorized(onUnauthorized);
    const cfg = config({ _tokenUsed: "shared-token" });

    await expect(responseError(error401(cfg))).rejects.toBeInstanceOf(Error);

    expect(onUnauthorized).not.toHaveBeenCalled();
    expect(SecureStore.deleteItemAsync).not.toHaveBeenCalled();
  });

  it("on a refresh 401/400: clears tokens and fires the forced-logout callback", async () => {
    getItemAsync.mockImplementation(async (key: string) =>
      key === "access" ? "shared-token" : "old-refresh",
    );
    axiosPost.mockRejectedValueOnce({ response: { status: 401 } });
    const onUnauthorized = jest.fn(async () => {});
    setOnUnauthorized(onUnauthorized);
    const cfg = config({ _tokenUsed: "shared-token" });

    // Rejects with LOGGED_OUT once the forced logout has run — it used to
    // never settle, which froze every awaiting caller (the sync queues'
    // inFlight locks included) for the rest of the session.
    await expect(responseError(error401(cfg))).rejects.toMatchObject({ code: "LOGGED_OUT" });

    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith("access");
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith("refresh");
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it("fires the forced-logout callback only once for two concurrent refresh failures", async () => {
    getItemAsync.mockImplementation(async (key: string) =>
      key === "access" ? "shared-token" : "old-refresh",
    );
    axiosPost.mockRejectedValueOnce({ response: { status: 401 } });
    const onUnauthorized = jest.fn(async () => {});
    setOnUnauthorized(onUnauthorized);
    const cfg1 = config({ url: "/myapi/a/", _tokenUsed: "shared-token" });
    const cfg2 = config({ url: "/myapi/b/", _tokenUsed: "shared-token" });

    const results = await Promise.allSettled([
      responseError(error401(cfg1)),
      responseError(error401(cfg2)),
    ]);

    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    results.forEach((r) =>
      expect(r).toMatchObject({ status: "rejected", reason: { code: "LOGGED_OUT" } }),
    );
  });

  it("does not enter the refresh branch for the refresh/logout endpoints themselves", async () => {
    const cfg = config({ url: "/api-auth/token/refresh/" });

    await expect(responseError(error401(cfg))).rejects.toBeInstanceOf(Error);

    expect(axiosPost).not.toHaveBeenCalled();
    expect(apiInstance).not.toHaveBeenCalled();
  });
});

describe("response interceptor: Sentry reporting", () => {
  const noResponseError = (): AxiosError =>
    ({
      isAxiosError: true,
      message: "Network Error",
      config: { url: "/myapi/stat2/", method: "get" },
    }) as unknown as AxiosError;

  const captureMessage = Sentry.captureMessage as jest.Mock;
  const addBreadcrumb = Sentry.addBreadcrumb as jest.Mock;

  it("reports a no-response failure while the connection is up", async () => {
    (isConnected as jest.Mock).mockReturnValue(true);

    await expect(responseError(noResponseError())).rejects.toBeInstanceOf(Error);

    expect(captureMessage).toHaveBeenCalledTimes(1);
    expect(captureMessage.mock.calls[0][0]).toContain("network error");
    expect(addBreadcrumb).not.toHaveBeenCalled();
  });

  it("leaves only a breadcrumb while offline, so one offline session doesn't bury the real 5xx", async () => {
    (isConnected as jest.Mock).mockReturnValue(false);

    await expect(responseError(noResponseError())).rejects.toBeInstanceOf(Error);

    expect(captureMessage).not.toHaveBeenCalled();
    expect(addBreadcrumb).toHaveBeenCalledTimes(1);
    expect(addBreadcrumb.mock.calls[0][0]).toMatchObject({
      category: "api",
      level: "info",
    });
  });

  it("still captures a 5xx as an exception, offline flag or not", async () => {
    (isConnected as jest.Mock).mockReturnValue(false);
    const error = {
      isAxiosError: true,
      message: "Request failed with status code 500",
      response: { status: 500 },
      config: { url: "/myapi/stat2/", method: "get" },
    } as unknown as AxiosError;

    await expect(responseError(error)).rejects.toBeInstanceOf(Error);

    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
    expect(addBreadcrumb).not.toHaveBeenCalled();
  });

  // Regression: every API warning comes from one captureMessage line, so
  // Sentry's stack-based grouping put all endpoints and statuses into one
  // issue (REACT-NATIVE-B). See services/apiRoute.ts.
  describe("grouping", () => {
    const withStatus = (status: number, url: string, method = "get"): AxiosError =>
      ({
        isAxiosError: true,
        message: `Request failed with status code ${status}`,
        response: { status, data: {} },
        config: { url, method },
      }) as unknown as AxiosError;

    it("groups a 4xx warning by method, route and status, with matching tags", async () => {
      await expect(responseError(withStatus(404, "/ru/myapi/observation2/812992/"))).rejects.toBeInstanceOf(Error);

      expect(captureMessage).toHaveBeenCalledWith(
        "API GET /ru/myapi/observation2/812992/ → 404",
        expect.objectContaining({
          fingerprint: ["api", "GET", "/myapi/observation2/:id/", "404"],
          tags: { api_url: "/myapi/observation2/:id/", http_method: "GET", http_status: 404 },
        }),
      );
    });

    it("splits the same route by status, and the same status by route", async () => {
      await expect(responseError(withStatus(429, "/myapi/stat2/"))).rejects.toBeInstanceOf(Error);
      await expect(responseError(withStatus(429, "/myapi/checklist2/"))).rejects.toBeInstanceOf(Error);
      await expect(responseError(withStatus(404, "/myapi/stat2/"))).rejects.toBeInstanceOf(Error);

      const fingerprints = captureMessage.mock.calls.map((c) => c[1].fingerprint);
      expect(new Set(fingerprints.map((f: string[]) => f.join("|"))).size).toBe(3);
    });

    // A bad connection is not a property of an endpoint: split by route, one
    // flaky network became an issue per screen's request.
    it("groups a no-response failure by kind only, keeping the route as a tag", async () => {
      (isConnected as jest.Mock).mockReturnValue(true);
      await expect(responseError(noResponseError())).rejects.toBeInstanceOf(Error);

      const [, context] = captureMessage.mock.calls[0];
      expect(context.fingerprint).toEqual(["api", "network error"]);
      expect(context.tags).toEqual({ api_url: "/myapi/stat2/", http_method: "GET", http_status: 0 });
    });

    it("never puts the push token into the event", async () => {
      await expect(
        responseError(withStatus(404, "/myapi/push-token/ExponentPushToken%5Bsecret%5D/", "delete")),
      ).rejects.toBeInstanceOf(Error);

      const [message, context] = captureMessage.mock.calls[0];
      expect(JSON.stringify([message, context])).not.toContain("secret");
      expect(message).toBe("API DELETE /myapi/push-token/:token/ → 404");
    });

    it("groups a 5xx exception the same way", async () => {
      await expect(responseError(withStatus(502, "/myapi/diary2/7/", "patch"))).rejects.toBeInstanceOf(Error);

      expect(Sentry.captureException).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ fingerprint: ["api", "PATCH", "/myapi/diary2/:id/", "502"] }),
      );
    });
  });
});

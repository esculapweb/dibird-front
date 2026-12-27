import axios, { AxiosError } from "axios";
import * as SecureStore from "expo-secure-store";
import * as Sentry from "@sentry/react-native";
import i18n from "./i18n";

import { Config } from "../constants/config";
import { notifyTokenUpdate } from "./authService";
import { AppError } from "../types";
import { loggedOutError, normalizeApiError, toUIError } from "./errors";
import { isConnected } from "./sync/networkStatus";
import { apiRoute, redactApiUrl } from "./apiRoute";

let onUnauthorizedCallback: (() => void) | null = null;

export const setOnUnauthorized = (fn: (() => void) | null) => {
  onUnauthorizedCallback = fn;
};

let isRefreshing = false;
let refreshPromise: Promise<string> | null = null;
let isLoggingOut = false;
let cachedAccessToken: string | null = null;

// For the requests logout makes before it clears the session. They are best
// effort (logout goes on whatever they return), so the default 10 s per request
// only keeps the user staring at a spinner — offline that added up to 20 s.
export const LOGOUT_REQUEST_TIMEOUT_MS = 3000;

const api = axios.create({
  baseURL: Config.baseUrl,
  timeout: 10000,
  headers: {
    "Content-Type": "application/json",
    "X-APP-KEY": Config.appSecretKey,
  },
});

export const getAccessToken = async (): Promise<string | null> => {
  if (cachedAccessToken) return cachedAccessToken;
  const token = await SecureStore.getItemAsync("access");
  if (token) cachedAccessToken = token;
  return token;
};

let cachedRefreshToken: string | null = null;

export const getRefreshToken = async (): Promise<string | null> => {
  if (cachedRefreshToken) return cachedRefreshToken;
  const token = await SecureStore.getItemAsync("refresh");
  if (token) cachedRefreshToken = token;
  return token;
};

export const saveTokens = async ({
  access,
  refresh,
}: {
  access?: string;
  refresh?: string;
}): Promise<void> => {
  isLoggingOut = false;
  if (access) {
    cachedAccessToken = access;
    await SecureStore.setItemAsync("access", access);
    notifyTokenUpdate(access);
  }
  if (refresh) {
    cachedRefreshToken = refresh;
    await SecureStore.setItemAsync("refresh", refresh);
  }
};

export const clearTokens = async (): Promise<void> => {
  // isLoggingOut is deliberately NOT reset here — this function is called
  // *from inside* the forced-logout flow below, which relies on the flag
  // staying true until that flow finishes to guard against a second
  // concurrent 401 double-firing onUnauthorizedCallback. saveTokens() is
  // the correct place to clear it, on the next successful login.
  cachedAccessToken = null;
  cachedRefreshToken = null;
  await SecureStore.deleteItemAsync("access");
  await SecureStore.deleteItemAsync("refresh");
};

const refreshAccessToken = async (): Promise<string> => {
  const refresh = await getRefreshToken();
  if (!refresh) throw new Error("No refresh token");

  const { data } = await axios.post(
    `${Config.baseUrl}/api-auth/token/refresh/`,
    { refresh },
  );

  await saveTokens(data);
  return data.access as string;
};

export const createTranslatedError = (error: AxiosError): AppError => {
  const normalized = normalizeApiError(error);
  const { title, message } = toUIError(normalized);

  return Object.assign(new Error(message) as AppError, {
    title,
    message,
    code: normalized.code,
    status: normalized.status,
    originalError: error,
    response: error.response,
    isTimeout: normalized.isTimeout,
    isNetworkError: normalized.isNetworkError,
    isServerError: normalized.isServerError,
  });
};

const reportToSentry = (error: AxiosError): void => {
  const status = error.response?.status ?? 0;
  // Ids stay (they help to find the record), credentials don't — see
  // redactApiUrl. Everything below that reaches Sentry uses this `url`.
  const url = redactApiUrl(error.config?.url ?? "unknown");
  const method = (error.config?.method ?? "GET").toUpperCase();
  const route = apiRoute(error.config?.url);

  // One Sentry issue per endpoint and outcome, not per call site — see
  // services/apiRoute.ts. The same values go into tags so an issue list can be
  // filtered by endpoint/status (they used to be set for 5xx only).
  // A failure with no response is the opposite, though: a timeout or a lost
  // connection says nothing about the endpoint — it is whatever the app was
  // fetching when the network went bad, and a split by route turned one bad
  // connection into an issue per endpoint (~20 for a month of such warnings).
  // Those group by outcome alone; the route is still in the tags.
  const grouping = (outcome: string, byRoute = true) => ({
    fingerprint: byRoute ? ["api", method, route, outcome] : ["api", outcome],
    tags: { api_url: route, http_method: method, http_status: status },
  });

  if (status >= 500) {
    Sentry.captureException(error, grouping(String(status)));
    return;
  }

  if (status === 0) {
    // Without a network every request would spawn a separate event — dozens of
    // warnings over a single offline launch, in which the real 5xx get lost.
    // Only a breadcrumb is left. If there is a network but no response (a
    // timeout, DNS, a server that went down) — that is a real signal and it
    // stays. A caveat: until the first NetInfo event isConnected() returns true
    // (see services/sync/networkStatus.ts), so the very first request of a cold
    // start while offline still produces a warning.
    if (!isConnected()) {
      Sentry.addBreadcrumb({
        category: "api",
        level: "info",
        message: `API ${method} ${url} → offline`,
        data: { url, method, errorCode: error.code },
      });
      return;
    }

    const isTimeout = error.code === "ECONNABORTED";
    const outcome = isTimeout ? "timeout" : "network error";
    Sentry.captureMessage(`API ${method} ${url} → ${outcome}`, {
      level: "warning",
      ...grouping(outcome, false),
      extra: { url, method, errorCode: error.code },
    });
    return;
  }

  const warnStatuses: Record<number, string> = {
    403: "Forbidden — possibly a permissions problem",
    404: "Not Found — possibly an outdated endpoint",
    429: "Rate limit exceeded",
  };

  if (status in warnStatuses) {
    Sentry.captureMessage(`API ${method} ${url} → ${status}`, {
      level: "warning",
      ...grouping(String(status)),
      extra: {
        status,
        url,
        method,
        hint: warnStatuses[status],
        responseData: error.response?.data,
      },
    });
  }
};

type RetryableConfig = NonNullable<AxiosError["config"]> & {
  _retry?: boolean;
  _tokenUsed?: string;
};

api.interceptors.request.use(
  async (config) => {
    if (!config.url) return config;

    const lang = i18n.language || "en";
    const token = await getAccessToken();

    if (lang !== "en" && !config.url.startsWith(`/${lang}/`)) {
      config.url = `/${lang}${config.url}`;
    }

    const isPublicEndpoint = Config.publicEndpoints.some((endpoint) =>
      config.url?.includes(endpoint),
    );

    if (!isPublicEndpoint && token) {
      config.headers.Authorization = `Bearer ${token}`;
      (config as RetryableConfig)._tokenUsed = token;
    }

    return config;
  },
  (error) => Promise.reject(error),
);

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as RetryableConfig | undefined;

    if (!originalRequest) {
      reportToSentry(error);
      return Promise.reject(createTranslatedError(error));
    }

    const is401 =
      error.response?.status === 401 &&
      !originalRequest._retry &&
      !originalRequest.url?.endsWith("/api-auth/token/refresh/") &&
      !originalRequest.url?.endsWith("/api-auth/logout/");

    if (is401) {
      if (isLoggingOut) {
        return Promise.reject(loggedOutError());
      }
      originalRequest._retry = true;

      // A guest: there is no account, nothing to refresh. Without this branch
      // every 401 of a signed-out user (a personal endpoint touched by mistake
      // from the catalogue, for example) went into refreshAccessToken, which
      // failed on "No refresh token" with no HTTP response, and we sent an event
      // to Sentry that means nothing. There is nothing to sign out here either —
      // logout is not called.
      if (!(await getRefreshToken())) {
        return Promise.reject(createTranslatedError(error));
      }

      // If the token has already been refreshed without us (another request
      // managed to refresh it) — simply retry with the current token, WITHOUT
      // touching refresh.
      const latestAccess = await getAccessToken();
      if (latestAccess && latestAccess !== originalRequest._tokenUsed) {
        originalRequest.headers!.Authorization = `Bearer ${latestAccess}`;
        return api(originalRequest);
      }

      try {
        if (!isRefreshing) {
          isRefreshing = true;
          refreshPromise = refreshAccessToken().finally(() => {
            isRefreshing = false;
            refreshPromise = null;
          });
        }

        const newAccess = await refreshPromise!;

        originalRequest.headers!.Authorization = `Bearer ${newAccess}`;
        return api(originalRequest);
      } catch (e) {
        const refreshError = e as AxiosError;
        const status = refreshError?.response?.status;

        if (status === 401 || status === 400) {
          if (!isLoggingOut) {
            isLoggingOut = true;
            await clearTokens();
            try {
              await onUnauthorizedCallback?.();
            } catch (e) {
              Sentry.captureException(e, {
                tags: { context: "onUnauthorizedCallback" },
              });
            }
          }
          // Rejects rather than hanging forever, as it once did: a promise
          // that never settles kept every awaiting caller stuck for the rest
          // of the session — the sync passes' inFlight lock included, which
          // froze their whole queue. Callers recognize it via
          // isLoggedOutError (no toast, mutation left pending).
          return Promise.reject(loggedOutError());
        }
        reportToSentry(refreshError);
        return Promise.reject(createTranslatedError(refreshError));
      }
    }

    reportToSentry(error);

    return Promise.reject(createTranslatedError(error));
  },
);

export default api;

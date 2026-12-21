import { Observe } from "expo-observe";

/**
 * Route params never exported to EAS Observe. The React Navigation integration
 * attaches every param of the focused route to its navigation metrics, and the
 * auth stack carries secrets in them: the password-reset `uid`/`token` and the
 * e-mail confirmation `key` arrive straight from a deep link, and the login
 * screens get the user's address as `email`/`prefillEmail`. A filtered param
 * also hides the resolved URL of that metric (`urlHidden`), so the link itself
 * does not leak through the path either.
 */
const FILTERED_ROUTE_PARAMS = ["uid", "token", "key", "email", "prefillEmail"];

/**
 * Must run at module scope, before the first screen mounts: the integration
 * cannot be toggled once `ObserveNavigationProvider` is rendered (it asserts on
 * that), and `Observe.configure` replaces the whole config on every call — keep
 * this the only one.
 *
 * Debug builds are not dispatched (`dispatchInDebug` defaults to false), so dev
 * sessions do not end up in the dashboard; `environment` only splits the
 * release builds pointed at staging from the production ones.
 *
 * Privacy: the store declarations and app.config.js' privacy manifest describe
 * Observe data as NOT linked to the user (OBSERVE_PLAN.md §5). Never pass a
 * user id, e-mail or other account detail to Observe (setGlobalAttributes,
 * logEvent attributes, markInteractive params) — doing so turns every Observe
 * data type into "linked" in both App Privacy and Data safety.
 */
export function initObserve() {
  Observe.configure({
    environment: process.env.EXPO_PUBLIC_ENV ?? "production",
    integrations: {
      "react-navigation": { filteredParams: FILTERED_ROUTE_PARAMS },
    },
  });
}

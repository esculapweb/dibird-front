import { AppMetrics, Observe } from "expo-observe";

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
 * Keeps the JS side of Observe's main session alive for the whole app run.
 * The navigation integration calls `AppMetrics.getMainSession()` on every
 * screen change, and expo-modules-core holds the returned object only weakly.
 * Once the GC has collected it, there is a short window in which the next call
 * dereferences null and aborts the process on Android (Notion #514, Sentry
 * REACT-NATIVE-19, expo/expo#51305). While this reference exists there is
 * nothing to collect.
 *
 * Exported on purpose, although only the test reads it: a write-only local
 * could be optimized away, a property of the module's exports cannot.
 * `patches/expo-modules-core+*.patch` is the native half of this fix. Drop both
 * once the SDK includes expo/expo#55262.
 */
export let pinnedMainSession: ReturnType<
  typeof AppMetrics.getMainSession
> | null = null;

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
  pinnedMainSession = AppMetrics.getMainSession();
  Observe.configure({
    environment: process.env.EXPO_PUBLIC_ENV ?? "production",
    integrations: {
      "react-navigation": { filteredParams: FILTERED_ROUTE_PARAMS },
    },
  });
}

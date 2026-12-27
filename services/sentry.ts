import * as Sentry from "@sentry/react-native";

import { redactApiUrl } from "./apiRoute";

export const navigationIntegration = Sentry.reactNavigationIntegration({
  enableTimeToInitialDisplay: true,
});

// Sentry records an xhr/http breadcrumb with the full URL of every request,
// and any later event carries them — including unregisterPushToken's
// `DELETE /myapi/push-token/<token>/`. Exported for the test.
export const scrubBreadcrumb = (breadcrumb: Sentry.Breadcrumb): Sentry.Breadcrumb => {
  const url = breadcrumb.data?.url;
  if (typeof url !== "string") return breadcrumb;
  const redacted = redactApiUrl(url);
  if (redacted === url) return breadcrumb;
  return { ...breadcrumb, data: { ...breadcrumb.data, url: redacted } };
};

export function initSentry() {
  Sentry.init({
    dsn: process.env.EXPO_PUBLIC_SENTRY_DSN,
    environment: process.env.EXPO_PUBLIC_ENV,
    enabled: !__DEV__,
    sendDefaultPii: true,
    enableLogs: true,
    integrations: [navigationIntegration],
    beforeBreadcrumb: scrubBreadcrumb,
  });
}
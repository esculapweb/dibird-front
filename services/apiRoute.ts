// The route an API request belongs to, with everything request-specific taken
// out: "/ru/myapi/observation2/812992/?sync=1" → "/myapi/observation2/:id/".
//
// Used as Sentry's grouping key for API errors (reportToSentry in
// services/api.ts). Without one, Sentry groups by stack trace, and every API
// warning comes from the same captureMessage line — so 404s, 429s and timeouts
// of every endpoint landed in a single issue (REACT-NATIVE-B: 583 events of
// unrelated failures), where a new broken endpoint is invisible. Keeping ids
// in the key would go the other way: one issue per deleted observation.

// Path segments that are a slug rather than an id: the segment right after
// one of these prefixes. Keep in sync with the templated api.* calls
// (`/api/taxon/${segment}/` and so on).
const SLUG_PREFIXES: Record<string, string> = {
  "/api/taxon/": ":segment",
  "/api/territory/": ":segment",
  "/api/page2/": ":slug",
  "/myapi/push-token/": ":token",
};

// The request interceptor prefixes every non-English request with its
// language ("/ru/myapi/…"); the route is the same in every language.
const LANGUAGE_PREFIX = /^\/[a-z]{2}(?:-[a-z]+)?(?=\/(?:api|myapi)\/)/i;

const ID_SEGMENT = /^(?:\d+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

export const apiRoute = (url: string | undefined): string => {
  if (!url) return "unknown";
  let path = url.split(/[?#]/)[0].replace(LANGUAGE_PREFIX, "");

  for (const [prefix, placeholder] of Object.entries(SLUG_PREFIXES)) {
    if (path.startsWith(prefix)) {
      const rest = path.slice(prefix.length);
      const slash = rest.indexOf("/");
      path = prefix + placeholder + (slash === -1 ? "" : rest.slice(slash));
      break;
    }
  }

  return path
    .split("/")
    .map((segment) => (ID_SEGMENT.test(segment) ? ":id" : segment))
    .join("/");
};

// Path segments that are a credential, not just request-specific: the push
// token in `DELETE /myapi/push-token/<token>/` (unregisterPushToken) must not
// reach Sentry in any form — not in our own API warnings, not in the xhr/http
// breadcrumbs Sentry records for every request (services/sentry.ts scrubs
// those with this). Works on full URLs as well as on paths.
const SECRET_SEGMENT = /(\/myapi\/push-token\/)[^/?#]+/g;

export const redactApiUrl = (url: string): string =>
  url.replace(SECRET_SEGMENT, "$1:token");

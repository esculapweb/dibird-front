import { apiRoute, redactApiUrl } from "../apiRoute";

describe("apiRoute", () => {
  it.each([
    // ids → :id, so one deleted observation doesn't make an issue of its own
    ["/myapi/observation2/812992/", "/myapi/observation2/:id/"],
    ["/myapi/place2/17/map_preview/", "/myapi/place2/:id/map_preview/"],
    ["/myapi/social-accounts/3/disconnect/", "/myapi/social-accounts/:id/disconnect/"],
    // the request interceptor's language prefix is not part of the route
    ["/ru/myapi/stat2/", "/myapi/stat2/"],
    ["/ru/myapi/diary2/14310/", "/myapi/diary2/:id/"],
    // query string and fragment are request-specific too
    ["/myapi/notifications/?sync=1", "/myapi/notifications/"],
    // slug routes
    ["/api/taxon/parus-major/", "/api/taxon/:segment/"],
    ["/ru/api/territory/russia/", "/api/territory/:segment/"],
    ["/api/page2/privacy/", "/api/page2/:slug/"],
    ["/myapi/push-token/ExponentPushToken%5Babc%5D/", "/myapi/push-token/:token/"],
    // a uuid is an id as well
    ["/myapi/export/0f8fad5b-d9cb-469f-a165-70867728950e/", "/myapi/export/:id/"],
    // nothing to strip
    ["/myapi/checklist2/", "/myapi/checklist2/"],
  ])("%s → %s", (url, route) => {
    expect(apiRoute(url)).toBe(route);
  });

  it("keeps a non-language first segment that merely looks short", () => {
    // Only a prefix in front of /api/ or /myapi/ is a language.
    expect(apiRoute("/ab/other/")).toBe("/ab/other/");
  });

  it("names a missing url", () => {
    expect(apiRoute(undefined)).toBe("unknown");
  });
});

describe("redactApiUrl", () => {
  it("replaces the push token, in a path and in a full URL", () => {
    expect(redactApiUrl("/myapi/push-token/ExponentPushToken%5Babc%5D/")).toBe("/myapi/push-token/:token/");
    expect(redactApiUrl("https://dibird.com/ru/myapi/push-token/abc123/?x=1")).toBe(
      "https://dibird.com/ru/myapi/push-token/:token/?x=1",
    );
  });

  it("keeps ids and everything else as they are", () => {
    expect(redactApiUrl("/ru/myapi/observation2/812992/")).toBe("/ru/myapi/observation2/812992/");
    // Registering posts the token in the body, not the path: nothing to redact.
    expect(redactApiUrl("/myapi/push-token/")).toBe("/myapi/push-token/");
  });
});

// jest.setup.js's global Sentry mock has no reactNavigationIntegration, which
// services/sentry.ts calls at module load.
jest.mock("@sentry/react-native", () => ({
  reactNavigationIntegration: jest.fn(() => ({})),
  init: jest.fn(),
}));

import * as Sentry from "@sentry/react-native";
import { initSentry, scrubBreadcrumb } from "../sentry";

describe("scrubBreadcrumb", () => {
  // Sentry records the full URL of every request, and later events carry the
  // breadcrumbs — unregisterPushToken's DELETE included.
  it("redacts the push token from a request breadcrumb's url", () => {
    const crumb = {
      category: "xhr",
      data: { method: "DELETE", status_code: 204, url: "https://dibird.com/myapi/push-token/secret123/" },
    };

    expect(scrubBreadcrumb(crumb)).toEqual({
      category: "xhr",
      data: { method: "DELETE", status_code: 204, url: "https://dibird.com/myapi/push-token/:token/" },
    });
  });

  it("returns any other breadcrumb untouched", () => {
    const request = { category: "xhr", data: { url: "https://dibird.com/myapi/stat2/" } };
    const navigation = { category: "navigation", message: "Navigation to Checklist" };

    expect(scrubBreadcrumb(request)).toBe(request);
    expect(scrubBreadcrumb(navigation)).toBe(navigation);
  });

  it("is wired into Sentry.init", () => {
    initSentry();
    expect(Sentry.init).toHaveBeenCalledWith(expect.objectContaining({ beforeBreadcrumb: scrubBreadcrumb }));
  });
});

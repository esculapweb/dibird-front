import { AppMetrics, Observe } from "expo-observe";

import * as observe from "../observe";

describe("initObserve", () => {
  // Without a live reference the session's JS object is garbage-collected, and
  // the next screen change can abort the app on Android (Notion #514).
  it("keeps a reference to the main session", () => {
    const session = { id: "session-1" };
    (AppMetrics.getMainSession as jest.Mock).mockReturnValueOnce(session);

    observe.initObserve();

    expect(observe.pinnedMainSession).toBe(session);
  });

  it("keeps auth secrets out of the navigation metrics", () => {
    observe.initObserve();

    expect(Observe.configure).toHaveBeenLastCalledWith(
      expect.objectContaining({
        integrations: {
          "react-navigation": {
            filteredParams: expect.arrayContaining(["uid", "token", "key"]),
          },
        },
      }),
    );
  });
});

import { Observe } from "expo-observe";

import * as observe from "../observe";

describe("initObserve", () => {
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

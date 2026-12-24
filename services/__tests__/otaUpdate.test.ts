jest.mock("expo-updates", () => ({
  isEnabled: true,
  checkForUpdateAsync: jest.fn(),
  fetchUpdateAsync: jest.fn(),
}));
jest.mock("../sync/networkStatus", () => ({
  isConnected: jest.fn(() => true),
  waitForNetworkState: jest.fn(async () => {}),
}));

import * as Sentry from "@sentry/react-native";
import * as Updates from "expo-updates";

import { checkForOtaUpdate } from "../otaUpdate";
import { isConnected, waitForNetworkState } from "../sync/networkStatus";

const check = Updates.checkForUpdateAsync as jest.Mock;
const fetchUpdate = Updates.fetchUpdateAsync as jest.Mock;
const connected = isConnected as jest.Mock;

// The check is skipped in __DEV__, which jest-expo sets to true.
const globalWithDev = global as unknown as { __DEV__: boolean };
const realDev = globalWithDev.__DEV__;

beforeEach(() => {
  jest.clearAllMocks();
  globalWithDev.__DEV__ = false;
  connected.mockReturnValue(true);
});

afterAll(() => {
  globalWithDev.__DEV__ = realDev;
});

describe("checkForOtaUpdate", () => {
  it("downloads an available update", async () => {
    check.mockResolvedValueOnce({ isAvailable: true });

    await checkForOtaUpdate();

    expect(fetchUpdate).toHaveBeenCalledTimes(1);
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  // Regression (REACT-NATIVE-N): offline, the rejection says "Failed to check
  // for update", with no "network" in it, and went to Sentry on every offline
  // cold start.
  it("stays silent when the check fails offline", async () => {
    connected.mockReturnValue(false);
    check.mockRejectedValueOnce(
      new Error(
        "Call to function 'ExpoUpdates.checkForUpdateAsync' has been rejected.\n→ Caused by: Failed to check for update",
      ),
    );

    await checkForOtaUpdate();

    expect(waitForNetworkState).toHaveBeenCalled();
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it("stays silent when the download fails offline", async () => {
    connected.mockReturnValue(false);
    check.mockResolvedValueOnce({ isAvailable: true });
    fetchUpdate.mockRejectedValueOnce(new Error("Failed to download new update"));

    await checkForOtaUpdate();

    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it("reports a failure while online", async () => {
    const error = new Error("Failed to check for update");
    check.mockRejectedValueOnce(error);

    await checkForOtaUpdate();

    expect(Sentry.captureException).toHaveBeenCalledWith(error, {
      tags: { context: "expo-updates" },
      level: "warning",
    });
  });

  it("keeps ignoring a network error message while online", async () => {
    check.mockRejectedValueOnce(new Error("Network request failed"));

    await checkForOtaUpdate();

    expect(Sentry.captureException).not.toHaveBeenCalled();
  });
});

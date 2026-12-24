import * as Sentry from "@sentry/react-native";
import * as Updates from "expo-updates";

import { isConnected, waitForNetworkState } from "./sync/networkStatus";

// Checks for an OTA update at cold start and downloads it for the next launch.
// Out of App.tsx's module-level init so the error filter below can be tested.
export const checkForOtaUpdate = async (): Promise<void> => {
  if (__DEV__ || !Updates.isEnabled) return;

  try {
    const update = await Updates.checkForUpdateAsync();
    if (update.isAvailable) {
      await Updates.fetchUpdateAsync();
    }
  } catch (e) {
    // Offline, expo-updates rejects with "Failed to check for update" / "Failed
    // to download new update" — no "network" in the message, so the text check
    // alone let every offline cold start through (REACT-NATIVE-N, events with
    // `online: false`). The connection is read for real first: until NetInfo's
    // first event isConnected() is optimistically true.
    await waitForNetworkState();
    if (!isConnected()) return;
    if (e instanceof Error && e.message.toLowerCase().includes("network")) {
      return;
    }
    Sentry.captureException(e, {
      tags: { context: "expo-updates" },
      level: "warning",
    });
  }
};

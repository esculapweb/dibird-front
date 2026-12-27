jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);
jest.mock("expo-store-review", () => ({
  isAvailableAsync: jest.fn(async () => true),
  requestReview: jest.fn(async () => {}),
}));
jest.mock("../i18n", () => ({ __esModule: true, default: { t: (key: string) => key } }));
jest.mock("../analytics", () => ({ track: jest.fn() }));
jest.mock("../bottomSheet", () => ({ BottomSheet: { show: jest.fn() } }));
jest.mock("../../util/openSupportEmail", () => ({ openSupportEmail: jest.fn() }));

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as StoreReview from "expo-store-review";

import {
  onObservationsCreated,
  resetReviewPromptState,
  REVIEW_INTERVAL_MS,
} from "../reviewPrompt";
import { BottomSheet, type ConfirmSheetPayload } from "../bottomSheet";
import { track } from "../analytics";
import { navigationRef } from "../navigationRef";
import { resetErrorShownThisSession, showError } from "../errors";
import { openSupportEmail } from "../../util/openSupportEmail";
import { E2E_ANDROID_PROFILE_ID, E2E_IOS_PROFILE_ID } from "../../util/e2eAccounts";

const mockShow = BottomSheet.show as jest.Mock;

// The editor is the current screen when the observation is created, and the
// prompt must wait until it has left the stack.
type MockRoute = { key: string; name: string };
let routes: MockRoute[] = [];
const listeners: (() => void)[] = [];

const navigate = (next: MockRoute[]) => {
  routes = next;
  listeners.slice().forEach((l) => l());
};

const EDITOR = { key: "editor-1", name: "ObservationEditor" };
const DIARY = { key: "diary-1", name: "DiaryDetail" };
// Any profile that is not one of the e2e accounts.
const USER = 42;

beforeEach(async () => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  await AsyncStorage.clear();
  resetReviewPromptState();
  resetErrorShownThisSession();
  (StoreReview.isAvailableAsync as jest.Mock).mockResolvedValue(true);
  routes = [DIARY, EDITOR];
  listeners.length = 0;
  (navigationRef as { current: unknown }).current = {
    isReady: () => true,
    getCurrentRoute: () => routes[routes.length - 1],
    getRootState: () => ({ routes }),
    addListener: (_: string, l: () => void) => {
      listeners.push(l);
      return () => listeners.splice(listeners.indexOf(l), 1);
    },
  };
  // A regular: enough cold starts behind them.
  await AsyncStorage.setItem("launch_count", "3");
});

afterEach(() => {
  jest.useRealTimers();
});

/** Create `count` observations from the editor, then close it. */
const createAndLeave = async (count = 1, userId: number | null = USER) => {
  routes = [DIARY, EDITOR];
  await onObservationsCreated(count, userId);
  navigate([DIARY]);
  await jest.advanceTimersByTimeAsync(1000);
};

const lastSheet = (): ConfirmSheetPayload =>
  mockShow.mock.calls[mockShow.mock.calls.length - 1][0];

describe("onObservationsCreated", () => {
  it("asks after the third observation, not before", async () => {
    await createAndLeave();
    await createAndLeave();
    expect(mockShow).not.toHaveBeenCalled();

    await createAndLeave();
    expect(mockShow).toHaveBeenCalledTimes(1);
    expect(lastSheet().title).toBe("review_prompt_title");
    expect(track).toHaveBeenCalledWith("review_prompt_shown");
  });

  // A checklist of three species is three observations at once.
  it("counts a batch by its size", async () => {
    await createAndLeave(3);
    expect(mockShow).toHaveBeenCalledTimes(1);
  });

  // The global sheet closes when its owner screen leaves the stack: shown on
  // the editor, it would vanish with the editor's goBack.
  it("waits for the editor to leave the stack before showing", async () => {
    await AsyncStorage.setItem("observations_created_count", "2");
    await onObservationsCreated(1, USER);
    await jest.advanceTimersByTimeAsync(5000);
    expect(mockShow).not.toHaveBeenCalled();

    navigate([DIARY]);
    await jest.advanceTimersByTimeAsync(1000);
    expect(mockShow).toHaveBeenCalledTimes(1);
  });

  it("gives the moment up if the editor never leaves", async () => {
    await AsyncStorage.setItem("observations_created_count", "2");
    await onObservationsCreated(1, USER);
    await jest.advanceTimersByTimeAsync(31_000);
    navigate([DIARY]);
    await jest.advanceTimersByTimeAsync(1000);
    expect(mockShow).not.toHaveBeenCalled();
    expect(listeners).toHaveLength(0);
  });

  // The pre-prompt would land in the middle of whichever Maestro flow creates
  // the third observation of a fresh install and cover the screen it checks.
  it("never asks the e2e accounts, and does not count their observations", async () => {
    await createAndLeave(3, E2E_IOS_PROFILE_ID);
    await createAndLeave(3, E2E_ANDROID_PROFILE_ID);
    expect(mockShow).not.toHaveBeenCalled();
    expect(await AsyncStorage.getItem("observations_created_count")).toBeNull();
  });

  it("never asks on the onboarding's observation, but still counts it", async () => {
    await AsyncStorage.setItem("observations_created_count", "2");
    routes = [{ key: "onboarding-1", name: "Onboarding" }];
    await onObservationsCreated(1, USER);
    navigate([DIARY]);
    await jest.advanceTimersByTimeAsync(1000);
    expect(mockShow).not.toHaveBeenCalled();
    expect(await AsyncStorage.getItem("observations_created_count")).toBe("3");

    // The next observation made by hand is the moment.
    await createAndLeave();
    expect(mockShow).toHaveBeenCalledTimes(1);
  });

  it("does not ask before the third cold start", async () => {
    await AsyncStorage.setItem("launch_count", "2");
    await createAndLeave(3);
    expect(mockShow).not.toHaveBeenCalled();
  });

  it("does not ask in a session that showed an error toast", async () => {
    showError(new Error("boom"));
    await createAndLeave(3);
    expect(mockShow).not.toHaveBeenCalled();
  });

  it("does not ask where the store dialog is unavailable", async () => {
    (StoreReview.isAvailableAsync as jest.Mock).mockResolvedValue(false);
    await createAndLeave(3);
    expect(mockShow).not.toHaveBeenCalled();
  });

  it("asks at most once per 120 days, whatever the answer", async () => {
    await createAndLeave(3);
    expect(mockShow).toHaveBeenCalledTimes(1);

    await createAndLeave();
    expect(mockShow).toHaveBeenCalledTimes(1);

    const shownAt = Number(await AsyncStorage.getItem("review_prompt_at"));
    await AsyncStorage.setItem(
      "review_prompt_at",
      String(shownAt - REVIEW_INTERVAL_MS - 1),
    );
    await createAndLeave();
    expect(mockShow).toHaveBeenCalledTimes(2);
  });
});

describe("the pre-prompt", () => {
  beforeEach(async () => {
    await createAndLeave(3);
  });

  it("hands 'Yes' over to the system review dialog", async () => {
    await lastSheet().onConfirm?.(undefined);
    expect(StoreReview.requestReview).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith("review_prompt_answered", { answer: "yes" });
    expect(openSupportEmail).not.toHaveBeenCalled();
  });

  it("sends 'Not really' to the support email, not the store", async () => {
    lastSheet().onCancel?.();
    expect(openSupportEmail).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith("review_prompt_answered", { answer: "no" });
    expect(StoreReview.requestReview).not.toHaveBeenCalled();
  });
});

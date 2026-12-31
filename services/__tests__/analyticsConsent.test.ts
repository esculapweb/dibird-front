jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);
jest.mock("../installReferrer", () => ({ reportInstallReferrer: jest.fn() }));
jest.mock("../errors", () => ({
  logError: jest.fn(),
  reportWarning: jest.fn(),
}));

import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  resetAnalyticsData,
  setAnalyticsCollectionEnabled,
  setUserId,
  setUserProperties,
} from "@react-native-firebase/analytics";
import { Observe } from "expo-observe";

import { setAnalyticsUserId, setUserProps } from "../analytics";
import {
  answerAnalyticsConsent,
  CONSENT_VERSION,
  getAnalyticsConsent,
  initAnalyticsConsent,
} from "../analyticsConsent";
import { reportWarning } from "../errors";
import { reportInstallReferrer } from "../installReferrer";

const KEY = "analytics_consent";
const setCollection = setAnalyticsCollectionEnabled as jest.Mock;
const setObserve = Observe.setConsent as jest.Mock;

const store = (granted: boolean, version = CONSENT_VERSION) =>
  AsyncStorage.setItem(
    KEY,
    JSON.stringify({ granted, version, answeredAt: "2026-12-29T00:00:00.000Z" }),
  );

const dev = global as unknown as { __DEV__: boolean };

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  // Firebase is never switched on in dev, and jest runs as dev.
  dev.__DEV__ = false;
});

afterEach(() => {
  dev.__DEV__ = true;
});

describe("initAnalyticsConsent", () => {
  // Firebase remembers "on" from the releases that had no question.
  it("switches both collectors off when there is no answer yet", async () => {
    await initAnalyticsConsent();

    expect(getAnalyticsConsent()).toBeNull();
    expect(setCollection).toHaveBeenCalledWith({}, false);
    expect(setObserve).toHaveBeenCalledWith("not-granted");
    expect(reportInstallReferrer).not.toHaveBeenCalled();
  });

  it("switches both on after a stored yes", async () => {
    await store(true);
    await initAnalyticsConsent();

    expect(getAnalyticsConsent()).toBe(true);
    expect(setCollection).toHaveBeenCalledWith({}, true);
    expect(setObserve).toHaveBeenCalledWith("granted");
    expect(reportInstallReferrer).toHaveBeenCalledTimes(1);
  });

  it("keeps both off after a stored no, without asking again", async () => {
    await store(false);
    await initAnalyticsConsent();

    expect(getAnalyticsConsent()).toBe(false);
    expect(setCollection).toHaveBeenCalledWith({}, false);
    expect(setObserve).toHaveBeenCalledWith("not-granted");
  });

  it("asks again when the answer was given to another version", async () => {
    await store(true, CONSENT_VERSION - 1);
    await initAnalyticsConsent();

    expect(getAnalyticsConsent()).toBeNull();
    expect(setCollection).toHaveBeenCalledWith({}, false);
  });

  it.each(["not json", "{}", '{"granted":"yes"}'])(
    "treats a broken record as no answer: %s",
    async (raw) => {
      await AsyncStorage.setItem(KEY, raw);
      await initAnalyticsConsent();

      expect(getAnalyticsConsent()).toBeNull();
      expect(setCollection).toHaveBeenCalledWith({}, false);
    },
  );

  it("never enables Firebase in dev", async () => {
    dev.__DEV__ = true;
    await store(true);
    await initAnalyticsConsent();

    expect(setCollection).toHaveBeenCalledWith({}, false);
  });
});

describe("answerAnalyticsConsent", () => {
  it("stores the answer with its date and version", async () => {
    await answerAnalyticsConsent(true);

    expect(JSON.parse((await AsyncStorage.getItem(KEY)) ?? "")).toEqual({
      granted: true,
      version: CONSENT_VERSION,
      answeredAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
    });
  });

  // Who the person is was reported on start, into a collector that was off.
  it("repeats the user id and the properties after a yes", async () => {
    setAnalyticsUserId("42");
    setUserProps({ ui_language: "ru" });
    setUserProps({ guest_or_registered: "registered" });
    (setUserId as jest.Mock).mockClear();
    (setUserProperties as jest.Mock).mockClear();

    await answerAnalyticsConsent(true);

    expect(setUserId).toHaveBeenCalledWith({}, "42");
    expect(setUserProperties).toHaveBeenCalledWith(
      {},
      { ui_language: "ru", guest_or_registered: "registered" },
    );
    expect(setCollection.mock.invocationCallOrder[0]).toBeLessThan(
      (setUserId as jest.Mock).mock.invocationCallOrder[0],
    );
  });

  it("stops both and erases the installation id on a refusal", async () => {
    await answerAnalyticsConsent(true);
    jest.clearAllMocks();

    await answerAnalyticsConsent(false);

    expect(getAnalyticsConsent()).toBe(false);
    expect(setCollection).toHaveBeenCalledWith({}, false);
    expect(setObserve).toHaveBeenCalledWith("not-granted");
    expect(resetAnalyticsData).toHaveBeenCalledTimes(1);
    expect(setUserId).not.toHaveBeenCalled();
  });

  it("still stops Observe and lets the person through when Firebase fails", async () => {
    setCollection.mockRejectedValueOnce(new Error("boom"));

    await answerAnalyticsConsent(false);

    expect(setObserve).toHaveBeenCalledWith("not-granted");
    expect(getAnalyticsConsent()).toBe(false);
    expect(reportWarning).toHaveBeenCalledWith(
      expect.any(Error),
      "analyticsConsent:firebase",
    );
  });

  it("reports an answer that could not be stored", async () => {
    (AsyncStorage.setItem as jest.Mock).mockRejectedValueOnce(new Error("disk"));

    await answerAnalyticsConsent(false);

    expect(getAnalyticsConsent()).toBe(false);
    expect(reportWarning).toHaveBeenCalledWith(
      expect.any(Error),
      "analyticsConsent:save",
    );
  });
});

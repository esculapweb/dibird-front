jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);
jest.mock("react-native-play-install-referrer", () => ({
  PlayInstallReferrer: { getInstallReferrerInfo: jest.fn() },
}));
jest.mock("../analytics", () => ({ track: jest.fn() }));

import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import { PlayInstallReferrer } from "react-native-play-install-referrer";

import { parseReferrer, reportInstallReferrer } from "../installReferrer";
import { track } from "../analytics";

const mockGetInfo = PlayInstallReferrer.getInstallReferrerInfo as jest.Mock;
const originalOS = Platform.OS;

const respondWith = (installReferrer: string | null) =>
  mockGetInfo.mockImplementation((cb) =>
    cb({ installReferrer, installVersion: null, googlePlayInstant: false }, null),
  );

const failWith = (responseCode: number) =>
  mockGetInfo.mockImplementation((cb) =>
    cb(null, { message: "failed", responseCode }),
  );

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  Object.defineProperty(Platform, "OS", { value: "android", configurable: true });
  // The error cases log through logError on purpose; keep the output clean.
  jest.spyOn(console, "warn").mockImplementation(() => {});
});

afterAll(() => {
  Object.defineProperty(Platform, "OS", { value: originalOS, configurable: true });
});

describe("parseReferrer", () => {
  it("decodes the referrer the web promo blocks put into the Play link", () => {
    expect(
      parseReferrer(
        "utm_source=dibird_web&utm_medium=app_banner&utm_content=%2Fspecies%2Fosprey%2F%3Fa%3Db",
      ),
    ).toEqual({
      utm_source: "dibird_web",
      utm_medium: "app_banner",
      utm_content: "/species/osprey/?a=b",
    });
  });

  it("survives empty input, bare keys and a broken escape", () => {
    expect(parseReferrer(null)).toEqual({});
    expect(parseReferrer("a&&b=1&c=%E0%A4%A")).toEqual({
      a: "",
      b: "1",
      c: "%E0%A4%A",
    });
  });
});

describe("reportInstallReferrer", () => {
  it("sends the web page that led to the install, once per installation", async () => {
    respondWith("utm_source=dibird_web&utm_medium=hero_qr&utm_content=%2Fterritory%2Fbelarus%2F");

    await reportInstallReferrer();
    await reportInstallReferrer();

    expect(mockGetInfo).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith("install_referrer", {
      source: "dibird_web",
      medium: "hero_qr",
      content: "/territory/belarus/",
    });
  });

  it("marks a sideload with no referrer as 'none'", async () => {
    respondWith(null);
    await reportInstallReferrer();
    expect(track).toHaveBeenCalledWith("install_referrer", {
      source: "none",
      medium: "none",
      content: "none",
    });
  });

  // Firebase drops the whole event when a parameter is over 100 characters.
  it("cuts a long page path to Firebase's limit", async () => {
    respondWith(`utm_source=dibird_web&utm_content=${"x".repeat(150)}`);
    await reportInstallReferrer();
    const params = (track as jest.Mock).mock.calls[0][1];
    expect(params.content).toHaveLength(100);
  });

  it("retries next launch after a transient error", async () => {
    failWith(1); // SERVICE_UNAVAILABLE
    await reportInstallReferrer();
    respondWith("utm_source=google-play&utm_medium=organic");
    await reportInstallReferrer();

    expect(mockGetInfo).toHaveBeenCalledTimes(2);
    expect(track).toHaveBeenCalledTimes(1);
  });

  it("stops asking after a final error", async () => {
    failWith(2); // FEATURE_NOT_SUPPORTED
    await reportInstallReferrer();
    await reportInstallReferrer();

    expect(mockGetInfo).toHaveBeenCalledTimes(1);
    expect(track).not.toHaveBeenCalled();
  });

  it("does nothing on iOS, where the module is not linked", async () => {
    Object.defineProperty(Platform, "OS", { value: "ios", configurable: true });
    await reportInstallReferrer();
    expect(mockGetInfo).not.toHaveBeenCalled();
  });
});

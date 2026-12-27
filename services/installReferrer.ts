import { Platform } from "react-native";
import {
  PlayInstallReferrer,
  type PlayInstallReferrerError,
  type PlayInstallReferrerInfo,
} from "react-native-play-install-referrer";

import { track } from "./analytics";
import { logError } from "./errors";
import {
  isInstallReferrerReported,
  markInstallReferrerReported,
} from "../util/storageHelper";

// Firebase drops (not truncates) an event whose parameter value is longer.
const PARAM_MAX = 100;

// Response codes after which asking again on the next launch cannot help:
// 2 FEATURE_NOT_SUPPORTED, 3 DEVELOPER_ERROR, 4 PERMISSION_ERROR. The rest
// (-1 SERVICE_DISCONNECTED, 1 SERVICE_UNAVAILABLE — the Play Store updating
// itself, for one) are transient, and the referrer is kept by Play for 90 days.
const FINAL_ERROR_CODES = new Set([2, 3, 4]);

const decode = (value: string): string => {
  try {
    return decodeURIComponent(value.replace(/\+/g, " "));
  } catch {
    return value;
  }
};

/**
 * `utm_source=dibird_web&utm_medium=hero_qr&utm_content=%2Fspecies%2F…` → map.
 * Hand-rolled to stay independent of how much of URLSearchParams the React
 * Native polyfill implements.
 */
export const parseReferrer = (raw: string | null): Record<string, string> => {
  const params: Record<string, string> = {};
  if (!raw) return params;
  for (const pair of raw.split("&")) {
    if (!pair) continue;
    const eq = pair.indexOf("=");
    const key = decode(eq === -1 ? pair : pair.slice(0, eq));
    const value = eq === -1 ? "" : decode(pair.slice(eq + 1));
    if (key) params[key] = value;
  }
  return params;
};

const param = (value: string | undefined, fallback: string): string =>
  (value || fallback).slice(0, PARAM_MAX);

const readReferrer = (): Promise<
  | { info: PlayInstallReferrerInfo; error: null }
  | { info: null; error: PlayInstallReferrerError }
> =>
  new Promise((resolve) => {
    PlayInstallReferrer.getInstallReferrerInfo((info, error) => {
      if (info) resolve({ info, error: null });
      else resolve({ info: null, error: error ?? { message: "no info" } });
    });
  });

/**
 * Reports which web page sent this install to Google Play (GROWTH_PLAN.md
 * 4.2, step 4, #470) — the Android half of web-to-app attribution; iOS has no
 * equivalent channel (see the plan). Analytics only: the referrer does not
 * route the user anywhere.
 *
 * Once per installation; fire-and-forget, never throws.
 */
export const reportInstallReferrer = async (): Promise<void> => {
  // The module is autolinked on Android only. Its JS entry is safe to import
  // on iOS (it stubs the call out), but the call itself must not be made there.
  if (Platform.OS !== "android") return;
  try {
    if (await isInstallReferrerReported()) return;

    const { info, error } = await readReferrer();
    if (error) {
      if (
        error.responseCode != null &&
        FINAL_ERROR_CODES.has(error.responseCode)
      ) {
        await markInstallReferrerReported();
      }
      logError(error, "installReferrer");
      return;
    }

    const params = parseReferrer(info.installReferrer);
    track("install_referrer", {
      source: param(params.utm_source, "none"),
      medium: param(params.utm_medium, "none"),
      content: param(params.utm_content, "none"),
    });
    await markInstallReferrerReported();
  } catch (e) {
    logError(e, "installReferrer");
  }
};

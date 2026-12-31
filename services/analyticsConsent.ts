import { useSyncExternalStore } from "react";
import {
  getAnalytics,
  resetAnalyticsData,
  setAnalyticsCollectionEnabled,
} from "@react-native-firebase/analytics";
import { Observe } from "expo-observe";

import { resendIdentity } from "./analytics";
import { reportWarning } from "./errors";
import { reportInstallReferrer } from "./installReferrer";
import {
  loadConsentRecord,
  saveConsentRecord,
  type ConsentRecord,
} from "../util/storageHelper";

/**
 * Consent to analytics (Notion #536, OBSERVE_PLAN.md). One answer covers both
 * collectors, Firebase Analytics and EAS Observe, and everyone is asked: the
 * law asks for consent before anything is read from or stored on the device,
 * so until there is an answer both stay off. The native defaults are off too
 * (firebase.json, the expo-observe plugin in app.config.js) — JS starts too
 * late to be the only guard.
 *
 * Sentry is not covered by this answer.
 */

/**
 * Raise when the purposes or the recipients change: an answer given to another
 * version of the question does not count, and the person is asked again.
 */
export const CONSENT_VERSION = 1;

/** `null` — not asked yet, or asked about something else. */
export type AnalyticsConsent = boolean | null;

let consent: AnalyticsConsent = null;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const setConsent = (next: AnalyticsConsent) => {
  consent = next;
  listeners.forEach((listener) => listener());
};

export const getAnalyticsConsent = (): AnalyticsConsent => consent;

export const useAnalyticsConsent = (): AnalyticsConsent =>
  useSyncExternalStore(subscribe, getAnalyticsConsent);

// The collectors are independent: one failing must not leave the other in the
// wrong state, nor hold the person on the question.
const attempt = async (tag: string, action: () => Promise<void>) => {
  try {
    await action();
  } catch (e) {
    reportWarning(e, tag);
  }
};

const applyToCollectors = async (granted: boolean): Promise<void> => {
  await Promise.all([
    // Dev sessions stay out of the reports whatever the answer is. Observe has
    // the same rule built in (dispatchInDebug).
    attempt("analyticsConsent:firebase", () =>
      setAnalyticsCollectionEnabled(getAnalytics(), granted && !__DEV__),
    ),
    attempt("analyticsConsent:observe", () =>
      Observe.setConsent(granted ? "granted" : "not-granted"),
    ),
  ]);

  if (!granted) return;
  resendIdentity();
  // Not awaited: it must not hold the splash screen or the question.
  void reportInstallReferrer();
};

/**
 * Reads the stored answer and brings the collectors in line with it. Runs on
 * every start, also without an answer: Firebase remembers the last value it was
 * given, and on an installation that predates the question that value is "on".
 */
export const initAnalyticsConsent = async (): Promise<void> => {
  const record = await loadConsentRecord();
  const stored = record?.version === CONSENT_VERSION ? record.granted : null;

  await applyToCollectors(stored === true);
  setConsent(stored);
};

/** The person's answer: from the question at the first start or a switch. */
export const answerAnalyticsConsent = async (
  granted: boolean,
): Promise<void> => {
  const record: ConsentRecord = {
    granted,
    version: CONSENT_VERSION,
    answeredAt: new Date().toISOString(),
  };
  // Stored first: a process killed halfway must not come back with the old
  // answer still in force.
  await attempt("analyticsConsent:save", () => saveConsentRecord(record));

  await applyToCollectors(granted);
  if (!granted) {
    // Drops the installation id and whatever is queued on the device. Observe
    // does the same by itself on a revoke.
    await attempt("analyticsConsent:reset", () =>
      resetAnalyticsData(getAnalytics()),
    );
  }

  // Last: the navigator mounts on this, and the events of its first screen
  // would be lost in a collector that is not on yet.
  setConsent(granted);
};

import AsyncStorage from "@react-native-async-storage/async-storage";
import { DateFilter } from "../types";

const SORT_KEY = "sorting";
const VIEW_MODE_KEY = "viewMode";
const GLOBAL_KEY = "global";
// Deliberately NOT included in Logout()'s AsyncStorage.multiRemove (util/auth.ts)
// — it needs to survive logout so the next login can compare against it and
// tell "same user re-authenticating" from "different account on this device"
// (see store/profile-context.tsx).
const LAST_USER_KEY = "last_logged_in_user";

const saveItem = async (key: string, screen: string, value: unknown): Promise<void> => {
  try {
    const json = await AsyncStorage.getItem(key);
    const allData: Record<string, unknown> = json ? JSON.parse(json) : {};
    allData[screen] = value;
    await AsyncStorage.setItem(key, JSON.stringify(allData));
  } catch (e) {
    if (__DEV__) console.warn(`Failed to save ${key}`, e);
  }
};

const loadItem = async (key: string, screen: string): Promise<unknown> => {
  try {
    const json = await AsyncStorage.getItem(key);
    const allData: Record<string, unknown> = json ? JSON.parse(json) : {};

    return allData[screen] ?? null;
  } catch (e) {
    if (__DEV__) console.warn(`Failed to load ${key}`, e);
    return null;
  }
};

const clearItem = async (key: string, screen: string): Promise<void> => {
  try {
    const json = await AsyncStorage.getItem(key);
    const allData: Record<string, unknown> = json ? JSON.parse(json) : {};
    delete allData[screen];
    await AsyncStorage.setItem(key, JSON.stringify(allData));
  } catch (e) {
    if (__DEV__) console.warn(`Failed to clear ${key}`, e);
  }
};

export const saveSort = (screen: string, value: string | null): Promise<void> => saveItem(SORT_KEY, screen, value);
export const loadSort = (screen: string): Promise<unknown> => loadItem(SORT_KEY, screen);
export const clearSort = (screen: string): Promise<void> => clearItem(SORT_KEY, screen);

// Which way a screen renders its list (list vs map) — remembered per screen,
// the same way its sort is, so reopening it lands where the user left off.
export const saveViewMode = (screen: string, value: string): Promise<void> => saveItem(VIEW_MODE_KEY, screen, value);
export const loadViewMode = (screen: string): Promise<unknown> => loadItem(VIEW_MODE_KEY, screen);

export const saveGlobalTerritory = (value: number | null): Promise<void> => saveItem(GLOBAL_KEY, "territory", value);
export const loadGlobalTerritory = (): Promise<unknown> => loadItem(GLOBAL_KEY, "territory");

export const saveGlobalDateFilter = (value: DateFilter | null): Promise<void> => saveItem(GLOBAL_KEY, "dateFilter", value);
export const loadGlobalDateFilter = (): Promise<unknown> => loadItem(GLOBAL_KEY, "dateFilter");


export const saveGlobalPlace = (value: number | null): Promise<void> => saveItem(GLOBAL_KEY, "placeFilter", value);
export const loadGlobalPlace = (): Promise<unknown> => loadItem(GLOBAL_KEY, "placeFilter");

export const saveGlobalSpecies = (value: number | null): Promise<void> => saveItem(GLOBAL_KEY, "species", value);
export const loadGlobalSpecies = (): Promise<unknown> => loadItem(GLOBAL_KEY, "species");


export const clearAllGlobalFilters = async (): Promise<void> => {
  await AsyncStorage.multiRemove([GLOBAL_KEY, "filters_inited"]);
};

export const getLastLoggedInUserId = async (): Promise<number | null> => {
  try {
    const raw = await AsyncStorage.getItem(LAST_USER_KEY);
    return raw ? Number(raw) : null;
  } catch (e) {
    if (__DEV__) console.warn(`Failed to load ${LAST_USER_KEY}`, e);
    return null;
  }
};

// The Expo push token this install last registered with the backend. Logout
// unregisters exactly this one instead of asking expo-notifications again:
// getExpoPushTokenAsync waits on APNs/FCM and on Expo's servers with no timeout
// of its own, and awaited at logout it left the confirm button spinning forever
// when either was silent (offline, or an iOS simulator whose APNs never
// answers) — the session was never cleared. Removed by logout itself.
const PUSH_TOKEN_KEY = "expo_push_token";

export const savePushToken = async (token: string): Promise<void> => {
  try {
    await AsyncStorage.setItem(PUSH_TOKEN_KEY, token);
  } catch (e) {
    if (__DEV__) console.warn(`Failed to save ${PUSH_TOKEN_KEY}`, e);
  }
};

export const loadPushToken = async (): Promise<string | null> => {
  try {
    return await AsyncStorage.getItem(PUSH_TOKEN_KEY);
  } catch (e) {
    if (__DEV__) console.warn(`Failed to load ${PUSH_TOKEN_KEY}`, e);
    return null;
  }
};

export const clearPushToken = async (): Promise<void> => {
  try {
    await AsyncStorage.removeItem(PUSH_TOKEN_KEY);
  } catch (e) {
    if (__DEV__) console.warn(`Failed to clear ${PUSH_TOKEN_KEY}`, e);
  }
};

export const setLastLoggedInUserId = async (userId: number): Promise<void> => {
  try {
    await AsyncStorage.setItem(LAST_USER_KEY, String(userId));
  } catch (e) {
    if (__DEV__) console.warn(`Failed to save ${LAST_USER_KEY}`, e);
  }
};

// Activation: the first observation created. The event must go out exactly once,
// otherwise "the share of people who reached their first observation" turns into
// "how many observations were created in total". Like LAST_USER_KEY, the flag
// survives a logout — otherwise the same person signing in again would look like a
// new activation.
const FIRST_OBSERVATION_KEY = "first_observation_tracked";

export const markFirstObservationTracked = async (): Promise<boolean> => {
  try {
    if (await AsyncStorage.getItem(FIRST_OBSERVATION_KEY)) return false;
    await AsyncStorage.setItem(FIRST_OBSERVATION_KEY, "true");
    return true;
  } catch (e) {
    if (__DEV__) console.warn(`Failed to save ${FIRST_OBSERVATION_KEY}`, e);
    return false;
  }
};

// The species dictation intro (Notion #291) is shown once: it tells the
// microphone apart from identifying birds by their song, which comes later.
// A failed read shows it again — harmless, unlike skipping it.
const VOICE_INTRO_KEY = "voice_dictation_intro_seen";

export const hasSeenVoiceIntro = async (): Promise<boolean> => {
  try {
    return !!(await AsyncStorage.getItem(VOICE_INTRO_KEY));
  } catch (e) {
    if (__DEV__) console.warn(`Failed to read ${VOICE_INTRO_KEY}`, e);
    return false;
  }
};

export const markVoiceIntroSeen = async (): Promise<void> => {
  try {
    await AsyncStorage.setItem(VOICE_INTRO_KEY, "true");
  } catch (e) {
    if (__DEV__) console.warn(`Failed to save ${VOICE_INTRO_KEY}`, e);
  }
};

/**
 * The "a signup has just happened" flag, set at the three `sign_up` points
 * (util/auth.ts). The gate is deliberately built on it rather than on "the
 * onboarding has already been seen": by the absence of the latter a veteran who
 * reinstalled the app and signed into an old account is indistinguishable from a
 * newcomer — they would get "pick a country → record your first species" as the
 * root of the stack. Here the absence of the key means "do not show", and all
 * existing installations are immune by construction, without a backfill.
 *
 * Like the two keys above, the flag is not in the allowlist of
 * `AsyncStorage.multiRemove` in `Logout()`: an email signup leads out of the app
 * for confirmation and comes back through the `Login` screen, and the flag has to
 * survive that path.
 */
const ONBOARDING_KEY = "onboarding_pending";

export const isOnboardingPending = async (): Promise<boolean> => {
  try {
    return !!(await AsyncStorage.getItem(ONBOARDING_KEY));
  } catch (e) {
    if (__DEV__) console.warn(`Failed to load ${ONBOARDING_KEY}`, e);
    // The disk cannot be read — better not to show the onboarding than to show it
    // to someone it is not meant for: a repeated flow annoys more than a missed one.
    return false;
  }
};

export const markOnboardingPending = async (): Promise<void> => {
  try {
    await AsyncStorage.setItem(ONBOARDING_KEY, "true");
  } catch (e) {
    if (__DEV__) console.warn(`Failed to save ${ONBOARDING_KEY}`, e);
  }
};

export const clearOnboardingPending = async (): Promise<void> => {
  try {
    await AsyncStorage.removeItem(ONBOARDING_KEY);
  } catch (e) {
    if (__DEV__) console.warn(`Failed to clear ${ONBOARDING_KEY}`, e);
  }
};

/**
 * "Check your profile" after the first sign-in (#149): a new account comes with
 * fields filled for the person — the name from Google/Apple, the country by IP —
 * and with privacy defaults they never chose. Set together with
 * ONBOARDING_KEY and kept out of Logout()'s multiRemove for the same reason:
 * an email signup comes back through the Login screen.
 */
const PROFILE_REVIEW_KEY = "profile_review_pending";

export const isProfileReviewPending = async (): Promise<boolean> => {
  try {
    return !!(await AsyncStorage.getItem(PROFILE_REVIEW_KEY));
  } catch (e) {
    if (__DEV__) console.warn(`Failed to load ${PROFILE_REVIEW_KEY}`, e);
    // Same choice as isOnboardingPending: a missed hint beats a repeated one.
    return false;
  }
};

export const markProfileReviewPending = async (): Promise<void> => {
  try {
    await AsyncStorage.setItem(PROFILE_REVIEW_KEY, "true");
  } catch (e) {
    if (__DEV__) console.warn(`Failed to save ${PROFILE_REVIEW_KEY}`, e);
  }
};

export const clearProfileReviewPending = async (): Promise<void> => {
  try {
    await AsyncStorage.removeItem(PROFILE_REVIEW_KEY);
  } catch (e) {
    if (__DEV__) console.warn(`Failed to clear ${PROFILE_REVIEW_KEY}`, e);
  }
};

/**
 * Which release the app has already reported to the backend, per slot — so the
 * same "what's new" is not announced on every launch.
 *
 * Like LAST_USER_KEY above, deliberately outside Logout()'s multiRemove
 * (util/auth.ts): which build a phone runs has nothing to do with who is signed
 * in on it, and clearing this would announce the same release again to the next
 * account.
 */
const APP_UPDATE_KEY = "reported_app_release";

export type ReportedReleaseSlot = "ota_pending" | "ota_applied" | "build";

export interface ReportedRelease {
  revision: string;
  /** The backend answered with a notification — there is nothing left to ask. */
  done: boolean;
  /** When we first asked about this revision, so the asking can be given up on. */
  firstAskedAt: number;
}

export const loadReportedRelease = async (
  slot: ReportedReleaseSlot,
): Promise<ReportedRelease | null> => {
  const value = await loadItem(APP_UPDATE_KEY, slot);
  if (!value || typeof value !== "object") return null;

  const { revision, done, firstAskedAt } = value as Partial<ReportedRelease>;
  if (typeof revision !== "string") return null;

  return {
    revision,
    done: done === true,
    firstAskedAt: typeof firstAskedAt === "number" ? firstAskedAt : Date.now(),
  };
};

export const saveReportedRelease = (
  slot: ReportedReleaseSlot,
  release: ReportedRelease,
): Promise<void> => saveItem(APP_UPDATE_KEY, slot, release);

/**
 * The store-review gate (services/reviewPrompt.ts, GROWTH_PLAN.md phase 5).
 * Like the keys above, all three are outside Logout()'s multiRemove: they
 * describe this installation, not the account — a re-login must neither reset
 * the 120-day pause nor make a regular look like a first-day user again.
 */
const LAUNCH_COUNT_KEY = "launch_count";
const OBSERVATIONS_CREATED_KEY = "observations_created_count";
const REVIEW_PROMPT_AT_KEY = "review_prompt_at";

const loadCounter = async (key: string): Promise<number> => {
  const raw = await AsyncStorage.getItem(key);
  const value = raw ? Number(raw) : 0;
  return Number.isFinite(value) ? value : 0;
};

const addToCounter = async (key: string, delta: number): Promise<number> => {
  try {
    const next = (await loadCounter(key)) + delta;
    await AsyncStorage.setItem(key, String(next));
    return next;
  } catch (e) {
    if (__DEV__) console.warn(`Failed to save ${key}`, e);
    // 0 keeps every gate built on the counter closed: an unreadable disk is
    // no reason to ask anyone for anything.
    return 0;
  }
};

/** Counts cold starts; returns the new total. */
export const incrementLaunchCount = (): Promise<number> =>
  addToCounter(LAUNCH_COUNT_KEY, 1);

export const loadLaunchCount = async (): Promise<number> => {
  try {
    return await loadCounter(LAUNCH_COUNT_KEY);
  } catch (e) {
    if (__DEV__) console.warn(`Failed to load ${LAUNCH_COUNT_KEY}`, e);
    return 0;
  }
};

/**
 * Observations created on this installation since the counter appeared —
 * not the lifelist: a veteran upgrading the app starts from zero, which only
 * postpones their prompt by three records.
 */
export const addObservationsCreated = (count: number): Promise<number> =>
  addToCounter(OBSERVATIONS_CREATED_KEY, count);

export const loadReviewPromptAt = async (): Promise<number | null> => {
  try {
    const raw = await AsyncStorage.getItem(REVIEW_PROMPT_AT_KEY);
    const value = raw ? Number(raw) : NaN;
    return Number.isFinite(value) ? value : null;
  } catch (e) {
    if (__DEV__) console.warn(`Failed to load ${REVIEW_PROMPT_AT_KEY}`, e);
    // Unknown counts as "just asked": the cost of a repeated prompt is higher
    // than of a missed one.
    return Date.now();
  }
};

export const saveReviewPromptAt = async (timestamp: number): Promise<void> => {
  try {
    await AsyncStorage.setItem(REVIEW_PROMPT_AT_KEY, String(timestamp));
  } catch (e) {
    if (__DEV__) console.warn(`Failed to save ${REVIEW_PROMPT_AT_KEY}`, e);
  }
};

/**
 * The profile that has already seen the "show your photos on species pages?"
 * sheet on this device (hooks/Profile/useCatalogPhotosConsent.ts). The answer
 * itself lives in the profile; this only keeps a sheet that was swiped away
 * from coming back after every photo. Outside Logout()'s multiRemove, keyed by
 * the profile instead: signing in again is no reason to ask again.
 */
const CATALOG_PHOTOS_ASKED_KEY = "catalog_photos_asked";

export const wasCatalogPhotosAsked = async (userId: number): Promise<boolean> => {
  try {
    const raw = await AsyncStorage.getItem(CATALOG_PHOTOS_ASKED_KEY);
    return raw === String(userId);
  } catch (e) {
    if (__DEV__) console.warn(`Failed to load ${CATALOG_PHOTOS_ASKED_KEY}`, e);
    // Same as the review prompt: a repeated question costs more than a missed
    // one — the photo collection still offers it.
    return true;
  }
};

export const markCatalogPhotosAsked = async (userId: number): Promise<void> => {
  try {
    await AsyncStorage.setItem(CATALOG_PHOTOS_ASKED_KEY, String(userId));
  } catch (e) {
    if (__DEV__) console.warn(`Failed to save ${CATALOG_PHOTOS_ASKED_KEY}`, e);
  }
};

/**
 * The Play install referrer is read once per installation
 * (services/installReferrer.ts): it never changes after the install, and a
 * second event would count the same install twice. Outside Logout()'s
 * multiRemove for that very reason.
 */
const INSTALL_REFERRER_KEY = "install_referrer_reported";

export const isInstallReferrerReported = async (): Promise<boolean> => {
  try {
    return !!(await AsyncStorage.getItem(INSTALL_REFERRER_KEY));
  } catch (e) {
    if (__DEV__) console.warn(`Failed to load ${INSTALL_REFERRER_KEY}`, e);
    // Unreadable disk: skip this launch rather than risk a duplicate.
    return true;
  }
};

export const markInstallReferrerReported = async (): Promise<void> => {
  try {
    await AsyncStorage.setItem(INSTALL_REFERRER_KEY, "true");
  } catch (e) {
    if (__DEV__) console.warn(`Failed to save ${INSTALL_REFERRER_KEY}`, e);
  }
};

/**
 * The answer to the analytics question (services/analyticsConsent.ts): when it
 * was given and to which version of the question. Outside Logout()'s
 * multiRemove: the question is about this installation, and guests answer it too.
 */
const CONSENT_KEY = "analytics_consent";

export interface ConsentRecord {
  granted: boolean;
  version: number;
  /** ISO 8601. */
  answeredAt: string;
}

export const loadConsentRecord = async (): Promise<ConsentRecord | null> => {
  try {
    const raw = await AsyncStorage.getItem(CONSENT_KEY);
    const record: Partial<ConsentRecord> | null = raw ? JSON.parse(raw) : null;
    // Anything but a clear answer means "ask": consent cannot be assumed.
    if (typeof record?.granted !== "boolean") return null;
    return record as ConsentRecord;
  } catch (e) {
    if (__DEV__) console.warn(`Failed to load ${CONSENT_KEY}`, e);
    return null;
  }
};

/** Unlike its neighbours it throws: a lost refusal has to be reported. */
export const saveConsentRecord = (record: ConsentRecord): Promise<void> =>
  AsyncStorage.setItem(CONSENT_KEY, JSON.stringify(record));

export const initGlobalFilters = async (profileTerritory: number | null): Promise<void> => {
  const alreadyInited = await AsyncStorage.getItem("filters_inited");
  if (alreadyInited) return;

  const savedTerritory = await loadGlobalTerritory();
  const savedDate = await loadGlobalDateFilter();

  if (!savedTerritory && profileTerritory)
    await saveGlobalTerritory(profileTerritory);

  if (!savedDate)
    await saveGlobalDateFilter({
      type: "this_year",
    });

  await AsyncStorage.setItem("filters_inited", "true");
};

// Pairs of places the user said are not the same one ("Different places" on
// the merge suggestion of PlaceDetailScreen), so the card does not come back on
// every visit. Kept per device and through a logout: ids are global, and
// another account never sees these places.
const DISMISSED_MERGES_KEY = "dismissed_place_merges";

const placePairKey = (a: number, b: number): string =>
  a < b ? `${a}-${b}` : `${b}-${a}`;

/** The places already declared different from `placeId`. */
export const loadDismissedMerges = async (
  placeId: number,
): Promise<number[]> => {
  try {
    const raw = await AsyncStorage.getItem(DISMISSED_MERGES_KEY);
    const pairs: string[] = raw ? JSON.parse(raw) : [];
    return pairs
      .map((pair) => pair.split("-").map(Number))
      .filter((pair) => pair.includes(placeId))
      .map(([a, b]) => (a === placeId ? b : a));
  } catch (e) {
    if (__DEV__) console.warn(`Failed to read ${DISMISSED_MERGES_KEY}`, e);
    return [];
  }
};

export const saveDismissedMerge = async (
  a: number,
  b: number,
): Promise<void> => {
  try {
    const raw = await AsyncStorage.getItem(DISMISSED_MERGES_KEY);
    const pairs = new Set<string>(raw ? JSON.parse(raw) : []);
    pairs.add(placePairKey(a, b));
    await AsyncStorage.setItem(DISMISSED_MERGES_KEY, JSON.stringify([...pairs]));
  } catch (e) {
    if (__DEV__) console.warn(`Failed to save ${DISMISSED_MERGES_KEY}`, e);
  }
};

import * as StoreReview from "expo-store-review";

import i18n from "./i18n";
import { track } from "./analytics";
import { BottomSheet } from "./bottomSheet";
import { hasShownErrorThisSession, logError } from "./errors";
import { hasRouteKey, navigationRef, type RouteTree } from "./navigationRef";
import { openSupportEmail } from "../util/openSupportEmail";
import { isE2eProfile } from "../util/e2eAccounts";
import {
  addObservationsCreated,
  loadLaunchCount,
  loadReviewPromptAt,
  saveReviewPromptAt,
} from "../util/storageHelper";

/**
 * Asking for a store rating at a moment of success (GROWTH_PLAN.md phase 5,
 * #470): after the third observation, not on a schedule.
 *
 * The system dialog is never shown cold. A pre-prompt "Enjoying DiBird?" goes
 * first: "Yes" hands over to `StoreReview.requestReview()`, "Not really" opens
 * the support email — the complaint goes to us instead of becoming a one-star
 * review. A swipe is no answer and leads nowhere.
 *
 * Gates, all of them per installation:
 * - at least REVIEW_MIN_LAUNCHES cold starts — a first-day user has not formed
 *   an opinion yet. Cold starts undercount sessions (Android keeps a process
 *   for days), which only makes the gate stricter;
 * - no error toast in this session (services/errors.ts);
 * - not more often than once per REVIEW_INTERVAL_MS, counted from the moment the
 *   pre-prompt was shown, whatever the answer;
 * - the platform can show the dialog at all (`isAvailableAsync`);
 * - never on the onboarding's own observation (it still counts towards the
 *   three) — see onObservationsCreated.
 */
export const REVIEW_MIN_OBSERVATIONS = 3;
export const REVIEW_MIN_LAUNCHES = 3;
export const REVIEW_INTERVAL_MS = 120 * 24 * 60 * 60 * 1000;

// The screen that created the observation is about to leave: the editor goes
// back or replaces itself with the detail screen. The global sheet closes when
// the screen it opened on leaves the stack (UniversalBottomSheet), so the
// pre-prompt waits for that and then for the transition to settle.
const SETTLE_MS = 600;
// If the owner screen never leaves (an unexpected path), the moment is lost —
// a prompt surfacing a minute later on an unrelated screen is no "moment of
// success".
const GIVE_UP_MS = 30_000;

let pending = false;

/** Tests only: module state outlives a single test. */
export const resetReviewPromptState = (): void => {
  pending = false;
};

const currentRoute = () =>
  navigationRef.current?.isReady()
    ? navigationRef.current.getCurrentRoute()
    : undefined;

const ownerIsGone = (ownerKey: string): boolean => {
  const root = navigationRef.current?.getRootState() as RouteTree | undefined;
  return !!root && !hasRouteKey(root, ownerKey);
};

const afterOwnerLeaves = (ownerKey: string, run: () => void): void => {
  const nav = navigationRef.current;
  if (!nav) {
    pending = false;
    return;
  }

  const settleThenRun = () => setTimeout(run, SETTLE_MS);

  if (ownerIsGone(ownerKey)) {
    settleThenRun();
    return;
  }

  const unsubscribe = nav.addListener("state", () => {
    if (!ownerIsGone(ownerKey)) return;
    unsubscribe();
    clearTimeout(giveUp);
    settleThenRun();
  });
  const giveUp = setTimeout(() => {
    unsubscribe();
    pending = false;
  }, GIVE_UP_MS);
};

const showPrePrompt = (): void => {
  pending = false;
  // Checked once more: an error toast may have appeared while the editor was
  // closing (a photo upload that failed after the record was saved).
  if (hasShownErrorThisSession()) return;

  void saveReviewPromptAt(Date.now());
  track("review_prompt_shown");
  BottomSheet.show({
    title: i18n.t("review_prompt_title"),
    description: i18n.t("review_prompt_text"),
    confirmText: i18n.t("review_prompt_yes"),
    cancelText: i18n.t("review_prompt_no"),
    onConfirm: () => {
      track("review_prompt_answered", { answer: "yes" });
      // Not awaited: the sheet closes first, the system dialog comes on top.
      StoreReview.requestReview().catch((e) =>
        logError(e, "reviewPrompt:requestReview"),
      );
    },
    onCancel: () => {
      track("review_prompt_answered", { answer: "no" });
      void openSupportEmail();
    },
  });
};

/**
 * To be called after observations were created (offline-queued ones included —
 * to the user it is the same record). Never throws and never blocks the caller.
 * `userId` is the author's profile id: the e2e accounts are never asked (see
 * util/e2eAccounts.ts).
 */
export const onObservationsCreated = async (
  count: number,
  userId: number | null | undefined,
): Promise<void> => {
  if (isE2eProfile(userId)) return;
  // Captured synchronously, before the first await: by the time the checks
  // below are done the editor may already be gone, and the screen it left for
  // would be mistaken for the owner.
  const owner = currentRoute();
  const ownerKey = owner?.key;
  try {
    const total = await addObservationsCreated(count);
    // The onboarding's guided observation still counts — it is a real record —
    // but it is no moment of success to ask on: the person has used the app for
    // a minute. On a fresh install it is the first observation anyway; the gate
    // is per installation, though, so a new account on a phone with history
    // got the pre-prompt right after the onboarding (2026-12-22).
    if (owner?.name === "Onboarding") return;
    if (total < REVIEW_MIN_OBSERVATIONS) return;
    if (pending || hasShownErrorThisSession()) return;
    if ((await loadLaunchCount()) < REVIEW_MIN_LAUNCHES) return;

    const lastAskedAt = await loadReviewPromptAt();
    if (lastAskedAt != null && Date.now() - lastAskedAt < REVIEW_INTERVAL_MS) {
      return;
    }
    if (!(await StoreReview.isAvailableAsync())) return;
    if (pending || !ownerKey) return;

    pending = true;
    afterOwnerLeaves(ownerKey, showPrePrompt);
  } catch (e) {
    pending = false;
    logError(e, "reviewPrompt");
  }
};

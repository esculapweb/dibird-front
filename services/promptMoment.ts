import { hasRouteKey, navigationRef, type RouteTree } from "./navigationRef";

/**
 * The moment right after a save, when the app may ask one question in a sheet:
 * a store rating (reviewPrompt.ts) or the permission to show photos on species
 * pages (hooks/Profile/useCatalogPhotosConsent.ts). One slot for all of them —
 * a single save can qualify for both, and the second sheet would replace the
 * first before anyone read it. Whoever comes first asks, the other waits for
 * the next save.
 */

// The screen that saved the record is about to leave: the editor goes back or
// replaces itself with the detail screen. The global sheet closes when the
// screen it opened on leaves the stack (UniversalBottomSheet), so the question
// waits for that and then for the transition to settle.
const SETTLE_MS = 600;
// If the owner screen never leaves (an unexpected path), the moment is lost —
// a prompt surfacing a minute later on an unrelated screen is no "moment of
// success".
const GIVE_UP_MS = 30_000;

let pending = false;

export const hasPendingPrompt = (): boolean => pending;

/** Tests only: module state outlives a single test. */
export const resetPromptMoment = (): void => {
  pending = false;
};

export const currentRoute = () =>
  navigationRef.current?.isReady()
    ? navigationRef.current.getCurrentRoute()
    : undefined;

const ownerIsGone = (ownerKey: string): boolean => {
  const root = navigationRef.current?.getRootState() as RouteTree | undefined;
  return !!root && !hasRouteKey(root, ownerKey);
};

/**
 * Runs `ask` once the route `ownerKey` has left the stack. Returns false, and
 * does nothing, when another question is already waiting.
 */
export const promptAfterLeaving = (
  ownerKey: string,
  ask: () => void,
): boolean => {
  const nav = navigationRef.current;
  if (pending || !nav) return false;
  pending = true;

  const settleThenAsk = () =>
    setTimeout(() => {
      pending = false;
      ask();
    }, SETTLE_MS);

  if (ownerIsGone(ownerKey)) {
    settleThenAsk();
    return true;
  }

  const unsubscribe = nav.addListener("state", () => {
    if (!ownerIsGone(ownerKey)) return;
    unsubscribe();
    clearTimeout(giveUp);
    settleThenAsk();
  });
  const giveUp = setTimeout(() => {
    unsubscribe();
    pending = false;
  }, GIVE_UP_MS);
  return true;
};

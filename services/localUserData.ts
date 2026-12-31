import { queryClient } from "./queryClient";
import { clearPersistedQueryCache } from "./queryPersist";
import * as observationRepository from "../hooks/repositories/observationRepository";
import * as diaryRepository from "../hooks/repositories/diaryRepository";
import * as placeRepository from "../hooks/repositories/placeRepository";
import { clearAllListCaches } from "../hooks/repositories/listCacheRepository";
import { clearReferenceData } from "../hooks/repositories/referenceRepository";
import { hasQueuedMutations } from "../hooks/repositories/mutationQueue";
import { exportFileUri } from "../util/fetches";
import { deleteLocalPhotos } from "../util/photoFiles";
import {
  getLastLoggedInUserId,
  setLastLoggedInUserId,
} from "../util/storageHelper";
import { reportWarning } from "./errors";

/**
 * Whether this device holds diaries, observations, places or photos the server
 * has not taken yet — waiting their turn or rejected. Those exist nowhere else:
 * wipeLocalUserData loses them for good, everything else is downloaded again.
 */
export const hasUnsentChanges = (): boolean =>
  hasQueuedMutations(["observation", "observationPhoto", "diary", "place"]);

/**
 * Erase what the account left on this device.
 *
 * For an account that is gone from it: a different user signed in
 * (wipeIfUserChanged) or the account was deleted (screens/SettingsScreen.tsx). Never for an ordinary logout — a session that
 * merely expired must not cost the user what has not been sent yet.
 */
export const wipeLocalUserData = async (): Promise<void> => {
  // Also wipes the queued photos, and hands back their local files so they
  // don't linger in documentDirectory.
  const photoFiles = observationRepository.clearAllLocal();
  diaryRepository.clearAllLocal();
  placeRepository.clearAllLocal();
  // The SQLite read-through caches: raw list/stat responses (observations,
  // diaries, places, notifications, ratings...) plus the countries dropdown
  // with its per-user `favourite` flags. Their keys are built from
  // URL/language/filters/search/page only, with no user id in them, so the next
  // account hits the previous one's rows on identical filters — and an offline
  // read serves them without even trying the network
  // (services/cacheFallback.ts). AppStack's onLogout callback clears both, but
  // it is only registered once AppNavigator mounts, which a session killed by a
  // failed token refresh during the splash screen never reaches.
  clearAllListCaches();
  clearReferenceData();
  // Before the last step, which can fail: the rows pointing at these files are
  // gone by now, so nobody would find them again. The export archive is a full
  // copy of the account's data, and nothing else removes it after the share
  // sheet.
  await deleteLocalPhotos([...photoFiles, exportFileUri()]);
  // Same reasoning as for the SQLite caches, but for the React Query cache (in-memory and its
  // AsyncStorage persistence, see services/queryPersist.ts) —
  // territory/species/stat data cached under one account must not leak into
  // the next.
  queryClient.clear();
  await clearPersistedQueryCache();
};

/**
 * A different account must not inherit what the previous one left here, synced
 * or not, while the same user coming back (e.g. after a 401-triggered logout)
 * must find it all in place. lastLoggedInUserId deliberately survives Logout()'s
 * AsyncStorage wipe (see util/storageHelper.ts), so this still works right after
 * a logout, not just across app restarts.
 */
export const wipeIfUserChanged = async (userId: number): Promise<void> => {
  const lastUserId = await getLastLoggedInUserId();
  if (lastUserId !== null && lastUserId !== userId) await wipeLocalUserData();
  await setLastLoggedInUserId(userId);
};

// The `user_id` claim of a simplejwt access token — the same id as
// `profile.user`, but known without a request. It arrives as a string.
const userIdFromToken = (accessToken: string): number => {
  const payload = accessToken.split(".")[1] ?? "";
  const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
  const userId = Number(JSON.parse(atob(padded)).user_id);
  if (!Number.isInteger(userId) || userId <= 0)
    throw new Error("No user_id in the access token");
  return userId;
};

/**
 * wipeIfUserChanged for a session that is about to start. Has to finish before
 * the auth context lets the token in: the sync queues are sent the moment it
 * does (App.tsx), and used to post the previous user's unsent diaries,
 * observations and places into the new account (Notion #551).
 *
 * Never throws: failing here must not keep anyone out of their account, and
 * ProfileProvider repeats the check once the profile is loaded.
 */
export const prepareForSession = async (accessToken: string): Promise<void> => {
  try {
    await wipeIfUserChanged(userIdFromToken(accessToken));
  } catch (e) {
    reportWarning(e, "prepareForSession");
  }
};

// The e2e accounts — one per platform, so that the iOS and Android batches can
// be run at the same time without sharing data (see `.maestro/run.sh`).
//
// What they change in the app:
// - SettingsScreen opens its Debug section to them: without "Replay
//   onboarding" there is nothing to start `.maestro/onboarding.yaml` with — the
//   real flag is only set by a signup;
// - services/reviewPrompt.ts never asks them for a store rating: the
//   pre-prompt comes up right after a save, in the middle of whichever flow
//   happens to create the third observation of a fresh install, and covers the
//   screen that flow checks next.
// - hooks/Profile/useCatalogPhotosConsent.ts does not open its sheet after a
//   photo is saved, for the same reason.
export const E2E_IOS_PROFILE_ID = 8262;
export const E2E_ANDROID_PROFILE_ID = 8263;

export const isE2eProfile = (userId: number | null | undefined): boolean =>
  userId === E2E_IOS_PROFILE_ID || userId === E2E_ANDROID_PROFILE_ID;

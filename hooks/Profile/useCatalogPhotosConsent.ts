import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import { useProfile } from "../../store/profile-context";
import { BottomSheet } from "../../services/bottomSheet";
import { hasShownErrorThisSession } from "../../services/errors";
import { currentRoute, promptAfterLeaving } from "../../services/promptMoment";
import { track, type CatalogPhotosSource } from "../../services/analytics";
import { isE2eProfile } from "../../util/e2eAccounts";
import {
  markCatalogPhotosAsked,
  wasCatalogPhotosAsked,
} from "../../util/storageHelper";
import { useApiError } from "../useApiError";

/**
 * The author's permission to show their photos on species pages, in the app and
 * on the website (PHOTO_YEAR_PLAN.md). Off until they say yes; which photos are
 * shown is then picked by hand in the admin, from public observations only.
 *
 * Three places ask: the switch in the settings, a sheet after the first public
 * observation saved with a photo, and a card in one's own photo collection for
 * those who added their photos before the question existed. Any answer ends the
 * asking everywhere — it is stored in the profile. A sheet swiped away is not an
 * answer: it does not come back, the card stays.
 */
export const useCatalogPhotosConsent = () => {
  const { t } = useTranslation();
  const { profile, updateProfile } = useProfile();
  const { showErrorToast } = useApiError();

  const answer = useCallback(
    async (allowed: boolean, source: CatalogPhotosSource) => {
      track("catalog_photos_answered", {
        answer: allowed ? "yes" : "no",
        source,
      });
      try {
        await updateProfile({ catalog_photos: allowed });
      } catch (e) {
        showErrorToast(e, "catalogPhotosConsent");
      }
    },
    [updateProfile, showErrorToast],
  );

  // The one text the permission is given on, wherever it is asked.
  const ask = useCallback(
    (source: CatalogPhotosSource) =>
      BottomSheet.show({
        title: t("catalog_photos_title"),
        description: t("catalog_photos_text"),
        confirmText: t("catalog_photos_allow"),
        cancelText: t("catalog_photos_decline"),
        onConfirm: () => {
          void answer(true, source);
        },
        onCancel: () => {
          void answer(false, source);
        },
      }),
    [t, answer],
  );

  // A private profile is asked nothing: its photos are not shown to anyone.
  const needsAnswer =
    !!profile && profile.catalog_photos == null && !profile.private;
  const userId = profile?.user;

  // To be called by the screen that has just saved a public observation with
  // new photos, while it is still on screen. Never blocks the caller.
  const askAfterPhotos = useCallback(async () => {
    // Read before the first await: afterwards the editor may already be gone.
    const owner = currentRoute();
    // The onboarding's own observation is no moment for a second question, and
    // the e2e flows cannot have a sheet over the screen they check next.
    if (!owner || owner.name === "Onboarding") return;
    if (!needsAnswer || !userId || isE2eProfile(userId)) return;
    if (await wasCatalogPhotosAsked(userId)) return;

    promptAfterLeaving(owner.key, () => {
      // The record was saved, but something else failed: not the time.
      if (hasShownErrorThisSession()) return;
      void markCatalogPhotosAsked(userId);
      ask("after_photo");
    });
  }, [needsAnswer, userId, ask]);

  return { needsAnswer, answer, ask, askAfterPhotos };
};

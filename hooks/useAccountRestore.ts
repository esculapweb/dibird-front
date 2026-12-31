import { useCallback } from "react";
import { Keyboard } from "react-native";
import { useTranslation } from "react-i18next";

import { BottomSheet } from "../services/bottomSheet";
import { saveTokens } from "../services/api";
import { formatDateLong } from "../util/helpers";
import { getPendingDeletion, restoreAccount } from "../util/auth";
import { useApiError } from "./useApiError";

/**
 * Signing in to an account that was deleted less than 30 days ago offers to
 * restore it. Every way in (email, Google, Apple) passes its error here first:
 * `true` means the offer is on the screen and there is nothing to toast.
 */
export const useAccountRestore = () => {
  const { t } = useTranslation();
  const { showErrorToast } = useApiError();

  return useCallback(
    (error: unknown): boolean => {
      const pending = getPendingDeletion(error);
      if (!pending) return false;

      Keyboard.dismiss();
      BottomSheet.show({
        title: t("restore_account_title"),
        description: t("restore_account_message", {
          // Midnight without an offset is local time; a bare date would be
          // parsed as UTC and shown a day early west of Greenwich.
          date: formatDateLong(`${pending.deletionDate}T00:00:00`),
        }),
        confirmText: t("restore_account_button"),
        cancelText: t("cancel"),
        onConfirm: async () => {
          const tokens = await restoreAccount(pending.restoreToken);
          // Closed before the tokens are saved, for the same reason as in
          // SettingsScreen: saving them swaps AuthStack for AppStack, and the
          // closing animation gets lost in that tick.
          BottomSheet.hide();
          await saveTokens(tokens);
        },
        onError: (e) =>
          showErrorToast(e, "restoreAccount", (err) => ({
            title: t("restore_account_failed"),
            message: err.response?.data?.detail ?? err.message,
          })),
      });
      return true;
    },
    [t, showErrorToast],
  );
};

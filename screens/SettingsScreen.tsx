import { useEffect, useState } from "react";
import { StyleSheet, Alert, Linking } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import Toast from "react-native-toast-message";

import Layout from "../components/ui/Layout";
import { Row, RowSwitch, Section } from "../components/Settings/SettingsList";
import LanguageSwitcher from "../components/Language/LanguageSwitcher";
import ThemeSwitcher from "../components/Theme/ThemeSwitcher";
import { useProfile } from "../store/profile-context";
import { useCatalogPhotosConsent } from "../hooks/Profile/useCatalogPhotosConsent";
import { useAuth } from "../store/auth-context";
import { useOnboarding } from "../store/onboarding-context";
import {
  AppDrawerNavigationProp,
  ErrorExtractor,
  AppError,
  Profile,
} from "../types";
import { useExportProfile } from "../hooks/Profile/useExportProfile";
import { useInvalidateProfile } from "../hooks/Profile/useUpdateProfile";
import { useBiometricSetting } from "../hooks/useBiometricSetting";
import { requestPushPermission } from "../hooks/usePushNotifications";
import { canUseBiometrics } from "../services/bio";
import { BottomSheet } from "../services/bottomSheet";
import { deleteMyProfile, fetchMySocialAccounts } from "../util/fetches";
import { useApiError } from "../hooks/useApiError";
import api from "../services/api";
import { logError, reportWarning } from "../services/errors";
import { hasUnsentChanges, wipeLocalUserData } from "../services/localUserData";
import {
  answerAnalyticsConsent,
  useAnalyticsConsent,
} from "../services/analyticsConsent";
import { isE2eProfile } from "../util/e2eAccounts";

const APP_REVIEW_PROFILE_ID = 9386;

// "Manage your apps with Sign in with Apple". Without a locale in the path Apple
// picks the language of the device itself.
const APPLE_DISCONNECT_URL = "https://support.apple.com/102571";

// Not worth failing a deletion over: without the answer the person only misses
// the hint.
const needsManualAppleDisconnect = async () => {
  try {
    const accounts = await fetchMySocialAccounts();
    return accounts.some((item) => item.needs_manual_disconnect);
  } catch (e) {
    logError(e, "needsManualAppleDisconnect");
    return false;
  }
};

const SettingsScreen = () => {
  const { t } = useTranslation();
  const { showErrorToast } = useApiError();
  const { logout } = useAuth();
  const { profile, updateProfile } = useProfile();
  const catalogPhotos = useCatalogPhotosConsent();
  const invalidateProfile = useInvalidateProfile();
  const navigation = useNavigation<AppDrawerNavigationProp>();
  const {
    state: exportState,
    triggerExport,
    download: downloadExport,
    cleanup,
  } = useExportProfile();

  const { status: onboardingStatus, restart: restartOnboarding } =
    useOnboarding();

  const analyticsConsent = useAnalyticsConsent();

  const userEmail = profile?.user_data?.email ?? "";

  // The gate for the whole Debug section: it is visible only on the review
  // account, on the e2e accounts and on the first one. Every id is compared
  // separately — a bare constant in a `||` chain is always truthy and would open
  // the section (and the auto-jump into onboarding below) to absolutely
  // everyone.
  const isDebugProfile =
    profile?.user === APP_REVIEW_PROFILE_ID ||
    isE2eProfile(profile?.user) ||
    profile?.user === 1;

  // `restart()` only returns the screen into the navigator, and it is declared
  // before the current route rather than on top of it — on its own that navigates
  // nowhere. The navigation has to happen from here and necessarily on the next
  // render: a `navigate` in the same handler would fly into a stack that does not
  // have the screen yet and would be dropped as unhandled.
  useEffect(() => {
    if (isDebugProfile && onboardingStatus === "needed")
      navigation.navigate("Onboarding");
  }, [isDebugProfile, onboardingStatus]);

  const {
    isEnabled: biometricEnabled,
    isLoading: bioLoading,
    toggle: toggleBiometric,
  } = useBiometricSetting();
  const [bioAvailable, setBioAvailable] = useState(false);

  useEffect(() => {
    canUseBiometrics().then(setBioAvailable);
  }, []);

  const handleDeleteConfirmed = async () => {
    // Asked before the deletion: after it there is nobody to ask for.
    const appleByHand = await needsManualAppleDisconnect();
    const status = await deleteMyProfile(userEmail);
    if (status !== 204) return;
    // The sheet is closed before the logout rather than by the regular
    // `dismiss()` after `onConfirm`: that one would land exactly on the tick in
    // which the navigator swaps AppStack for AuthStack, and the closing animation
    // got lost — the sheet stayed hanging above Welcome. The host of the sheet
    // lives above the navigator (App.tsx) and survives the logout, so the sheet
    // itself does not unmount.
    BottomSheet.hide();
    await logout();
    // Only a deletion does this, not every logout (Notion #542). If the account
    // is restored, everything the server had is downloaded again. After the
    // logout, so that no mounted screen or running sync writes the rows back.
    // A failure must not read as "could not delete": the account is closed.
    try {
      await wipeLocalUserData();
    } catch (e) {
      reportWarning(e, "wipeLocalUserData");
    }
    // Apple requires the hint for an account whose access we cannot revoke. Not
    // the toast below: it neither looks tappable nor waits to be read. And not
    // BottomSheet: the confirmation is still closing here (slower than usual,
    // the keyboard goes down with it), and its onDismiss wipes whatever is shown
    // meanwhile — on a device the hint never appeared (2026-12-29).
    if (appleByHand) {
      Alert.alert(
        t("account_deleted_title"),
        `${t("account_deleted_message")}\n\n${t("account_deleted_apple_message")}`,
        [
          { text: t("done"), style: "cancel" },
          {
            text: t("account_deleted_apple_button"),
            onPress: () => {
              Linking.openURL(APPLE_DISCONNECT_URL).catch((e) =>
                logError(e, "openAppleInstructions"),
              );
            },
          },
        ],
      );
      return;
    }
    // Without it the person lands on Welcome with no word on what happened to
    // the account (#260). A toast rather than a sheet: it is rendered above the
    // navigator, so it does not depend on which stack is mounted by now. Longer
    // than the default 4 s — two sentences have to be read.
    Toast.show({
      type: "success",
      text1: t("account_deleted_title"),
      text2: t("account_deleted_message"),
      visibilityTime: 8000,
    });
  };

  const handleTestPush = async () => {
    try {
      await api.post("/myapi/notifications/test-push/");
      Alert.alert("OK", "Push sent");
    } catch (e) {
      const error = e as AppError;
      logError(error, "TEST PUSH API ERROR");
      Alert.alert("Error", "Could not send push");
    }
  };

  // updateProfile rejects when the server refuses the change (being offline is
  // not a refusal: the edit just stays queued), and a switch has no error state
  // of its own to show that. Resolves to whether the change went through.
  const saveProfileSetting = async (
    patch: Partial<Pick<Profile, "private" | "private_diary" | "rating_push">>,
  ) => {
    try {
      await updateProfile(patch);
      return true;
    } catch (e) {
      showErrorToast(e, "updateProfile");
      return false;
    }
  };

  // Same follow-up as saving the profile form: the rating shows or hides this
  // profile depending on `private`, so its cached lists have to be refetched.
  const savePrivacy = async (
    patch: Partial<Pick<Profile, "private" | "private_diary">>,
  ) => {
    if (await saveProfileSetting(patch)) invalidateProfile();
  };

  const extractDeleteError: ErrorExtractor = (err) => ({
    title: t("delete_failed"),
    message: err?.response?.data?.detail ?? t("could_not_delete_profile"),
  });

  const handleShowBottomSheet = () =>
    BottomSheet.show({
      title: t("delete_profile_title"),
      // The only part of the data that a restored account does not get back.
      description: hasUnsentChanges()
        ? `${t("delete_profile_warning")}\n\n${t("delete_profile_unsent_warning")}`
        : t("delete_profile_warning"),
      confirmText: t("delete_confirm_button"),
      cancelText: t("cancel"),
      danger: true,
      requiredInput: userEmail,
      inputPlaceholder: userEmail,
      inputLabel: t("delete_profile_input_label"),
      onConfirm: handleDeleteConfirmed,
      onError: (e) => showErrorToast(e, "deleteMyProfile", extractDeleteError),
    });

  const isExporting =
    exportState === "pending" ||
    exportState === "processing" ||
    exportState === "downloading";
  useEffect(() => () => cleanup(), []);

  // The export can take long enough that the user leaves; its result arrives
  // as a push (myapi/services/export.py). Asking for the permission right here
  // is the kind of moment requestPushPermission is meant for — the user has
  // just asked for the very thing the push is about. Not awaited, and after
  // the request rather than before it: the export must not wait on a dialog,
  // and a refusal still leaves the notification in the bell.
  const handleExportConfirmed = async () => {
    await triggerExport();
    requestPushPermission();
  };

  const handleExportPress = () =>
    BottomSheet.show({
      title: t("export_data"),
      description: t("export_data_confirm_description"),
      confirmText: t("export_data_confirm_button"),
      cancelText: t("cancel"),
      onConfirm: handleExportConfirmed,
    });

  return (
    <Layout withScroll contentContainerStyle={styles.scroll}>
      {/* Everything tied to the account itself: who I am, how I sign in, and who
          I have shut out. The password and the biometric lock used to be a
          "Security" section of their own, but both are just ways into this one
          account, and a section per row is what made the screen sprawl. */}
      <Section title={t("settings_section_account")}>
        <Row
          icon="person-circle-outline"
          label={t("profile")}
          onPress={() => navigation.navigate("Profile")}
        />
        <Row
          icon="at-outline"
          label={t("emails_title")}
          onPress={() => navigation.navigate("Emails")}
        />
        <Row
          icon="link-outline"
          label={t("linked_accounts_title")}
          onPress={() => navigation.navigate("LinkedAccounts")}
        />
        <Row
          icon="key-outline"
          label={t("change_password")}
          onPress={() => navigation.navigate("ChangePassword")}
        />
        {/* The switch depends on the device having a sensor enrolled; the rows
            around it belong to everyone. */}
        {bioAvailable && (
          <RowSwitch
            icon="finger-print-outline"
            label={t("settings_biometric_lock")}
            value={biometricEnabled}
            onValueChange={toggleBiometric}
            disabled={bioLoading}
          />
        )}
        {/* Blocking has to be undoable somewhere, and this is the only screen
            that outlives the profile it was made on. */}
        <Row
          icon="ban-outline"
          label={t("blocked_users")}
          onPress={() => navigation.navigate("BlockedUsers")}
        />
      </Section>

      {/* The same two profile fields as at the bottom of ProfileForm. They stay
          there too: the first sign-in hint (useProfileReviewPrompt) sends people
          to the form to check them, and this is where they look later on. Both
          copies read the profile, so they cannot disagree. Disabled without a
          profile: a patch with no local row to apply to is silently dropped. */}
      <Section title={t("privacy")}>
        <RowSwitch
          icon="lock-closed-outline"
          label={t("settings_private_profile")}
          value={profile?.private ?? false}
          disabled={!profile}
          testID="private-profile-switch"
          onValueChange={(value) => {
            void savePrivacy({ private: value });
          }}
        />
        {/* Only the default for records created from now on (useEditorForm);
            the existing ones keep their own setting. */}
        <RowSwitch
          icon="eye-off-outline"
          label={t("settings_private_records")}
          value={profile?.private_diary ?? false}
          disabled={!profile}
          testID="private-records-switch"
          onValueChange={(value) => {
            void savePrivacy({ private_diary: value });
          }}
        />
        {/* Turning it on goes through the sheet that says what is allowed: a
            permission given on a bare label is not an informed one. Turning it
            off needs no questions. */}
        <RowSwitch
          icon="images-outline"
          label={t("settings_catalog_photos")}
          value={profile?.catalog_photos ?? false}
          disabled={!profile}
          testID="catalog-photos-switch"
          onValueChange={(value) => {
            if (value) catalogPhotos.ask("settings");
            else void catalogPhotos.answer(false, "settings");
          }}
        />
        {/* Not a profile field: the answer belongs to this installation. Guests
            have the same switch in their drawer (AuthStack). */}
        <RowSwitch
          icon="stats-chart-outline"
          label={t("settings_analytics")}
          value={analyticsConsent === true}
          testID="analytics-switch"
          onValueChange={(value) => {
            void answerAnalyticsConsent(value);
          }}
        />
      </Section>

      <Section title={t("settings_section_alerts")}>
        <Row
          icon="notifications-outline"
          label={t("alert_settings")}
          onPress={() => navigation.navigate("AlertSettings")}
        />
        {/* The daily "you were overtaken" push, for the rating and the photo
            year alike (myapi/services/rating_push.py). A profile field, so it
            goes through the offline profile queue like the privacy switches. */}
        <RowSwitch
          icon="trophy-outline"
          label={t("settings_rating_push")}
          value={profile?.rating_push ?? true}
          testID="rating-push-switch"
          onValueChange={(value) => {
            void saveProfileSetting({ rating_push: value });
          }}
        />
      </Section>

      {/* Both switchers are also in the drawer footer, deliberately: the drawer
          keeps them one tap away, and this is where people go looking for them.
          They share the state (language-context / theme-context), so the two
          copies can never disagree. */}
      <Section title={t("settings_section_appearance")}>
        <LanguageSwitcher variant="settings" />
        <ThemeSwitcher variant="settings" />
      </Section>

      <Section title={t("settings_section_data")}>
        <Row
          icon="download-outline"
          label={
            isExporting
              ? t("export_data_in_progress")
              : exportState === "completed"
                ? t("export_data_ready")
                : exportState === "failed"
                  ? t("export_data_failed")
                  : t("export_data")
          }
          onPress={
            isExporting
              ? undefined
              : exportState === "completed"
                ? downloadExport
                : handleExportPress
          }
          disabled={isExporting}
          hideChevron
        />
        <Row
          icon="cloud-upload-outline"
          label={t("import_data")}
          onPress={() => navigation.navigate("Import")}
        />
      </Section>

      {/* Untitled: a lone row into the About screen, which has no group of its
          own to head. */}
      <Section>
        <Row
          icon="information-circle-outline"
          label={t("settings_section_about")}
          onPress={() => navigation.navigate("About")}
        />
      </Section>

      {/* Deliberately without i18n: these strings never reach an ordinary user
          and there is no point translating them. */}
      {isDebugProfile && (
        <Section title="Debug">
          <Row
            icon="notifications-outline"
            label="Send test push"
            onPress={handleTestPush}
            hideChevron
          />
          <Row
            icon="refresh-outline"
            label="Replay onboarding"
            onPress={restartOnboarding}
            hideChevron
          />
        </Section>
      )}

      <Section title={t("settings_section_danger")}>
        <Row
          icon="trash-outline"
          label={t("delete_profile")}
          onPress={handleShowBottomSheet}
          danger
          hideChevron
        />
      </Section>
    </Layout>
  );
};

export default SettingsScreen;

const styles = StyleSheet.create({
  scroll: {
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
});

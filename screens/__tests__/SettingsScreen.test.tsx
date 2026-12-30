jest.mock("../../store/theme-context", () => ({
  useTheme: () => ({
    ...require("../mockTheme").mockUseTheme(),
    // ThemeSwitcher, rendered in the Appearance section, reads these two.
    manualTheme: null,
    toggleTheme: mockToggleTheme,
  }),
}));
// The Appearance section renders the real switchers, and language-context throws
// outside its provider — mocked here rather than wrapped, so that the screen's
// own tests stay free of provider setup.
jest.mock("../../store/language-context", () => ({
  useLanguage: () => ({ language: "en", changeLanguage: mockChangeLanguage }),
}));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key}:${JSON.stringify(opts)}` : key) }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));
jest.mock("@expo/vector-icons", () => {
  const { View } = require("react-native");
  return { Ionicons: View };
});
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("../../components/ui/Layout", () => {
  const { View } = require("react-native");
  return {
    __esModule: true,
    default: ({ children, bottom }: {
      children: import("react").ReactNode;
      bottom?: import("react").ReactNode;
    }) => (
      <View>
        {children}
        {bottom}
      </View>
    ),
  };
});
jest.mock("@react-navigation/native", () => ({
  useNavigation: () => mockNavigation,
}));
jest.mock("../../store/profile-context", () => ({ useProfile: jest.fn() }));
jest.mock("../../store/auth-context", () => ({ useAuth: jest.fn() }));
jest.mock("../../store/onboarding-context", () => ({ useOnboarding: jest.fn() }));
jest.mock("../../hooks/Profile/useExportProfile", () => ({ useExportProfile: jest.fn() }));
jest.mock("../../hooks/Profile/useUpdateProfile", () => ({
  useInvalidateProfile: () => mockInvalidateProfile,
}));
jest.mock("../../hooks/useBiometricSetting", () => ({ useBiometricSetting: jest.fn() }));
jest.mock("../../hooks/usePushNotifications", () => ({ requestPushPermission: jest.fn() }));
jest.mock("../../services/bio", () => ({ canUseBiometrics: jest.fn() }));
jest.mock("../../services/bottomSheet", () => ({ BottomSheet: { show: jest.fn(), hide: jest.fn() } }));
jest.mock("react-native-toast-message", () => ({ show: jest.fn() }));
jest.mock("../../util/fetches", () => ({
  deleteMyProfile: jest.fn(),
  fetchMySocialAccounts: jest.fn(async () => []),
}));
jest.mock("../../hooks/useApiError", () => ({ useApiError: () => ({ showErrorToast: mockShowErrorToast }) }));
jest.mock("../../services/api", () => ({ post: jest.fn() }));
jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);
// Pulls in the navigation container, which this suite does without.
jest.mock("../../services/promptMoment", () => ({
  currentRoute: jest.fn(),
  promptAfterLeaving: jest.fn(),
}));
jest.mock("../../services/errors", () => ({
  logError: jest.fn(),
  reportWarning: jest.fn(),
}));
jest.mock("../../services/localUserData", () => ({
  hasUnsentChanges: jest.fn(() => false),
  wipeLocalUserData: jest.fn(async () => {}),
}));
jest.mock("../../services/analyticsConsent", () => ({
  answerAnalyticsConsent: jest.fn(async () => {}),
  useAnalyticsConsent: jest.fn(() => false),
}));

import { Platform, Alert, Linking } from "react-native";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import Toast from "react-native-toast-message";
import { useProfile } from "../../store/profile-context";
import { useAuth } from "../../store/auth-context";
import { useOnboarding } from "../../store/onboarding-context";
import { useExportProfile } from "../../hooks/Profile/useExportProfile";
import { requestPushPermission } from "../../hooks/usePushNotifications";
import { useBiometricSetting } from "../../hooks/useBiometricSetting";
import { canUseBiometrics } from "../../services/bio";
import { BottomSheet } from "../../services/bottomSheet";
import { deleteMyProfile, fetchMySocialAccounts } from "../../util/fetches";
import api from "../../services/api";
import { logError, reportWarning } from "../../services/errors";
import { hasUnsentChanges, wipeLocalUserData } from "../../services/localUserData";
import {
  answerAnalyticsConsent,
  useAnalyticsConsent,
} from "../../services/analyticsConsent";
import { createNavigationMock } from "../test-utils";
import SettingsScreen from "../SettingsScreen";

const mockShowErrorToast = jest.fn();
const mockInvalidateProfile = jest.fn();
const mockToggleTheme = jest.fn();
const mockChangeLanguage = jest.fn();
const mockNavigation = createNavigationMock();
const mockLogout = jest.fn();
const mockToggleBiometric = jest.fn();
const mockTriggerExport = jest.fn();
const mockCleanup = jest.fn();
const mockDownload = jest.fn();
const mockRestartOnboarding = jest.fn();
const originalOS = Platform.OS;

const mockOnboarding = (status = "done") => {
  (useOnboarding as jest.Mock).mockReturnValue({
    status,
    restart: mockRestartOnboarding,
  });
};

const mockProfileCtx = (overrides: Record<string, unknown> = {}) => {
  (useProfile as jest.Mock).mockReturnValue({
    profile: { user: 42, user_data: { email: "user@example.com" } },
    ...overrides,
  });
};

const mockExport = (overrides: Record<string, unknown> = {}) => {
  (useExportProfile as jest.Mock).mockReturnValue({
    state: "idle",
    triggerExport: mockTriggerExport,
    download: mockDownload,
    cleanup: mockCleanup,
    ...overrides,
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  Platform.OS = originalOS;
  mockProfileCtx();
  (useAuth as jest.Mock).mockReturnValue({ logout: mockLogout });
  (useBiometricSetting as jest.Mock).mockReturnValue({
    isEnabled: false,
    isLoading: false,
    toggle: mockToggleBiometric,
  });
  (canUseBiometrics as jest.Mock).mockResolvedValue(false);
  mockExport();
  mockOnboarding();
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
});

afterEach(() => {
  Platform.OS = originalOS;
});

it("renders the always-present rows", async () => {
  await render(<SettingsScreen />);
  expect(screen.getByText("profile")).toBeOnTheScreen();
  expect(screen.getByText("emails_title")).toBeOnTheScreen();
  expect(screen.getByText("linked_accounts_title")).toBeOnTheScreen();
  expect(screen.getByText("change_password")).toBeOnTheScreen();
  expect(screen.getByText("blocked_users")).toBeOnTheScreen();
  expect(screen.getByText("alert_settings")).toBeOnTheScreen();
  expect(screen.getByText("export_data")).toBeOnTheScreen();
  expect(screen.getByText("import_data")).toBeOnTheScreen();
  expect(screen.getByText("settings_section_about")).toBeOnTheScreen();
  expect(screen.getByText("delete_profile")).toBeOnTheScreen();
});

// Duplicated on purpose with the drawer footer (see the comment on the section):
// both copies read the same contexts, so they cannot drift apart.
it("renders the language and theme switchers in the Appearance section", async () => {
  await render(<SettingsScreen />);
  expect(screen.getByText("language")).toBeOnTheScreen();
  expect(screen.getByText("theme")).toBeOnTheScreen();

  await fireEvent.press(screen.getByText("RU"));
  expect(mockChangeLanguage).toHaveBeenCalledWith("ru");
});

it("cleans up the export poller on unmount", async () => {
  const { unmount } = await render(<SettingsScreen />);
  await unmount();
  expect(mockCleanup).toHaveBeenCalledTimes(1);
});

describe("test push row", () => {
  it("is hidden for a regular profile", async () => {
    mockProfileCtx({ profile: { user: 42, user_data: {} } });
    await render(<SettingsScreen />);
    expect(screen.queryByText("Send test push")).not.toBeOnTheScreen();
  });

  it.each([9386, 1])("is shown for the app-review profile (user %d) and sends a push on success", async (userId) => {
    mockProfileCtx({ profile: { user: userId, user_data: {} } });
    (api.post as jest.Mock).mockResolvedValue({});
    await render(<SettingsScreen />);

    await fireEvent.press(screen.getByText("Send test push"));
    expect(api.post).toHaveBeenCalledWith("/myapi/notifications/test-push/");
    await Promise.resolve();
    expect(Alert.alert).toHaveBeenCalledWith("OK", "Push sent");
  });

  it("shows an error alert and logs when the test push fails", async () => {
    mockProfileCtx({ profile: { user: 1, user_data: {} } });
    (api.post as jest.Mock).mockRejectedValue(new Error("network down"));
    await render(<SettingsScreen />);

    await fireEvent.press(screen.getByText("Send test push"));
    await Promise.resolve();
    await Promise.resolve();
    expect(logError).toHaveBeenCalled();
    expect(Alert.alert).toHaveBeenCalledWith("Error", "Could not send push");
  });
});

describe("replay onboarding row", () => {
  it("is hidden for a regular profile", async () => {
    mockProfileCtx({ profile: { user: 42, user_data: {} } });
    await render(<SettingsScreen />);
    expect(screen.queryByText("Replay onboarding")).not.toBeOnTheScreen();
  });

  it.each([9386, 1])("puts the flow back for the debug profile (user %d)", async (userId) => {
    mockProfileCtx({ profile: { user: userId, user_data: {} } });
    await render(<SettingsScreen />);

    await fireEvent.press(screen.getByText("Replay onboarding"));
    expect(mockRestartOnboarding).toHaveBeenCalledTimes(1);
  });

  // restart() only returns the screen into the navigator — the route is added
  // before the current one rather than on top of it, so without this navigation
  // the tap would look like "nothing happened".
  it("navigates to the screen once the status has flipped", async () => {
    mockProfileCtx({ profile: { user: 1, user_data: {} } });
    mockOnboarding("needed");
    await render(<SettingsScreen />);

    expect(mockNavigation.navigate).toHaveBeenCalledWith("Onboarding");
  });

  it("leaves a regular profile alone even if the status says needed", async () => {
    mockProfileCtx({ profile: { user: 42, user_data: {} } });
    mockOnboarding("needed");
    await render(<SettingsScreen />);

    expect(mockNavigation.navigate).not.toHaveBeenCalled();
  });
});

// The biometric switch comes first (Account section); the privacy and rating
// push ones sit below it and are always there.
const biometricSwitch = () => screen.getAllByRole("switch")[0];

describe("biometric section", () => {
  it("is hidden entirely when biometrics aren't available on the device", async () => {
    (canUseBiometrics as jest.Mock).mockResolvedValue(false);
    await render(<SettingsScreen />);
    expect(screen.queryByText("settings_biometric_lock")).not.toBeOnTheScreen();
  });

  it("shows the toggle once availability resolves, wired to toggleBiometric", async () => {
    (canUseBiometrics as jest.Mock).mockResolvedValue(true);
    await render(<SettingsScreen />);

    await screen.findByText("settings_biometric_lock");
    await fireEvent(biometricSwitch(), "valueChange", true);
    expect(mockToggleBiometric).toHaveBeenCalledWith(true);
  });

  it("disables the toggle while the biometric setting is still loading", async () => {
    (canUseBiometrics as jest.Mock).mockResolvedValue(true);
    (useBiometricSetting as jest.Mock).mockReturnValue({
      isEnabled: false,
      isLoading: true,
      toggle: mockToggleBiometric,
    });
    await render(<SettingsScreen />);

    await screen.findByText("settings_biometric_lock");
    expect(biometricSwitch().props.disabled).toBe(true);
  });
});

describe("rating push switch", () => {
  it("is on for a profile that has not chosen, and saves the change to the profile", async () => {
    const updateProfile = jest.fn().mockResolvedValue(undefined);
    mockProfileCtx({ updateProfile });
    await render(<SettingsScreen />);

    expect(screen.getByText("settings_rating_push")).toBeOnTheScreen();
    const toggle = screen.getByTestId("rating-push-switch");
    expect(toggle.props.value).toBe(true);

    await fireEvent(toggle, "valueChange", false);
    expect(updateProfile).toHaveBeenCalledWith({ rating_push: false });
  });

  it("shows the saved choice", async () => {
    mockProfileCtx({
      profile: { user: 42, user_data: { email: "user@example.com" }, rating_push: false },
    });
    await render(<SettingsScreen />);

    expect(screen.getByTestId("rating-push-switch").props.value).toBe(false);
  });
});

it("reports a rejected rating push change instead of leaving an unhandled rejection", async () => {
  const error = new Error("server said no");
  mockProfileCtx({ updateProfile: jest.fn().mockRejectedValue(error) });
  await render(<SettingsScreen />);

  await fireEvent(screen.getByTestId("rating-push-switch"), "valueChange", false);

  await waitFor(() =>
    expect(mockShowErrorToast).toHaveBeenCalledWith(error, "updateProfile"),
  );
});

describe("catalog photos switch", () => {
  it("is off for a profile that has not answered yet", async () => {
    await render(<SettingsScreen />);
    expect(screen.getByTestId("catalog-photos-switch").props.value).toBe(false);
  });

  // The label alone does not say what is allowed; the sheet does.
  it("asks in a sheet before turning on, and saves only the confirmed answer", async () => {
    const updateProfile = jest.fn().mockResolvedValue(undefined);
    mockProfileCtx({ updateProfile });
    await render(<SettingsScreen />);

    await fireEvent(screen.getByTestId("catalog-photos-switch"), "valueChange", true);
    expect(updateProfile).not.toHaveBeenCalled();

    const sheet = (BottomSheet.show as jest.Mock).mock.calls.at(-1)![0];
    expect(sheet.description).toBe("catalog_photos_text");
    await sheet.onConfirm();
    expect(updateProfile).toHaveBeenCalledWith({ catalog_photos: true });
  });

  it("turns off at once", async () => {
    const updateProfile = jest.fn().mockResolvedValue(undefined);
    mockProfileCtx({
      profile: { user: 42, user_data: {}, catalog_photos: true },
      updateProfile,
    });
    await render(<SettingsScreen />);
    const toggle = screen.getByTestId("catalog-photos-switch");
    expect(toggle.props.value).toBe(true);

    await fireEvent(toggle, "valueChange", false);
    expect(BottomSheet.show).not.toHaveBeenCalled();
    expect(updateProfile).toHaveBeenCalledWith({ catalog_photos: false });
  });
});

describe("privacy section", () => {
  it("shows the saved choices", async () => {
    mockProfileCtx({
      profile: { user: 42, user_data: {}, private: true, private_diary: false },
    });
    await render(<SettingsScreen />);

    expect(screen.getByText("privacy")).toBeOnTheScreen();
    expect(screen.getByTestId("private-profile-switch").props.value).toBe(true);
    expect(screen.getByTestId("private-records-switch").props.value).toBe(false);
  });

  it.each([
    ["private-profile-switch", { private: true }],
    ["private-records-switch", { private_diary: true }],
  ])("%s saves only its own field and refreshes the rating", async (testID, patch) => {
    const updateProfile = jest.fn().mockResolvedValue(undefined);
    mockProfileCtx({ updateProfile });
    await render(<SettingsScreen />);

    await fireEvent(screen.getByTestId(testID), "valueChange", true);

    expect(updateProfile).toHaveBeenCalledTimes(1);
    expect(updateProfile).toHaveBeenCalledWith(patch);
    await waitFor(() => expect(mockInvalidateProfile).toHaveBeenCalledTimes(1));
  });

  it("reports a rejected change instead of swallowing it", async () => {
    const error = new Error("server said no");
    mockProfileCtx({ updateProfile: jest.fn().mockRejectedValue(error) });
    await render(<SettingsScreen />);

    await fireEvent(screen.getByTestId("private-profile-switch"), "valueChange", true);

    await waitFor(() =>
      expect(mockShowErrorToast).toHaveBeenCalledWith(error, "updateProfile"),
    );
    expect(mockInvalidateProfile).not.toHaveBeenCalled();
  });

  it("is disabled until the profile is loaded", async () => {
    mockProfileCtx({ profile: null });
    await render(<SettingsScreen />);

    expect(screen.getByTestId("private-profile-switch").props.disabled).toBe(true);
    expect(screen.getByTestId("private-records-switch").props.disabled).toBe(true);
  });

  // The answer belongs to the installation, so it does not wait for a profile.
  it.each([true, false])("shows the analytics answer (%s) and changes it", async (granted) => {
    (useAnalyticsConsent as jest.Mock).mockReturnValue(granted);
    mockProfileCtx({ profile: null });
    await render(<SettingsScreen />);

    const analyticsSwitch = screen.getByTestId("analytics-switch");
    expect(analyticsSwitch.props.value).toBe(granted);
    expect(analyticsSwitch.props.disabled).toBe(false);

    await fireEvent(analyticsSwitch, "valueChange", !granted);
    expect(answerAnalyticsConsent).toHaveBeenCalledWith(!granted);
  });
});

describe("export data row", () => {
  it("shows in-progress / ready / failed labels and disables the row while exporting", async () => {
    mockExport({ state: "pending" });
    await render(<SettingsScreen />);
    expect(screen.getByText("export_data_in_progress")).toBeOnTheScreen();

    mockExport({ state: "downloading" });
    await render(<SettingsScreen />);
    expect(screen.getByText("export_data_in_progress")).toBeOnTheScreen();

    mockExport({ state: "completed" });
    await render(<SettingsScreen />);
    expect(screen.getByText("export_data_ready")).toBeOnTheScreen();

    mockExport({ state: "failed" });
    await render(<SettingsScreen />);
    expect(screen.getByText("export_data_failed")).toBeOnTheScreen();
  });

  // Reaching `completed` no longer downloads by itself — the row offers it.
  it("downloads a ready export on tap instead of starting a new one", async () => {
    mockExport({ state: "completed" });
    await render(<SettingsScreen />);

    await fireEvent.press(screen.getByText("export_data_ready"));

    expect(mockDownload).toHaveBeenCalledTimes(1);
    expect(BottomSheet.show).not.toHaveBeenCalled();
  });

  it("triggers the export on confirm, then asks for push to deliver the result", async () => {
    await render(<SettingsScreen />);
    await fireEvent.press(screen.getByText("export_data"));

    expect(BottomSheet.show).toHaveBeenCalledWith(
      expect.objectContaining({ title: "export_data" }),
    );
    const { onConfirm } = (BottomSheet.show as jest.Mock).mock.calls[0][0];
    await onConfirm();
    expect(mockTriggerExport).toHaveBeenCalledTimes(1);
    expect(requestPushPermission).toHaveBeenCalledTimes(1);
    expect(mockTriggerExport.mock.invocationCallOrder[0]).toBeLessThan(
      (requestPushPermission as jest.Mock).mock.invocationCallOrder[0],
    );
  });
});

it.each([
  ["profile", "Profile"],
  ["emails_title", "Emails"],
  ["linked_accounts_title", "LinkedAccounts"],
  ["change_password", "ChangePassword"],
  ["blocked_users", "BlockedUsers"],
  ["alert_settings", "AlertSettings"],
  ["import_data", "Import"],
  ["settings_section_about", "About"],
])("row %s navigates to %s", async (label, route) => {
  await render(<SettingsScreen />);
  await fireEvent.press(screen.getByText(label));
  expect(mockNavigation.navigate).toHaveBeenCalledWith(route);
});

describe("delete profile", () => {
  it("opens a danger confirm sheet requiring the user's email", async () => {
    await render(<SettingsScreen />);
    await fireEvent.press(screen.getByText("delete_profile"));

    expect(BottomSheet.show).toHaveBeenCalledWith(
      expect.objectContaining({
        danger: true,
        requiredInput: "user@example.com",
        inputPlaceholder: "user@example.com",
      }),
    );
  });

  it("logs out only when deletion actually succeeds (204)", async () => {
    (deleteMyProfile as jest.Mock).mockResolvedValue(204);
    await render(<SettingsScreen />);
    await fireEvent.press(screen.getByText("delete_profile"));

    const { onConfirm } = (BottomSheet.show as jest.Mock).mock.calls[0][0];
    await onConfirm();
    expect(deleteMyProfile).toHaveBeenCalledWith("user@example.com");
    expect(mockLogout).toHaveBeenCalledTimes(1);
  });

  // A regular dismiss() after onConfirm would land on the tick in which the
  // navigator swaps AppStack for AuthStack, and the closing animation got lost —
  // the sheet stayed above Welcome.
  it("closes the sheet before tearing down the session", async () => {
    (deleteMyProfile as jest.Mock).mockResolvedValue(204);
    await render(<SettingsScreen />);
    await fireEvent.press(screen.getByText("delete_profile"));

    const { onConfirm } = (BottomSheet.show as jest.Mock).mock.calls[0][0];
    await onConfirm();

    expect(BottomSheet.hide).toHaveBeenCalledTimes(1);
    expect((BottomSheet.hide as jest.Mock).mock.invocationCallOrder[0]).toBeLessThan(
      mockLogout.mock.invocationCallOrder[0],
    );
  });

  // #260: the person used to land on Welcome with no word on what happened.
  it("tells the outcome once the logout is over", async () => {
    (deleteMyProfile as jest.Mock).mockResolvedValue(204);
    await render(<SettingsScreen />);
    await fireEvent.press(screen.getByText("delete_profile"));

    const { onConfirm } = (BottomSheet.show as jest.Mock).mock.calls[0][0];
    await onConfirm();

    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({
        text1: "account_deleted_title",
        text2: "account_deleted_message",
      }),
    );
    expect(mockLogout.mock.invocationCallOrder[0]).toBeLessThan(
      (Toast.show as jest.Mock).mock.invocationCallOrder[0],
    );
  });

  // Someone who signed in with Apple before the backend kept tokens: nothing to
  // revoke, and Apple wants the person told how to do it (Notion #546).
  describe("when Apple access has to be removed by hand", () => {
    const confirmDeletion = async () => {
      (deleteMyProfile as jest.Mock).mockResolvedValue(204);
      await render(<SettingsScreen />);
      await fireEvent.press(screen.getByText("delete_profile"));
      const { onConfirm } = (BottomSheet.show as jest.Mock).mock.calls[0][0];
      await onConfirm();
    };

    it("shows Apple's instructions in a dialog instead of the toast", async () => {
      (fetchMySocialAccounts as jest.Mock).mockResolvedValueOnce([
        { id: 1, provider: "apple", needs_manual_disconnect: true },
      ]);
      const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue();
      const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});

      await confirmDeletion();

      expect(
        (fetchMySocialAccounts as jest.Mock).mock.invocationCallOrder[0],
      ).toBeLessThan((deleteMyProfile as jest.Mock).mock.invocationCallOrder[0]);
      // Not a second sheet: the closing confirmation takes it down with itself.
      expect(BottomSheet.show).toHaveBeenCalledTimes(1);
      expect(Toast.show).not.toHaveBeenCalled();

      const [title, message, buttons] = alert.mock.calls[0];
      expect(title).toBe("account_deleted_title");
      expect(message).toContain("account_deleted_message");
      expect(message).toContain("account_deleted_apple_message");
      buttons
        ?.find((button) => button.text === "account_deleted_apple_button")
        ?.onPress?.();
      expect(openURL).toHaveBeenCalledWith("https://support.apple.com/102571");
      openURL.mockRestore();
      alert.mockRestore();
    });

    it("keeps the toast when the backend revokes the access itself", async () => {
      (fetchMySocialAccounts as jest.Mock).mockResolvedValueOnce([
        { id: 1, provider: "apple", needs_manual_disconnect: false },
      ]);

      await confirmDeletion();

      expect(Toast.show).toHaveBeenCalledTimes(1);
    });

    it("deletes the account even if the question fails", async () => {
      (fetchMySocialAccounts as jest.Mock).mockRejectedValueOnce(new Error("x"));

      await confirmDeletion();

      expect(deleteMyProfile).toHaveBeenCalledTimes(1);
      expect(mockLogout).toHaveBeenCalledTimes(1);
      expect(Toast.show).toHaveBeenCalledTimes(1);
    });
  });

  // Notion #542: diaries, observations and places used to stay on the device
  // until somebody else signed in on it.
  describe("local data", () => {
    const confirmDeletion = async () => {
      await render(<SettingsScreen />);
      await fireEvent.press(screen.getByText("delete_profile"));
      const { onConfirm } = (BottomSheet.show as jest.Mock).mock.calls[0][0];
      await onConfirm();
    };

    it("is wiped once the session is over", async () => {
      (deleteMyProfile as jest.Mock).mockResolvedValue(204);
      await confirmDeletion();

      expect(wipeLocalUserData).toHaveBeenCalledTimes(1);
      expect(mockLogout.mock.invocationCallOrder[0]).toBeLessThan(
        (wipeLocalUserData as jest.Mock).mock.invocationCallOrder[0],
      );
    });

    it("stays when the server did not delete the account", async () => {
      (deleteMyProfile as jest.Mock).mockResolvedValue(200);
      await confirmDeletion();

      expect(wipeLocalUserData).not.toHaveBeenCalled();
    });

    it("still tells the outcome when the wipe fails", async () => {
      (deleteMyProfile as jest.Mock).mockResolvedValue(204);
      (wipeLocalUserData as jest.Mock).mockRejectedValueOnce(new Error("disk"));
      await confirmDeletion();

      expect(reportWarning).toHaveBeenCalledWith(
        expect.any(Error),
        "wipeLocalUserData",
      );
      expect(Toast.show).toHaveBeenCalledTimes(1);
    });

    it.each([
      [true, "delete_profile_warning\n\ndelete_profile_unsent_warning"],
      [false, "delete_profile_warning"],
    ])("unsent changes: %s — the sheet says %j", async (unsent, description) => {
      (hasUnsentChanges as jest.Mock).mockReturnValueOnce(unsent);
      await render(<SettingsScreen />);
      await fireEvent.press(screen.getByText("delete_profile"));

      expect(BottomSheet.show).toHaveBeenCalledWith(
        expect.objectContaining({ description }),
      );
    });
  });

  it("does not log out when deletion doesn't return 204", async () => {
    (deleteMyProfile as jest.Mock).mockResolvedValue(200);
    await render(<SettingsScreen />);
    await fireEvent.press(screen.getByText("delete_profile"));

    const { onConfirm } = (BottomSheet.show as jest.Mock).mock.calls[0][0];
    await onConfirm();
    expect(mockLogout).not.toHaveBeenCalled();
    // The sheet stays open: there would be nowhere to show the error if it closed.
    expect(BottomSheet.hide).not.toHaveBeenCalled();
  });

  it("routes deletion errors through showErrorToast with a field-aware extractor", async () => {
    await render(<SettingsScreen />);
    await fireEvent.press(screen.getByText("delete_profile"));

    const { onError } = (BottomSheet.show as jest.Mock).mock.calls[0][0];
    onError({ response: { data: { detail: "server said no" } } });
    expect(mockShowErrorToast).toHaveBeenCalledWith(
      { response: { data: { detail: "server said no" } } },
      "deleteMyProfile",
      expect.any(Function),
    );
    const extractor = mockShowErrorToast.mock.calls[0][2];
    expect(extractor({ response: { data: { detail: "server said no" } } })).toEqual({
      title: "delete_failed",
      message: "server said no",
    });
    expect(extractor({})).toEqual({
      title: "delete_failed",
      message: "could_not_delete_profile",
    });
  });
});

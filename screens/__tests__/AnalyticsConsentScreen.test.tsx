jest.mock("../../store/theme-context", () => ({
  useTheme: () => require("../mockTheme").mockUseTheme(),
}));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));
jest.mock("@expo/vector-icons", () => {
  const { View } = require("react-native");
  return { Ionicons: View };
});
jest.mock("react-native-safe-area-context", () => {
  const { View } = require("react-native");
  return {
    SafeAreaView: View,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});
jest.mock("../../components/ui/Layout", () => {
  const { View } = require("react-native");
  return {
    __esModule: true,
    default: ({ children }: { children: import("react").ReactNode }) => (
      <View>{children}</View>
    ),
  };
});
jest.mock("../../components/Static/StaticPage", () => {
  const { Text } = require("react-native");
  return {
    __esModule: true,
    default: ({ page }: { page: string }) => <Text>{`page:${page}`}</Text>,
  };
});
jest.mock("../../services/analyticsConsent", () => ({
  answerAnalyticsConsent: jest.fn(async () => {}),
}));

import { StyleSheet } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { answerAnalyticsConsent } from "../../services/analyticsConsent";
import AnalyticsConsentScreen from "../AnalyticsConsentScreen";

beforeEach(() => {
  jest.clearAllMocks();
});

it.each([
  ["analytics-consent-allow", true],
  ["analytics-consent-decline", false],
])("%s answers %s, once", async (testID, granted) => {
  await render(<AnalyticsConsentScreen />);
  expect(answerAnalyticsConsent).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByTestId(testID));
  await fireEvent.press(screen.getByTestId(testID));

  expect(answerAnalyticsConsent).toHaveBeenCalledTimes(1);
  expect(answerAnalyticsConsent).toHaveBeenCalledWith(granted);
});

it("gives both answers the same look", async () => {
  await render(<AnalyticsConsentScreen />);

  expect(
    StyleSheet.flatten(screen.getByTestId("analytics-consent-decline").props.style),
  ).toEqual(
    StyleSheet.flatten(screen.getByTestId("analytics-consent-allow").props.style),
  );
});

it("opens the privacy policy in place", async () => {
  await render(<AnalyticsConsentScreen />);
  expect(screen.queryByText("page:Privacy")).not.toBeOnTheScreen();

  await fireEvent.press(screen.getByText("privacy_policy"));

  expect(screen.getByText("page:Privacy")).toBeOnTheScreen();
});

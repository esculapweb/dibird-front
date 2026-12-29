jest.mock("../../../store/theme-context", () => ({
  useTheme: () =>
    require("../../../screens/mockTheme").mockUseTheme(),
}));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));
jest.mock("@expo/vector-icons", () => {
  const { View } = require("react-native");
  return { Ionicons: View };
});
jest.mock("../../../services/analyticsConsent", () => ({
  answerAnalyticsConsent: jest.fn(async () => {}),
  useAnalyticsConsent: jest.fn(),
}));

import { fireEvent, render, screen } from "@testing-library/react-native";
import {
  answerAnalyticsConsent,
  useAnalyticsConsent,
} from "../../../services/analyticsConsent";
import GuestAnalyticsSwitch from "../GuestAnalyticsSwitch";

it.each([true, false])("shows the answer (%s) and changes it", async (granted) => {
  (useAnalyticsConsent as jest.Mock).mockReturnValue(granted);
  await render(<GuestAnalyticsSwitch />);

  const control = screen.getByTestId("guest-analytics-switch");
  expect(control.props.value).toBe(granted);

  await fireEvent(control, "valueChange", !granted);
  expect(answerAnalyticsConsent).toHaveBeenLastCalledWith(!granted);
});

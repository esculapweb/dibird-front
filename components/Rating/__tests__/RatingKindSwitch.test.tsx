// The switch between the ordinary rating and the photo rating. It replaces
// the route rather than pushing: flipping back and forth must not pile screens
// up under the back button (PHOTO_YEAR_PLAN.md).
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));
jest.mock("../../../store/theme-context", () => ({
  useTheme: () => require("../../../screens/mockTheme").mockUseTheme(),
}));
jest.mock("@expo/vector-icons", () => {
  const { View } = require("react-native");
  return { Ionicons: View };
});
jest.mock("@react-navigation/native", () => ({
  useNavigation: () => mockNavigation,
}));

import { fireEvent, render, screen } from "@testing-library/react-native";
import { createNavigationMock } from "../../../screens/test-utils";
import RatingKindSwitch from "../RatingKindSwitch";

const mockNavigation = createNavigationMock();

beforeEach(() => jest.clearAllMocks());

it("labels both kinds", async () => {
  await render(<RatingKindSwitch value="observations" />);

  expect(screen.getByText("rating_kind_observations")).toBeOnTheScreen();
  expect(screen.getByText("rating_kind_photos")).toBeOnTheScreen();
});

it("replaces the ordinary rating with the photo rating", async () => {
  await render(<RatingKindSwitch value="observations" />);

  await fireEvent.press(screen.getByTestId("rating-kind-photos"));

  expect(mockNavigation.replace).toHaveBeenCalledWith("PhotoRating");
  expect(mockNavigation.navigate).not.toHaveBeenCalled();
});

it("replaces the photo rating with the ordinary one", async () => {
  await render(<RatingKindSwitch value="photos" />);

  await fireEvent.press(screen.getByTestId("rating-kind-observations"));

  expect(mockNavigation.replace).toHaveBeenCalledWith("Rating");
});

it("does nothing on the kind already shown", async () => {
  await render(<RatingKindSwitch value="photos" />);

  await fireEvent.press(screen.getByTestId("rating-kind-photos"));

  expect(mockNavigation.replace).not.toHaveBeenCalled();
});

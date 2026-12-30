const mockShowMenu = jest.fn();
jest.mock("../../services/bottomSheet", () => ({
  BottomSheet: {
    showMenu: (payload: unknown) => mockShowMenu(payload),
    hide: jest.fn(),
  },
}));
jest.mock("../../store/theme-context", () => ({
  useTheme: () => require("../mockTheme").mockUseTheme(),
}));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("@expo/vector-icons", () => {
  const { View } = require("react-native");
  return { Ionicons: View };
});
jest.mock("@react-navigation/native", () => ({
  useNavigation: () => mockNavigation,
  useRoute: () => mockRoute,
}));
jest.mock("../../util/fetches", () => ({
  fetchPhotoRating: jest.fn(),
}));
jest.mock("react-native-toast-message", () => ({ show: jest.fn() }));
jest.mock("../../store/profile-context", () => ({
  useProfile: () => ({ profile: { user: 1 } }),
}));
jest.mock("../../components/Rating/RatingKindSwitch", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("../../components/Rating/RatingCard", () => ({
  __esModule: true,
  default: () => null,
}));
const mockListScreenCapture = jest.fn();
jest.mock("../ListScreen", () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => {
    mockListScreenCapture(props);
    return null;
  },
}));

import { Platform, Share } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import {
  createNavigationMock,
  createRouteMock,
  openOverflow,
  overflowRow,
} from "../test-utils";
import PhotoRatingScreen from "../PhotoRatingScreen";

const mockNavigation = createNavigationMock();
const mockRoute = createRouteMock("PhotoRating", {});

const latestProps = () => mockListScreenCapture.mock.calls.at(-1)![0];
const card = (profileId: number) =>
  latestProps().renderItem({ item: { profile_id: profileId }, index: 0 });

const toggle = async (profileId: number) => {
  await act(async () => {
    card(profileId).props.onToggle();
  });
};

beforeEach(() => jest.clearAllMocks());

// Photographers are compared like the ordinary rating's rows: two checkboxes,
// then the button at the bottom — into the same RatingsCompare, kind "photos".
it("compares two picked photographers", async () => {
  await render(<PhotoRatingScreen />);
  expect(card(2).props.isSelected).toBe(false);

  await toggle(2);
  await toggle(3);
  expect(card(2).props.isSelected).toBe(true);

  await render(latestProps().bottomEl);
  await fireEvent.press(screen.getByText("compare_ratings"));

  expect(mockNavigation.navigate).toHaveBeenCalledWith("RatingsCompare", {
    profile1: 2,
    profile2: 3,
    kind: "photos",
  });
});

it("opens the collection on the slice the rating shows", async () => {
  // Regression (Notion #520): from the "you were overtaken" push the rating
  // has filters of its own, and the collection fell back to the shared ones.
  await render(<PhotoRatingScreen />);
  const date = { type: "year" as const, year: 2026 };
  await act(async () => {
    latestProps().onFiltersChange({ territory: 7, date, place: 5 });
  });
  const filtersOverride = { territory: 7, date };

  card(2).props.onPress();
  expect(mockNavigation.navigate).toHaveBeenLastCalledWith("PhotoCollection", {
    profileId: 2,
    filtersOverride,
  });

  // The own row and the header button — the own collection, same slice.
  card(1).props.onPress();
  expect(mockNavigation.navigate).toHaveBeenLastCalledWith("PhotoCollection", {
    filtersOverride,
  });
  latestProps().headerRightBeginning[0].onPress();
  expect(mockNavigation.navigate).toHaveBeenCalledTimes(3);
  expect(mockNavigation.navigate).toHaveBeenLastCalledWith("PhotoCollection", {
    filtersOverride,
  });
});

it("keeps one title whatever the period, like the ordinary rating", async () => {
  await render(<PhotoRatingScreen />);

  expect(latestProps().title).toBe("photo_rating");
});

it("asks to pick two until two are picked", async () => {
  await render(<PhotoRatingScreen />);
  await toggle(2);

  await render(latestProps().bottomEl);
  expect(screen.getByText("select_two_for_comparison")).toBeOnTheScreen();
});

it("still opens the photographer's collection on tap", async () => {
  await render(<PhotoRatingScreen />);
  card(2).props.onPress();

  expect(mockNavigation.navigate).toHaveBeenCalledWith("PhotoCollection", {
    profileId: 2,
  });
});

it("shares the link to the slice and order on screen", async () => {
  const shareSpy = jest
    .spyOn(Share, "share")
    .mockResolvedValue({ action: "sharedAction" } as never);
  const originalOS = Platform.OS;
  Platform.OS = "ios";
  await render(<PhotoRatingScreen />);
  await act(async () => {
    latestProps().onFiltersChange({
      territory: 7,
      date: { type: "year", year: 2025 },
      place: 5,
    });
    latestProps().onSortChange("-observations");
  });

  overflowRow(
    openOverflow(latestProps().headerRightEnd, mockShowMenu),
    "share",
  ).onPress();
  Platform.OS = originalOS;

  const { url } = shareSpy.mock.calls[0][0] as { url: string };
  expect(url).toMatch(
    /\/users\/photo\/\?territory=7&year=2025&o=-observations&share=1$/,
  );
});

// The nearest goal on the main screen and the toast about new achievements
// (docs/ACHIEVEMENTS_PLAN.md).
jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? `${key}:${JSON.stringify(opts)}` : key,
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));
jest.mock("../../../store/theme-context", () => ({
  useTheme: () => require("../../../screens/mockTheme").mockUseTheme(),
}));
jest.mock("../../../store/profile-context", () => ({
  useProfile: () => ({ profile: { user: mockUserId } }),
}));
jest.mock("../../../store/filters-context", () => ({
  useFilters: () => ({ date: mockDate, territory: mockTerritory }),
}));
jest.mock("../../../hooks/useDropdownQuery", () => ({
  useDropdownQuery: () => ({ query: { data: new Map([[7, "Belarus"]]) } }),
}));
jest.mock("../../../store/language-context", () => ({
  useLanguage: () => ({ language: "en" }),
}));
jest.mock("../../../util/fetches", () => ({ fetchMyCountries: jest.fn() }));
jest.mock("@expo/vector-icons", () => ({
  Ionicons: () => null,
  MaterialCommunityIcons: () => null,
}));
jest.mock("@react-navigation/native", () => ({
  useNavigation: () => mockNavigation,
}));
jest.mock("react-native-toast-message", () => ({
  __esModule: true,
  default: { show: jest.fn(), hide: jest.fn() },
}));
jest.mock("../../../hooks/useAchievements", () => ({
  useAchievements: jest.fn(),
  useTakeNewAchievements: () => mockTakeNew,
}));
jest.mock("../../../services/analytics", () => ({ track: jest.fn() }));

import { fireEvent, render, screen } from "@testing-library/react-native";
import Toast from "react-native-toast-message";

import { createNavigationMock } from "../../../screens/test-utils";
import { track } from "../../../services/analytics";
import { useAchievements } from "../../../hooks/useAchievements";
import { E2E_IOS_PROFILE_ID } from "../../../util/e2eAccounts";
import { DateFilter } from "../../../types";
import NextGoalCard from "../NextGoalCard";

const mockNavigation = createNavigationMock();
const mockTakeNew = jest.fn();
let mockUserId = 1;
let mockDate: DateFilter = null;
let mockTerritory: number | null = null;

const goal = {
  code: "species:100",
  chain: "species",
  level: 100,
  value: 97,
  title: "100 species",
  hint: "3 more species to go",
};
const earned = (code: string, title: string) => ({
  code,
  chain: "species",
  level: 50,
  title,
  achieved_at: "2026-05-10T00:00:00Z",
  is_new: true,
});

const answer = (data: unknown) =>
  (useAchievements as jest.Mock).mockReturnValue({ data });

beforeEach(() => {
  jest.clearAllMocks();
  mockUserId = 1;
  mockDate = null;
  mockTerritory = null;
  mockTakeNew.mockReturnValue([]);
  answer({ goals: [goal], nearest: "species:100", achieved: [] });
});

it("shows how much is left to the nearest goal", async () => {
  await render(<NextGoalCard isFocused />);

  expect(screen.getByText("100 species")).toBeTruthy();
  expect(screen.getByText("3 more species to go")).toBeTruthy();
  expect(screen.getByText("next_goal")).toBeTruthy();
  // The outline of the badge, not a second bar next to the checklist's.
  expect(
    screen.getByTestId("achievement-badge-progress-species-100", {
      includeHiddenElements: true,
    }),
  ).toBeTruthy();
});

it("is about the country of the filter this year", async () => {
  mockTerritory = 7;
  mockDate = { type: "this_year" };
  const year = new Date().getFullYear();
  answer({
    goals: [goal],
    nearest: "species:100",
    achieved: [],
    country_goals: {
      7: {
        ...goal,
        code: `country_year_species:${year}:7:150`,
        chain: "country_year_species",
        title: `150 species in ${year}`,
      },
    },
  });
  await render(<NextGoalCard isFocused />);

  expect(screen.getByText("next_goal · Belarus")).toBeTruthy();
  expect(screen.getByText(`150 species in ${year}`)).toBeTruthy();
});

it("says that the country of the filter does not matter", async () => {
  mockTerritory = 7;
  await render(<NextGoalCard isFocused />);
  expect(screen.getByText("next_goal · all_countries")).toBeTruthy();
});

it("follows the period filter", async () => {
  mockDate = { type: "this_year" };
  const year = new Date().getFullYear();
  const yearGoal = {
    ...goal,
    code: `year_species:${year}:50`,
    chain: "year_species",
    title: `50 species in ${year}`,
  };
  answer({ goals: [goal, yearGoal], nearest: "species:100", achieved: [] });
  await render(<NextGoalCard isFocused />);

  expect(screen.getByText(`50 species in ${year}`)).toBeTruthy();
  expect(screen.queryByText("100 species")).toBeNull();
});

it("leads to the achievements", async () => {
  await render(<NextGoalCard isFocused />);
  await fireEvent.press(screen.getByTestId("next-goal-card"));

  expect(mockNavigation.navigate).toHaveBeenCalledWith("Achievements");
  expect(track).toHaveBeenCalledWith("next_goal_tapped", { chain: "species" });
});

it("is hidden while loading and for a newcomer", async () => {
  answer(undefined);
  const { rerender } = await render(<NextGoalCard isFocused />);
  expect(screen.queryByTestId("next-goal-card")).toBeNull();

  answer({ goals: [goal], nearest: null, achieved: [] });
  await rerender(<NextGoalCard isFocused />);
  expect(screen.queryByTestId("next-goal-card")).toBeNull();
});

it("stays as the way to the screen when there is no goal to offer", async () => {
  answer({ goals: [], nearest: null, achieved: [earned("species:50", "50")] });
  await render(<NextGoalCard isFocused />);
  expect(screen.getByText("achievements")).toBeTruthy();
});

it("shows the chosen goal under any filter", async () => {
  mockTerritory = 7;
  mockDate = { type: "this_year" };
  const families = {
    ...goal,
    code: "families:25",
    chain: "families",
    title: "25 bird families",
  };
  answer({
    goals: [goal, families],
    nearest: "species:100",
    main_goal: "families",
    achieved: [],
  });
  await render(<NextGoalCard isFocused />);

  expect(screen.getByText("25 bird families")).toBeTruthy();
  expect(screen.getByText("next_goal · all_countries")).toBeTruthy();
});

it("switched off: no card, but a new achievement is still announced", async () => {
  mockTakeNew.mockReturnValue([earned("species:50", "50 species")]);
  answer({
    goals: [goal],
    nearest: "species:100",
    main_goal: "none",
    achieved: [earned("species:50", "50 species")],
  });
  await render(<NextGoalCard isFocused />);

  expect(screen.queryByTestId("next-goal-card")).toBeNull();
  expect(Toast.show).toHaveBeenCalledTimes(1);
});

it("announces a new achievement; a tap opens it", async () => {
  mockTakeNew.mockReturnValue([earned("species:50", "50 species")]);
  await render(<NextGoalCard isFocused />);

  expect(Toast.show).toHaveBeenCalledTimes(1);
  const options = (Toast.show as jest.Mock).mock.calls[0][0];
  expect(options).toMatchObject({ text1: "achievement_new", text2: "50 species" });

  options.onPress();
  expect(mockNavigation.navigate).toHaveBeenCalledWith("Achievements", {
    highlightId: "species:50",
  });
});

it("several at once are one toast", async () => {
  mockTakeNew.mockReturnValue([
    earned("species:50", "50 species"),
    earned("weeks:4", "4 weeks in a row"),
  ]);
  await render(<NextGoalCard isFocused />);

  expect(Toast.show).toHaveBeenCalledTimes(1);
  expect((Toast.show as jest.Mock).mock.calls[0][0]).toMatchObject({
    text1: 'achievements_new_count:{"count":2}',
    text2: "50 species, 4 weeks in a row",
  });
});

it("says nothing behind another screen", async () => {
  mockTakeNew.mockReturnValue([earned("species:50", "50 species")]);
  await render(<NextGoalCard isFocused={false} />);
  expect(mockTakeNew).not.toHaveBeenCalled();
  expect(Toast.show).not.toHaveBeenCalled();
});

it("no toast on the e2e accounts", async () => {
  mockUserId = E2E_IOS_PROFILE_ID;
  mockTakeNew.mockReturnValue([earned("species:50", "50 species")]);
  await render(<NextGoalCard isFocused />);
  expect(mockTakeNew).toHaveBeenCalled();
  expect(Toast.show).not.toHaveBeenCalled();
});

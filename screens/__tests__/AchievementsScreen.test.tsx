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
jest.mock("../../components/ui/Layout", () => {
  const { View } = require("react-native");
  return {
    __esModule: true,
    default: ({ children }: { children: import("react").ReactNode }) => (
      <View>{children}</View>
    ),
  };
});
jest.mock("../../components/ui/Skeleton", () => {
  const { Text } = require("react-native");
  return { ListSkeleton: () => <Text>skeleton</Text> };
});
jest.mock("../../components/Error/ErrorOverlay", () => {
  const { Text } = require("react-native");
  return {
    __esModule: true,
    default: ({ onPress }: { onPress: () => void }) => (
      <Text onPress={onPress}>error</Text>
    ),
  };
});
jest.mock("@react-navigation/native", () => ({
  useRoute: () => ({ params: mockParams }),
}));
jest.mock("../../store/filters-context", () => ({
  useFilters: () => ({ date: mockDate, territory: mockTerritory }),
}));
jest.mock("../../hooks/useDropdownQuery", () => ({
  useDropdownQuery: () => ({ query: { data: new Map([[7, "Belarus"]]) } }),
}));
jest.mock("../../store/language-context", () => ({
  useLanguage: () => ({ language: "en" }),
}));
jest.mock("../../util/fetches", () => ({ fetchMyCountries: jest.fn() }));
jest.mock("@expo/vector-icons", () => ({
  Ionicons: () => null,
  MaterialCommunityIcons: () => null,
}));
jest.mock("../../services/bottomSheet", () => ({
  BottomSheet: { showContent: jest.fn() },
}));
jest.mock("@gorhom/bottom-sheet", () => {
  const { ScrollView } = require("react-native");
  return { BottomSheetScrollView: ScrollView };
});
jest.mock("../../hooks/useAchievements", () => ({
  useAchievements: () => mockQuery,
  useTakeNewAchievements: () => mockTakeNew,
  useSetMainGoal: () => ({ mutate: mockSetMainGoal }),
}));
jest.mock("../../services/analytics", () => ({ track: jest.fn() }));

import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { ScrollView } from "react-native";

import { track } from "../../services/analytics";
import { BottomSheet } from "../../services/bottomSheet";
import { mockColors } from "../mockTheme";
import { DateFilter } from "../../types";
import AchievementsScreen from "../AchievementsScreen";

const mockTakeNew = jest.fn();
const mockSetMainGoal = jest.fn();
const refetch = jest.fn(async () => {});
let mockParams: { highlightId?: string } | undefined;
let mockQuery: Record<string, unknown>;
let mockDate: DateFilter;
let mockTerritory: number | null;

const goal = (chain: string, level: number, value: number) => ({
  code: `${chain}:${level}`,
  chain,
  level,
  value,
  title: `${level} ${chain}`,
  hint: `${level - value} to go`,
});
const earned = (code: string, is_new = false) => ({
  code,
  chain: code.split(":")[0],
  level: Number(code.split(":")[1]),
  title: `title ${code}`,
  achieved_at: "2019-05-14T00:00:00+03:00",
  is_new,
});

const data = {
  goals: [goal("species", 300, 12), goal("weeks", 4, 3)],
  nearest: "weeks:4",
  achieved: [earned("species:10"), earned("species:1")],
};

const HIGHLIGHTED = { borderColor: mockColors.main100 };

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = undefined;
  mockDate = null;
  mockTerritory = null;
  mockTakeNew.mockReturnValue([]);
  mockQuery = { data, isLoading: false, isError: false, refetch };
});

it("puts the nearest goal first and lists what is earned with its date", async () => {
  await render(<AchievementsScreen />);

  expect(
    screen.getAllByTestId(/^goal-(species|weeks)$/).map((row) => row.props.testID),
  ).toEqual(["goal-weeks", "goal-species"]);
  expect(screen.getByText("title species:10")).toBeTruthy();
  expect(screen.getAllByText(/2019/)).toHaveLength(1);
  expect(track).toHaveBeenCalledWith("achievements_viewed");
});

it("starts with the goal of the year when the period filter is that year", async () => {
  mockDate = { type: "year", year: 2026 };
  const yearGoal = {
    ...goal("year_species", 50, 0),
    code: "year_species:2026:50",
  };
  mockQuery.data = { ...data, goals: [...data.goals, yearGoal] };
  await render(<AchievementsScreen />);

  expect(
    screen.getAllByTestId(/^goal-(species|weeks|year_species)$/).map((row) => row.props.testID),
  ).toEqual(["goal-year_species", "goal-species", "goal-weeks"]);
});

it("adds the goal of the country on top, with its name", async () => {
  mockDate = { type: "year", year: 2026 };
  mockTerritory = 7;
  mockQuery.data = {
    ...data,
    country_goals: {
      7: {
        ...goal("country_year_species", 50, 12),
        code: "country_year_species:2026:7:50",
      },
    },
  };
  await render(<AchievementsScreen />);

  expect(
    screen.getAllByTestId(/^goal-(species|weeks|country_year_species)$/).map((row) => row.props.testID),
  ).toEqual(["goal-country_year_species", "goal-species", "goal-weeks"]);
  expect(screen.getByText("50 country_year_species · Belarus")).toBeTruthy();
});

it("a chain this build does not know is still shown", async () => {
  mockQuery.data = { ...data, goals: [goal("owls", 5, 1)], nearest: null };
  await render(<AchievementsScreen />);
  expect(screen.getByTestId("achievement-badge-owls-5", { includeHiddenElements: true })).toBeTruthy();
});

it("nothing earned yet", async () => {
  mockQuery.data = { ...data, achieved: [] };
  await render(<AchievementsScreen />);
  expect(screen.getByText("achievements_empty")).toBeTruthy();
});

it("scrolls to the achievement of the notification, once", async () => {
  mockParams = { highlightId: "weeks:4" };
  mockQuery.data = { ...data, achieved: [...data.achieved, earned("weeks:4")] };
  const scrollTo = jest.fn();
  // The instance behind the ref comes from RN's own jest mock.
  const spy = jest
    .spyOn(ScrollView.prototype ?? {}, "scrollTo")
    .mockImplementation(scrollTo);
  await render(<AchievementsScreen />);

  const row = screen.getByTestId("achievement-weeks:4");
  expect(row).toHaveStyle(HIGHLIGHTED);
  expect(screen.getByTestId("achievement-species:10")).not.toHaveStyle(HIGHLIGHTED);

  const layout = { nativeEvent: { layout: { y: 500, x: 0, width: 1, height: 1 } } };
  await fireEvent(row, "layout", layout);
  await fireEvent(row, "layout", layout);
  expect(scrollTo).toHaveBeenCalledTimes(1);
  expect(scrollTo).toHaveBeenCalledWith({ y: 440 });
  spy.mockRestore();
});

it("one card per chain: a tap opens the levels before the last one", async () => {
  await render(<AchievementsScreen />);
  expect(screen.queryByText("title species:1")).toBeNull();

  await fireEvent.press(screen.getByTestId("achievement-toggle-species"));
  expect(screen.getByText("title species:1")).toBeTruthy();
  expect(screen.getAllByText(/2019/)).toHaveLength(2);

  await fireEvent.press(screen.getByTestId("achievement-toggle-species"));
  expect(screen.queryByText("title species:1")).toBeNull();
});

it("nothing to open where a single level is earned", async () => {
  mockQuery.data = { ...data, achieved: [earned("species:10")] };
  await render(<AchievementsScreen />);
  expect(screen.queryByTestId("achievement-toggle-species")).toBeNull();
});

it("a notification about a level inside opens its card", async () => {
  mockParams = { highlightId: "species:1" };
  await render(<AchievementsScreen />);
  expect(screen.getByTestId("achievement-species:10")).toHaveStyle(HIGHLIGHTED);
  expect(screen.getByTestId("achievement-level-species:1")).toBeTruthy();
});

it("chooses the goal for the main screen", async () => {
  await render(<AchievementsScreen />);
  expect(screen.getByText("main_goal_auto")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("main-goal-picker"));

  const { renderContent } = (BottomSheet.showContent as jest.Mock).mock.calls[0][0];
  const dismiss = jest.fn();
  await render(renderContent(dismiss));
  expect(screen.getByTestId("main-goal-option-0-checked")).toBeTruthy();

  // What is chosen already is not sent again.
  await fireEvent.press(screen.getByTestId("main-goal-option-0"));
  expect(mockSetMainGoal).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText("300 species"));
  expect(mockSetMainGoal).toHaveBeenLastCalledWith("species");
  await fireEvent.press(screen.getByText("main_goal_none"));
  expect(mockSetMainGoal).toHaveBeenLastCalledWith("none");
  expect(dismiss).toHaveBeenCalledTimes(3);
});

it("puts the chosen goal first", async () => {
  mockQuery.data = { ...data, main_goal: "species" };
  await render(<AchievementsScreen />);

  expect(
    screen.getAllByTestId(/^goal-(species|weeks)$/).map((row) => row.props.testID),
  ).toEqual(["goal-species", "goal-weeks"]);
  // The row of the choice, and the goal itself.
  expect(screen.getAllByText("300 species")).toHaveLength(2);
});

it("keeps the new ones marked after the server has been told", async () => {
  mockTakeNew.mockReturnValueOnce([earned("species:10", true)]);
  const { rerender } = await render(<AchievementsScreen />);
  expect(screen.getByTestId("achievement-species:10")).toHaveStyle(HIGHLIGHTED);

  mockQuery = { ...mockQuery, data: { ...data } };
  await rerender(<AchievementsScreen />);
  expect(screen.getByTestId("achievement-species:10")).toHaveStyle(HIGHLIGHTED);
});

it("skeleton, then an error with a retry", async () => {
  mockQuery = { data: undefined, isLoading: true, isError: false, refetch };
  const { rerender } = await render(<AchievementsScreen />);
  expect(screen.getByText("skeleton")).toBeTruthy();

  mockQuery = { data: undefined, isLoading: false, isError: true, refetch };
  await rerender(<AchievementsScreen />);
  await act(async () => {
    fireEvent.press(screen.getByText("error"));
  });
  expect(refetch).toHaveBeenCalled();
});

it("keeps the cached list when a refetch fails", async () => {
  mockQuery = { data, isLoading: false, isError: true, refetch };
  await render(<AchievementsScreen />);
  expect(screen.getByTestId("achievements-list")).toBeTruthy();
});

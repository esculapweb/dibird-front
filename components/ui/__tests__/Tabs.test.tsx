jest.mock("../../../store/theme-context", () => ({
  useTheme: () => require("../../../screens/mockTheme").mockUseTheme(),
}));
const mockInsets = { top: 0, bottom: 0, left: 0, right: 0 };
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => mockInsets,
}));
jest.mock("@expo/vector-icons", () => {
  const { Text } = require("react-native");
  return {
    Ionicons: ({ name, testID }: { name: string; testID?: string }) => (
      <Text testID={testID ?? `icon-${name}`}>{name}</Text>
    ),
  };
});
jest.mock("expo-haptics", () => ({ selectionAsync: jest.fn() }));
let mockCompactHeight = false;
jest.mock("../../../hooks/useIsCompactHeight", () => ({
  useIsCompactHeight: () => mockCompactHeight,
}));

import { Platform, StyleSheet } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import * as Haptics from "expo-haptics";
import Tabs from "../Tabs";
import { TabOption } from "../../../types";

const TAB_OPTIONS: TabOption[] = [
  { value: "seen", icon: "eye", iconInactive: "eye-outline", labelKey: "Seen" },
  { value: "unseen", icon: "eye-off", iconInactive: "eye-off-outline", labelKey: "Unseen", count: 3 },
  { value: "all", icon: "list", iconInactive: "list-outline", labelKey: "All", count: 42 },
];

const mockSetTabsMode = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  mockCompactHeight = false;
});

it("renders a label for every tab option", async () => {
  await render(<Tabs tabOptions={TAB_OPTIONS} tabsMode="seen" setTabsMode={mockSetTabsMode} />);
  expect(screen.getByText("Seen")).toBeOnTheScreen();
  expect(screen.getByText("Unseen")).toBeOnTheScreen();
  expect(screen.getByText("All")).toBeOnTheScreen();
});

it("shows the active icon for the current mode and the inactive icon for the rest", async () => {
  await render(<Tabs tabOptions={TAB_OPTIONS} tabsMode="unseen" setTabsMode={mockSetTabsMode} />);
  expect(screen.getByText("eye-outline")).toBeOnTheScreen();
  expect(screen.getByText("eye-off")).toBeOnTheScreen();
  expect(screen.getByText("list-outline")).toBeOnTheScreen();
});

it("shows a count badge only for options that have one", async () => {
  await render(<Tabs tabOptions={TAB_OPTIONS} tabsMode="seen" setTabsMode={mockSetTabsMode} />);
  expect(screen.getByText("3")).toBeOnTheScreen();
  expect(screen.getByText("42")).toBeOnTheScreen();
});

it("caps a very large count at '999+'", async () => {
  const options: TabOption[] = [
    { value: "all", icon: "list", iconInactive: "list-outline", labelKey: "All", count: 1000 },
  ];
  await render(<Tabs tabOptions={options} tabsMode="all" setTabsMode={mockSetTabsMode} />);
  expect(screen.getByText("999+")).toBeOnTheScreen();
});

it("fires a haptic and switches mode when a tab is pressed", async () => {
  await render(<Tabs tabOptions={TAB_OPTIONS} tabsMode="seen" setTabsMode={mockSetTabsMode} />);
  await fireEvent.press(screen.getByText("Unseen"));

  expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
  expect(mockSetTabsMode).toHaveBeenCalledWith("unseen");
});

describe("phone landscape", () => {
  it("stacks icon, label and count in portrait", async () => {
    await render(<Tabs tabOptions={TAB_OPTIONS} tabsMode="seen" setTabsMode={mockSetTabsMode} />);
    expect(screen.getByTestId("tab-seen")).not.toHaveStyle({ flexDirection: "row" });
  });

  it("puts icon, label and count in one row so the bar takes less height", async () => {
    mockCompactHeight = true;
    await render(<Tabs tabOptions={TAB_OPTIONS} tabsMode="seen" setTabsMode={mockSetTabsMode} />);
    expect(screen.getByTestId("tab-seen")).toHaveStyle({ flexDirection: "row" });
    expect(screen.getByTestId("tab-all")).toHaveStyle({ flexDirection: "row" });
  });
});

describe("system bar under the tabs", () => {
  const originalOS = Platform.OS;
  afterEach(() => {
    Platform.OS = originalOS;
    mockInsets.bottom = 0;
  });

  // Three-button navigation is an opaque 48dp bar: anything less than the full
  // inset and it cuts the labels.
  it.each([
    ["android", 48, 48],
    ["ios", 34, 26],
  ] as const)("%s: a %i inset leaves %i under the labels", async (os, inset, expected) => {
    Platform.OS = os;
    mockInsets.bottom = inset;
    await render(<Tabs tabOptions={TAB_OPTIONS} tabsMode="seen" setTabsMode={jest.fn()} />);

    const bar = screen.getByTestId("tab-seen").parent!;
    expect(StyleSheet.flatten(bar.props.style).paddingBottom).toBe(expected);
  });
});

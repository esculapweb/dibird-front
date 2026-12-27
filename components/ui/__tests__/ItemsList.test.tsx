// Mutable so a test can put the screen under a home indicator / nav bar.
let mockInsets = { top: 0, bottom: 0, left: 0, right: 0 };
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => mockInsets,
}));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));
jest.mock("../../../store/theme-context", () => ({
  useTheme: () => require("../../../screens/mockTheme").mockUseTheme(),
}));
jest.mock("../../Empty/EmptyState", () => {
  const { Text } = require("react-native");
  return {
    __esModule: true,
    default: ({ message }: { message: string }) => <Text>{message}</Text>,
  };
});

import { render, screen } from "@testing-library/react-native";
import { StyleSheet, Text } from "react-native";
import ItemsList from "../ItemsList";

const renderList = (props: Record<string, unknown> = {}) =>
  render(
    <ItemsList
      data={[{ id: 1 }]}
      renderItem={({ item }: { item: { id: number } }) => (
        <Text>{`row ${item.id}`}</Text>
      )}
      keyExtractor={(item: { id: number }) => String(item.id)}
      {...props}
    />,
  );

const listProps = () => screen.getByTestId("items-list").props;

it("renders its rows", async () => {
  await renderList();

  expect(screen.getByText("row 1")).toBeOnTheScreen();
});

it("takes a tap on a row while the search field still has focus", async () => {
  // Without this the first tap is spent dismissing the keyboard and looks
  // like it did nothing.
  await renderList();

  expect(listProps().keyboardShouldPersistTaps).toBe("handled");
});

it("has no refresh control unless the screen asked for one", async () => {
  await renderList();

  expect(listProps().refreshControl).toBeUndefined();
});

it("pulls to refresh when the screen passes a handler", async () => {
  const onRefresh = jest.fn();

  await renderList({ onRefresh, isRefreshing: true });

  const control = listProps().refreshControl;
  expect(control.props.refreshing).toBe(true);
  await control.props.onRefresh();
  expect(onRefresh).toHaveBeenCalledTimes(1);
});

it("shows the spinner only while the refresh is running", async () => {
  const onRefresh = jest.fn();

  await renderList({ onRefresh });

  expect(listProps().refreshControl.props.refreshing).toBe(false);
});

describe("as a grid", () => {
  const ITEMS = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];
  // Host tree: Text → cell View → row View (FlatList's own, per row).
  const cellOf = (text: string) => screen.getByText(text).parent!;
  const rowOf = (text: string) => cellOf(text).parent!;

  it("puts as many items in a row as there are columns", async () => {
    await renderList({ data: ITEMS, numColumns: 3 });

    expect(rowOf("row 1")).toBe(rowOf("row 3"));
    expect(rowOf("row 4")).not.toBe(rowOf("row 1"));
  });

  it("gives each item a cell of an equal share of the row", async () => {
    // A fixed width, not flex: 1 — a half-empty last row keeps its tiles the
    // size of every other row's.
    await renderList({ data: ITEMS, numColumns: 4 });

    expect(StyleSheet.flatten(cellOf("row 1").props.style).width).toBe("25%");
  });

  it("leaves the rows unwrapped by default", async () => {
    await renderList();

    expect(
      StyleSheet.flatten(cellOf("row 1").props.style)?.width,
    ).toBeUndefined();
  });
});

describe("in sections", () => {
  const ITEMS = [
    { id: 1, family: "a" },
    { id: 2, family: "a" },
    { id: 3, family: "a" },
    { id: 4, family: "a" },
    { id: 5, family: "b" },
    { id: 6, family: null },
  ];
  const getSection = ({ family }: { family: string | null }) =>
    family ? { key: family, title: `Family ${family}` } : null;
  const rowOf = (text: string) => screen.getByText(text).parent!.parent!;

  it("heads each group with its title and size", async () => {
    await renderList({ data: ITEMS, numColumns: 3, getSection });

    expect(screen.getByText("Family a")).toBeOnTheScreen();
    expect(screen.getByText("4")).toBeOnTheScreen();
    expect(screen.getByText("Family b")).toBeOnTheScreen();
    expect(screen.getAllByTestId(/^section-/)).toHaveLength(2);
    expect(screen.getByText("row 6")).toBeOnTheScreen();
  });

  it("starts every group on a row of its own", async () => {
    await renderList({ data: ITEMS, numColumns: 3, getSection });

    expect(rowOf("row 1")).toBe(rowOf("row 3"));
    expect(rowOf("row 4")).not.toBe(rowOf("row 1"));
    expect(rowOf("row 5")).not.toBe(rowOf("row 4"));
  });

  it("goes back to a plain grid when the sections are dropped", async () => {
    // FlatList throws when numColumns changes on a mounted list.
    const props = {
      data: ITEMS,
      numColumns: 3,
      renderItem: ({ item }: { item: { id: number } }) => (
        <Text>{`row ${item.id}`}</Text>
      ),
      keyExtractor: (item: { id: number }) => String(item.id),
    };
    const { rerender } = await render(
      <ItemsList {...props} getSection={getSection} />,
    );
    await rerender(<ItemsList {...props} />);

    expect(screen.queryByText("Family a")).toBeNull();
    expect(screen.getByText("row 6")).toBeOnTheScreen();
  });
});

describe("bottomInset", () => {
  afterEach(() => {
    mockInsets = { top: 0, bottom: 0, left: 0, right: 0 };
  });

  it("ends the list clear of the home indicator / nav bar when asked", async () => {
    mockInsets = { top: 0, bottom: 24, left: 0, right: 0 };

    await renderList({ bottomInset: true });

    expect(StyleSheet.flatten(listProps().contentContainerStyle).paddingBottom).toBe(32);
  });

  it("leaves the inset to a tab bar below the list by default", async () => {
    mockInsets = { top: 0, bottom: 24, left: 0, right: 0 };

    await renderList();

    expect(StyleSheet.flatten(listProps().contentContainerStyle).paddingBottom).toBeUndefined();
  });
});

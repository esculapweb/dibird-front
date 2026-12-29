jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));
jest.mock("../../../store/theme-context", () => ({
  useTheme: () => require("../../../screens/mockTheme").mockUseTheme(),
}));
jest.mock("@expo/vector-icons", () => {
  const { Text } = require("react-native");
  return {
    Ionicons: ({ name, testID }: { name: string; testID?: string }) => (
      <Text testID={testID ?? `icon-${name}`}>{name}</Text>
    ),
  };
});

import { fireEvent, render, screen } from "@testing-library/react-native";
import IconsHeader from "../IconsHeader";

const mockOnExtra = jest.fn();
const mockOnFilter = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
});

it("renders nothing when no handlers/extra buttons are given", async () => {
  await render(<IconsHeader />);
  expect(screen.queryByText("options-outline")).not.toBeOnTheScreen();
});

it("renders the filter icon when its handler is provided", async () => {
  await render(<IconsHeader onFilterPress={mockOnFilter} />);

  expect(screen.getByText("options-outline")).toBeOnTheScreen();
});

it("has no built-in share button — sharing lives in the overflow menu", async () => {
  await render(<IconsHeader onFilterPress={mockOnFilter} />);

  // Icons show no text, so only the unmistakable ones stay in the header
  // (filter, edit, save); sharing goes under "⋯", where it has a name.
  expect(screen.queryByText("share-social-outline")).not.toBeOnTheScreen();
});

it("calls the handler when the filter icon is pressed", async () => {
  await render(<IconsHeader onFilterPress={mockOnFilter} />);

  await fireEvent.press(screen.getByText("options-outline"));
  expect(mockOnFilter).toHaveBeenCalledTimes(1);
});

it("swaps the filter icon to the filled variant when there are active filters", async () => {
  await render(<IconsHeader onFilterPress={mockOnFilter} hasActiveFilters />);

  expect(screen.getByText("options")).toBeOnTheScreen();
  expect(screen.queryByText("options-outline")).not.toBeOnTheScreen();
});

it("names the filter button and says when filters are applied", async () => {
  const { rerender } = await render(<IconsHeader onFilterPress={mockOnFilter} />);
  expect(screen.getByRole("button", { name: "filters" })).toBeOnTheScreen();

  await rerender(<IconsHeader onFilterPress={mockOnFilter} hasActiveFilters />);
  expect(screen.getByRole("button", { name: "filters_on" })).toBeOnTheScreen();
});

it("passes the name of an extra button through", async () => {
  await render(
    <IconsHeader
      headerRightEnd={[
        {
          condition: true,
          icon: "trash",
          accessibilityLabel: "Delete",
          onPress: mockOnExtra,
        },
      ]}
    />,
  );

  expect(screen.getByRole("button", { name: "Delete" })).toBeOnTheScreen();
});

describe("condition filtering (not just disabled)", () => {
  it("does not render extra buttons whose condition is false, rather than rendering them disabled", async () => {
    await render(
      <IconsHeader
        headerRightBeginning={[
          { condition: false, icon: "trash", accessibilityLabel: "Delete", onPress: mockOnExtra, testID: "delete-btn" },
        ]}
      />,
    );

    expect(screen.queryByTestId("delete-btn")).not.toBeOnTheScreen();
  });

  it("renders extra buttons whose condition is true", async () => {
    await render(
      <IconsHeader
        headerRightEnd={[
          { condition: true, icon: "trash", accessibilityLabel: "Delete", onPress: mockOnExtra, testID: "delete-btn" },
        ]}
      />,
    );

    expect(screen.getByTestId("delete-btn")).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId("delete-btn"));
    expect(mockOnExtra).toHaveBeenCalledTimes(1);
  });
});

it("places headerRightBeginning before and headerRightEnd after the built-in icons", async () => {
  await render(
    <IconsHeader
      onFilterPress={mockOnFilter}
      headerRightBeginning={[{ condition: true, icon: "arrow-back", accessibilityLabel: "Back", onPress: jest.fn(), testID: "begin-btn" }]}
      headerRightEnd={[{ condition: true, icon: "arrow-forward", accessibilityLabel: "Forward", onPress: jest.fn(), testID: "end-btn" }]}
    />,
  );

  const order = screen.getAllByTestId(/^icon-/).map((el) => el.children[0]);
  expect(order).toEqual(["arrow-back", "options-outline", "arrow-forward"]);
});

it("tolerates non-array headerRightBeginning/headerRightEnd without crashing", async () => {
  await render(
    <IconsHeader
      onFilterPress={mockOnFilter}
      // @ts-expect-error deliberately passing a non-array to test the Array.isArray guard
      headerRightBeginning={null}
      // @ts-expect-error deliberately passing a non-array to test the Array.isArray guard
      headerRightEnd={{}}
    />,
  );

  expect(screen.getByText("options-outline")).toBeOnTheScreen();
});

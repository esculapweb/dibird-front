// ListScreen statically imports FilterSheetContent (only ever invoked as a
// renderContent callback passed to the mocked BottomSheet.showContent below,
// never actually rendered here) which transitively pulls in
// store/language-context.tsx's real AsyncStorage import — same jest.mock
// gap as util/__tests__/auth.test.ts (jest.config.js's setupFiles path only
// evaluates the async-storage mock without wiring it up as a replacement).
jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);
// Same transitive chain also reaches store/filters-context.tsx ->
// store/profile-context.tsx -> drizzle-orm/expo-sqlite's useLiveQuery,
// which needs expo-sqlite -> expo-asset (unresolvable here, same class of
// issue as the AsyncStorage one above) — mocked the same way
// store/__tests__/profile-context.test.tsx already does.
jest.mock("drizzle-orm/expo-sqlite", () => ({
  useLiveQuery: jest.fn(() => ({ data: [], updatedAt: 0 })),
}));
jest.mock("../../services/db/client", () => ({
  db: {},
  sqliteDb: {},
  runMigrations: jest.fn(async () => {}),
}));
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
let mockCompactHeight = false;
jest.mock("../../hooks/useIsCompactHeight", () => ({
  useIsCompactHeight: () => mockCompactHeight,
}));
// Mutable so a test can put the screen in landscape, next to a side cutout.
let mockInsets = { top: 0, bottom: 0, left: 0, right: 0 };
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => mockInsets,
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
jest.mock("../../hooks/useSyncedFilters", () => ({
  useSyncedFilters: jest.fn(),
}));
jest.mock("../../hooks/useList", () => ({
  useList: jest.fn(),
}));
jest.mock("../../services/bottomSheet", () => ({
  BottomSheet: { showContent: jest.fn() },
}));
// FilterChips pulls in useFilterLabels -> language-context/location-context/
// useDropdownQuery — a separately-testable widget unrelated to ListScreen's
// own "render it only when hasActiveFilters" responsibility.
jest.mock("../../components/Filters/FilterChips", () => {
  const { Text, TouchableOpacity } = require("react-native");
  return {
    __esModule: true,
    default: ({ onEdit }: { onEdit?: (key: string) => void }) => (
      <TouchableOpacity testID="chip-species" onPress={() => onEdit?.("species")}>
        <Text>filter-chips</Text>
      </TouchableOpacity>
    ),
  };
});
// IconsHeader/IconButton's Pressable didn't reliably respect fireEvent.press
// in earlier screen tests (see ObservationEditorScreen.test.tsx) — stub
// with plain TouchableOpacity buttons exposing the callbacks ListScreen
// itself is responsible for wiring.
jest.mock("../../components/ui/IconsHeader", () => {
  const { TouchableOpacity, Text } = require("react-native");
  return {
    __esModule: true,
    default: ({ onFilterPress, headerRightEnd = [] }: {
      onFilterPress?: () => void;
      headerRightEnd?: Array<{
        condition: boolean;
        onPress: () => void;
        testID?: string;
      }>;
    }) => (
      <>
        <TouchableOpacity testID="filter-btn" onPress={onFilterPress}>
          <Text>filter</Text>
        </TouchableOpacity>
        {headerRightEnd
          .filter((btn) => btn.condition)
          .map((btn) => (
            <TouchableOpacity
              key={btn.testID}
              testID={btn.testID}
              onPress={btn.onPress}
            >
              <Text>{btn.testID}</Text>
            </TouchableOpacity>
          ))}
      </>
    ),
  };
});

import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { Text } from "react-native";
import { useSyncedFilters } from "../../hooks/useSyncedFilters";
import { useList } from "../../hooks/useList";
import { BottomSheet } from "../../services/bottomSheet";
import { createNavigationMock } from "../test-utils";
import ListScreen from "../ListScreen";

type Item = { id: number; name: string };

const mockNavigation = createNavigationMock();
const mockRefetch = jest.fn();
const mockFetchNextPage = jest.fn();
const mockRemoveFilter = jest.fn();
const mockHandleClearFilters = jest.fn();
const mockHandleClearFiltersSearch = jest.fn();
const mockSetSort = jest.fn();
const mockFetchFunction = jest.fn();

const page = (results: Item[], overrides: Record<string, unknown> = {}) => ({
  results,
  pagination: { count: results.length, current: 1, final: 1, next: null, ...overrides },
});

const mockFilters = (overrides: Record<string, unknown> = {}) => {
  (useSyncedFilters as jest.Mock).mockReturnValue({
    filters: {},
    filtersLoaded: true,
    hasActiveFilters: false,
    removeFilter: mockRemoveFilter,
    filterHints: {},
    sort: "-date_time",
    setSort: mockSetSort,
    sortOptions: [],
    sortReady: true,
    search: "",
    setSearch: jest.fn(),
    debouncedSearch: "",
    isSearchActive: false,
    handleFiltersApplied: jest.fn(),
    handleClearFilters: mockHandleClearFilters,
    handleClearFiltersSearch: mockHandleClearFiltersSearch,
    ...overrides,
  });
};

const mockListQuery = (overrides: Record<string, unknown> = {}) => {
  (useList as jest.Mock).mockReturnValue({
    data: { pages: [page([{ id: 1, name: "Alpha" }])] },
    fetchNextPage: mockFetchNextPage,
    hasNextPage: false,
    isFetchingNextPage: false,
    isLoading: false,
    isError: false,
    error: null,
    refetch: mockRefetch,
    ...overrides,
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  mockFilters();
  mockListQuery();
});

const defaultProps = () => ({
  route: { name: "TestList" } as never,
  fetchFunction: mockFetchFunction,
  errorTitle: "list_error_title",
  renderItem: ({ item }: { item: Item }) => <Text>{item.name}</Text>,
  noItems: { icon: "list-outline" as const, message: "no_items" },
  title: "List Title",
});

const renderHeaderRight = async () => {
  const headerRight = (mockNavigation.setOptions as jest.Mock).mock.calls
    .map((call) => call[0].headerRight)
    .filter(Boolean)
    .at(-1);
  await render(headerRight());
};

const renderHeaderTitle = async () => {
  const headerTitle = (mockNavigation.setOptions as jest.Mock).mock.calls
    .map((call) => call[0].headerTitle)
    .filter(Boolean)
    .at(-1);
  await render(headerTitle());
};

it("shows a skeleton while there's no data yet", async () => {
  mockListQuery({ data: undefined, isLoading: true });
  await render(<ListScreen {...defaultProps()} />);
  expect(screen.getByTestId("list-skeleton")).toBeOnTheScreen();
});

it("keeps topEl in place while the first page loads, so it doesn't jump", async () => {
  mockListQuery({ data: undefined, isLoading: true });
  await render(
    <ListScreen {...defaultProps()} topEl={<Text>view-switch</Text>} />,
  );
  expect(screen.getByText("view-switch")).toBeOnTheScreen();
  expect(screen.queryByTestId("items-list")).not.toBeOnTheScreen();
});

it("insets topEl from the screen edges like the rows, unless it is full-width", async () => {
  // Regression: the list/map switch was pressed against the screen edges.
  const props = { ...defaultProps(), topEl: <Text>view-switch</Text> };
  await render(<ListScreen {...props} />);
  expect(screen.getByTestId("list-top-el")).toHaveStyle({
    paddingHorizontal: 12,
  });

  await screen.unmount();
  await render(<ListScreen {...props} topElFullWidth />);
  expect(screen.getByTestId("list-top-el")).not.toHaveStyle({
    paddingHorizontal: 12,
  });
});

describe("phone landscape", () => {
  afterEach(() => {
    mockCompactHeight = false;
  });

  it("keeps topEl pinned above the list in portrait", async () => {
    await render(
      <ListScreen {...defaultProps()} topEl={<Text>view-switch</Text>} />,
    );
    expect(
      within(screen.getByTestId("items-list")).queryByText("view-switch"),
    ).not.toBeOnTheScreen();
    expect(screen.getByText("view-switch")).toBeOnTheScreen();
    expect(screen.queryByTestId("list-controls-row")).not.toBeOnTheScreen();
  });

  it("moves topEl into the list header so it scrolls away", async () => {
    mockCompactHeight = true;
    await render(
      <ListScreen {...defaultProps()} topEl={<Text>view-switch</Text>} />,
    );
    const list = within(screen.getByTestId("items-list"));
    expect(list.getByTestId("list-controls-row")).toBeOnTheScreen();
    expect(list.getByText("view-switch")).toBeOnTheScreen();
    expect(screen.getAllByText("view-switch")).toHaveLength(1);
  });

  // FlatList takes both forms of ListHeaderComponent. A component dropped in as
  // a child renders nothing: the diary lost its whole card in landscape.
  it.each([
    ["an element", <Text key="header">list-header</Text>],
    ["a component", () => <Text>list-header</Text>],
  ])("keeps a list header given as %s", async (_, listHeader) => {
    mockCompactHeight = true;
    await render(<ListScreen {...defaultProps()} listHeader={listHeader} />);
    expect(
      within(screen.getByTestId("items-list")).getByText("list-header"),
    ).toBeOnTheScreen();
  });

  it("keeps the controls pinned while the first page loads, so they don't jump", async () => {
    mockCompactHeight = true;
    mockListQuery({ data: undefined, isLoading: true });
    await render(
      <ListScreen {...defaultProps()} topEl={<Text>view-switch</Text>} />,
    );
    expect(screen.getByTestId("list-controls-row")).toBeOnTheScreen();
    expect(screen.getByText("view-switch")).toBeOnTheScreen();
    expect(screen.queryByTestId("items-list")).not.toBeOnTheScreen();
  });
});

it("shows an error overlay with retry when the first page fails and there's no data yet", async () => {
  mockListQuery({ data: undefined, isError: true, error: { message: "boom" } });
  await render(<ListScreen {...defaultProps()} />);

  expect(screen.getByText("list_error_title")).toBeOnTheScreen();
  await fireEvent.press(screen.getByText("try_again"));
  expect(mockRefetch).toHaveBeenCalledTimes(1);
});

it("keeps showing already-loaded items instead of an error overlay when a load-more (page > 1) fetch fails", async () => {
  mockListQuery({ isError: true, error: { message: "boom" } });
  await render(<ListScreen {...defaultProps()} />);

  expect(screen.queryByText("list_error_title")).not.toBeOnTheScreen();
  expect(screen.getByText("Alpha")).toBeOnTheScreen();
});

it("renders items and de-duplicates repeated ids across pages", async () => {
  mockListQuery({
    data: {
      pages: [
        page([{ id: 1, name: "Alpha" }, { id: 2, name: "Beta" }]),
        page([{ id: 2, name: "Beta (stale)" }, { id: 3, name: "Gamma" }]),
      ],
    },
  });
  await render(<ListScreen {...defaultProps()} />);

  expect(screen.getByText("Alpha")).toBeOnTheScreen();
  expect(screen.getByText("Beta")).toBeOnTheScreen();
  expect(screen.queryByText("Beta (stale)")).not.toBeOnTheScreen();
  expect(screen.getByText("Gamma")).toBeOnTheScreen();
});

it("shows the empty state, switching message type based on active filters/search", async () => {
  mockListQuery({ data: { pages: [page([])] } });
  await render(<ListScreen {...defaultProps()} />);
  expect(screen.getByText("no_items")).toBeOnTheScreen();
});


// The filter sheet draws its own header inside its scroll view (#478): the
// sheet gets no `title`, and "Reset" is wired through FilterSheetContent.
const filterSheetPayload = () => {
  const payload = (BottomSheet.showContent as jest.Mock).mock.calls.at(-1)[0];
  return { payload, content: payload.renderContent(jest.fn()) };
};

describe("FAB", () => {
  it("renders and wires onAdd when provided", async () => {
    const onAdd = jest.fn();
    await render(
      <ListScreen {...defaultProps()} onAdd={onAdd} addLabel="Add diary" />,
    );
    await fireEvent.press(screen.getByRole("button", { name: "Add diary" }));
    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  it("is absent when onAdd is not provided", async () => {
    await render(<ListScreen {...defaultProps()} />);
    expect(screen.queryByTestId("list-add-button")).not.toBeOnTheScreen();
  });

  it("stacks a labeled secondary button above the add button", async () => {
    const onPress = jest.fn();
    await render(
      <ListScreen
        {...defaultProps()}
        onAdd={jest.fn()}
        secondaryFab={{
          icon: "mic",
          label: "Dictate",
          onPress,
          accessibilityLabel: "Dictate species names",
          testID: "secondary-fab",
        }}
      />,
    );
    const button = screen.getByTestId("secondary-fab");
    expect(screen.getByText("Dictate")).toBeOnTheScreen();
    expect(button).toHaveStyle({ bottom: 72 });
    expect(button.props.accessibilityLabel).toBe("Dictate species names");
    await fireEvent.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("puts the secondary button in the add button's place when there is none", async () => {
    await render(
      <ListScreen
        {...defaultProps()}
        secondaryFab={{
          icon: "mic",
          onPress: jest.fn(),
          accessibilityLabel: "Dictate",
          testID: "secondary-fab",
        }}
      />,
    );
    expect(screen.getByTestId("secondary-fab")).toHaveStyle({ bottom: 0 });
  });

  it("clears the side safe area in landscape", async () => {
    mockInsets = { top: 0, bottom: 21, left: 62, right: 62 };
    try {
      await render(<ListScreen {...defaultProps()} onAdd={jest.fn()} />);
      expect(screen.getByTestId("list-add-button")).toHaveStyle({
        right: 82,
        bottom: 21,
      });
    } finally {
      mockInsets = { top: 0, bottom: 0, left: 0, right: 0 };
    }
  });
});

describe("header badge", () => {
  it("defaults to the page's pagination.count", async () => {
    mockListQuery({ data: { pages: [page([{ id: 1, name: "Alpha" }], { count: 42 })] } });
    await render(<ListScreen {...defaultProps()} />);
    await renderHeaderTitle();
    expect(screen.getByText("42")).toBeOnTheScreen();
  });

  it("prefers customHeaderBadge over pagination.count", async () => {
    mockListQuery({ data: { pages: [page([{ id: 1, name: "Alpha" }], { count: 42 })] } });
    await render(
      <ListScreen {...defaultProps()} customHeaderBadge={() => "custom"} />,
    );
    await renderHeaderTitle();
    expect(screen.getByText("custom")).toBeOnTheScreen();
    expect(screen.queryByText("42")).not.toBeOnTheScreen();
  });

  it("shows no badge when showHeaderBadge is false and there's no customHeaderBadge", async () => {
    mockListQuery({ data: { pages: [page([{ id: 1, name: "Alpha" }], { count: 42 })] } });
    await render(<ListScreen {...defaultProps()} showHeaderBadge={false} />);
    await renderHeaderTitle();
    expect(screen.queryByText("42")).not.toBeOnTheScreen();
  });
});

describe("sort line", () => {
  const list = () => within(screen.getByTestId("items-list"));

  it("names the order inside the list and opens the sort sheet", async () => {
    await render(<ListScreen {...defaultProps()} />);

    expect(list().getByText("sort_date_newest")).toBeOnTheScreen();
    await fireEvent.press(list().getByTestId("sort-button"));
    expect(BottomSheet.showContent).toHaveBeenCalledWith(
      expect.objectContaining({ title: "sorting" }),
    );
  });

  it("is absent when allowSort is false", async () => {
    await render(<ListScreen {...defaultProps()} allowSort={false} />);
    expect(screen.queryByTestId("sort-button")).not.toBeOnTheScreen();
  });

  it("stays over an empty list", async () => {
    mockListQuery({ data: { pages: [page([])] } });
    await render(<ListScreen {...defaultProps()} />);
    expect(list().getByTestId("sort-button")).toBeOnTheScreen();
  });

  // Portrait used to hand the header to FlatList untouched; next to the line
  // it is a child, and a component is not a valid one (the diary passes one).
  it.each([
    ["an element", <Text key="header">list-header</Text>],
    ["a component", () => <Text>list-header</Text>],
  ])("goes under a list header given as %s", async (_, listHeader) => {
    await render(<ListScreen {...defaultProps()} listHeader={listHeader} />);
    expect(list().getByText("list-header")).toBeOnTheScreen();
    expect(list().getByTestId("sort-button")).toBeOnTheScreen();
  });
});

describe("header actions", () => {
  it("filter button opens the filter bottom sheet, wired to handleClearFilters as its reset", async () => {
    await render(<ListScreen {...defaultProps()} />);
    await renderHeaderRight();
    await fireEvent.press(screen.getByTestId("filter-btn"));
    const { payload, content } = filterSheetPayload();
    expect(payload.title).toBeUndefined();
    expect(content.props.onReset).toBe(mockHandleClearFilters);
  });

  // The header used to be handed to setOptions again on every render (its
  // dependency list named handleClearFilters, a fresh function each time), so
  // a tap could land on a button that had just been replaced — the icons
  // looked dead. These two pin the fix: the header stays put, and the openers
  // behind it still see the current state.
  it("does not hand the navigator a new header on a render that changes nothing about it", async () => {
    // mockFilters' shared jest.fn()s are stable, which the real
    // useSyncedFilters' callbacks are not — it builds fresh ones every render,
    // and that is exactly what the header effect must not key off. Reproduced
    // here with mockImplementation so the returned callbacks differ per call.
    (useSyncedFilters as jest.Mock).mockImplementation(() => ({
      filters: {},
      filtersLoaded: true,
      hasActiveFilters: false,
      removeFilter: mockRemoveFilter,
      filterHints: {},
      sort: null,
      setSort: mockSetSort,
      sortOptions: [],
      sortReady: true,
      search: "",
      setSearch: () => {},
      debouncedSearch: "",
      isSearchActive: false,
      handleFiltersApplied: () => {},
      handleClearFilters: () => {},
      handleClearFiltersSearch: mockHandleClearFiltersSearch,
    }));

    const view = await render(<ListScreen {...defaultProps()} />);
    const headerCount = () =>
      (mockNavigation.setOptions as jest.Mock).mock.calls.filter(
        (call) => call[0].headerRight,
      ).length;
    const before = headerCount();

    await view.rerender(<ListScreen {...defaultProps()} />);

    expect(headerCount()).toBe(before);
  });

  it("opens the filter sheet with the filters current at press time, not the ones the header was built with", async () => {
    const view = await render(<ListScreen {...defaultProps()} />);
    await renderHeaderRight();

    mockFilters({ filters: { territory: 7 } });
    await view.rerender(<ListScreen {...defaultProps()} />);

    // Deliberately pressing the header rendered before the change — that is
    // the one the navigator is still holding.
    await fireEvent.press(screen.getByTestId("filter-btn"));
    const sheet = (BottomSheet.showContent as jest.Mock).mock.calls.at(-1)![0];
    expect(sheet.renderContent(jest.fn()).props.filters).toEqual({ territory: 7 });
  });

  it("renders the screen's own trailing buttons after the filter one", async () => {
    // Where the "⋯" menu goes on every screen that has one — sharing,
    // deleting and reporting all live behind it now (see overflowMenu).
    const onPress = jest.fn();
    await render(
      <ListScreen
        {...defaultProps()}
        headerRightEnd={[
          {
            condition: true,
            onPress,
            icon: "ellipsis-horizontal",
            accessibilityLabel: "More actions",
            testID: "overflow-button",
          },
        ]}
      />,
    );
    await renderHeaderRight();

    await fireEvent.press(screen.getByTestId("overflow-button"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe("filter chips", () => {
  it("renders only when hasActiveFilters is true", async () => {
    await render(<ListScreen {...defaultProps()} />);
    expect(screen.queryByText("filter-chips")).not.toBeOnTheScreen();

    mockFilters({ hasActiveFilters: true });
    await render(<ListScreen {...defaultProps()} />);
    expect(screen.getByText("filter-chips")).toBeOnTheScreen();
  });

  it("opens the filter sheet on the tapped chip's own control", async () => {
    mockFilters({ hasActiveFilters: true, filters: { species: 3 } });
    await render(<ListScreen {...defaultProps()} />);

    await fireEvent.press(screen.getByTestId("chip-species"));

    const sheet = (BottomSheet.showContent as jest.Mock).mock.calls.at(-1)![0];
    expect(sheet.renderContent(jest.fn()).props.focusKey).toBe("species");
  });
});

describe("pagination", () => {
  it("fetches the next page only when one is available and not already fetching", async () => {
    await render(<ListScreen {...defaultProps()} />);
    screen.getByTestId("items-list").props.onEndReached();
    expect(mockFetchNextPage).not.toHaveBeenCalled();
  });

  it("fetches the next page when available", async () => {
    mockListQuery({ hasNextPage: true });
    await render(<ListScreen {...defaultProps()} />);
    screen.getByTestId("items-list").props.onEndReached();
    expect(mockFetchNextPage).toHaveBeenCalledTimes(1);
  });
});

it("registers an onOpenFilterModal callback that opens the same filter sheet", async () => {
  const onOpenFilterModal = jest.fn();
  await render(<ListScreen {...defaultProps()} onOpenFilterModal={onOpenFilterModal} />);

  const registeredOpener = onOpenFilterModal.mock.calls[0][0];
  registeredOpener();

  expect(filterSheetPayload().content.props.onReset).toBe(mockHandleClearFilters);
});

// Saving an observation invalidates the list with `refetchType: "all"`, so the
// query starts refetching on a screen the user never pulled. Wired straight to
// RefreshControl that showed a spinner over the list, and anything that
// re-invalidates on a timer left it there for good.
describe("pull to refresh", () => {
  it("ignores a background refetch the user did not ask for", async () => {
    mockListQuery({ isRefetching: true });
    await render(<ListScreen {...defaultProps()} />);

    expect(
      screen.getByTestId("items-list").props.refreshControl.props.refreshing,
    ).toBe(false);
  });

  it("spins for an actual pull and stops once the refetch settles", async () => {
    let settle: () => void = () => {};
    mockRefetch.mockReturnValue(
      new Promise<void>((resolve) => {
        settle = resolve;
      }),
    );
    await render(<ListScreen {...defaultProps()} />);

    const control = () =>
      screen.getByTestId("items-list").props.refreshControl.props;

    await act(async () => {
      control().onRefresh();
    });
    expect(control().refreshing).toBe(true);

    await act(async () => {
      settle();
    });
    expect(control().refreshing).toBe(false);
  });

  it("stops spinning even when the refetch rejects", async () => {
    mockRefetch.mockRejectedValue(new Error("offline"));
    await render(<ListScreen {...defaultProps()} />);

    const control = () =>
      screen.getByTestId("items-list").props.refreshControl.props;

    await act(async () => {
      await control().onRefresh().catch(() => {});
    });

    expect(control().refreshing).toBe(false);
  });
});

describe("a list arranged on the device", () => {
  it("keeps sort and search out of the request and applies them itself", async () => {
    mockFilters({ sort: "-name", debouncedSearch: "a", isSearchActive: true });
    mockListQuery({
      data: { pages: [page([{ id: 1, name: "Alpha" }, { id: 2, name: "Beta" }])] },
    });
    const arrangeItems = jest.fn((items: Item[]) => items.slice(1));
    await render(<ListScreen {...defaultProps()} arrangeItems={arrangeItems} />);

    expect(useList).toHaveBeenCalledWith(
      expect.objectContaining({ sort: null, search: "" }),
    );
    expect(arrangeItems).toHaveBeenCalledWith(expect.any(Array), "-name", "a");
    expect(screen.getByText("Beta")).toBeOnTheScreen();
    expect(screen.queryByText("Alpha")).toBeNull();
  });
});

describe("inline search", () => {
  const mockSetSearch = jest.fn();
  const arrangeItems = (items: Item[], _sort: string | null, search: string) =>
    items.filter((item) => item.name.includes(search));
  const inlineProps = () => ({
    ...defaultProps(),
    arrangeItems,
    searchPlaceholder: "find_a_bird",
  });

  it("follows every keystroke, without waiting for the debounce", async () => {
    mockFilters({ search: "Be", debouncedSearch: "", setSearch: mockSetSearch });
    mockListQuery({
      data: { pages: [page([{ id: 1, name: "Alpha" }, { id: 2, name: "Beta" }])] },
    });
    await render(<ListScreen {...inlineProps()} />);

    expect(screen.getByText("Beta")).toBeOnTheScreen();
    expect(screen.queryByText("Alpha")).toBeNull();

    await fireEvent.changeText(screen.getByTestId("list-search-input"), "Bet");
    expect(mockSetSearch).toHaveBeenCalledWith("Bet");
  });

  it("offers to clear the search, not the filters, when nothing matches", async () => {
    const searchElsewhere = jest.fn();
    mockFilters({
      search: "zzz",
      hasActiveFilters: true,
      setSearch: mockSetSearch,
    });
    await render(
      <ListScreen
        {...inlineProps()}
        searchEmptyActions={[{ label: "elsewhere", onPress: searchElsewhere }]}
      />,
    );

    expect(screen.getByText("nothing_found")).toBeOnTheScreen();
    expect(screen.queryByText("reset_filters")).toBeNull();

    await fireEvent.press(screen.getByText("elsewhere"));
    expect(searchElsewhere).toHaveBeenCalled();

    await fireEvent.press(screen.getByText("clear_search"));
    expect(mockSetSearch).toHaveBeenCalledWith("");
    expect(mockHandleClearFiltersSearch).not.toHaveBeenCalled();
  });

  it("ignores the leftover text while the field is taken away", async () => {
    mockFilters({ search: "zzz", debouncedSearch: "zzz", isSearchActive: true });
    await render(<ListScreen {...inlineProps()} searchPlaceholder={null} />);

    expect(screen.queryByTestId("list-search-input")).toBeNull();
    expect(screen.getByText("Alpha")).toBeOnTheScreen();

    await screen.unmount();
    mockListQuery({ data: { pages: [page([])] } });
    await render(<ListScreen {...inlineProps()} searchPlaceholder={null} />);
    expect(screen.getByText("no_items")).toBeOnTheScreen();
  });

  describe("of a list that arrives in pages", () => {
    const fetchAll = jest.fn();
    const pagedProps = () => ({
      ...defaultProps(),
      searchPlaceholder: "find_a_bird",
      searchOnDevice: {
        fetchAll,
        filter: (items: Item[], search: string) =>
          items.filter((item) => item.name.includes(search)),
      },
    });
    const listArgs = () => (useList as jest.Mock).mock.calls.at(-1)[0];

    it("asks for the whole list only while there is something to search for", async () => {
      await render(<ListScreen {...pagedProps()} queryKeyExtra="tab" />);
      listArgs().fetchFunction({}, null, "", 1);
      expect(mockFetchFunction).toHaveBeenCalled();
      expect(listArgs().queryKeyExtra).toBe("tab");

      await screen.unmount();
      mockFilters({ search: "Al", sort: "-name" });
      await render(<ListScreen {...pagedProps()} queryKeyExtra="tab" />);
      listArgs().fetchFunction({}, "-name", "", 1);
      expect(fetchAll).toHaveBeenCalled();
      // The order is still the server's; the query text never leaves.
      expect(listArgs()).toMatchObject({
        queryKeyExtra: "whole",
        sort: "-name",
        search: "",
      });
      expect(screen.getByText("Alpha")).toBeOnTheScreen();
    });

    it("does not say 'nothing found' until the whole list is here", async () => {
      mockFilters({ search: "zzz" });
      mockListQuery({ isPlaceholderData: true });
      await render(<ListScreen {...pagedProps()} />);
      expect(screen.queryByText("nothing_found")).toBeNull();

      await screen.unmount();
      mockListQuery({ isPlaceholderData: false });
      await render(<ListScreen {...pagedProps()} />);
      expect(screen.getByText("nothing_found")).toBeOnTheScreen();
    });

    it("reads on when even the whole list came in several pages", async () => {
      mockFilters({ search: "zzz" });
      mockListQuery({ hasNextPage: true });
      await render(<ListScreen {...pagedProps()} />);
      expect(mockFetchNextPage).toHaveBeenCalled();
      expect(screen.queryByText("nothing_found")).toBeNull();
    });

    it("keeps the field when the whole list could not be loaded", async () => {
      // clearAllMocks keeps implementations, and a test above made it reject.
      mockRefetch.mockResolvedValue(undefined);
      mockFilters({ search: "Al", setSearch: mockSetSearch });
      mockListQuery({
        data: undefined,
        isError: true,
        error: { message: "offline" },
      });
      await render(<ListScreen {...pagedProps()} />);

      expect(screen.queryByText("list_error_title")).toBeNull();
      expect(screen.getByTestId("list-search-input")).toBeOnTheScreen();
      expect(screen.getByText("offline")).toBeOnTheScreen();

      await fireEvent.press(screen.getByText("try_again"));
      expect(mockRefetch).toHaveBeenCalled();
      await fireEvent.press(screen.getByText("clear_search"));
      expect(mockSetSearch).toHaveBeenCalledWith("");
    });
  });

  it("scrolls away with the list in phone landscape", async () => {
    mockCompactHeight = true;
    try {
      await render(<ListScreen {...inlineProps()} />);
      expect(
        within(screen.getByTestId("items-list")).getByTestId("list-search-input"),
      ).toBeOnTheScreen();
    } finally {
      mockCompactHeight = false;
    }
  });
});

describe("noItemsWhenFiltered", () => {
  it("shows the screen's own empty state under filters, but not for a search", async () => {
    mockListQuery({ data: { pages: [page([])] } });
    mockFilters({ hasActiveFilters: true });
    await render(<ListScreen {...defaultProps()} noItemsWhenFiltered />);
    expect(screen.getByText("no_items")).toBeOnTheScreen();

    await screen.unmount();
    mockFilters({ hasActiveFilters: true, isSearchActive: true });
    await render(<ListScreen {...defaultProps()} noItemsWhenFiltered />);
    expect(screen.getByText("nothing_found")).toBeOnTheScreen();
  });
});

it("updates the header title without new data", async () => {
  // Regression: the header was keyed by the data alone, so a title that
  // changed over an already loaded list kept its previous text.
  const lastTitle = () =>
    (mockNavigation.setOptions as jest.Mock).mock.calls
      .map(([options]) => options.headerTitle)
      .filter(Boolean)
      .at(-1)().props.title;
  const props = defaultProps();
  await render(<ListScreen {...props} />);
  await screen.rerender(<ListScreen {...props} title="Another Title" />);

  expect(lastTitle()).toBe("Another Title");
});

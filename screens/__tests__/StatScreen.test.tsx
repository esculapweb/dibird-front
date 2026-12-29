jest.mock("../../store/theme-context", () => ({
  useTheme: () => require("../mockTheme").mockUseTheme(),
}));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));
// The real hook reads the stored layout asynchronously and holds the screen
// back until it lands; that is covered in its own test. Here it is plain
// state, ready from the first render, so each test starts on rows.
jest.mock("../../hooks/useSpeciesViewMode", () => {
  const { useState } = require("react");
  const photosOption = {
    value: "photos",
    label: "view_photos",
    icon: "images-outline",
  };
  return {
    useSpeciesViewMode: () => {
      const [layout, setLayout] = useState("list");
      const [showCaptions, setShowCaptions] = useState(true);
      return {
        layout,
        isPhotos: layout === "photos",
        ready: true,
        changeLayout: setLayout,
        showCaptions,
        toggleCaptions: () => setShowCaptions((v: boolean) => !v),
        options: [
          { value: "list", label: "view_list", icon: "list-outline" },
          photosOption,
        ],
        photosOption,
      };
    },
  };
});
jest.mock("react-native-toast-message", () => ({ show: jest.fn() }));
jest.mock("@react-navigation/native", () => ({
  useNavigation: () => mockNavigation,
  useRoute: () => mockRoute,
}));
jest.mock("../../util/fetches", () => ({
  fetchStat: jest.fn(),
  fetchWholeStat: jest.fn(),
  fetchChecklist: jest.fn(),
  // Identity here: the ordering itself is unit-tested against the real
  // helper (util/__tests__/fetches.test.ts); what matters on this screen is
  // which rows reach it.
  sortChecklistSpecies: <T,>(items: T[]) => items,
}));
jest.mock("../../store/filters-context", () => ({
  useFilters: jest.fn(),
}));
jest.mock("../../store/profile-context", () => ({
  useProfile: jest.fn(),
}));
jest.mock("../../util/parseDeepLinkParams", () => ({
  parseDeepLinkParams: jest.fn(() => ({ seenMode: null })),
}));
jest.mock("../../services/bottomSheet", () => ({
  BottomSheet: { show: jest.fn(), showMenu: jest.fn(), hide: jest.fn() },
}));
jest.mock("../../hooks/useOpenSpecies", () => ({
  useOpenSpecies: () => mockOpenSpecies,
}));
jest.mock("../../components/Stats/StatCard", () => {
  const { TouchableOpacity, Text } = require("react-native");
  return {
    __esModule: true,
    default: ({ item, onToggle, onPress, onSpeciesPress }: {
      item: { species_id: number };
      onToggle: () => void;
      onPress: () => void;
      onSpeciesPress: () => void;
    }) => (
      <>
        <TouchableOpacity testID={`toggle-${item.species_id}`} onPress={onToggle}>
          <Text>toggle</Text>
        </TouchableOpacity>
        <TouchableOpacity testID={`menu-${item.species_id}`} onPress={onPress}>
          <Text>menu</Text>
        </TouchableOpacity>
        <TouchableOpacity testID={`thumb-${item.species_id}`} onPress={onSpeciesPress}>
          <Text>thumb</Text>
        </TouchableOpacity>
      </>
    ),
  };
});
jest.mock("../../components/Stats/ChecklistCard", () => {
  const { TouchableOpacity, Text } = require("react-native");
  return {
    __esModule: true,
    default: ({ item, onToggle, onPress, onSpeciesPress }: {
      item: { species_id: number };
      onToggle: () => void;
      onPress: () => void;
      onSpeciesPress: () => void;
    }) => (
      <>
        <TouchableOpacity testID={`toggle-${item.species_id}`} onPress={onToggle}>
          <Text>toggle</Text>
        </TouchableOpacity>
        <TouchableOpacity testID={`menu-${item.species_id}`} onPress={onPress}>
          <Text>menu</Text>
        </TouchableOpacity>
        <TouchableOpacity testID={`thumb-${item.species_id}`} onPress={onSpeciesPress}>
          <Text>thumb</Text>
        </TouchableOpacity>
      </>
    ),
  };
});
jest.mock("../../components/ui/ViewSwitch", () => {
  const { Pressable, Text, View } = require("react-native");
  return {
    __esModule: true,
    default: ({
      options,
      value,
      onChange,
      testIDPrefix,
    }: {
      options: Array<{ value: string; label: string }>;
      value: string;
      onChange: (next: string) => void;
      testIDPrefix: string;
    }) => (
      <View testID={`${testIDPrefix}-switch`}>
        <Text>{`view:${value}`}</Text>
        {options.map((option) => (
          <Pressable
            key={option.value}
            testID={`${testIDPrefix}-${option.value}`}
            onPress={() => onChange(option.value)}
          >
            <Text>{option.label}</Text>
          </Pressable>
        ))}
      </View>
    ),
  };
});
jest.mock("../../components/ui/Tabs", () => {
  const { Pressable, Text } = require("react-native");
  return {
    __esModule: true,
    default: ({
      tabOptions,
      setTabsMode,
    }: {
      tabOptions: Array<{ value: string; count?: number }>;
      setTabsMode: (value: string) => void;
    }) => (
      <>
        <Text>{tabOptions.map((o) => `${o.value}:${o.count ?? "none"}`).join(",")}</Text>
        {tabOptions.map((o) => (
          <Pressable key={o.value} testID={`tab-${o.value}`} onPress={() => setTabsMode(o.value)} />
        ))}
      </>
    ),
  };
});
let mockCompactHeight = false;
jest.mock("../../hooks/useIsCompactHeight", () => ({
  useIsCompactHeight: () => mockCompactHeight,
}));
const mockOpenSpecies = jest.fn();
const mockListScreenCapture = jest.fn();
jest.mock("../ListScreen", () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => {
    mockListScreenCapture(props);
    // Only the header is rendered — the rows go through the captured
    // renderItem, and the header is where the layout switch lives.
    return (props.listHeader as React.ReactNode) ?? null;
  },
}));

import { Share, Platform } from "react-native";
import { act, render, fireEvent } from "@testing-library/react-native";
import Toast from "react-native-toast-message";
import { fetchStat, fetchWholeStat, fetchChecklist } from "../../util/fetches";
import { useFilters } from "../../store/filters-context";
import { useProfile } from "../../store/profile-context";
import { parseDeepLinkParams } from "../../util/parseDeepLinkParams";
import { BottomSheet } from "../../services/bottomSheet";
import {
  createNavigationMock,
  createRouteMock,
  openOverflow,
  overflowRow,
} from "../test-utils";
import StatScreen from "../StatScreen";

const mockNavigation = createNavigationMock();
let mockRoute: ReturnType<typeof createRouteMock>;
const mockSetSeenMode = jest.fn();
const originalOS = Platform.OS;
const latestProps = () => mockListScreenCapture.mock.calls.at(-1)![0];

const mockFiltersCtx = (overrides: Record<string, unknown> = {}) => {
  (useFilters as jest.Mock).mockReturnValue({
    territory: 5,
    seenMode: "all",
    setSeenMode: mockSetSeenMode,
    ...overrides,
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  Platform.OS = originalOS;
  mockRoute = createRouteMock("Stat", {});
  mockFiltersCtx();
  (useProfile as jest.Mock).mockReturnValue({ profile: { user: 1, private: false } });
  (parseDeepLinkParams as jest.Mock).mockReturnValue({ seenMode: null });
});

afterEach(() => {
  Platform.OS = originalOS;
});

describe("view mode", () => {
  it("Stat route uses the stats config (fetchStat, sortable, personal StatCard)", async () => {
    await render(<StatScreen />);
    const props = latestProps();
    expect(props.title).toBe("statistics");
    expect(props.errorTitle).toBe("stat_unavailable");
    expect(props.allowSort).toBe(true);
    expect(() => openOverflow(props.headerRightEnd, (BottomSheet.showMenu as jest.Mock))).not.toThrow();
  });

  it("Checklist route uses the checklist config (fetchChecklist, not sortable, no share)", async () => {
    mockRoute = createRouteMock("Checklist", {});
    await render(<StatScreen />);
    const props = latestProps();
    expect(props.title).toBe("checklist");
    expect(props.errorTitle).toBe("checklist_unavailable");
    expect(props.allowSort).toBe(false);
    // Nothing to share in checklist mode, and the menu goes with its only row.
    expect(() => openOverflow(props.headerRightEnd, (BottomSheet.showMenu as jest.Mock))).toThrow();
  });
});

describe("checklist search", () => {
  const ROWS = [
    { type: "order", id: 1, name_lang: "Passeriformes" },
    { type: "species", species_id: 10, name_lang: "Robin", latin: "Erithacus" },
    { type: "order", id: 2, name_lang: "Owls" },
    { type: "species", species_id: 11, name_lang: "Tawny Owl", latin: "Strix" },
  ];
  const renderChecklist = async (territory: number | null = 5) => {
    mockRoute = createRouteMock("Checklist", {});
    const result = await render(<StatScreen />);
    await act(async () => {
      await latestProps().onFiltersChange({ territory });
    });
    return result;
  };

  it("searches the loaded rows on the device, headers following their birds", async () => {
    await renderChecklist();
    const { arrangeItems, searchPlaceholder } = latestProps();

    expect(searchPlaceholder).toBe("search_species_hint");
    expect(
      arrangeItems(ROWS, null, "strix").map(
        (r: { name_lang: string }) => r.name_lang,
      ),
    ).toEqual(["Owls", "Tawny Owl"]);
  });

  it("has no field until a country is picked", async () => {
    await renderChecklist(null);
    expect(latestProps().searchPlaceholder).toBeNull();
  });

  it("offers to search all species from the seen and unseen tabs only", async () => {
    mockFiltersCtx({ seenMode: "seen" });
    await renderChecklist();
    latestProps().searchEmptyActions[0].onPress();
    expect(mockSetSeenMode).toHaveBeenCalledWith("all");

    mockFiltersCtx({ seenMode: "all" });
    await renderChecklist();
    expect(latestProps().searchEmptyActions).toBeUndefined();
  });

  it("needs no other list: the checklist arrives whole", async () => {
    await renderChecklist();
    expect(latestProps().searchOnDevice).toBeUndefined();
  });
});

describe("statistics search", () => {
  const renderStats = async (territory: number | null) => {
    await render(<StatScreen />);
    await act(async () => {
      await latestProps().onFiltersChange({ territory });
    });
  };

  it("fetches the whole list for the open tab and finds a bird by any name", async () => {
    mockFiltersCtx({ seenMode: "seen" });
    await renderStats(5);
    const { arrangeItems, searchOnDevice } = latestProps();
    // The sort stays the server's.
    expect(arrangeItems).toBeUndefined();

    await searchOnDevice.fetchAll({ territory: 5 }, "name", "", 1);
    expect(fetchWholeStat).toHaveBeenCalledWith(
      { territory: 5, seen: true },
      "name",
      "",
      1,
    );
    expect(fetchStat).not.toHaveBeenCalled();

    const robin = { sp_name_lang: "European Robin", sp_name_ru: "Зарянка" };
    const owl = { sp_name_lang: "Tawny Owl", sp_latin: "Strix aluco" };
    expect(searchOnDevice.filter([robin, owl], "зарянка")).toEqual([robin]);
    expect(searchOnDevice.filter([robin, owl], "strix")).toEqual([owl]);
  });

  it("without a country searches the observed species only", async () => {
    mockFiltersCtx({ seenMode: "seen" });
    await renderStats(null);
    expect(latestProps().searchPlaceholder).toBe("search_species_hint");
    // The other tabs are empty without a country — nowhere to send the search.
    expect(latestProps().searchEmptyActions).toBeUndefined();

    mockFiltersCtx({ seenMode: "all" });
    await renderStats(null);
    expect(latestProps().searchPlaceholder).toBeNull();
  });
});

describe("checklist layout switch", () => {
  const CHECKLIST_PAGE = {
    results: [
      { type: "order", id: 1, name_lang: "Passeriformes" },
      { type: "species", species_id: 10, name_lang: "Robin", seen: true },
      { type: "family", id: 2, name_lang: "Turdidae" },
      { type: "species", species_id: 11, name_lang: "Blackbird", seen: false },
    ],
    pagination: { count: 4 },
  };

  const renderChecklist = async () => {
    mockRoute = createRouteMock("Checklist", {});
    (fetchChecklist as jest.Mock).mockResolvedValue(CHECKLIST_PAGE);
    return render(<StatScreen />);
  };

  it("offers tree, list and photos on the checklist, list and photos on the stats", async () => {
    const checklist = await renderChecklist();
    expect(checklist.getByTestId("checklist-view-tree")).toBeOnTheScreen();
    expect(checklist.getByTestId("checklist-view-flat")).toBeOnTheScreen();
    expect(checklist.getByTestId("checklist-view-photos")).toBeOnTheScreen();

    mockRoute = createRouteMock("Stat", {});
    const stats = await render(<StatScreen />);
    expect(stats.getByTestId("stat-view-list")).toBeOnTheScreen();
    expect(stats.getByTestId("stat-view-photos")).toBeOnTheScreen();
  });

  it("hands the switch to ListScreen as topEl in phone landscape, to share a row with the chips", async () => {
    mockCompactHeight = true;
    try {
      await renderChecklist();
      const { topEl, listHeader } = latestProps();
      expect(listHeader).toBeUndefined();
      const switchEl = await render(<>{topEl}</>);
      expect(switchEl.getByTestId("checklist-view-tree")).toBeOnTheScreen();
    } finally {
      mockCompactHeight = false;
    }
  });

  it("opens on the tree, group headers and all", async () => {
    const screen = await renderChecklist();
    const rows = await latestProps().fetchFunction({ territory: 1 }, null, "", 1);

    expect(rows.results.map((r: { type: string }) => r.type)).toEqual([
      "order",
      "species",
      "family",
      "species",
    ]);
    expect(screen.getByText("view:tree")).toBeOnTheScreen();
  });

  it("drops the group headers once switched to the plain list", async () => {
    const screen = await renderChecklist();
    await fireEvent.press(screen.getByTestId("checklist-view-flat"));

    const rows = await latestProps().fetchFunction({ territory: 1 }, null, "", 1);

    expect(rows.results.map((r: { name_lang: string }) => r.name_lang)).toEqual([
      "Robin",
      "Blackbird",
    ]);
    // The counts the tabs show come from the response, not from the rows left.
    expect(rows.pagination.count).toBe(4);
  });

  it("re-asks for the rows when the layout changes", async () => {
    // Regression: the layout lives in fetchData's closure, which useList's
    // query key can't see — react-query kept serving the tree's pages, so
    // tapping "as a list" left the order/family headers on screen.
    const screen = await renderChecklist();
    expect(latestProps().queryKeyExtra).toBe("tree");

    await fireEvent.press(screen.getByTestId("checklist-view-flat"));
    expect(latestProps().queryKeyExtra).toBe("flat");
  });

  it("keeps the key out of the way on the stats screen", async () => {
    mockRoute = createRouteMock("Stat", {});
    await render(<StatScreen />);

    expect(latestProps().queryKeyExtra).toBeNull();
  });

  it("offers a sort only on the plain list — the tree is taxonomic by definition", async () => {
    const screen = await renderChecklist();
    expect(latestProps().allowSort).toBe(false);

    await fireEvent.press(screen.getByTestId("checklist-view-flat"));
    expect(latestProps().allowSort).toBe(true);

    await fireEvent.press(screen.getByTestId("checklist-view-tree"));
    expect(latestProps().allowSort).toBe(false);
  });

  it("draws the photo grid from the plain list's rows, under the plain list's key", async () => {
    // Same data as "as a list", so the switch between the two shouldn't
    // fetch the checklist again.
    const screen = await renderChecklist();
    await fireEvent.press(screen.getByTestId("checklist-view-photos"));

    expect(latestProps().queryKeyExtra).toBe("flat");
    expect(latestProps().numColumns).toBe(3);
    expect(latestProps().allowSort).toBe(true);
    expect(screen.getByText("view:photos")).toBeOnTheScreen();

    const rows = await latestProps().fetchFunction({ territory: 1 }, null, "", 1);
    expect(rows.results.map((r: { type: string }) => r.type)).toEqual([
      "species",
      "species",
    ]);
  });

  it("goes back to rows when another layout is picked", async () => {
    const screen = await renderChecklist();
    await fireEvent.press(screen.getByTestId("checklist-view-photos"));
    await fireEvent.press(screen.getByTestId("checklist-view-tree"));

    expect(latestProps().numColumns).toBe(1);
    expect(latestProps().queryKeyExtra).toBe("tree");
  });
});

describe("photo grid", () => {
  const SPECIES = {
    species_id: 10,
    sp_name_lang: "Robin",
    sp_thumb: null,
    seen: false,
    status: null,
  };

  // The list itself is mocked, so a tile is drawn by rendering what the
  // screen's renderItem returns — as its own tree, which is why it comes last
  // in each test: a second render takes over the queries.
  const openGrid = async () => {
    mockRoute = createRouteMock("Stat", {});
    const screen = await render(<StatScreen />);
    await fireEvent.press(screen.getByTestId("stat-view-photos"));
    return screen;
  };
  const renderTile = () =>
    render(latestProps().renderItem({ item: SPECIES, index: 0 }));

  it("lays the stats out three to a row, with the captions toggle beside the switch", async () => {
    const screen = await openGrid();

    expect(latestProps().numColumns).toBe(3);
    expect(screen.getByTestId("species-captions-toggle")).toBeOnTheScreen();
  });

  it("opens the row's menu from the tile and toggles seen from its corner mark", async () => {
    await openGrid();
    const tile = await renderTile();

    await fireEvent.press(tile.getByTestId("stat-species-tile-10"));
    expect(BottomSheet.showMenu).toHaveBeenCalled();

    // Unseen: the mark is the way to record it, same as the row's checkbox.
    await fireEvent.press(tile.getByTestId("stat-species-tile-10-seen"));
    expect(mockNavigation.navigate).toHaveBeenCalledWith(
      "ObservationEditor",
      expect.objectContaining({ defaultSpecies: 10 }),
    );
  });

  it("shows the species names by default", async () => {
    await openGrid();
    const tile = await renderTile();

    expect(tile.getByText("Robin")).toBeOnTheScreen();
  });

  it("hides the species names once the captions toggle is off", async () => {
    const screen = await openGrid();
    await fireEvent.press(screen.getByTestId("species-captions-toggle"));
    const tile = await renderTile();

    expect(tile.queryByText("Robin")).toBeNull();
    // Still findable by name — the label stays when the caption goes.
    expect(tile.getByLabelText("Robin")).toBeOnTheScreen();
  });
});

it("applies an initial seenMode from deep-link params on mount, then clears the param", async () => {
  (parseDeepLinkParams as jest.Mock).mockReturnValue({ seenMode: "unseen" });
  await render(<StatScreen />);
  expect(mockSetSeenMode).toHaveBeenCalledWith("unseen");
  expect(mockNavigation.setParams).toHaveBeenCalledWith({ seenMode: undefined });
});

describe("fetchFunction (fetchData)", () => {
  it("checklist mode short-circuits to an empty page without territory", async () => {
    mockRoute = createRouteMock("Checklist", {});
    await render(<StatScreen />);
    const result = await latestProps().fetchFunction({}, null, "", 1);
    expect(result.results).toEqual([]);
    expect(fetchChecklist).not.toHaveBeenCalled();
  });

  it("stats mode short-circuits to an empty page without territory unless viewing 'seen'", async () => {
    mockFiltersCtx({ seenMode: "all" });
    await render(<StatScreen />);
    await latestProps().fetchFunction({}, null, "", 1);
    expect(fetchStat).not.toHaveBeenCalled();

    mockFiltersCtx({ seenMode: "seen" });
    await render(<StatScreen />);
    await latestProps().fetchFunction({}, null, "", 1);
    expect(fetchStat).toHaveBeenCalledWith({ seen: true }, null, "", 1);
  });

  it("derives safeFilters.seen from seenMode when a territory is set", async () => {
    mockFiltersCtx({ seenMode: "unseen" });
    await render(<StatScreen />);
    await latestProps().fetchFunction({ territory: 5 }, "name", "sparrow", 2);
    expect(fetchStat).toHaveBeenCalledWith({ territory: 5, seen: false }, "name", "sparrow", 2);
  });
});

it("customHeaderBadge formats 'seen / total' when both counts are numbers, else undefined", async () => {
  await render(<StatScreen />);
  const { customHeaderBadge } = latestProps();
  expect(customHeaderBadge({ seen_species: 4, total_species: 9 })).toBe("4 / 9");
  expect(customHeaderBadge({})).toBeUndefined();
});

describe("noItems", () => {
  it("prompts to select a territory for checklist mode without one, wired to the registered filter opener", async () => {
    mockRoute = createRouteMock("Checklist", {});
    await render(<StatScreen />);
    const openFilterModal = jest.fn();
    latestProps().onOpenFilterModal(openFilterModal);

    const { noItems } = latestProps();
    expect(noItems.message).toBe("select_territory_to_view_checklist");
    noItems.actions[0].onPress();
    expect(openFilterModal).toHaveBeenCalledTimes(1);
  });

  it("prompts to select a territory for stats mode outside 'seen', with a message keyed by seenMode", async () => {
    mockFiltersCtx({ seenMode: "unseen" });
    await render(<StatScreen />);
    expect(latestProps().noItems.message).toBe("select_territory_to_view_not_seen");

    mockFiltersCtx({ seenMode: "all" });
    await render(<StatScreen />);
    expect(latestProps().noItems.message).toBe("select_territory_to_view_all");
  });

  it("falls back to the mode's default empty message otherwise", async () => {
    mockFiltersCtx({ seenMode: "seen" });
    await render(<StatScreen />);
    expect(latestProps().noItems.message).toBe("no_stat_yet");
    expect(latestProps().noItems.actions[0].label).toBe("add_first_observation");
  });
});

describe("handleStatCardPress (StatCard's onToggle)", () => {
  it("an unseen item navigates straight to a pre-filled ObservationEditor", async () => {
    await render(<StatScreen />);
    await render(latestProps().renderItem({ item: { species_id: 1, seen: false }, index: 0 }));
    await fireEvent.press(await require("@testing-library/react-native").screen.getByTestId("toggle-1"));

    expect(mockNavigation.navigate).toHaveBeenCalledWith("ObservationEditor", expect.objectContaining({
      defaultSpecies: 1,
      returnMode: "back",
    }));
  });

  it("a seen item in checklist mode shows the uncheck-warning sheet before navigating to its observations", async () => {
    mockRoute = createRouteMock("Checklist", {});
    await render(<StatScreen />);
    const { getByTestId } = await render(latestProps().renderItem({ item: { species_id: 1, seen: true }, index: 0 }));
    await fireEvent.press(getByTestId("toggle-1"));

    expect(BottomSheet.show).toHaveBeenCalledWith(expect.objectContaining({ title: "uncheck_title" }));
    const { onConfirm } = (BottomSheet.show as jest.Mock).mock.calls[0][0];
    onConfirm();
    expect(mockNavigation.navigate).toHaveBeenCalledWith("Observations", expect.objectContaining({
      filtersOverride: expect.objectContaining({ species: 1 }),
    }));
  });

  it("a seen item in stats mode navigates straight to its observations, no warning sheet", async () => {
    await render(<StatScreen />);
    const { getByTestId } = await render(latestProps().renderItem({ item: { species_id: 1, seen: true }, index: 0 }));
    await fireEvent.press(getByTestId("toggle-1"));

    expect(BottomSheet.show).not.toHaveBeenCalled();
    expect(mockNavigation.navigate).toHaveBeenCalledWith("Observations", expect.objectContaining({
      filtersOverride: expect.objectContaining({ species: 1 }),
    }));
  });
});

describe("handleBottomSheetMenu (StatCard's onPress)", () => {
  it("offers 'view observations' for a seen item and 'add observation' for an unseen one, plus species details always", async () => {
    await render(<StatScreen />);
    const { getByTestId } = await render(latestProps().renderItem({ item: { species_id: 1, seen: true, segment: "sparrow" }, index: 0 }));
    await fireEvent.press(getByTestId("menu-1"));

    const { items } = (BottomSheet.showMenu as jest.Mock).mock.calls[0][0];
    expect(items).toHaveLength(2);
    expect(items[0].label).toBe("view_species_observations");
    items[1].onPress();
    expect(mockOpenSpecies).toHaveBeenCalledWith("sparrow", "stat");
  });

  // The row's tap keeps its menu — "seen"/"my observations" are what the
  // personal list is for — while the picture is the shortcut to the reference,
  // the same as in every other list in the app.
  it("opens the species straight from the thumbnail, without the menu", async () => {
    await render(<StatScreen />);
    const { getByTestId } = await render(latestProps().renderItem({ item: { species_id: 1, seen: true, segment: "sparrow" }, index: 0 }));
    await fireEvent.press(getByTestId("thumb-1"));

    expect(mockOpenSpecies).toHaveBeenCalledWith("sparrow", "stat");
    expect(BottomSheet.showMenu).not.toHaveBeenCalled();
  });

  it("unseen item's menu entry navigates to a pre-filled ObservationEditor", async () => {
    await render(<StatScreen />);
    const { getByTestId } = await render(latestProps().renderItem({ item: { species_id: 2, seen: false, segment: "robin" }, index: 0 }));
    await fireEvent.press(getByTestId("menu-2"));

    const { items } = (BottomSheet.showMenu as jest.Mock).mock.calls[0][0];
    expect(items[0].label).toBe("add_observation");
    items[0].onPress();
    expect(mockNavigation.navigate).toHaveBeenCalledWith("ObservationEditor", expect.objectContaining({
      defaultSpecies: 2,
    }));
  });
});

describe("handleShare", () => {
  it("does nothing without a signed-in profile", async () => {
    (useProfile as jest.Mock).mockReturnValue({ profile: {} });
    const shareSpy = jest.spyOn(Share, "share").mockResolvedValue({ action: "sharedAction" } as never);
    await render(<StatScreen />);
    overflowRow(
      openOverflow(latestProps().headerRightEnd, (BottomSheet.showMenu as jest.Mock)),
      "share",
    ).onPress();
    expect(shareSpy).not.toHaveBeenCalled();
  });

  it("shows a privacy toast instead of sharing a private profile", async () => {
    (useProfile as jest.Mock).mockReturnValue({ profile: { user: 1, private: true } });
    const shareSpy = jest.spyOn(Share, "share").mockResolvedValue({ action: "sharedAction" } as never);
    await render(<StatScreen />);
    overflowRow(
      openOverflow(latestProps().headerRightEnd, (BottomSheet.showMenu as jest.Mock)),
      "share",
    ).onPress();

    expect(Toast.show).toHaveBeenCalledWith(expect.objectContaining({ text1: "profile_private" }));
    expect(shareSpy).not.toHaveBeenCalled();
  });

  it("shares a platform-appropriate stat url otherwise", async () => {
    const shareSpy = jest.spyOn(Share, "share").mockResolvedValue({ action: "sharedAction" } as never);
    Platform.OS = "ios";
    await render(<StatScreen />);
    overflowRow(
      openOverflow(latestProps().headerRightEnd, (BottomSheet.showMenu as jest.Mock)),
      "share",
    ).onPress();
    expect(shareSpy).toHaveBeenCalledWith({ url: expect.stringContaining("users/stat/1/") });
  });
});

describe("seen tabs", () => {
  it("carry the counts of the first page, and none before it arrives", async () => {
    await render(<StatScreen />);
    const before = await render(latestProps().bottomEl);
    expect(before.getByText("seen:none,all:none,unseen:none")).toBeOnTheScreen();

    await act(async () => {
      latestProps().onFirstPageData({ seen_species: 4, total_species: 9 });
    });
    const after = await render(latestProps().bottomEl);
    expect(after.getByText("seen:4,all:9,unseen:5")).toBeOnTheScreen();
  });

  // A page without the counts (an older cached response) reads as zero.
  it("count a page without totals as zero", async () => {
    await render(<StatScreen />);
    await act(async () => {
      latestProps().onFirstPageData({});
    });
    const tabs = await render(latestProps().bottomEl);
    expect(tabs.getByText("seen:0,all:0,unseen:0")).toBeOnTheScreen();
  });

  it("switch the seen mode", async () => {
    await render(<StatScreen />);
    const tabs = await render(latestProps().bottomEl);
    await fireEvent.press(tabs.getByTestId("tab-unseen"));
    expect(mockSetSeenMode).toHaveBeenCalledWith("unseen");
  });
});

describe("getItemId", () => {
  it("keys stats rows by species", async () => {
    await render(<StatScreen />);
    expect(latestProps().getItemId({ species_id: 7 })).toBe(7);
  });

  // Group headers in the tree have no species, only their own id.
  it("keys checklist rows by species, group headers by their id", async () => {
    mockRoute = createRouteMock("Checklist", {});
    await render(<StatScreen />);
    expect(latestProps().getItemId({ species_id: 7, id: 1 })).toBe(7);
    expect(latestProps().getItemId({ type: "family", id: 2 })).toBe(2);
  });
});

describe("adding the first observation", () => {
  beforeEach(() => {
    mockFiltersCtx({ seenMode: "seen" });
  });

  it("opens the editor on the screen's country", async () => {
    await render(<StatScreen />);
    latestProps().noItems.actions[0].onPress();

    expect(mockNavigation.navigate).toHaveBeenCalledWith("ObservationEditor", {
      defaultTerritory: 5,
      defaultPlace: null,
      returnMode: "back",
    });
  });

  it("follows the list's own filters once they arrive", async () => {
    await render(<StatScreen />);
    await act(async () => {
      await latestProps().onFiltersChange({ territory: 8, place: 3 });
    });
    latestProps().noItems.actions[0].onPress();

    expect(mockNavigation.navigate).toHaveBeenCalledWith("ObservationEditor", {
      defaultTerritory: 8,
      defaultPlace: 3,
      returnMode: "back",
    });
  });

  // undefined lets the editor fall back to the last saved/profile country.
  it("leaves the country to the editor when there is none at all", async () => {
    mockFiltersCtx({ seenMode: "seen", territory: null });
    await render(<StatScreen />);
    latestProps().noItems.actions[0].onPress();

    expect(mockNavigation.navigate).toHaveBeenCalledWith(
      "ObservationEditor",
      expect.objectContaining({ defaultTerritory: undefined }),
    );
  });
});

it("the seen item's menu closes the sheet before opening its observations", async () => {
  await render(<StatScreen />);
  const { getByTestId } = await render(
    latestProps().renderItem({ item: { species_id: 1, seen: true, segment: "sparrow" }, index: 0 }),
  );
  await fireEvent.press(getByTestId("menu-1"));

  const { items } = (BottomSheet.showMenu as jest.Mock).mock.calls[0][0];
  items[0].onPress();
  expect(BottomSheet.hide).toHaveBeenCalled();
  expect(mockNavigation.navigate).toHaveBeenCalledWith(
    "Observations",
    expect.objectContaining({ filtersOverride: expect.objectContaining({ species: 1 }) }),
  );
});

describe("checklist rows and tiles", () => {
  const ROW = { type: "species", species_id: 10, name_lang: "Robin", seen: false, thumb: null, status: null };

  beforeEach(() => {
    mockRoute = createRouteMock("Checklist", {});
  });

  it("opens the menu from the row and records an unseen species from its checkbox", async () => {
    await render(<StatScreen />);
    const row = await render(latestProps().renderItem({ item: ROW, index: 0 }));

    await fireEvent.press(row.getByTestId("menu-10"));
    expect(BottomSheet.showMenu).toHaveBeenCalled();

    await fireEvent.press(row.getByTestId("toggle-10"));
    expect(mockNavigation.navigate).toHaveBeenCalledWith(
      "ObservationEditor",
      expect.objectContaining({ defaultSpecies: 10 }),
    );
  });

  it("does the same from a photo tile", async () => {
    const screen = await render(<StatScreen />);
    await fireEvent.press(screen.getByTestId("checklist-view-photos"));
    const tile = await render(latestProps().renderItem({ item: ROW, index: 0 }));

    await fireEvent.press(tile.getByTestId("checklist-species-tile-10"));
    expect(BottomSheet.showMenu).toHaveBeenCalled();

    await fireEvent.press(tile.getByTestId("checklist-species-tile-10-seen"));
    expect(mockNavigation.navigate).toHaveBeenCalledWith(
      "ObservationEditor",
      expect.objectContaining({ defaultSpecies: 10 }),
    );
  });

  // The flat data has no group headers; a stray one is not drawn as a tile.
  it("draws no tile for a group header", async () => {
    const screen = await render(<StatScreen />);
    await fireEvent.press(screen.getByTestId("checklist-view-photos"));
    expect(latestProps().renderItem({ item: { type: "family", id: 2 }, index: 0 })).toBeNull();
  });
});

it("shares the list with the sort it is shown in", async () => {
  const shareSpy = jest.spyOn(Share, "share").mockResolvedValue({ action: "sharedAction" } as never);
  Platform.OS = "android";
  await render(<StatScreen />);
  await act(async () => {
    await latestProps().onSortChange("-seen");
  });
  overflowRow(
    openOverflow(latestProps().headerRightEnd, (BottomSheet.showMenu as jest.Mock)),
    "share",
  ).onPress();

  expect(shareSpy).toHaveBeenCalledWith({ message: expect.stringContaining("o=-seen") });
});

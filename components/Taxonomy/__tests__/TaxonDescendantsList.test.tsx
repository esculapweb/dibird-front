jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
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
jest.mock("expo-image", () => {
  const { View } = require("react-native");
  return { Image: (props: Record<string, unknown>) => <View {...props} /> };
});
jest.mock("../../ui/Svgs", () => {
  const { View } = require("react-native");
  return { BirdSVG: () => <View testID="thumb-placeholder" /> };
});
jest.mock("@react-navigation/native", () => ({
  useNavigation: () => mockNavigation,
}));

import { fireEvent, render, screen } from "@testing-library/react-native";
import { createNavigationMock } from "../../../screens/test-utils";
import TaxonDescendantsList from "../TaxonDescendantsList";
import { TaxonDescendant } from "../../../types";

const mockNavigation = createNavigationMock();

const descendant = (
  depth: number,
  name: string,
  nameLang: string,
  segment: string,
  status: string | null = null,
): TaxonDescendant => ({
  depth,
  numchild: 0,
  thumb: null,
  d_name: name,
  d_name_lang: nameLang,
  d_segment: segment,
  d_status: status,
  s_id: null,
});

// The shape a family detail returns: each genus is immediately followed by
// its own species.
const DESCENDANTS: TaxonDescendant[] = [
  descendant(4, "Pandion", "Pandion", "pandion"),
  descendant(5, "Osprey / Pandion haliaetus", "Osprey", "osprey", "LC"),
  descendant(4, "Aquila", "Aquila", "aquila"),
  descendant(5, "Golden Eagle / Aquila chrysaetos", "Golden Eagle", "golden-eagle", "LC"),
  {
    ...descendant(5, "Spanish Imperial Eagle / Aquila adalberti", "Spanish Imperial Eagle", "spanish-imperial-eagle", "VU"),
    d_name_ru: "Испанский могильник",
  },
];

beforeEach(() => jest.clearAllMocks());

const renderList = (props: Partial<React.ComponentProps<typeof TaxonDescendantsList>> = {}) =>
  render(
    <TaxonDescendantsList
      descendants={DESCENDANTS}
      showGroupHeaders
      emptyMessage="no_species_found"
      {...props}
    />,
  );

it("groups species under their genus, showing the localized name and the latin one below", async () => {
  await renderList();

  expect(screen.getByText("Pandion")).toBeOnTheScreen();
  expect(screen.getByText("Aquila")).toBeOnTheScreen();
  expect(screen.getByText("Osprey")).toBeOnTheScreen();
  expect(screen.getByText("Pandion haliaetus")).toBeOnTheScreen();
  expect(screen.getByText("Aquila chrysaetos")).toBeOnTheScreen();
});

it("shows the IUCN category of the threatened species only", async () => {
  // "Least concern" is most of any list, so its badge said nothing and cost
  // the species name its width (see isNotableIucn).
  await renderList();

  expect(screen.getByText("VU")).toBeOnTheScreen();
  expect(screen.queryByText("LC")).toBeNull();
});

it("hides the genus headers on a genus page, where they would only repeat the title", async () => {
  await renderList({ showGroupHeaders: false });

  expect(screen.queryByText("Pandion")).toBeNull();
  expect(screen.getByText("Osprey")).toBeOnTheScreen();
});

it("opens the species when a row is tapped", async () => {
  await renderList();

  await fireEvent.press(screen.getByText("Osprey"));
  expect(mockNavigation.navigate).toHaveBeenCalledWith("SpeciesDetail", {
    segment: "osprey",
    source: "taxon_group",
  });
});

it("opens the genus when its header is tapped", async () => {
  await renderList();

  await fireEvent.press(screen.getByText("Aquila"));
  expect(mockNavigation.navigate).toHaveBeenCalledWith("TaxonGroupDetail", {
    segment: "aquila",
    rank: 4,
  });
});

it("filters species locally and drops the genera left without matches", async () => {
  await renderList();

  await fireEvent.changeText(screen.getByPlaceholderText("search"), "imperial");

  expect(screen.getByText("Spanish Imperial Eagle")).toBeOnTheScreen();
  expect(screen.queryByText("Osprey")).toBeNull();
  expect(screen.queryByText("Pandion")).toBeNull();
  expect(screen.getByText("Aquila")).toBeOnTheScreen();
});

// Notion #497: the name in another app language is searched too.
it("finds a species by its name in another app language", async () => {
  await renderList();

  await fireEvent.changeText(screen.getByPlaceholderText("search"), "могильник");

  expect(screen.getByText("Spanish Imperial Eagle")).toBeOnTheScreen();
  expect(screen.queryByText("Golden Eagle")).toBeNull();
  expect(screen.queryByText("Osprey")).toBeNull();
});

it("keeps the whole genus when the genus name itself matches", async () => {
  await renderList();

  await fireEvent.changeText(screen.getByPlaceholderText("search"), "aquila");

  expect(screen.getByText("Golden Eagle")).toBeOnTheScreen();
  expect(screen.getByText("Spanish Imperial Eagle")).toBeOnTheScreen();
  expect(screen.queryByText("Osprey")).toBeNull();
});

it("offers to reset the search when nothing matches", async () => {
  await renderList();

  await fireEvent.changeText(screen.getByPlaceholderText("search"), "penguin");
  expect(screen.getByText("nothing_found")).toBeOnTheScreen();

  await fireEvent.press(screen.getByText("reset_filters"));
  expect(screen.getByText("Osprey")).toBeOnTheScreen();
});

// Rendered order of the names we care about, top to bottom.
const renderedOrder = () =>
  screen
    .getAllByText(/^(Pandion|Aquila|Osprey|Golden Eagle|Spanish Imperial Eagle)$/)
    .map((node) => node.props.children as string);

it("keeps the checklist order the family detail came in", async () => {
  await renderList({ sort: "ioc_id" });

  const order = renderedOrder();
  expect(order.indexOf("Pandion")).toBeLessThan(order.indexOf("Aquila"));
});

it("sorts genera and the species inside them alphabetically on request", async () => {
  await renderList({ sort: "name" });

  const order = renderedOrder();
  expect(order.indexOf("Aquila")).toBeLessThan(order.indexOf("Pandion"));
  expect(order.indexOf("Golden Eagle")).toBeLessThan(
    order.indexOf("Spanish Imperial Eagle"),
  );
});

it("names its order and opens the host's sort sheet", async () => {
  const onSortPress = jest.fn();
  await renderList({ sort: "ioc_id", onSortPress });

  expect(screen.getByText("sort_taxonomic")).toBeOnTheScreen();
  await fireEvent.press(screen.getByTestId("sort-button"));
  expect(onSortPress).toHaveBeenCalledTimes(1);
});

it("shows the empty message when the taxon has no species at all", async () => {
  await renderList({ descendants: [] });

  expect(screen.getByText("no_species_found")).toBeOnTheScreen();
});

describe("photo grid", () => {
  it("lays all the species out as one run of tiles, without the genus headers", async () => {
    // The grouping is the list's, as on the checklist: its grid drops the
    // order/family headers too.
    await renderList({ layout: "photos" });

    expect(screen.queryByText("Pandion")).toBeNull();
    expect(screen.queryByText("Aquila")).toBeNull();
    const tiles = screen
      .getAllByRole("button")
      .map((tile) => tile.props.testID)
      .filter(Boolean);
    expect(tiles).toEqual([
      "species-tile-osprey",
      "species-tile-golden-eagle",
      "species-tile-spanish-imperial-eagle",
    ]);
    // Three tiles, one row: osprey shares it with the eagles of another genus.
    expect(screen.getByTestId("species-tile-osprey").parent!.parent!.parent).toBe(
      screen.getByTestId("species-tile-golden-eagle").parent!.parent!.parent,
    );
  });

  it("sorts the grid by name across genera, not genus by genus", async () => {
    await renderList({ layout: "photos", sort: "name" });

    const tiles = screen
      .getAllByRole("button")
      .map((tile) => tile.props.testID)
      .filter(Boolean);
    expect(tiles).toEqual([
      "species-tile-golden-eagle",
      "species-tile-osprey",
      "species-tile-spanish-imperial-eagle",
    ]);
  });

  it("brings the genus headers back with the list", async () => {
    await renderList({ layout: "list" });

    expect(screen.getByText("Pandion")).toBeOnTheScreen();
    expect(screen.getByText("Aquila")).toBeOnTheScreen();
  });

  it("opens the species from its tile", async () => {
    await renderList({ layout: "photos" });

    await fireEvent.press(screen.getByTestId("species-tile-osprey"));

    expect(mockNavigation.navigate).toHaveBeenCalledWith("SpeciesDetail", {
      segment: "osprey",
      source: "taxon_group",
    });
  });

  it("drops the names from the tiles when captions are off", async () => {
    await renderList({ layout: "photos", showCaptions: false });

    expect(screen.queryByText("Osprey")).toBeNull();
    expect(screen.getByLabelText("Osprey")).toBeOnTheScreen();
  });

  it("still filters by name before laying the tiles out", async () => {
    await renderList({ layout: "photos" });

    await fireEvent.changeText(screen.getByPlaceholderText("search"), "golden");

    expect(screen.getByTestId("species-tile-golden-eagle")).toBeOnTheScreen();
    expect(screen.queryByTestId("species-tile-osprey")).toBeNull();
  });
});

// Photo year collection (PHOTO_YEAR_PLAN.md): a grid of photographed species
// with the place in the photo rating on top, and — on one's own collection —
// the "seen but not photographed" list. Real QueryClient, mocked fetchers.
jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      options?.count != null
        ? `${key}:${options.count}`
        : options?.rank != null
          ? `${key}:${options.rank}`
          : key,
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));
jest.mock("../../store/theme-context", () => ({
  useTheme: () => require("../mockTheme").mockUseTheme(),
}));
let mockProfile: { user: number; private?: boolean } = { user: 1 };
jest.mock("../../store/profile-context", () => ({
  useProfile: () => ({ profile: mockProfile }),
}));
jest.mock("react-native-toast-message", () => ({ show: jest.fn() }));
jest.mock("../../store/language-context", () => ({
  useLanguage: () => ({ language: "en" }),
}));
// The filters, the saved sort and the search are useSyncedFilters' own business
// (tested there); here they are plain values a test can set.
let mockSynced: { sort: string | null; search: string };
const mockUseSyncedFilters = jest.fn();
jest.mock("../../hooks/useSyncedFilters", () => ({
  useSyncedFilters: (props: unknown) => {
    mockUseSyncedFilters(props);
    return {
      filters: mockFilters,
      filtersLoaded: true,
      hasActiveFilters: true,
      removeFilter: jest.fn(),
      filterHints: {},
      sort: mockSynced.sort,
      setSort: jest.fn(),
      sortOptions: [],
      sortReady: true,
      search: mockSynced.search,
      setSearch: jest.fn(),
      debouncedSearch: mockSynced.search,
      isSearchActive: mockSynced.search.length > 0,
      handleFiltersApplied: jest.fn(),
      handleClearFilters: jest.fn(),
      handleClearFiltersSearch: jest.fn(),
    };
  },
}));
jest.mock("../../services/sync/networkStatus", () => ({
  subscribeToReconnect: () => () => {},
}));
jest.mock("../../services/bottomSheet", () => ({
  BottomSheet: {
    showContent: jest.fn(),
    showMenu: jest.fn(),
    hide: jest.fn(),
  },
}));
jest.mock("../../components/Filters/FilterSheetContent", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("../../components/Sort/SortSheetContent", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("../../components/Filters/FilterChips", () => {
  const { View } = require("react-native");
  return { __esModule: true, default: () => <View testID="filter-chips" /> };
});
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("@expo/vector-icons", () => {
  const { View } = require("react-native");
  return { Ionicons: View };
});
jest.mock("expo-haptics", () => ({ selectionAsync: jest.fn() }));
jest.mock("../../components/ui/Layout", () => {
  const { View } = require("react-native");
  return {
    __esModule: true,
    default: ({ children, bottom }: { children: unknown; bottom?: unknown }) => (
      <View>
        {children as never}
        {bottom as never}
      </View>
    ),
  };
});
const mockViewer = jest.fn();
jest.mock("../../components/ui/PhotoViewerModal", () => ({
  __esModule: true,
  default: (props: unknown) => {
    mockViewer(props);
    return null;
  },
}));
const mockOpenSpecies = jest.fn();
jest.mock("../../hooks/useOpenSpecies", () => ({
  useOpenSpecies: () => mockOpenSpecies,
}));
// The question itself is tested in hooks/Profile/__tests__; here only that the
// screen asks it, and when.
jest.mock("../../hooks/Profile/useCatalogPhotosConsent", () => ({
  useCatalogPhotosConsent: () => ({
    needsAnswer: mockNeedsAnswer,
    answer: mockConsentAnswer,
  }),
}));
let mockNeedsAnswer = false;
const mockConsentAnswer = jest.fn();
const mockShowErrorToast = jest.fn();
jest.mock("../../hooks/useApiError", () => ({
  useApiError: () => ({ showErrorToast: mockShowErrorToast }),
}));
jest.mock("../../services/analytics", () => ({ track: jest.fn() }));
jest.mock("../../util/fetches", () => ({
  fetchOnlyObservationOfSpecies: jest.fn(),
  fetchPhotoCollection: jest.fn(),
  fetchPhotoCollectionFrames: jest.fn(),
  fetchPhotoCollectionMissing: jest.fn(),
  setPhotoAsCover: jest.fn(),
}));
jest.mock("@react-navigation/native", () => ({
  useNavigation: () => mockNavigation,
  useRoute: () => mockRoute,
  useFocusEffect: () => {},
}));

import { Platform, Share } from "react-native";
import Toast from "react-native-toast-message";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

import PhotoCollectionScreen from "../PhotoCollectionScreen";
import {
  fetchOnlyObservationOfSpecies,
  fetchPhotoCollection,
  fetchPhotoCollectionFrames,
  fetchPhotoCollectionMissing,
  setPhotoAsCover,
} from "../../util/fetches";
import { track } from "../../services/analytics";
import {
  createNavigationMock,
  createRouteMock,
  shareButton,
} from "../test-utils";

const mockNavigation = createNavigationMock();
// Place and species are shared filters too, but not this screen's.
const mockFilters = { territory: 7, date: null, place: 5, species: 9 };
const viewer = () => mockViewer.mock.calls.at(-1)![0];
const viewerAction = (testID: string) =>
  viewer().actions.find((a: { testID: string }) => a.testID === testID);
const tileOrder = () =>
  screen
    .getAllByTestId(/^photo-collection-tile-/)
    .map((tile) => tile.props.testID.replace("photo-collection-tile-", ""));
let mockRoute = createRouteMock<{ profileId?: number }>("PhotoCollection", {});

const collection = {
  count: 2,
  rank: 3,
  results: [
    {
      species_data: { id: 11, name_lang: "Cuckoo", segment: "cuckoo" },
      observation_id: 101,
      photo: { id: 1, image: "obs/1.jpg", thumbnail: "obs/1.thumb.jpg" },
      hidden: false,
      photos_count: 2,
      date: "2026-05-10T00:00:00Z",
    },
    {
      species_data: { id: 12, name_lang: "Warbler", segment: "warbler" },
      observation_id: null,
      photo: null,
      hidden: true,
      photos_count: 1,
      date: null,
    },
  ],
};

const renderScreen = async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  await render(
    <QueryClientProvider client={client}>
      <PhotoCollectionScreen />
    </QueryClientProvider>,
  );
};

beforeEach(() => {
  jest.clearAllMocks();
  mockSynced = { sort: "-date", search: "" };
  mockProfile = { user: 1 };
  mockNeedsAnswer = false;
  mockRoute = createRouteMock<{ profileId?: number }>("PhotoCollection", {});
  (fetchPhotoCollection as jest.Mock).mockResolvedValue(collection);
  (fetchPhotoCollectionMissing as jest.Mock).mockResolvedValue({
    count: 1,
    results: [
      {
        species_data: { id: 13, name_lang: "Sparrow", segment: "sparrow" },
        observations_count: 4,
        last_seen: null,
      },
    ],
  });
});

describe("PhotoCollectionScreen", () => {
  it("shows the count, the place and one tile per species", async () => {
    await renderScreen();

    expect(await screen.findByText("photo_collection_species_count:2")).toBeOnTheScreen();
    expect(screen.getByText("photo_collection_rank:3")).toBeOnTheScreen();
    expect(screen.getByTestId("photo-collection-tile-11")).toBeOnTheScreen();
    expect(screen.getByText("Cuckoo")).toBeOnTheScreen();
  });

  it("asks for its own collection with the shared filters", async () => {
    await renderScreen();
    await screen.findByText("Cuckoo");

    expect(fetchPhotoCollection).toHaveBeenCalledWith(undefined, {
      territory: 7,
      date: null,
    });
    expect(track).toHaveBeenCalledWith("photo_collection_viewed", { own: true });
  });

  it("draws a placeholder for someone else's private photo", async () => {
    await renderScreen();
    await screen.findByText("Warbler");

    expect(screen.getByText("photo_hidden")).toBeOnTheScreen();
  });

  it("opens the species from a hidden tile, which has no photo to show", async () => {
    await renderScreen();
    fireEvent.press(await screen.findByTestId("photo-collection-tile-12"));

    expect(mockOpenSpecies).toHaveBeenCalledWith("warbler", "photo_collection");
    expect(viewer().visible).toBe(false);
  });

  it("counts the frames on a tile that has more than one", async () => {
    await renderScreen();

    expect(await screen.findByTestId("photo-collection-frames-11")).toBeOnTheScreen();
    expect(screen.queryByTestId("photo-collection-frames-12")).toBeNull();
  });

  it("knows both tab counts from the start and lists the missing species", async () => {
    await renderScreen();
    await screen.findByText("Cuckoo");
    expect(fetchPhotoCollectionMissing).toHaveBeenCalledTimes(1);
    expect(screen.getByText("1")).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId("tab-missing"));

    expect(await screen.findByText("Sparrow")).toBeOnTheScreen();
    expect(screen.queryByText("Cuckoo")).toBeNull();
    expect(screen.getByText("photo_missing_seen_times:4")).toBeOnTheScreen();
    // Switching re-arranges what is loaded — no second request.
    expect(fetchPhotoCollection).toHaveBeenCalledTimes(1);
    fireEvent.press(screen.getByTestId("photo-missing-species-13"));
    expect(mockOpenSpecies).toHaveBeenCalledWith("sparrow", "photo_collection");
  });

  it("offers filters, search and a sort of its own per tab", async () => {
    await renderScreen();
    await screen.findByText("Cuckoo");

    expect(screen.getByTestId("filter-chips")).toBeOnTheScreen();
    expect(mockUseSyncedFilters).toHaveBeenLastCalledWith(
      expect.objectContaining({
        allowedFilters: ["territory", "date"],
        sortKey: "PhotoCollection",
      }),
    );

    await fireEvent.press(screen.getByTestId("tab-missing"));
    expect(mockUseSyncedFilters).toHaveBeenLastCalledWith(
      expect.objectContaining({ sortKey: "PhotoCollectionMissing" }),
    );
  });

  it("sorts and searches what is loaded", async () => {
    mockSynced = { sort: "-name", search: "" };
    await renderScreen();
    await screen.findByText("Cuckoo");
    expect(tileOrder()).toEqual(["12", "11"]);

    await screen.unmount();
    mockSynced = { sort: "name", search: "cuck" };
    await renderScreen();
    await screen.findByText("Cuckoo");
    expect(tileOrder()).toEqual(["11"]);
  });

  it("leads from the viewer to the species and the observation", async () => {
    await renderScreen();
    await fireEvent.press(await screen.findByTestId("photo-collection-tile-11"));

    expect(viewer().visible).toBe(true);
    // The hidden tile is not among the pages.
    expect(viewer().photos).toHaveLength(1);
    expect(viewer().photos[0].credit).toMatch(/^Cuckoo · .*2026/);

    await act(async () => viewerAction("photo-viewer-observation").onPress(0));
    expect(viewer().visible).toBe(false);
    expect(mockNavigation.navigate).toHaveBeenCalledWith("ObservationDetail", {
      observationId: 101,
    });

    await act(async () => viewerAction("photo-viewer-species").onPress(0));
    expect(mockOpenSpecies).toHaveBeenCalledWith("cuckoo", "photo_collection");
  });

  describe("sharing", () => {
    const originalOS = Platform.OS;
    let shareSpy: jest.SpyInstance;
    beforeEach(() => {
      Platform.OS = "ios";
      shareSpy = jest
        .spyOn(Share, "share")
        .mockResolvedValue({ action: "sharedAction" } as never);
    });
    afterEach(() => {
      Platform.OS = originalOS;
    });
    // ListScreen hands the header to the navigator through setOptions.
    const headerRightEnd = () =>
      (mockNavigation.setOptions as jest.Mock).mock.calls
        .map(([options]) => options.headerRight)
        .filter(Boolean)
        .at(-1)().props.headerRightEnd;
    const pressShare = () =>
      act(async () =>
        shareButton(headerRightEnd()).onPress(),
      );

    it("names the owner in the link to one's own collection", async () => {
      await renderScreen();
      await screen.findByText("Cuckoo");
      await pressShare();

      expect(shareSpy).toHaveBeenCalledWith({
        url: expect.stringMatching(
          /\/users\/photo\/1\/\?territory=7&o=-date&share=1$/,
        ),
      });
    });

    it("shares someone else's collection even from a private profile", async () => {
      mockProfile = { user: 1, private: true };
      mockRoute = createRouteMock("PhotoCollection", { profileId: 2 });
      await renderScreen();
      await screen.findByText("Cuckoo");
      await pressShare();

      expect(shareSpy).toHaveBeenCalledWith({
        url: expect.stringContaining("/users/photo/2/"),
      });
    });

    it("explains instead of sharing one's own while the profile is private", async () => {
      mockProfile = { user: 1, private: true };
      await renderScreen();
      await screen.findByText("Cuckoo");
      await pressShare();

      expect(Toast.show).toHaveBeenCalledWith(
        expect.objectContaining({ text1: "profile_private" }),
      );
      expect(shareSpy).not.toHaveBeenCalled();
    });

    it("has nothing to share on the owner-only tab", async () => {
      await renderScreen();
      await screen.findByText("Cuckoo");
      await fireEvent.press(screen.getByTestId("tab-missing"));

      expect(headerRightEnd()).toEqual([
        expect.objectContaining({ condition: false }),
      ]);
    });
  });

  describe("a species seen but not photographed", () => {
    const openRow = async (observations_count: number) => {
      (fetchPhotoCollectionMissing as jest.Mock).mockResolvedValue({
        count: 1,
        results: [
          {
            species_data: { id: 13, name_lang: "Sparrow", segment: "sparrow" },
            observations_count,
            last_seen: null,
          },
        ],
      });
      await renderScreen();
      await fireEvent.press(await screen.findByTestId("tab-missing"));
      await fireEvent.press(await screen.findByTestId("photo-missing-row-13"));
    };
    const listOfItsObservations = {
      filtersOverride: {
        territory: 7,
        date: null,
        place: null,
        species: 13,
        speciesName: "Sparrow",
      },
    };

    it("leads to its observations on the same slice", async () => {
      await openRow(4);

      expect(fetchOnlyObservationOfSpecies).not.toHaveBeenCalled();
      expect(mockNavigation.navigate).toHaveBeenCalledWith(
        "Observations",
        listOfItsObservations,
      );
    });

    it("leads straight to the only observation", async () => {
      const observation = { id: 77 };
      (fetchOnlyObservationOfSpecies as jest.Mock).mockResolvedValue(observation);
      await openRow(1);

      expect(fetchOnlyObservationOfSpecies).toHaveBeenCalledWith(
        { territory: 7, date: null },
        13,
      );
      expect(mockNavigation.navigate).toHaveBeenCalledTimes(1);
      expect(mockNavigation.navigate).toHaveBeenCalledWith("ObservationDetail", {
        observationId: 77,
        initialObservation: observation,
      });
    });

    it("falls back to the list when the only one cannot be resolved", async () => {
      (fetchOnlyObservationOfSpecies as jest.Mock).mockResolvedValue(null);
      await openRow(1);

      expect(mockNavigation.navigate).toHaveBeenCalledWith(
        "Observations",
        listOfItsObservations,
      );
    });
  });

  describe("every frame of a species", () => {
    const frame = (id: number, observation_id: number) => ({
      photo: { id, image: `obs/${id}.jpg`, thumbnail: null },
      observation_id,
      date: "2026-05-10T00:00:00Z",
    });
    const openTile = async () => {
      await renderScreen();
      await fireEvent.press(await screen.findByTestId("photo-collection-tile-11"));
    };

    it("swaps the viewer over to them", async () => {
      (fetchPhotoCollectionFrames as jest.Mock).mockResolvedValue({
        count: 2,
        results: [frame(1, 101), frame(2, 102)],
      });
      await openTile();
      expect(viewerAction("photo-viewer-frames").isVisible(0)).toBe(true);

      await act(async () => viewerAction("photo-viewer-frames").onPress(0));

      expect(fetchPhotoCollectionFrames).toHaveBeenCalledWith(11, {
        territory: 7,
        date: null,
      });
      expect(viewer()).toMatchObject({
        visible: true,
        initialIndex: 0,
        photosKey: "11",
      });
      expect(viewer().photos.map((p: { uri: string }) => p.uri)).toEqual([
        expect.stringMatching(/obs\/1\.jpg$/),
        expect.stringMatching(/obs\/2\.jpg$/),
      ]);
      // Already looking at them all.
      expect(viewerAction("photo-viewer-frames").isVisible(0)).toBe(false);
      // The observation of the frame on screen, not of the tile's.
      await act(async () => viewerAction("photo-viewer-observation").onPress(1));
      expect(mockNavigation.navigate).toHaveBeenCalledWith("ObservationDetail", {
        observationId: 102,
      });
    });

    it("does not reopen a viewer closed while they were loading", async () => {
      let resolve: (value: unknown) => void = () => {};
      (fetchPhotoCollectionFrames as jest.Mock).mockReturnValue(
        new Promise((r) => (resolve = r)),
      );
      await openTile();
      await act(async () => {
        viewerAction("photo-viewer-frames").onPress(0);
      });
      expect(viewerAction("photo-viewer-frames").loading).toBe(true);

      await act(async () => viewer().onClose());
      await act(async () => resolve({ count: 1, results: [frame(1, 101)] }));

      expect(viewer().visible).toBe(false);
      expect(viewerAction("photo-viewer-frames").loading).toBe(false);
    });

    it("closes the viewer to show why they did not load", async () => {
      const error = new Error("offline");
      (fetchPhotoCollectionFrames as jest.Mock).mockRejectedValue(error);
      await openTile();
      await act(async () => viewerAction("photo-viewer-frames").onPress(0));

      expect(viewer().visible).toBe(false);
      expect(mockShowErrorToast).toHaveBeenCalledWith(
        error,
        "photoCollectionFrames",
      );
    });
  });

  describe("choosing the cover", () => {
    const frame = (id: number) => ({
      photo: { id, image: `obs/${id}.jpg`, thumbnail: null },
      observation_id: 100 + id,
      date: "2026-05-10T00:00:00Z",
    });
    // The tile of species 11 carries photo 1, the second of its frames here.
    const openFrames = async () => {
      (fetchPhotoCollectionFrames as jest.Mock).mockResolvedValue({
        count: 2,
        results: [frame(2), frame(1)],
      });
      await renderScreen();
      await fireEvent.press(await screen.findByTestId("photo-collection-tile-11"));
      await act(async () => viewerAction("photo-viewer-frames").onPress(0));
    };
    const offered = (index: number) => ({
      make: viewerAction("photo-viewer-make-cover").isVisible(index),
      is: viewerAction("photo-viewer-is-cover").isVisible(index),
    });

    it("is offered among the frames only, starting from the current cover", async () => {
      await renderScreen();
      await fireEvent.press(await screen.findByTestId("photo-collection-tile-11"));
      expect(offered(0)).toEqual({ make: false, is: false });
      await screen.unmount();

      await openFrames();
      expect(viewer().initialIndex).toBe(1);
      expect(offered(0)).toEqual({ make: true, is: false });
      expect(offered(1)).toEqual({ make: false, is: true });
    });

    it("marks the new cover and refreshes the grid", async () => {
      (setPhotoAsCover as jest.Mock).mockResolvedValue(undefined);
      await openFrames();
      expect(fetchPhotoCollection).toHaveBeenCalledTimes(1);

      await act(async () => viewerAction("photo-viewer-make-cover").onPress(0));

      expect(setPhotoAsCover).toHaveBeenCalledWith(2);
      expect(viewer().visible).toBe(true);
      expect(offered(0)).toEqual({ make: false, is: true });
      expect(offered(1)).toEqual({ make: true, is: false });
      expect(fetchPhotoCollection).toHaveBeenCalledTimes(2);
    });

    it("closes the viewer to show why it failed", async () => {
      const error = new Error("offline");
      (setPhotoAsCover as jest.Mock).mockRejectedValue(error);
      await openFrames();

      await act(async () => viewerAction("photo-viewer-make-cover").onPress(0));

      expect(viewer().visible).toBe(false);
      expect(mockShowErrorToast).toHaveBeenCalledWith(error);
      expect(fetchPhotoCollection).toHaveBeenCalledTimes(1);
    });
  });

  it("splits the grid into families under the taxonomic sort only", async () => {
    const family = { id: 5, name_lang: "Cuckoos", name_latin: "Cuculidae" };
    (fetchPhotoCollection as jest.Mock).mockResolvedValue({
      ...collection,
      results: collection.results.map((row, i) => ({
        ...row,
        species_data: { ...row.species_data, ioc_id: i, family },
      })),
    });
    await renderScreen();
    await screen.findByText("Cuckoo");
    expect(screen.queryByText("Cuckoos")).toBeNull();

    await screen.unmount();
    mockSynced = { sort: "ioc_id", search: "" };
    await renderScreen();
    expect(await screen.findByText("Cuckoos")).toBeOnTheScreen();
    expect(tileOrder()).toEqual(["11", "12"]);
  });

  it("offers to add an observation when the own collection is empty", async () => {
    (fetchPhotoCollection as jest.Mock).mockResolvedValue({
      count: 0,
      rank: null,
      results: [],
    });
    await renderScreen();

    // Even though filters are on: they nearly always are here.
    expect(await screen.findByText("photo_collection_empty_own")).toBeOnTheScreen();
    await fireEvent.press(screen.getByText("add_observation"));
    expect(mockNavigation.navigate).toHaveBeenCalledWith("ObservationEditor", {
      defaultTerritory: 7,
      returnMode: "back",
    });
  });

  it.each([
    [2, "photo_missing_empty"],
    // Regression (Notion #520): with nothing seen at all it still said that
    // every species was photographed.
    [0, "photo_missing_no_observations"],
  ])("words an empty missing tab by whether anything was seen (%s)", async (count, text) => {
    (fetchPhotoCollection as jest.Mock).mockResolvedValue({
      ...collection,
      count,
      results: collection.results.slice(0, count),
    });
    (fetchPhotoCollectionMissing as jest.Mock).mockResolvedValue({
      count: 0,
      results: [],
    });
    await renderScreen();
    await fireEvent.press(await screen.findByTestId("tab-missing"));

    expect(await screen.findByText(text)).toBeOnTheScreen();
  });

  it("switches between the tabs both ways once both are loaded", async () => {
    // Regression: the grid (3 columns) and the missing list (1 column) used to
    // be one FlatList instance to React, and with both tabs already loaded no
    // loading state unmounted it in between — FlatList throws "Changing
    // numColumns on the fly is not supported".
    await renderScreen();
    await screen.findByText("Cuckoo");

    fireEvent.press(screen.getByTestId("tab-missing"));
    await screen.findByText("Sparrow");
    fireEvent.press(screen.getByTestId("tab-photographed"));
    expect(await screen.findByText("Cuckoo")).toBeOnTheScreen();
    fireEvent.press(screen.getByTestId("tab-missing"));
    expect(await screen.findByText("Sparrow")).toBeOnTheScreen();
  });

  it("has no missing tab on someone else's collection", async () => {
    mockRoute = createRouteMock<{ profileId?: number }>("PhotoCollection", {
      profileId: 42,
    });
    await renderScreen();
    await screen.findByText("Cuckoo");

    expect(fetchPhotoCollection).toHaveBeenCalledWith(42, expect.anything());
    expect(fetchPhotoCollectionMissing).not.toHaveBeenCalled();
    expect(screen.queryByTestId("tab-missing")).toBeNull();

    await fireEvent.press(screen.getByTestId("photo-collection-tile-11"));
    // The frames endpoint answers for one's own profile only.
    expect(viewerAction("photo-viewer-frames").isVisible(0)).toBe(false);
    await act(async () => viewerAction("photo-viewer-observation").onPress(0));
    expect(mockNavigation.navigate).toHaveBeenCalledWith("CommunityDetail", {
      observationId: 101,
    });
    expect(track).toHaveBeenCalledWith("photo_collection_viewed", { own: false });
  });

  // `/users/photo/<id>/` names its owner, and navigation hands the id over as
  // a string (Notion #525).
  it("treats a link to one's own collection as one's own", async () => {
    mockRoute = createRouteMock<{ profileId?: number }>("PhotoCollection", {
      profileId: "1" as unknown as number,
    });
    await renderScreen();
    await screen.findByText("Cuckoo");

    expect(fetchPhotoCollection).toHaveBeenCalledWith(undefined, expect.anything());
    expect(screen.getByTestId("tab-missing")).toBeTruthy();
    expect(track).toHaveBeenCalledWith("photo_collection_viewed", { own: true });
  });
});

// For those who added their photos before the question existed, and those who
// swiped the sheet away.
describe("the question about showing the photos on species pages", () => {
  it("is a card on one's own collection, and passes the answer on", async () => {
    mockNeedsAnswer = true;
    await renderScreen();

    await fireEvent.press(await screen.findByTestId("catalog-photos-allow"));
    expect(mockConsentAnswer).toHaveBeenLastCalledWith(true, "collection");

    await fireEvent.press(screen.getByTestId("catalog-photos-decline"));
    expect(mockConsentAnswer).toHaveBeenLastCalledWith(false, "collection");
  });

  it("is gone once answered", async () => {
    await renderScreen();
    await screen.findByText("Cuckoo");
    expect(screen.queryByTestId("catalog-photos-card")).toBeNull();
  });

  it("is not asked on someone else's collection", async () => {
    mockNeedsAnswer = true;
    mockRoute = createRouteMock<{ profileId?: number }>("PhotoCollection", {
      profileId: 77,
    });
    await renderScreen();
    await screen.findByText("Cuckoo");
    expect(screen.queryByTestId("catalog-photos-card")).toBeNull();
  });

  it("is not asked while there are no photos to show", async () => {
    mockNeedsAnswer = true;
    (fetchPhotoCollection as jest.Mock).mockResolvedValue({
      count: 0,
      rank: null,
      results: [],
    });
    await renderScreen();
    await act(async () => {});
    expect(screen.queryByTestId("catalog-photos-card")).toBeNull();
  });
});

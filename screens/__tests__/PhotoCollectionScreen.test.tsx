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
jest.mock("../../store/language-context", () => ({
  useLanguage: () => ({ language: "en" }),
}));
jest.mock("../../store/filters-context", () => ({
  useFilters: () => ({ territory: 7, date: null }),
}));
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
jest.mock("../../components/ui/PhotoViewerModal", () => ({
  __esModule: true,
  default: () => null,
}));
const mockOpenSpecies = jest.fn();
jest.mock("../../hooks/useOpenSpecies", () => ({
  useOpenSpecies: () => mockOpenSpecies,
}));
jest.mock("../../services/analytics", () => ({ track: jest.fn() }));
jest.mock("../../util/fetches", () => ({
  fetchPhotoCollection: jest.fn(),
  fetchPhotoCollectionMissing: jest.fn(),
}));
jest.mock("@react-navigation/native", () => ({
  useNavigation: () => mockNavigation,
  useRoute: () => mockRoute,
}));

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react-native";

import PhotoCollectionScreen from "../PhotoCollectionScreen";
import {
  fetchPhotoCollection,
  fetchPhotoCollectionMissing,
} from "../../util/fetches";
import { track } from "../../services/analytics";
import { createNavigationMock, createRouteMock } from "../test-utils";

const mockNavigation = createNavigationMock();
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

  it("loads the missing list only when its tab is opened", async () => {
    await renderScreen();
    await screen.findByText("Cuckoo");
    expect(fetchPhotoCollectionMissing).not.toHaveBeenCalled();

    fireEvent.press(screen.getByTestId("tab-missing"));

    expect(await screen.findByText("Sparrow")).toBeOnTheScreen();
    expect(screen.getByText("photo_missing_seen_times:4")).toBeOnTheScreen();
    fireEvent.press(screen.getByTestId("photo-missing-row-13"));
    expect(mockOpenSpecies).toHaveBeenCalledWith("sparrow", "photo_collection");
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
    expect(screen.queryByTestId("tab-missing")).toBeNull();
    expect(track).toHaveBeenCalledWith("photo_collection_viewed", { own: false });
  });
});

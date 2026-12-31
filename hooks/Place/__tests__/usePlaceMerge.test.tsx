// A real QueryClient; the fetchers and the network state are the only mocks.
jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);
jest.mock("../../../util/fetches", () => ({
  fetchMyPlaces: jest.fn(),
  fetchPlacesForMap: jest.fn(),
}));
jest.mock("../../useIsOnline", () => ({ useIsOnline: jest.fn() }));
jest.mock("../../../store/language-context", () => ({
  useLanguage: () => ({ language: "en" }),
}));

import AsyncStorage from "@react-native-async-storage/async-storage";
import { QueryClient, QueryClientProvider, notifyManager } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";

import { fetchMyPlaces, fetchPlacesForMap } from "../../../util/fetches";
import { useIsOnline } from "../../useIsOnline";
import { PlaceItem } from "../../../types";
import {
  defaultKeeper,
  findMergeCandidates,
  useMergeCandidates,
  useMergeSuggestion,
} from "../usePlaceMerge";

// See useOfflineDiary.test.tsx's comment on this.
notifyManager.setScheduler((callback) => callback());

// 0.001° of latitude is about 111 m.
const place = (id: number, latOffset: number, overrides: Partial<PlaceItem> = {}) =>
  ({
    id,
    name: `Place ${id}`,
    territory: 5,
    observation_count: 0,
    location: { type: "Point", coordinates: [27.5, 53.9 + latOffset] },
    ...overrides,
  }) as PlaceItem;

const dropdownItem = (item: PlaceItem) => ({
  value: item.id,
  label: item.name,
  location: item.location,
});

const ORIGIN = place(1, 0);

let queryClient: QueryClient;
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  (useIsOnline as jest.Mock).mockReturnValue(true);
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});

afterEach(() => {
  queryClient.clear();
});

describe("findMergeCandidates", () => {
  it("lists neighbours within 500 m, nearest first, without the place itself and unsynced ones", () => {
    const places = [ORIGIN, place(2, 0.004), place(3, 0.0001), place(4, 0.006), place(-5, 0)];

    expect(findMergeCandidates(ORIGIN, places).map((c) => c.place.id)).toEqual([3, 2]);
  });
});

describe("defaultKeeper", () => {
  it("keeps the place with the most observations, the first on a tie", () => {
    const busy = place(2, 0, { observation_count: 4 });

    expect(defaultKeeper([ORIGIN, busy, place(3, 0, { observation_count: 4 })])).toBe(busy);
    expect(defaultKeeper([ORIGIN, place(3, 0)])).toBe(ORIGIN);
  });
});

it("useMergeCandidates takes the place's own row from the list, whose counts ignore the date filter", async () => {
  (fetchPlacesForMap as jest.Mock).mockResolvedValue({
    results: [place(1, 0, { observation_count: 9 }), place(2, 0.0002)],
  });
  const filteredByDate = place(1, 0, { observation_count: 1 });

  const { result } = await renderHook(() => useMergeCandidates(filteredByDate), { wrapper });
  await waitFor(() => expect(result.current.candidates).toHaveLength(1));

  expect(fetchPlacesForMap).toHaveBeenCalledWith({ territory: 5 });
  expect(result.current.origin.observation_count).toBe(9);
});

describe("useMergeSuggestion", () => {
  const suggest = async (item: PlaceItem | undefined = ORIGIN) =>
    renderHook(() => useMergeSuggestion(item), { wrapper });

  it("offers the nearest place within 100 m", async () => {
    (fetchMyPlaces as jest.Mock).mockResolvedValue(
      [ORIGIN, place(2, 0.0005), place(3, 0.0002)].map(dropdownItem),
    );
    const { result } = await suggest();

    await waitFor(() => expect(result.current.suggestion?.place.value).toBe(3));
  });

  it("says nothing about a place that is merely around", async () => {
    (fetchMyPlaces as jest.Mock).mockResolvedValue([place(2, 0.002)].map(dropdownItem));
    const { result } = await suggest();
    await waitFor(() => expect(fetchMyPlaces).toHaveBeenCalled());
    await act(async () => {});

    expect(result.current.suggestion).toBeNull();
  });

  it("moves on to the next neighbour once dismissed, and remembers it from either side", async () => {
    (fetchMyPlaces as jest.Mock).mockResolvedValue(
      [ORIGIN, place(2, 0.0005), place(3, 0.0002)].map(dropdownItem),
    );
    const { result } = await suggest();
    await waitFor(() => expect(result.current.suggestion?.place.value).toBe(3));

    await act(async () => result.current.dismiss());
    expect(result.current.suggestion?.place.value).toBe(2);

    // Place 3's own screen: the pair 1–3 is settled, 2 is the one left.
    const { result: other } = await suggest(place(3, 0.0002));
    await waitFor(() => expect(other.current.suggestion?.place.value).toBe(2));
  });

  it.each([
    ["offline", false, ORIGIN],
    ["for a place not on the server yet", true, place(-1, 0)],
    ["for a place with an unsent edit", true, place(1, 0, { _pendingSync: "pending" })],
    ["before the place has loaded", true, undefined],
  ])("stays quiet %s", async (_case, online, item) => {
    (useIsOnline as jest.Mock).mockReturnValue(online);
    const { result } = await renderHook(() => useMergeSuggestion(item), { wrapper });
    await act(async () => {});

    expect(result.current.suggestion).toBeNull();
    expect(fetchMyPlaces).not.toHaveBeenCalled();
  });
});

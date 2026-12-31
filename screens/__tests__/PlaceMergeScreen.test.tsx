jest.mock("../../store/theme-context", () => ({
  useTheme: () => require("../mockTheme").mockUseTheme(),
}));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? `${key}(${Object.values(opts).join("|")})` : key,
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));
jest.mock("@expo/vector-icons", () => {
  const { View } = require("react-native");
  return { Ionicons: View };
});
jest.mock("expo-image", () => {
  const { View } = require("react-native");
  return { Image: View };
});
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("react-native-toast-message", () => ({ show: jest.fn() }));
jest.mock("@react-navigation/native", () => ({
  useNavigation: () => mockNavigation,
  useRoute: () => mockRoute,
}));
jest.mock("../../components/ui/BackgroundScene2", () => {
  const { View } = require("react-native");
  return { __esModule: true, default: View };
});
jest.mock("../../components/Map/PlacesMap", () => {
  const { View } = require("react-native");
  return {
    __esModule: true,
    default: (props: Record<string, unknown>) => {
      mockMapProps(props);
      return <View />;
    },
  };
});
jest.mock("../../hooks/Place/usePlaceMerge", () => ({
  defaultKeeper: jest.requireActual<{ defaultKeeper: unknown }>(
    "../../hooks/Place/usePlaceMerge",
  ).defaultKeeper,
  useMergeCandidates: jest.fn(),
}));
jest.mock("../../store/language-context", () => ({ useLanguage: jest.fn() }));
jest.mock("../../util/fetches", () => ({}));
jest.mock("../../util/storageHelper", () => ({}));
jest.mock("../../hooks/Place/useOfflinePlace", () => ({ useMergePlaces: jest.fn() }));
jest.mock("../../hooks/repositories/placeRepository", () => ({
  hasQueuedMutations: jest.fn(),
}));
jest.mock("../../services/sync/placeSync", () => ({ runPlaceSync: jest.fn() }));
jest.mock("../../hooks/useIsOnline", () => ({ useIsOnline: jest.fn() }));
jest.mock("../../hooks/useApiError", () => ({
  useApiError: () => ({ showErrorToast: mockShowErrorToast }),
}));
jest.mock("../../services/bottomSheet", () => ({ BottomSheet: { show: jest.fn() } }));

import { act, fireEvent, render, screen } from "@testing-library/react-native";
import Toast from "react-native-toast-message";

import { useMergeCandidates } from "../../hooks/Place/usePlaceMerge";
import { useMergePlaces } from "../../hooks/Place/useOfflinePlace";
import * as placeRepository from "../../hooks/repositories/placeRepository";
import { runPlaceSync } from "../../services/sync/placeSync";
import { useIsOnline } from "../../hooks/useIsOnline";
import { BottomSheet } from "../../services/bottomSheet";
import { createNavigationMock, createRouteMock } from "../test-utils";
import PlaceMergeScreen from "../PlaceMergeScreen";

const mockShowErrorToast = jest.fn();
const mockMapProps = jest.fn();
const mockMutateAsync = jest.fn();
const mockNavigation = createNavigationMock();

const place = (id: number, name: string, observations: number, diaries = 0) => ({
  id,
  name,
  observation_count: observations,
  diary_place_count: diaries,
  location: { type: "Point", coordinates: [27.5, 53.9] },
});
const POND = place(1, "Pond", 2, 1);
const POND2 = place(2, "Pond 2", 10, 3);
const FOREST = place(3, "Forest", 0);

let mockRoute = createRouteMock("PlaceMerge", { place: POND } as Record<string, unknown>);

const mockCandidates = (overrides: Record<string, unknown> = {}) =>
  (useMergeCandidates as jest.Mock).mockReturnValue({
    origin: POND,
    candidates: [
      { place: POND2, distanceM: 20 },
      { place: FOREST, distanceM: 300 },
    ],
    data: {},
    isLoading: false,
    isError: false,
    error: null,
    refetch: jest.fn(),
    ...overrides,
  });

const press = async (testID: string) => fireEvent.press(screen.getByTestId(testID));
const sheet = () => (BottomSheet.show as jest.Mock).mock.calls.at(-1)![0];
const confirm = async () => {
  await act(async () => {
    await sheet().onConfirm();
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  mockRoute = createRouteMock("PlaceMerge", { place: POND });
  mockCandidates();
  (useIsOnline as jest.Mock).mockReturnValue(true);
  (useMergePlaces as jest.Mock).mockReturnValue({ mutateAsync: mockMutateAsync, isPending: false });
  (placeRepository.hasQueuedMutations as jest.Mock).mockReturnValue(false);
  mockMutateAsync.mockResolvedValue(POND2);
});

it("asks for nothing until a second place is ticked", async () => {
  await render(<PlaceMergeScreen />);
  await press("merge-places-button");
  expect(BottomSheet.show).not.toHaveBeenCalled();
});

it("keeps the place with the most observations by default and says what will happen", async () => {
  await render(<PlaceMergeScreen />);
  await press("merge-place-2");
  await press("merge-places-button");

  expect(sheet().danger).toBe(true);
  expect(sheet().description).toBe(
    [
      "merge_places_confirm_observations(2|Pond 2)",
      "merge_places_confirm_diaries(1|Pond 2)",
      "merge_places_confirm_deleted(1|quoted_name(Pond))",
      "merge_places_confirm_final",
    ].join(" "),
  );

  await confirm();
  expect(mockMutateAsync).toHaveBeenCalledWith({ targetId: 2, mergeIds: [1] });
  expect(mockNavigation.popTo).toHaveBeenCalledWith("PlaceDetail", {
    placeId: 2,
    initialPlace: POND2,
  });
});

it("lets the user keep another place, and forgets that choice with its tick", async () => {
  await render(<PlaceMergeScreen />);
  await press("merge-place-2");
  await press("merge-place-3");
  await press("merge-keep-3");
  await press("merge-places-button");
  await confirm();
  expect(mockMutateAsync).toHaveBeenLastCalledWith({ targetId: 3, mergeIds: [1, 2] });

  await press("merge-place-3");
  await press("merge-places-button");
  await confirm();
  expect(mockMutateAsync).toHaveBeenLastCalledWith({ targetId: 2, mergeIds: [1] });
});

it("leaves out of the confirmation what does not move", async () => {
  await render(<PlaceMergeScreen />);
  await press("merge-place-3");
  await press("merge-places-button");

  expect(sheet().description).toBe(
    "merge_places_confirm_deleted(1|quoted_name(Forest)) merge_places_confirm_final",
  );
});

it("arrives with the suggested place ticked", async () => {
  mockRoute = createRouteMock("PlaceMerge", { place: POND, preselectedId: 2 });
  await render(<PlaceMergeScreen />);
  await press("merge-places-button");
  await confirm();
  expect(mockMutateAsync).toHaveBeenCalledWith({ targetId: 2, mergeIds: [1] });
});

it("ticks a place from the map, but never unticks the one it was opened for", async () => {
  await render(<PlaceMergeScreen />);
  const map = () => mockMapProps.mock.calls.at(-1)![0];
  expect(map().places).toEqual([POND, POND2, FOREST]);

  await act(async () => map().onSelectPlace({ id: 1 }));
  await act(async () => map().onSelectPlace({ id: 2 }));

  expect(map().selectedId).toBe(2);
  expect(screen.getByTestId("merge-place-1")).toBeChecked();
  expect(screen.getByTestId("merge-place-2")).toBeChecked();
});

describe("edits of these places still in the queue", () => {
  it("go out first", async () => {
    (placeRepository.hasQueuedMutations as jest.Mock)
      .mockReturnValueOnce(true)
      .mockReturnValueOnce(false);
    await render(<PlaceMergeScreen />);
    await press("merge-place-2");
    await press("merge-places-button");

    expect(runPlaceSync).toHaveBeenCalledTimes(1);
    expect(BottomSheet.show).toHaveBeenCalledTimes(1);
  });

  it("block the merge when they cannot be sent", async () => {
    (placeRepository.hasQueuedMutations as jest.Mock).mockReturnValue(true);
    await render(<PlaceMergeScreen />);
    await press("merge-place-2");
    await press("merge-places-button");

    expect(BottomSheet.show).not.toHaveBeenCalled();
    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ text1: "merge_places_unsynced" }),
    );
  });
});

it("is not possible offline", async () => {
  (useIsOnline as jest.Mock).mockReturnValue(false);
  await render(<PlaceMergeScreen />);
  await press("merge-place-2");
  await press("merge-places-button");

  expect(screen.getByText("merge_places_offline")).toBeOnTheScreen();
  expect(BottomSheet.show).not.toHaveBeenCalled();
});

it("stays put on a failure and reports only the server's refusal itself", async () => {
  await render(<PlaceMergeScreen />);
  await press("merge-place-2");
  await press("merge-places-button");

  mockMutateAsync.mockRejectedValueOnce({ isNetworkError: true });
  await confirm();
  expect(mockShowErrorToast).not.toHaveBeenCalled();

  const refusal = { status: 400, response: { data: { place_ids: ["dup"] } } };
  mockMutateAsync.mockRejectedValueOnce(refusal);
  await confirm();
  expect(mockShowErrorToast).toHaveBeenCalledWith(refusal, "PlaceMergeScreen:merge:2");
  expect(mockNavigation.popTo).not.toHaveBeenCalled();
});

it("says so when there is nothing to merge with", async () => {
  mockCandidates({ candidates: [] });
  await render(<PlaceMergeScreen />);
  expect(screen.getByText("merge_places_none")).toBeOnTheScreen();
});

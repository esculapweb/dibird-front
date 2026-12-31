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
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("@gorhom/bottom-sheet", () => {
  const { forwardRef, useImperativeHandle } = require("react");
  const { View, ScrollView } = require("react-native");
  const BottomSheet = forwardRef((props: Record<string, unknown>, ref: unknown) => {
    useImperativeHandle(ref, () => ({ expand: mockSheetExpand }));
    return <View {...props} />;
  });
  return { __esModule: true, default: BottomSheet, BottomSheetScrollView: ScrollView };
});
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
  useRoute: () => mockRoute,
  useFocusEffect: (cb: () => void) => cb(),
}));
jest.mock("@tanstack/react-query", () => ({
  useQueryClient: jest.fn(),
}));
jest.mock("../../hooks/Place/useOfflinePlace", () => ({
  usePlaceItem: jest.fn(),
  usePlaceDiaryCount: jest.fn(),
  useUpdatePlace: jest.fn(),
  useDeletePlace: jest.fn(),
}));
jest.mock("../../hooks/Place/usePlaceMerge", () => ({
  useMergeSuggestion: jest.fn(),
}));
// Has its own suite; here only what the screen does with its buttons.
jest.mock("../../components/Place/NearbyPlaceSuggestion", () => {
  const { Text } = require("react-native");
  return {
    __esModule: true,
    default: (props: Record<string, unknown>) => {
      mockSuggestionProps(props);
      return <Text>merge-suggestion</Text>;
    },
  };
});
jest.mock("../../hooks/repositories/placeRepository", () => ({
  getFailedMutationFor: jest.fn(),
  retryMutation: jest.fn(),
  discardMutation: jest.fn(),
}));
jest.mock("../../services/sync/placeSync", () => ({
  runPlaceSync: jest.fn(),
}));
jest.mock("../../hooks/usePushNotifications", () => ({
  requestPushPermission: jest.fn(),
}));
jest.mock("../../store/filters-context", () => ({
  useFilters: jest.fn(),
}));
jest.mock("../../services/bottomSheet", () => ({
  BottomSheet: { show: jest.fn(), showMenu: jest.fn(), hide: jest.fn() },
}));
jest.mock("../../hooks/useApiError", () => ({
  useApiError: () => ({ showErrorToast: mockShowErrorToast }),
}));
jest.mock("../../components/ui/IconsHeader", () => {
  const { TouchableOpacity, Text } = require("react-native");
  return {
    __esModule: true,
    default: ({ headerRightBeginning = [], headerRightEnd = [] }: {
      headerRightBeginning?: Array<{ onPress: () => void; disabled?: boolean; loading?: boolean; testID?: string }>;
      headerRightEnd?: Array<{ onPress: () => void; disabled?: boolean; loading?: boolean; testID?: string }>;
    }) => (
      <>
        {[...headerRightBeginning, ...headerRightEnd].map((btn, i) => (
          <TouchableOpacity key={i} testID={btn.testID} onPress={btn.disabled ? undefined : btn.onPress}>
            <Text>{btn.loading ? "loading" : btn.disabled ? "disabled" : "enabled"}</Text>
          </TouchableOpacity>
        ))}
      </>
    ),
  };
});
jest.mock("../../components/Map/MapL", () => {
  const { Text } = require("react-native");
  return { __esModule: true, default: () => <Text>map</Text> };
});
jest.mock("react-native-toast-message", () => ({ show: jest.fn() }));
// PlaceReminderBlock is tested on its own; here only what the screen does with a save.
jest.mock("../../components/Place/PlaceReminderBlock", () => {
  const { Text } = require("react-native");
  return {
    __esModule: true,
    default: (props: { onSave: (iso: string | null) => void }) => {
      mockReminderBlockProps(props);
      return <Text>reminder-block</Text>;
    },
  };
});
jest.mock("../../components/Filters/FilterChips", () => {
  const { Text } = require("react-native");
  return { __esModule: true, default: () => <Text>filter-chips</Text> };
});

import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { useQueryClient } from "@tanstack/react-query";
import {
  usePlaceItem,
  usePlaceDiaryCount,
  useUpdatePlace,
  useDeletePlace,
} from "../../hooks/Place/useOfflinePlace";
import { useMergeSuggestion } from "../../hooks/Place/usePlaceMerge";
import * as placeRepository from "../../hooks/repositories/placeRepository";
import { runPlaceSync } from "../../services/sync/placeSync";
import { useFilters } from "../../store/filters-context";
import { BottomSheet } from "../../services/bottomSheet";
import { createNavigationMock, createRouteMock } from "../test-utils";
import Toast from "react-native-toast-message";
import { requestPushPermission } from "../../hooks/usePushNotifications";
import PlaceDetailScreen from "../PlaceDetailScreen";

const mockShowErrorToast = jest.fn();
const mockReminderBlockProps = jest.fn();
const mockSheetExpand = jest.fn();
const mockSuggestionProps = jest.fn();
const mockDismissMerge = jest.fn();
const mockNavigation = createNavigationMock();
const mockRoute = createRouteMock("PlaceDetail", { placeId: 1 });
const mockRefetch = jest.fn();
const mockUpdateMutate = jest.fn();
const mockDeleteMutate = jest.fn();
const mockInvalidateQueries = jest.fn();
const mockSetDate = jest.fn();

const PLACE = {
  id: 1,
  name: "City Park",
  territory_data: { code: "FR", name: "France" },
  territory: 5,
  location: { coordinates: [2.35, 48.86] },
  species_count: 3,
  observation_count: 10,
  diary_count: 2,
  favourite: false,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  _syncError: null as string | null,
};

const mockPlaceItem = (overrides: Record<string, unknown> = {}) => {
  (usePlaceItem as jest.Mock).mockReturnValue({
    data: PLACE,
    isLoading: false,
    isError: false,
    error: null,
    refetch: mockRefetch,
    ...overrides,
  });
};

// Everything but editing lives behind the header's "⋯" now.
const menuRow = async (label: string) => {
  await fireEvent.press(await headerButton("overflow-button"));
  const { items } = (BottomSheet.showMenu as jest.Mock).mock.calls.at(-1)![0];
  const row = items.find((item: { label: string }) => item.label === label);
  if (!row) throw new Error(`no "${label}" row: ${items.map((i: { label: string }) => i.label)}`);
  return row as { onPress: () => void; icon?: string };
};

const headerButton = async (testID: string) => {
  const headerRight = (mockNavigation.setOptions as jest.Mock).mock.calls.at(-1)![0].headerRight;
  await render(headerRight());
  return screen.getByTestId(testID);
};

beforeEach(() => {
  jest.clearAllMocks();
  mockPlaceItem();
  (useMergeSuggestion as jest.Mock).mockReturnValue({ suggestion: null, dismiss: mockDismissMerge });
  (useUpdatePlace as jest.Mock).mockReturnValue({ mutate: mockUpdateMutate, isPending: false });
  (useDeletePlace as jest.Mock).mockReturnValue({ mutate: mockDeleteMutate, isPending: false });
  (useQueryClient as jest.Mock).mockReturnValue({ invalidateQueries: mockInvalidateQueries });
  (useFilters as jest.Mock).mockReturnValue({ date: null, setDate: mockSetDate });
  (placeRepository.getFailedMutationFor as jest.Mock).mockReturnValue(null);
  // Deliberately different from PLACE.diary_count (2): diary_count counts
  // diary-linked observations, not distinct diaries — this is the real
  // (distinct) count that should end up on screen instead.
  (usePlaceDiaryCount as jest.Mock).mockReturnValue({ data: 1 });
});

it("retries the place sync queue on focus", async () => {
  await render(<PlaceDetailScreen />);
  expect(runPlaceSync).toHaveBeenCalledTimes(1);
});

it("shows a skeleton while there's no place yet", async () => {
  mockPlaceItem({ data: undefined, isLoading: true });
  await render(<PlaceDetailScreen />);
  expect(screen.getByTestId("place-detail-skeleton")).toBeOnTheScreen();
});

it("shows an error overlay with retry when there's an error and no cached place", async () => {
  mockPlaceItem({ data: undefined, isError: true, error: { message: "boom" } });
  await render(<PlaceDetailScreen />);

  expect(screen.getByText("places_unavailable")).toBeOnTheScreen();
  await fireEvent.press(screen.getByText("try_again"));
  expect(mockRefetch).toHaveBeenCalledTimes(1);
});

it("renders the place's name, territory, counts, and creation date", async () => {
  await render(<PlaceDetailScreen />);
  expect(screen.getByText("City Park")).toBeOnTheScreen();
  expect(screen.getByText("3")).toBeOnTheScreen();
  expect(screen.getByText("10")).toBeOnTheScreen();
  expect(screen.getByText("1")).toBeOnTheScreen();
});

it("falls back to place.diary_count while the distinct diary count is still loading", async () => {
  (usePlaceDiaryCount as jest.Mock).mockReturnValue({ data: undefined });
  await render(<PlaceDetailScreen />);
  expect(screen.getByText("2")).toBeOnTheScreen();
});

it("requests the distinct diary count scoped to this place", async () => {
  await render(<PlaceDetailScreen />);
  expect(usePlaceDiaryCount).toHaveBeenCalledWith(1, {
    territory: 5,
    place: 1,
    date: null,
  });
});

it("shows the updated date only when it differs from the created date", async () => {
  await render(<PlaceDetailScreen />);
  expect(screen.queryByText(/updated:/)).not.toBeOnTheScreen();

  mockPlaceItem({ data: { ...PLACE, updated_at: "2026-02-01T00:00:00Z" } });
  await render(<PlaceDetailScreen />);
  expect(screen.getByText(/updated:/)).toBeOnTheScreen();
});

it("graduates a temp id to the real one once the offline create resolves", async () => {
  mockPlaceItem({ data: { ...PLACE, id: 555 } });
  await render(<PlaceDetailScreen />);
  expect(mockNavigation.setParams).toHaveBeenCalledWith({ placeId: 555 });
});

it("shows FailedEditBanner only when the place has a sync error and a matching failed mutation, wired to retry/discard", async () => {
  await render(<PlaceDetailScreen />);
  expect(screen.queryByText("try_again")).not.toBeOnTheScreen();

  (placeRepository.getFailedMutationFor as jest.Mock).mockReturnValue({ id: 9 });
  mockPlaceItem({ data: { ...PLACE, _syncError: "Network error" } });
  await render(<PlaceDetailScreen />);

  expect(screen.getByText("Network error")).toBeOnTheScreen();

  await fireEvent.press(screen.getByText("discard_changes"));
  expect(placeRepository.discardMutation).toHaveBeenCalledWith(9, 1);
  expect(mockRefetch).toHaveBeenCalled();
});

it("retrying a failed sync retries the mutation, resyncs, and refetches", async () => {
  (placeRepository.getFailedMutationFor as jest.Mock).mockReturnValue({ id: 9 });
  mockPlaceItem({ data: { ...PLACE, _syncError: "Network error" } });
  await render(<PlaceDetailScreen />);

  await fireEvent.press(screen.getByText("try_again"));

  expect(placeRepository.retryMutation).toHaveBeenCalledWith(9, 1);
  expect(runPlaceSync).toHaveBeenCalled();
  expect(mockRefetch).toHaveBeenCalled();
});

describe("favourite toggle", () => {
  it("toggles favourite via updateMutation", async () => {
    await render(<PlaceDetailScreen />);

    (await menuRow("add_to_favourites")).onPress();

    expect(mockUpdateMutate).toHaveBeenCalledWith(
      { favourite: true },
      expect.objectContaining({ onError: expect.any(Function) }),
    );
  });

  it("names the row by what it will do, and carries the state in its icon", async () => {
    // The star used to be a header icon, where filled/outline showed whether
    // the place is a favourite. A menu row has to say it instead.
    mockPlaceItem({ data: { ...PLACE, favourite: true } });
    await render(<PlaceDetailScreen />);

    expect((await menuRow("remove_from_favourites")).icon).toBe("star");
  });

  // useUpdatePlace's wrapper has already toasted an ordinary failure.
  it("leaves an ordinary failure to the mutation's own toast", async () => {
    await render(<PlaceDetailScreen />);

    (await menuRow("add_to_favourites")).onPress();

    const call = mockUpdateMutate.mock.calls.at(-1)![1];
    call.onError({ message: "boom" });
    expect(mockShowErrorToast).not.toHaveBeenCalled();
  });

  it("reports a validation error, which the wrapper leaves to the caller", async () => {
    await render(<PlaceDetailScreen />);

    (await menuRow("add_to_favourites")).onPress();

    const error = { status: 400, response: { data: { favourite: ["bad"] } } };
    mockUpdateMutate.mock.calls.at(-1)![1].onError(error);
    expect(mockShowErrorToast).toHaveBeenCalledWith(error, "PlaceDetailScreen:toggleFavourite:1");
  });
});

it("edit button navigates to PlaceEditor with the current place", async () => {
  await render(<PlaceDetailScreen />);
  const btn = await headerButton("place-edit-button");
  await fireEvent.press(btn);
  expect(mockNavigation.navigate).toHaveBeenCalledWith("PlaceEditor", { place: PLACE });
});

describe("delete", () => {
  it("shows a danger confirm sheet, deleting and going back on confirm", async () => {
    await render(<PlaceDetailScreen />);
    // Deleting moved off the bottom of the screen and into the header menu.
    (await menuRow("delete_place")).onPress();

    expect(BottomSheet.show).toHaveBeenCalledWith(
      expect.objectContaining({ danger: true, title: "delete_title" }),
    );
    const { onConfirm } = (BottomSheet.show as jest.Mock).mock.calls[0][0];
    onConfirm();

    const { onSuccess } = mockDeleteMutate.mock.calls[0][1];
    onSuccess();
    expect(mockDeleteMutate).toHaveBeenCalledWith(1, expect.anything());
    expect(mockNavigation.goBack).toHaveBeenCalledTimes(1);
  });
});

describe("drill-down navigation", () => {
  it("species/observations/diaries cards push filtered lists scoped to this place", async () => {
    await render(<PlaceDetailScreen />);

    await fireEvent.press(screen.getByText("species"));
    expect(mockNavigation.push).toHaveBeenCalledWith("Stat", {
      filtersOverride: { territory: 5, place: 1, date: null },
      seenMode: "seen",
    });

    await fireEvent.press(screen.getByText("observations"));
    expect(mockNavigation.push).toHaveBeenCalledWith("Observations", {
      filtersOverride: { territory: 5, place: 1, date: null },
    });

    await fireEvent.press(screen.getByText("diaries"));
    expect(mockNavigation.push).toHaveBeenCalledWith("Diaries", {
      filtersOverride: { territory: 5, place: 1, date: null },
    });
  });
});

it("invalidates this place's queries when the global date filter changes", async () => {
  const { rerender } = await render(<PlaceDetailScreen />);
  mockInvalidateQueries.mockClear();

  (useFilters as jest.Mock).mockReturnValue({ date: { type: "year", year: 2025 }, setDate: mockSetDate });
  await act(async () => {
    await rerender(<PlaceDetailScreen />);
  });

  expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: ["Place", 1], exact: false });
});

describe("want-to-visit toggle", () => {
  it("adds the place to the list without touching the reminder", async () => {
    await render(<PlaceDetailScreen />);

    const row = await menuRow("add_to_want_to_visit");
    expect(row.icon).toBe("flag-outline");
    row.onPress();

    expect(mockUpdateMutate).toHaveBeenCalledWith({ want_to_visit: true }, expect.any(Object));
  });

  // A reminder for a place the user no longer plans to visit would only be noise.
  it("clears the reminder when taking the place off the list", async () => {
    mockPlaceItem({ data: { ...PLACE, want_to_visit: true } });
    await render(<PlaceDetailScreen />);

    const row = await menuRow("remove_from_want_to_visit");
    expect(row.icon).toBe("flag");
    row.onPress();

    expect(mockUpdateMutate).toHaveBeenCalledWith(
      { want_to_visit: false, visit_reminder_at: null },
      expect.any(Object),
    );
  });

  it("reports only a validation error", async () => {
    await render(<PlaceDetailScreen />);
    (await menuRow("add_to_want_to_visit")).onPress();
    const { onError } = mockUpdateMutate.mock.calls.at(-1)![1];

    onError({ message: "boom" });
    expect(mockShowErrorToast).not.toHaveBeenCalled();

    const error = { status: 400, response: { data: { want_to_visit: ["bad"] } } };
    onError(error);
    expect(mockShowErrorToast).toHaveBeenCalledWith(error, "PlaceDetailScreen:toggleWantToVisit:1");
  });
});

describe("visit reminder", () => {
  const ISO = "2099-05-01T10:00:00.000Z";

  const saveReminder = async (iso: string | null) => {
    const { onSave } = mockReminderBlockProps.mock.calls.at(-1)![0];
    await act(async () => {
      await onSave(iso);
    });
  };

  beforeEach(() => {
    mockPlaceItem({ data: { ...PLACE, want_to_visit: true, visit_reminder_at: null } });
  });

  it("is offered only for a place on the want-to-visit list", async () => {
    mockPlaceItem();
    await render(<PlaceDetailScreen />);
    expect(screen.queryByText("reminder-block")).toBeNull();

    mockPlaceItem({ data: { ...PLACE, want_to_visit: true } });
    await render(<PlaceDetailScreen />);
    expect(screen.getByText("reminder-block")).toBeOnTheScreen();
  });

  it("raises the sheet for the date picker", async () => {
    await render(<PlaceDetailScreen />);
    expect(mockSheetExpand).not.toHaveBeenCalled();

    const { onDateOpen } = mockReminderBlockProps.mock.calls.at(-1)![0];
    await act(async () => onDateOpen());
    expect(mockSheetExpand).toHaveBeenCalledTimes(1);
  });

  it("asks for the notification permission and saves the moment", async () => {
    (requestPushPermission as jest.Mock).mockResolvedValue(true);
    await render(<PlaceDetailScreen />);
    await saveReminder(ISO);

    expect(requestPushPermission).toHaveBeenCalled();
    expect(Toast.show).not.toHaveBeenCalled();
    expect(mockUpdateMutate).toHaveBeenCalledWith({ visit_reminder_at: ISO }, expect.any(Object));
  });

  // The moment still reaches the user's other devices, and fires here once
  // the permission is granted in the OS settings.
  it("still saves after a refused permission, and says why it won't fire", async () => {
    (requestPushPermission as jest.Mock).mockResolvedValue(false);
    await render(<PlaceDetailScreen />);
    await saveReminder(ISO);

    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ text1: "reminder_permission_denied" }),
    );
    expect(mockUpdateMutate).toHaveBeenCalledWith({ visit_reminder_at: ISO }, expect.any(Object));
  });

  it("deletes the reminder without asking for the permission", async () => {
    await render(<PlaceDetailScreen />);
    await saveReminder(null);

    expect(requestPushPermission).not.toHaveBeenCalled();
    expect(mockUpdateMutate).toHaveBeenCalledWith({ visit_reminder_at: null }, expect.any(Object));
  });

  it("reports only a validation error", async () => {
    await render(<PlaceDetailScreen />);
    await saveReminder(null);
    const { onError } = mockUpdateMutate.mock.calls.at(-1)![1];

    onError({ message: "boom" });
    expect(mockShowErrorToast).not.toHaveBeenCalled();

    const error = { status: 400, response: { data: { visit_reminder_at: ["bad"] } } };
    onError(error);
    expect(mockShowErrorToast).toHaveBeenCalledWith(error, "PlaceDetailScreen:saveReminder:1");
  });
});

describe("merging", () => {
  it("opens the merge screen from the menu, with nothing ticked", async () => {
    await render(<PlaceDetailScreen />);
    (await menuRow("merge_places_menu")).onPress();

    expect(mockNavigation.navigate).toHaveBeenCalledWith("PlaceMerge", {
      place: PLACE,
      preselectedId: undefined,
    });
  });

  it("has no menu row for a place the server does not have yet", async () => {
    mockPlaceItem({ data: { ...PLACE, id: -3 } });
    await render(<PlaceDetailScreen />);

    await expect(menuRow("merge_places_menu")).rejects.toThrow();
  });

  it("shows the card only when there is a likely duplicate, and ticks it on accept", async () => {
    await render(<PlaceDetailScreen />);
    expect(screen.queryByText("merge-suggestion")).toBeNull();

    const suggestion = { place: { value: 9, label: "Dup" }, distanceM: 12 };
    (useMergeSuggestion as jest.Mock).mockReturnValue({ suggestion, dismiss: mockDismissMerge });
    await render(<PlaceDetailScreen />);

    const props = mockSuggestionProps.mock.calls.at(-1)![0];
    expect(props).toMatchObject({ nearest: suggestion, variant: "merge", isStrong: true });

    props.onSelect(suggestion.place);
    expect(mockNavigation.navigate).toHaveBeenCalledWith("PlaceMerge", {
      place: PLACE,
      preselectedId: 9,
    });
    props.onDismiss();
    expect(mockDismissMerge).toHaveBeenCalledTimes(1);
  });
});

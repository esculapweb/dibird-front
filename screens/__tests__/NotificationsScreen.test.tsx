jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
const mockShowMenu = jest.fn();
jest.mock("../../services/bottomSheet", () => ({
  BottomSheet: {
    showMenu: (payload: unknown) => mockShowMenu(payload),
    hide: jest.fn(),
  },
}));
jest.mock("../../store/theme-context", () => ({
  useTheme: () => require("../mockTheme").mockUseTheme(),
}));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  // services/i18n.ts's real i18n.use(initReactI18next).init(...) still runs
  // at import time (util/helpers.ts -> services/i18n.ts, pulled in
  // transitively by NotificationCard.tsx) — this stub keeps that call from
  // choking on an undefined plugin once react-i18next itself is mocked.
  initReactI18next: { type: "3rdParty", init: () => {} },
}));
// @expo/vector-icons pulls in expo-font -> expo-asset, unresolvable from
// this project's node_modules layout under jest — same stub as
// components/Profile/__tests__/FailedEditBanner.test.tsx.
jest.mock("@expo/vector-icons", () => {
  const { View } = require("react-native");
  return { Ionicons: View };
});
// Layout only provides chrome (background scene via react-native-svg,
// safe-area, keyboard-aware scroll) irrelevant to this screen's own logic
// — stub to a passthrough so tests don't have to deal with react-native-svg.
jest.mock("../../components/ui/Layout", () => {
  const { View } = require("react-native");
  return {
    __esModule: true,
    default: ({ children }: { children: import("react").ReactNode }) => <View>{children}</View>,
  };
});
jest.mock("@react-navigation/native", () => ({
  useNavigation: () => mockNavigation,
}));
jest.mock("@tanstack/react-query", () => ({
  useInfiniteQuery: jest.fn(),
  useQueryClient: jest.fn(),
}));
jest.mock("../../util/fetches", () => ({
  fetchNotifications: jest.fn(),
  markNotificationsRead: jest.fn(),
}));
jest.mock("expo-updates", () => ({ reloadAsync: jest.fn() }));
jest.mock("../../util/exportDownload", () => ({
  downloadExportFromNotification: jest.fn(),
}));
jest.mock("react-native-toast-message", () => ({ show: jest.fn() }));
const mockShowErrorToast = jest.fn();
jest.mock("../../hooks/useApiError", () => ({
  useApiError: () => ({ showErrorToast: mockShowErrorToast }),
}));

import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import * as Updates from "expo-updates";
import Toast from "react-native-toast-message";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { markNotificationsRead } from "../../util/fetches";
import { downloadExportFromNotification } from "../../util/exportDownload";
import { UNREAD_COUNT_KEY } from "../../hooks/useUnreadCount";
import { AppNotification } from "../../types";
import {
  createNavigationMock,
  openOverflow,
  overflowRow,
} from "../test-utils";
import NotificationsScreen from "../NotificationsScreen";

const mockNavigation = createNavigationMock();
const mockInvalidateQueries = jest.fn();

const notification = (overrides: Partial<AppNotification> = {}): AppNotification => ({
  id: 1,
  type: "system",
  title: "Title",
  body: "Body",
  data: {},
  is_read: false,
  created_at: "2026-01-01T00:00:00Z",
  ...overrides,
});

const mockQuery = (overrides: Record<string, unknown> = {}) => {
  (useInfiniteQuery as jest.Mock).mockReturnValue({
    data: { pages: [] },
    fetchNextPage: jest.fn(),
    hasNextPage: false,
    isFetchingNextPage: false,
    isLoading: false,
    ...overrides,
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  (useQueryClient as jest.Mock).mockReturnValue({ invalidateQueries: mockInvalidateQueries });
  (markNotificationsRead as jest.Mock).mockResolvedValue(undefined);
  mockQuery();
});

it("shows a skeleton while the first page is loading", async () => {
  mockQuery({ isLoading: true });
  await render(<NotificationsScreen />);
  expect(screen.getByTestId("list-skeleton")).toBeOnTheScreen();
});

it("renders notifications flattened from all pages", async () => {
  mockQuery({
    data: {
      pages: [
        { results: [notification({ id: 1, title: "First" })] },
        { results: [notification({ id: 2, title: "Second" })] },
      ],
    },
  });
  await render(<NotificationsScreen />);
  expect(screen.getByText("First")).toBeOnTheScreen();
  expect(screen.getByText("Second")).toBeOnTheScreen();
});

it("shows the empty state when there are no notifications", async () => {
  await render(<NotificationsScreen />);
  expect(screen.getByText("no_notifications")).toBeOnTheScreen();
});

it("mark-all-read posts, then invalidates both the notifications and unread-count queries", async () => {
  await render(<NotificationsScreen />);
  const headerRight = (mockNavigation.setOptions as jest.Mock).mock.calls[0][0].headerRight;

  // A long label that used to crowd the title — it lives in the "⋯" menu now.
  overflowRow(
    openOverflow(headerRight().props.headerRightEnd, mockShowMenu),
    "mark_all_read",
  ).onPress();

  expect(markNotificationsRead).toHaveBeenCalledWith(undefined);
  // The invalidations sit behind an await inside the handler, and a menu row
  // is pressed synchronously — unlike the tap on a rendered button before.
  await waitFor(() =>
    expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: ["notifications"] }),
  );
  expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: UNREAD_COUNT_KEY });
});

it("marks an unread item read and invalidates on tap, but no-ops for an already-read item", async () => {
  mockQuery({
    data: {
      pages: [
        {
          results: [
            notification({ id: 1, title: "Unread", is_read: false }),
            notification({ id: 2, title: "Read", is_read: true }),
          ],
        },
      ],
    },
  });
  await render(<NotificationsScreen />);

  await fireEvent.press(screen.getByText("Read"));
  expect(markNotificationsRead).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByText("Unread"));
  expect(markNotificationsRead).toHaveBeenCalledWith([1]);
  expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: ["notifications"] });
});

// #489: markNotificationsRead rethrows anything that isn't a network error or
// a timeout, and both handlers run from a press — so without a catch a 500
// was an unhandled rejection with no toast.
describe("a server error while marking read", () => {
  const serverError = { status: 500, isNetworkError: false, isTimeout: false };

  beforeEach(() => {
    (markNotificationsRead as jest.Mock).mockRejectedValue(serverError);
  });

  it("mark-all-read shows the error toast and skips the invalidations", async () => {
    await render(<NotificationsScreen />);
    const headerRight = (mockNavigation.setOptions as jest.Mock).mock.calls[0][0].headerRight;

    overflowRow(
      openOverflow(headerRight().props.headerRightEnd, mockShowMenu),
      "mark_all_read",
    ).onPress();

    await waitFor(() => expect(mockShowErrorToast).toHaveBeenCalledWith(serverError, "markNotificationsRead"));
    expect(mockInvalidateQueries).not.toHaveBeenCalled();
  });

  it("a tap shows the error toast and still opens the notification", async () => {
    mockQuery({
      data: {
        pages: [
          {
            results: [
              notification({ id: 1, title: "Item", is_read: false, data: { screen: "Checklist" } }),
            ],
          },
        ],
      },
    });
    await render(<NotificationsScreen />);

    await fireEvent.press(screen.getByText("Item"));

    await waitFor(() => expect(mockShowErrorToast).toHaveBeenCalledWith(serverError, "markNotificationsRead"));
    expect(mockInvalidateQueries).not.toHaveBeenCalled();
    expect(mockNavigation.navigate).toHaveBeenCalledWith("Checklist", undefined);
  });
});

describe("tap routing", () => {
  const cases: Array<[AppNotification["data"], unknown[]]> = [
    [{ screen: "Community", highlightObsIds: [1, 2] }, ["Community", { highlightObsIds: [1, 2] }]],
    [{ screen: "CommunityDetail", obsId: 5 }, ["CommunityDetail", { observationId: 5 }]],
    [
      { screen: "SpeciesDetail", speciesId: 7 },
      ["SpeciesDetail", { id: 7, source: "notification" }],
    ],
    [{ screen: "Achievements", achievementId: "a1" }, ["Achievements", { highlightId: "a1" }]],
    // The params are passed explicitly, not left off, since the routing moved
    // to the shared util/notificationRoute — same navigation either way.
    [{ screen: "Checklist" }, ["Checklist", undefined]],
    [{ screen: "Notifications" }, ["Notifications", undefined]],
    // A data export that failed.
    [{ screen: "Settings" }, ["Settings", undefined]],
  ];

  it.each(cases)("routes %o to navigate(%p)", async (data, expectedArgs) => {
    mockQuery({
      data: { pages: [{ results: [notification({ id: 1, title: "Item", is_read: true, data })] }] },
    });
    await render(<NotificationsScreen />);

    await fireEvent.press(screen.getByText("Item"));

    expect(mockNavigation.navigate).toHaveBeenCalledWith(...expectedArgs);
  });

  it("does nothing for an unknown screen value", async () => {
    mockQuery({
      data: {
        pages: [{ results: [notification({ id: 1, title: "Item", is_read: true, data: { screen: "Unknown" } })] }],
      },
    });
    await render(<NotificationsScreen />);

    await fireEvent.press(screen.getByText("Item"));

    expect(mockNavigation.navigate).not.toHaveBeenCalled();
  });
});

describe("an update waiting to be applied", () => {
  const pending = { kind: "app_update", stage: "pending" };

  it("restarts into the update instead of navigating", async () => {
    mockQuery({
      data: {
        pages: [
          { results: [notification({ id: 1, title: "Item", is_read: true, data: pending })] },
        ],
      },
    });
    await render(<NotificationsScreen />);

    await fireEvent.press(screen.getByText("Item"));

    expect(Updates.reloadAsync).toHaveBeenCalled();
    expect(mockNavigation.navigate).not.toHaveBeenCalled();
  });

  it("holds the restart back while an editor is open", async () => {
    // A reload drops whatever the editor is holding — its form state lives in
    // memory only, and the update applies itself on the next cold start anyway.
    (mockNavigation.getState as jest.Mock).mockReturnValueOnce({
      index: 1,
      routes: [{ name: "Notifications" }, { name: "ObservationEditor" }],
    });
    mockQuery({
      data: {
        pages: [
          { results: [notification({ id: 1, title: "Item", is_read: true, data: pending })] },
        ],
      },
    });
    await render(<NotificationsScreen />);

    await fireEvent.press(screen.getByText("Item"));

    expect(Updates.reloadAsync).not.toHaveBeenCalled();
    expect(Toast.show).toHaveBeenCalled();
  });

  it("leaves a what's-new notification as a plain card", async () => {
    mockQuery({
      data: {
        pages: [
          {
            results: [
              notification({
                id: 1,
                title: "Item",
                is_read: true,
                data: { kind: "app_update", stage: "applied" },
              }),
            ],
          },
        ],
      },
    });
    await render(<NotificationsScreen />);

    await fireEvent.press(screen.getByText("Item"));

    expect(Updates.reloadAsync).not.toHaveBeenCalled();
    expect(mockNavigation.navigate).not.toHaveBeenCalled();
  });
});

// The same tap as on its push: the file is downloaded, nothing is navigated to.
it("downloads the export when its ready card is tapped", async () => {
  mockQuery({
    data: {
      pages: [
        {
          results: [
            notification({ id: 1, title: "Item", data: { kind: "gdpr_export" } }),
          ],
        },
      ],
    },
  });
  await render(<NotificationsScreen />);

  await fireEvent.press(screen.getByText("Item"));

  expect(markNotificationsRead).toHaveBeenCalledWith([1]);
  expect(downloadExportFromNotification).toHaveBeenCalledTimes(1);
  expect(mockNavigation.navigate).not.toHaveBeenCalled();
});

it("does not fetch the next page when none is available", async () => {
  const fetchNextPage = jest.fn();
  mockQuery({
    data: { pages: [{ results: [notification()] }] },
    hasNextPage: false,
    fetchNextPage,
  });
  await render(<NotificationsScreen />);
  screen.getByTestId("items-list").props.onEndReached();
  expect(fetchNextPage).not.toHaveBeenCalled();
});

it("fetches the next page when one is available", async () => {
  const fetchNextPage = jest.fn();
  mockQuery({
    data: { pages: [{ results: [notification()] }] },
    hasNextPage: true,
    fetchNextPage,
  });
  await render(<NotificationsScreen />);
  screen.getByTestId("items-list").props.onEndReached();
  expect(fetchNextPage).toHaveBeenCalledTimes(1);
});

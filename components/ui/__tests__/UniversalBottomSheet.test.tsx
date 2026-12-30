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

const mockInnerPresent = jest.fn();
const mockInnerDismiss = jest.fn();
const mockInnerSnapToIndex = jest.fn();
let capturedOnDismiss: (() => void) | undefined;
let capturedOnChange: ((index: number) => void) | undefined;
let capturedAccessible: boolean | undefined;
let capturedKeyboardInputMode: string | undefined;
let capturedTopInset: number | undefined;

const mockInsets = { top: 0, bottom: 0, left: 0, right: 0 };
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => mockInsets,
}));
jest.mock("@gorhom/bottom-sheet", () => {
  const React = require("react");
  const { View, TextInput } = require("react-native");
  return {
    __esModule: true,
    BottomSheetModal: React.forwardRef((props: { children?: React.ReactNode; onDismiss?: () => void; onChange?: (index: number) => void; accessible?: boolean; android_keyboardInputMode?: string; topInset?: number }, ref: React.Ref<unknown>) => {
      capturedOnDismiss = props.onDismiss;
      capturedOnChange = props.onChange;
      capturedAccessible = props.accessible;
      capturedKeyboardInputMode = props.android_keyboardInputMode;
      capturedTopInset = props.topInset;
      React.useImperativeHandle(ref, () => ({
        present: mockInnerPresent,
        dismiss: mockInnerDismiss,
        snapToIndex: mockInnerSnapToIndex,
      }));
      return <View>{props.children}</View>;
    }),
    BottomSheetView: ({ children, style }: { children?: React.ReactNode; style?: unknown }) => (
      <View style={style}>{children}</View>
    ),
    BottomSheetTextInput: (props: Record<string, unknown>) => <TextInput {...props} />,
    BottomSheetBackdrop: () => null,
  };
});

import { createRef } from "react";
import { StyleSheet } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import UniversalBottomSheet, { BottomSheetRef } from "../UniversalBottomSheet";
import { navigationRef } from "../../../services/navigationRef";

// A minimal NavigationContainerRef double: the sheet subscribes to "state" and
// checks whether the screen that opened it is still in the navigation tree. The
// stack lives in a nested navigator (like drawer → native-stack in the app) so
// that walking the tree is exercised, not only the root level.
type MockRoute = { key: string; name: string; state?: { routes: MockRoute[] } };
const stateListeners: (() => void)[] = [];
let routeStack: MockRoute[] = [];
const mockUnsubscribe = jest.fn();

const mountNavigation = () => {
  (navigationRef as { current: unknown }).current = {
    isReady: () => true,
    getCurrentRoute: () => routeStack[routeStack.length - 1],
    getRootState: () => ({
      routes: [{ key: "Drawer-0", name: "Drawer", state: { routes: routeStack } }],
    }),
    addListener: (event: string, cb: () => void) => {
      if (event === "state") stateListeners.push(cb);
      // Unsubscribing from a real NavigationContainerRef removes the listener —
      // the double has to behave the same way, otherwise the test would not
      // notice a leaked subscription.
      return () => {
        mockUnsubscribe();
        const i = stateListeners.indexOf(cb);
        if (i !== -1) stateListeners.splice(i, 1);
      };
    },
  };
};

const emitState = async () => {
  await act(async () => {
    stateListeners.forEach((cb) => cb());
  });
};

const push = async (key: string) => {
  routeStack.push({ key, name: key });
  await emitState();
};

const pop = async () => {
  routeStack.pop();
  await emitState();
};

// Incoming links: the sheet subscribes to Linking "url" on mount.
let urlListeners: ((event: { url: string }) => void)[] = [];
const emitUrl = (url: string) => urlListeners.forEach((cb) => cb({ url }));
let linkingSpy: jest.SpyInstance | undefined;

const mockOnConfirm = jest.fn();
const mockOnError = jest.fn();
const mockOnPress1 = jest.fn();
const mockOnPress2 = jest.fn();
const mockOnReset = jest.fn();
const mockRenderContent = jest.fn((dismiss: () => void) => {
  const { Text, TouchableOpacity } = require("react-native");
  return (
    <TouchableOpacity testID="content-dismiss" onPress={dismiss}>
      <Text>content body</Text>
    </TouchableOpacity>
  );
});

const renderSheet = async () => {
  const ref = createRef<BottomSheetRef>();
  await render(<UniversalBottomSheet ref={ref} />);
  return ref;
};

beforeEach(() => {
  jest.clearAllMocks();
  mockInsets.bottom = 0;
  jest.useFakeTimers();
  mockOnConfirm.mockResolvedValue(undefined);
  stateListeners.length = 0;
  routeStack = [
    { key: "Main-0", name: "Main" },
    { key: "Places-1", name: "Places" },
  ];
  (navigationRef as { current: unknown }).current = null;
  urlListeners = [];
  const { Linking } = require("react-native");
  linkingSpy = jest
    .spyOn(Linking, "addEventListener")
    .mockImplementation((...args: unknown[]) => {
      const cb = args[1] as (event: { url: string }) => void;
      urlListeners.push(cb);
      return {
        remove: () => {
          urlListeners = urlListeners.filter((l) => l !== cb);
        },
      } as never;
    });
});

afterEach(() => {
  linkingSpy?.mockRestore();
  jest.useRealTimers();
  (navigationRef as { current: unknown }).current = null;
});

describe("imperative handle", () => {
  it("present() forwards to the inner sheet's present()", async () => {
    const ref = await renderSheet();
    await act(async () => {
      ref.current?.present({ mode: "menu", items: [{ label: "A", onPress: mockOnPress1 }] });
    });
    expect(mockInnerPresent).toHaveBeenCalledTimes(1);
  });

  // A present() can mount the sheet without ever opening it: the library's
  // teardown of the previous one races @gorhom/portal and leaves a stale node
  // for this one to reconcile into, and nothing animates. It is silent, and it
  // takes every sheet in the app down with it until the process restarts, so
  // present() checks the outcome instead of trusting it.
  describe("a present() that never opens", () => {
    const openMenu = async (ref: React.RefObject<BottomSheetRef | null>) => {
      await act(async () => {
        ref.current?.present({
          mode: "menu",
          items: [{ label: "A", onPress: mockOnPress1 }],
        });
      });
    };

    it("asks the sheet again when it has not reported itself open", async () => {
      const ref = await renderSheet();
      await openMenu(ref);

      await act(async () => {
        jest.advanceTimersByTime(600);
      });

      expect(mockInnerSnapToIndex).toHaveBeenCalledWith(0);
    });

    it("leaves a sheet that opened normally alone", async () => {
      const ref = await renderSheet();
      await openMenu(ref);
      await act(async () => {
        capturedOnChange?.(0);
        jest.advanceTimersByTime(600);
      });

      expect(mockInnerSnapToIndex).not.toHaveBeenCalled();
    });

    // Dismissed before the sheet was ever seen open — re-snapping it then would
    // put back on screen exactly what the caller has just taken off.
    it("leaves a sheet that was dismissed while waiting alone", async () => {
      const ref = await renderSheet();
      await openMenu(ref);
      await act(async () => {
        ref.current?.dismiss();
        jest.advanceTimersByTime(600);
      });

      expect(mockInnerSnapToIndex).not.toHaveBeenCalled();
    });
  });

  it("dismiss() forwards to the inner sheet's dismiss()", async () => {
    const ref = await renderSheet();
    await act(async () => {
      ref.current?.present({ mode: "menu", items: [{ label: "A", onPress: mockOnPress1 }] });
    });
    await act(async () => {
      ref.current?.dismiss();
    });
    expect(mockInnerDismiss).toHaveBeenCalledTimes(1);
  });

  // BottomSheetModal answers a dismiss on a closed sheet by unmounting its node
  // and its portal, and the next present() then shows nothing — for every sheet
  // in the app, since this one is global. BottomSheet.hide() is called from
  // places that cannot know whether anything is open, so the guard belongs here.
  it("swallows dismiss() while nothing is open", async () => {
    const ref = await renderSheet();
    await act(async () => {
      ref.current?.dismiss();
    });
    expect(mockInnerDismiss).not.toHaveBeenCalled();
  });

  it("swallows a second dismiss() after the sheet was already closed", async () => {
    const ref = await renderSheet();
    await act(async () => {
      ref.current?.present({ mode: "menu", items: [{ label: "A", onPress: mockOnPress1 }] });
    });
    await act(async () => {
      ref.current?.dismiss();
      capturedOnDismiss?.();
      ref.current?.dismiss();
    });
    expect(mockInnerDismiss).toHaveBeenCalledTimes(1);

    // And the sheet still works afterwards.
    await act(async () => {
      ref.current?.present({ mode: "menu", items: [{ label: "B", onPress: mockOnPress2 }] });
    });
    expect(mockInnerPresent).toHaveBeenCalledTimes(2);
    expect(screen.getByText("B")).toBeOnTheScreen();
  });

  // A pan down or a tap on the backdrop closes the sheet without going through
  // dismiss(): index -1 is the only notice of it that arrives before onDismiss.
  it("treats the library's index -1 as closed", async () => {
    const ref = await renderSheet();
    await act(async () => {
      ref.current?.present({ mode: "menu", items: [{ label: "A", onPress: mockOnPress1 }] });
    });
    await act(async () => {
      capturedOnChange?.(-1);
    });

    await act(async () => {
      ref.current?.dismiss();
    });
    expect(mockInnerDismiss).not.toHaveBeenCalled();
  });
});

describe("menu mode", () => {
  it("renders the title and every item, calling onPress for the tapped one", async () => {
    const ref = await renderSheet();
    await act(async () => {
      ref.current?.present({
        mode: "menu",
        title: "Choose",
        items: [
          { label: "Edit", onPress: mockOnPress1 },
          { label: "Delete", onPress: mockOnPress2, danger: true, icon: "trash" },
        ],
      });
    });

    expect(screen.getByText("Choose")).toBeOnTheScreen();
    expect(screen.getByText("Edit")).toBeOnTheScreen();
    expect(screen.getByText("trash")).toBeOnTheScreen();

    await fireEvent.press(screen.getByText("Delete"));
    expect(mockOnPress2).toHaveBeenCalledTimes(1);
    expect(mockOnPress1).not.toHaveBeenCalled();
  });
});

describe("confirm mode — no required input", () => {
  const present = async (ref: React.RefObject<BottomSheetRef | null>) =>
    act(async () => {
      ref.current?.present({
        mode: "confirm",
        title: "Remove item",
        description: "Are you sure?",
        confirmText: "Remove",
        cancelText: "Cancel",
        onConfirm: mockOnConfirm,
        onError: mockOnError,
      });
    });

  it("renders title/description/buttons, and cancel calls dismiss", async () => {
    const ref = await renderSheet();
    await present(ref);

    expect(screen.getByText("Remove item")).toBeOnTheScreen();
    expect(screen.getByText("Are you sure?")).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId("bottom-sheet-cancel-button"));
    expect(mockInnerDismiss).toHaveBeenCalledTimes(1);
  });

  // Android's three-button bar is 48dp and lies over the sheet's bottom edge:
  // aiming at the last button minimised the app (caught on a device 2026-12-29).
  it.each([
    [0, 24],
    [48, 48],
  ])("keeps the last button clear of a %idp system bar", async (inset, expected) => {
    mockInsets.bottom = inset;
    const ref = await renderSheet();
    await present(ref);

    const container = screen.getByTestId("bottom-sheet-cancel-button").parent!;
    expect(StyleSheet.flatten(container.props.style).paddingBottom).toBe(expected);
  });

  // The review pre-prompt's "Not really" is an answer, not a way out — but a
  // swipe still must not count as one.
  it("calls onCancel on the cancel button only, not on a swipe", async () => {
    const onCancel = jest.fn();
    const ref = await renderSheet();
    const show = () =>
      act(async () => {
        ref.current?.present({
          mode: "confirm",
          title: "Enjoying it?",
          confirmText: "Yes",
          cancelText: "Not really",
          onCancel,
        });
      });

    await show();
    await fireEvent.press(screen.getByTestId("bottom-sheet-cancel-button"));
    expect(mockInnerDismiss).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledTimes(1);

    await show();
    await act(async () => capturedOnDismiss?.());
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("confirm is enabled by default (no requiredInput), and calls onConfirm then dismisses", async () => {
    const ref = await renderSheet();
    await present(ref);

    expect(screen.getByTestId("bottom-sheet-confirm-button").props.accessibilityState?.disabled).toBeFalsy();

    await act(async () => {
      await fireEvent.press(screen.getByTestId("bottom-sheet-confirm-button"));
    });
    expect(mockOnConfirm).toHaveBeenCalledTimes(1);
    expect(mockInnerDismiss).toHaveBeenCalledTimes(1);
  });

  it("dismisses immediately on a rejected onConfirm, then calls onError after a delay", async () => {
    mockOnConfirm.mockRejectedValue(new Error("boom"));
    const ref = await renderSheet();
    await present(ref);

    await act(async () => {
      await fireEvent.press(screen.getByTestId("bottom-sheet-confirm-button"));
    });
    expect(mockInnerDismiss).toHaveBeenCalledTimes(1);
    expect(mockOnError).not.toHaveBeenCalled();

    await act(async () => {
      jest.advanceTimersByTime(400);
    });
    expect(mockOnError).toHaveBeenCalledWith(expect.any(Error));
  });
});

describe("confirm mode — required input", () => {
  const present = async (ref: React.RefObject<BottomSheetRef | null>, overrides: Record<string, unknown> = {}) =>
    act(async () => {
      ref.current?.present({
        mode: "confirm",
        title: "Delete account",
        confirmText: "Delete",
        cancelText: "Cancel",
        requiredInput: "DELETE",
        onConfirm: mockOnConfirm,
        ...overrides,
      });
    });

  it("disables confirm until the exact (trimmed, case-insensitive) text is entered", async () => {
    const ref = await renderSheet();
    await present(ref);

    expect(screen.getByTestId("bottom-sheet-confirm-button").props.accessibilityState?.disabled).toBe(true);

    await act(async () => {
      fireEvent.changeText(screen.getByPlaceholderText("DELETE"), " delete ");
    });
    expect(screen.getByTestId("bottom-sheet-confirm-button").props.accessibilityState?.disabled).toBeFalsy();
  });

  it("falls back the placeholder to the required text when inputPlaceholder isn't given", async () => {
    const ref = await renderSheet();
    await present(ref);
    expect(screen.getByPlaceholderText("DELETE")).toBeOnTheScreen();
  });

  it("supports requiredInput/description/inputPlaceholder as functions of confirm.data", async () => {
    const ref = await renderSheet();
    await present(ref, {
      data: { name: "Robin" },
      requiredInput: (data: { name: string }) => data.name,
      description: (data: { name: string }) => `Type ${data.name} to confirm`,
      inputPlaceholder: (data: { name: string }) => `e.g. ${data.name}`,
    });

    expect(screen.getByText("Type Robin to confirm")).toBeOnTheScreen();
    expect(screen.getByPlaceholderText("e.g. Robin")).toBeOnTheScreen();

    await act(async () => {
      fireEvent.changeText(screen.getByPlaceholderText("e.g. Robin"), "robin");
    });
    expect(screen.getByTestId("bottom-sheet-confirm-button").props.accessibilityState?.disabled).toBeFalsy();
  });
});

describe("content mode", () => {
  it("renders the title bar with a reset button that resets then dismisses", async () => {
    const ref = await renderSheet();
    await act(async () => {
      ref.current?.present({
        mode: "content",
        title: "Filters",
        onReset: mockOnReset,
        renderContent: mockRenderContent,
      });
    });

    expect(screen.getByText("Filters")).toBeOnTheScreen();
    await fireEvent.press(screen.getByText("reset"));
    expect(mockOnReset).toHaveBeenCalledTimes(1);
    expect(mockInnerDismiss).toHaveBeenCalledTimes(1);
  });

  it("omits the reset button without onReset, and the title bar entirely without a title", async () => {
    const ref = await renderSheet();
    await act(async () => {
      ref.current?.present({ mode: "content", renderContent: mockRenderContent });
    });

    expect(screen.queryByText("reset")).not.toBeOnTheScreen();
    expect(screen.getByText("content body")).toBeOnTheScreen();
  });

  it("passes its own dismiss down to renderContent", async () => {
    const ref = await renderSheet();
    await act(async () => {
      ref.current?.present({ mode: "content", renderContent: mockRenderContent });
    });

    await fireEvent.press(screen.getByTestId("content-dismiss"));
    expect(mockInnerDismiss).toHaveBeenCalledTimes(1);
  });
});

// The sheet is a single one for the whole app and lives outside the navigator,
// so leaving a screen did not close it by itself: it stayed on top of the next
// screen and swallowed taps (a real case — "Location unavailable" from
// PlaceEditorScreen, stuck above the main screen).
describe("dismissal on route change", () => {
  const presentMenu = async (ref: React.RefObject<BottomSheetRef | null>) =>
    act(async () => {
      ref.current?.present({
        mode: "menu",
        items: [{ label: "Only item", onPress: mockOnPress1 }],
      });
    });

  it("closes once the route the sheet was opened on leaves the stack", async () => {
    mountNavigation();
    const ref = await renderSheet();
    await presentMenu(ref);

    await pop();

    expect(mockInnerDismiss).toHaveBeenCalledTimes(1);
    expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
  });

  it("stays open when navigation pushes a screen on top of the owner", async () => {
    mountNavigation();
    const ref = await renderSheet();
    await presentMenu(ref);

    await push("PlaceEditor-2");

    expect(mockInnerDismiss).not.toHaveBeenCalled();
  });

  // A deep link followed while the app is open pushes its screen on top of the
  // owner, exactly like the case above — but it is the user leaving, so the
  // sheet must not stay floating over the new screen.
  it("closes when a link arrives while it is open", async () => {
    mountNavigation();
    const ref = await renderSheet();
    await presentMenu(ref);

    await act(async () => {
      routeStack.push({ key: "Places-2", name: "Places" });
      emitUrl("dibird://my/place/");
    });
    await emitState();

    expect(mockInnerDismiss).toHaveBeenCalledTimes(1);
  });

  it("ignores a link while nothing is open", async () => {
    await renderSheet();

    await act(async () => {
      emitUrl("dibird://my/place/");
    });

    expect(mockInnerDismiss).not.toHaveBeenCalled();
  });

  it("stays open when the same route merely updates its params", async () => {
    mountNavigation();
    const ref = await renderSheet();
    await presentMenu(ref);

    await emitState();

    expect(mockInnerDismiss).not.toHaveBeenCalled();
  });

  // A capture miss: present() landed while navigation was still in transit, and
  // the screen below the current one was recorded as the owner. While it is in
  // the stack it must not be dismissed, otherwise the very first state event
  // would kill the sheet that just opened.
  it("stays open when the captured owner is a lower screen of the stack", async () => {
    mountNavigation();
    routeStack = [{ key: "Main-0", name: "Main" }];
    const ref = await renderSheet();
    await presentMenu(ref);

    await push("Places-1");
    await push("PlaceEditor-2");

    expect(mockInnerDismiss).not.toHaveBeenCalled();

    // But once the owner does disappear — the sheet is dismissed.
    routeStack = [{ key: "Other-9", name: "Other" }];
    await emitState();
    expect(mockInnerDismiss).toHaveBeenCalledTimes(1);
  });

  it("still presents when navigation isn't mounted yet", async () => {
    const ref = await renderSheet();
    await act(async () => {
      ref.current?.present({
        mode: "menu",
        items: [{ label: "Only item", onPress: mockOnPress1 }],
      });
    });

    expect(mockInnerPresent).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Only item")).toBeOnTheScreen();
  });

  it("drops the route watch once the sheet is dismissed for real", async () => {
    mountNavigation();
    const ref = await renderSheet();
    await presentMenu(ref);

    await act(async () => {
      capturedOnDismiss?.();
    });
    expect(mockUnsubscribe).toHaveBeenCalledTimes(1);

    await pop();
    expect(mockInnerDismiss).not.toHaveBeenCalled();
  });

  // A second dismiss() on an already closed sheet breaks BottomSheetModal —
  // after it present() silently shows nothing (caught in e2e: confirming a
  // deletion closed the sheet, leaving the screen sent a finishing dismiss, and
  // on the next screen the confirmation sheet no longer came up).
  it("never dismisses a sheet that is already closed when its screen leaves", async () => {
    mountNavigation();
    const ref = await renderSheet();
    await presentMenu(ref);

    // Closing by confirmation: our dismiss() plus the onDismiss in response.
    await act(async () => {
      ref.current?.dismiss();
      capturedOnDismiss?.();
    });
    expect(mockInnerDismiss).toHaveBeenCalledTimes(1);

    await pop();
    expect(mockInnerDismiss).toHaveBeenCalledTimes(1);
  });

  // onDismiss arrives at the end of the closing animation, the navigation event
  // right away: without dropping the subscription inside dismiss() itself the
  // watcher manages to finish off a sheet that is still closing (caught in an
  // e2e log: 126 ms between our dismiss and the watcher's, with onDismiss not
  // yet arrived).
  it("stops watching as soon as we dismiss, before onDismiss arrives", async () => {
    mountNavigation();
    const ref = await renderSheet();
    await presentMenu(ref);

    await act(async () => {
      ref.current?.dismiss();
    });
    expect(mockUnsubscribe).toHaveBeenCalledTimes(1);

    await pop();
    expect(mockInnerDismiss).toHaveBeenCalledTimes(1);
  });
});

// There is exactly one BottomSheetModal in the app, and presenting over it does
// not dismiss anything: stackBehavior="replace" only ever dismisses *other*
// modals in the provider's queue, while the open one early-exits there
// ("already presented and at the top") and is merely re-snapped. So no onDismiss
// echo follows a re-present, and treating the first one as an echo swallowed the
// next genuine close instead — which is what left the app with no working sheet
// at all (see the pop() test below).
describe("re-present over an open sheet", () => {
  it("swaps the content and honors the first onDismiss after it", async () => {
    const ref = await renderSheet();
    await act(async () => {
      ref.current?.present({
        mode: "menu",
        items: [{ label: "First item", onPress: mockOnPress1 }],
      });
    });

    await act(async () => {
      ref.current?.present({
        mode: "menu",
        items: [{ label: "Second item", onPress: mockOnPress2 }],
      });
    });
    expect(screen.getByText("Second item")).toBeOnTheScreen();
    expect(mockInnerDismiss).not.toHaveBeenCalled();

    // The close of the second sheet is genuine — the content must be cleared.
    await act(async () => {
      capturedOnDismiss?.();
    });
    expect(screen.queryByText("Second item")).not.toBeOnTheScreen();
  });

  // The full chain of the app-wide breakage: re-present, close for real, leave
  // the screen. With the close taken for an echo the sheet stayed "open" on the
  // books, so leaving sent a dismiss() to an already closed sheet — after which
  // nothing opened anywhere until a restart.
  it("leaves nothing behind for the route watcher to dismiss", async () => {
    mountNavigation();
    const ref = await renderSheet();
    await act(async () => {
      ref.current?.present({ mode: "menu", items: [{ label: "First", onPress: mockOnPress1 }] });
    });
    await act(async () => {
      ref.current?.present({ mode: "menu", items: [{ label: "Second", onPress: mockOnPress2 }] });
    });

    // Closed by the user (a swipe): index -1, then onDismiss.
    await act(async () => {
      capturedOnChange?.(-1);
      capturedOnDismiss?.();
    });

    await pop();
    expect(mockInnerDismiss).not.toHaveBeenCalled();

    // The next screen's sheet still comes up.
    await act(async () => {
      ref.current?.present({ mode: "menu", items: [{ label: "Third", onPress: mockOnPress1 }] });
    });
    expect(screen.getByText("Third")).toBeOnTheScreen();
  });

  // The library's present() is not the no-op it looks like on an open sheet: it
  // re-snaps in a requestAnimationFrame, which with enableDynamicSizing lands
  // before React has laid out the payload just swapped in, and can resolve to
  // the closed position. In e2e that took the confirmation down a few frames
  // after the menu row that opened it was tapped ("[SHEET] present
  // mode=confirm wasOpen=true" followed 54 ms later by "onChange index=-1").
  it("does not re-present the open sheet, only swaps its payload", async () => {
    const ref = await renderSheet();
    await act(async () => {
      ref.current?.present({ mode: "menu", items: [{ label: "First", onPress: mockOnPress1 }] });
    });
    expect(mockInnerPresent).toHaveBeenCalledTimes(1);

    await act(async () => {
      ref.current?.present({
        mode: "confirm",
        title: "Delete",
        confirmText: "Delete",
        cancelText: "Cancel",
        onConfirm: mockOnConfirm,
      });
    });
    expect(mockInnerPresent).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("bottom-sheet-confirm-button")).toBeOnTheScreen();

    // And a sheet that really did close is presented again as usual.
    await act(async () => {
      capturedOnChange?.(-1);
      capturedOnDismiss?.();
    });
    await act(async () => {
      ref.current?.present({ mode: "menu", items: [{ label: "Second", onPress: mockOnPress2 }] });
    });
    expect(mockInnerPresent).toHaveBeenCalledTimes(2);
  });

  // The delete handlers resolve their onConfirm promise inside the mutation's
  // onSuccess, i.e. *after* navigation.goBack() — so the route watcher closes
  // the sheet first and handleConfirm's own dismiss() arrives second. It has to
  // find the sheet already marked closed, or the library gets the fatal second
  // dismiss().
  it("marks the sheet closed when the route watcher closes it", async () => {
    mountNavigation();
    const ref = await renderSheet();
    await act(async () => {
      ref.current?.present({ mode: "menu", items: [{ label: "First", onPress: mockOnPress1 }] });
    });

    await pop();
    expect(mockInnerDismiss).toHaveBeenCalledTimes(1);

    // The confirmation's own finishing dismiss(), late as always.
    await act(async () => {
      ref.current?.dismiss();
    });
    expect(mockInnerDismiss).toHaveBeenCalledTimes(1);
  });

  it("clears content on the first onDismiss when nothing was replaced", async () => {
    const ref = await renderSheet();
    await act(async () => {
      ref.current?.present({
        mode: "menu",
        items: [{ label: "Only item", onPress: mockOnPress1 }],
      });
    });
    expect(screen.getByText("Only item")).toBeOnTheScreen();

    await act(async () => {
      capturedOnDismiss?.();
    });
    expect(screen.queryByText("Only item")).not.toBeOnTheScreen();
  });
});

// gorhom defaults the content container to accessible={true}, which on iOS
// folds the whole sheet into one "Bottom Sheet" element: VoiceOver, XCUITest
// and Maestro then see none of the rows, inputs or buttons inside it.
describe("accessibility", () => {
  it("keeps the sheet's contents reachable as their own elements", async () => {
    await renderSheet();
    expect(capturedAccessible).toBe(false);
  });
});

// What the props do is up to gorhom and only shows on a device; see the
// comments beside them for what each one broke (Notion #554).
describe("keyboard", () => {
  afterEach(() => {
    mockInsets.top = 0;
  });

  it("has the sheet lifted above the keyboard, but not under the status bar", async () => {
    mockInsets.top = 48;
    await renderSheet();
    expect(capturedKeyboardInputMode).toBe("adjustPan");
    expect(capturedTopInset).toBe(48);
  });
});

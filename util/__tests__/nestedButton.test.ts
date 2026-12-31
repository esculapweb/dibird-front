import { AccessibilityActionEvent, Platform } from "react-native";
import { nestedActions, nestedButton } from "../nestedButton";

const originalOS = Platform.OS;
const setPlatform = (os: typeof Platform.OS) => {
  Platform.OS = os;
};
afterEach(() => setPlatform(originalOS));

const event = (actionName: string) =>
  ({ nativeEvent: { actionName } }) as AccessibilityActionEvent;

describe("on iOS, where the outer element swallows the button", () => {
  beforeEach(() => setPlatform("ios"));

  it("turns the buttons into actions of the outer element", () => {
    const onOpen = jest.fn();
    const onClear = jest.fn();
    const props = nestedActions([
      { name: "open", label: "Open", onPress: onOpen },
      false,
      { name: "clear", label: "Clear", onPress: onClear },
    ]);

    expect(props.accessibilityActions).toEqual([
      { name: "open", label: "Open" },
      { name: "clear", label: "Clear" },
    ]);
    props.onAccessibilityAction?.(event("clear") as never);
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("adds nothing when no button is shown", () => {
    expect(nestedActions([false, null, undefined])).toEqual({});
  });

  it("leaves the button unnamed, or its name is glued into the outer text", () => {
    expect(nestedButton("Clear")).toEqual({});
    expect(nestedButton("Select", true)).toEqual({});
  });
});

describe("on Android, where TalkBack stops on the button itself", () => {
  beforeEach(() => setPlatform("android"));

  it("names the button and adds no action to the outer element", () => {
    expect(
      nestedActions([{ name: "clear", label: "Clear", onPress: jest.fn() }]),
    ).toEqual({});
    expect(nestedButton("Clear")).toEqual({
      accessibilityRole: "button",
      accessibilityLabel: "Clear",
    });
  });

  it("announces a checkbox with its state", () => {
    expect(nestedButton("Select", false)).toEqual({
      accessibilityRole: "checkbox",
      accessibilityLabel: "Select",
      accessibilityState: { checked: false },
    });
  });
});

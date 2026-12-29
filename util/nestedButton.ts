import {
  AccessibilityActionEvent,
  AccessibilityProps,
  Platform,
  PressableProps,
} from "react-native";

interface NestedAction {
  // Unique within the pressable around it.
  name: string;
  label: string;
  onPress: () => void;
}

/**
 * An icon button inside another pressable — the cross on a filter chip, the
 * checkbox on a rating card — needs its name given in two different ways.
 *
 * iOS reads the outer pressable as one element: VoiceOver can't get to the
 * button at all, and a label put on it is glued into the outer one's text
 * ("Country: France, Remove filter"; RCTRecursiveAccessibilityLabel). There the
 * button becomes an action of the outer element, picked with a swipe up or
 * down. TalkBack does stop on the button, so on Android it simply gets a label.
 *
 * Spread `nestedActions` on the outer pressable and `nestedButton` on the
 * button. A button that is a sibling of the pressable needs neither: a plain
 * accessibilityLabel works on both.
 */
export const nestedActions = (
  actions: (NestedAction | false | null | undefined)[],
): Pick<PressableProps, "accessibilityActions" | "onAccessibilityAction"> => {
  const available = actions.filter((action): action is NestedAction => !!action);
  if (Platform.OS !== "ios" || available.length === 0) return {};

  return {
    accessibilityActions: available.map(({ name, label }) => ({ name, label })),
    onAccessibilityAction: ({ nativeEvent }: AccessibilityActionEvent) =>
      available
        .find(({ name }) => name === nativeEvent.actionName)
        ?.onPress(),
  };
};

export const nestedButton = (
  label: string,
  // For a checkbox: whether it is on.
  checked?: boolean,
): Pick<
  AccessibilityProps,
  "accessibilityRole" | "accessibilityLabel" | "accessibilityState"
> => {
  if (Platform.OS === "ios") return {};
  return checked === undefined
    ? { accessibilityRole: "button", accessibilityLabel: label }
    : {
        accessibilityRole: "checkbox",
        accessibilityLabel: label,
        accessibilityState: { checked },
      };
};

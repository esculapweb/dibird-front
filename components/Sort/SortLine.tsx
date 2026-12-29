import { Pressable, StyleSheet, Text } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";

import { ThemeColors, useTheme } from "../../store/theme-context";
import { sortLabelKey } from "../../util/sortLabel";

interface SortLineProps {
  sort: string | null | undefined;
  onPress: () => void;
  // Set where the options unfold under the line instead of in a sheet.
  expanded?: boolean;
  testID?: string;
}

/**
 * The first line of a sortable list: names the order the rows are in and opens
 * the sort options. It is the only way to them — there is no sort icon in the
 * header. On a list screen it scrolls away with the list, and stays over an
 * empty one so that it doesn't come and go with the filters; in a picker it is
 * pinned under the search field (SelectListModal).
 */
const SortLine = ({
  sort,
  onPress,
  expanded,
  testID = "sort-button",
}: SortLineProps) => {
  const { t } = useTranslation();
  const { Colors } = useTheme();
  const styles = stylesFn(Colors);

  const labelKey = sortLabelKey(sort);
  // Only while the saved order is still being read: a list always has one.
  if (!labelKey) return null;
  const label = t(labelKey);

  return (
    <Pressable
      style={({ pressed }) => [styles.line, pressed && styles.pressed]}
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={`${t("sorting")}: ${label}`}
      accessibilityState={expanded === undefined ? undefined : { expanded }}
      testID={testID}
    >
      <Ionicons name="swap-vertical" size={16} color={Colors.textSecondary} />
      <Text style={styles.label} numberOfLines={1}>
        {label}
      </Text>
      <Ionicons
        name={expanded ? "chevron-up" : "chevron-down"}
        size={14}
        color={Colors.textSecondary}
      />
    </Pressable>
  );
};

export default SortLine;

const stylesFn = (Colors: ThemeColors) =>
  StyleSheet.create({
    line: {
      flexDirection: "row",
      alignItems: "center",
      // Only as wide as its text: the rest of the row is not a button.
      alignSelf: "flex-start",
      maxWidth: "100%",
      gap: 4,
      paddingHorizontal: 4,
      paddingVertical: 8,
    },
    pressed: { opacity: 0.6 },
    label: {
      flexShrink: 1,
      fontSize: 13,
      lineHeight: 16,
      fontWeight: "600",
      color: Colors.textSecondary,
    },
  });

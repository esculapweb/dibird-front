import { memo } from "react";
import { View, StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";
import IconButton from "./IconButton";
import { useTheme } from "../../store/theme-context";
import { IconButtonConfig } from "../../types";

interface IconsHeaderProps {
  hasActiveFilters?: boolean;
  onFilterPress?: () => void;
  headerRightBeginning?: IconButtonConfig[];
  headerRightEnd?: IconButtonConfig[];
}

/**
 * The icons of a screen header, always in this order: whatever the screen puts
 * first, then filters, then whatever it puts last — which is where the "⋯"
 * button belongs (see components/ui/overflowMenu). Sorting is not here: the
 * list itself opens with a line that names its order (Sort/SortLine).
 *
 * There is deliberately no share button here any more. Icons carry no labels,
 * so only actions with an unmistakable pictogram earn one — editing, saving,
 * filtering — and everything else (sharing, deleting, reporting, blocking,
 * comparing) lives in the overflow menu, where it has a name.
 */
const IconsHeader = ({
  hasActiveFilters,
  onFilterPress,
  headerRightBeginning = [],
  headerRightEnd = [],
}: IconsHeaderProps) => {
  const { t } = useTranslation();
  const { Colors } = useTheme();

  const iconButtons: IconButtonConfig[] = [
    ...(Array.isArray(headerRightBeginning) ? headerRightBeginning : []),
    // testID: the button has no text (it is an Ionicons icon), and in Maestro
    // there is nothing else to grab onto but coordinates. Set here rather than
    // at the call sites: the button is the same on every screen with a list —
    // see .maestro/taxonomy-tree-filters.yaml.
    {
      condition: !!onFilterPress,
      onPress: onFilterPress,
      icon: hasActiveFilters ? "options" : "options-outline",
      active: hasActiveFilters,
      // The dot is the only sign that filters are applied, so it is spoken too.
      accessibilityLabel: hasActiveFilters ? t("filters_on") : t("filters"),
      testID: "filter-button",
    },
    ...(Array.isArray(headerRightEnd) ? headerRightEnd : []),
  ];

  const visibleButtons = iconButtons.filter((btn) => btn.condition);

  return (
    <View style={styles.container}>
      {visibleButtons.map((btn, index) => (
        <IconButton
          key={index}
          tintColor={btn?.tintColor ?? Colors.textMain}
          onPress={btn.onPress}
          icon={btn.icon}
          size={btn.size ?? 24}
          disabled={btn?.disabled}
          loading={btn?.loading}
          active={btn?.active}
          accessibilityLabel={btn.accessibilityLabel}
          testID={btn?.testID}
        />
      ))}
    </View>
  );
};

export default memo(IconsHeader);

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
  },
});

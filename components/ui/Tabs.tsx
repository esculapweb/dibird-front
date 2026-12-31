import { Platform, StyleSheet, View, Pressable, Text } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { EdgeInsets, useSafeAreaInsets } from "react-native-safe-area-context";

import { useTheme, ThemeColors } from "../../store/theme-context";
import { TabOption } from "../../types";
import { useIsCompactHeight } from "../../hooks/useIsCompactHeight";

interface TabsProps<T extends string> {
  tabOptions: TabOption<T>[];
  tabsMode: T;
  setTabsMode: (value: T) => void;
}

const Tabs = <T extends string>({ tabOptions, tabsMode, setTabsMode }: TabsProps<T>) => {
  const { Colors } = useTheme();
  const insets = useSafeAreaInsets();
  const compact = useIsCompactHeight();
  const styles = stylesFn(Colors, insets);

  // In phone landscape the stacked icon / label / count took ~87pt of a ~400pt
  // screen and left list screens a strip about one row tall, so there the three
  // sit side by side in a single row.
  return (
    <View style={[styles.container, compact && styles.containerCompact]}>
      {tabOptions.map(({ value, icon, iconInactive, labelKey, count }) => {
        const isActive = tabsMode === value;
        return (
          <Pressable
            key={value}
            style={[
              styles.tab,
              compact && styles.tabCompact,
              isActive && styles.activeTab,
            ]}
            testID={`tab-${value}`}
            onPress={() => {
              Haptics.selectionAsync();
              setTabsMode(value);
            }}
          >
            <Ionicons
              name={isActive ? icon : iconInactive}
              size={22}
              color={isActive ? Colors.main100 : Colors.textSecondary}
            />
            <Text style={[styles.label, isActive && styles.activeLabel]}>
              {labelKey}
            </Text>
            {count != null && (
              <View
                style={[
                  styles.badge,
                  compact && styles.badgeCompact,
                  isActive && styles.activeBadge,
                ]}
              >
                <Text
                  style={[styles.badgeText, isActive && styles.activeBadgeText]}
                >
                  {count > 999 ? "999+" : count}
                </Text>
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
  );
};

export default Tabs;

// The labels may dip 8pt into the iOS home indicator's zone: the indicator is a
// thin line at its very bottom. Android's three-button bar fills its whole 48dp
// and cut the labels in half (2026-12-29), so there the inset is kept in full.
const HOME_INDICATOR_OVERLAP = 8;

const stylesFn = (Colors: ThemeColors, insets: EdgeInsets) => {
  const bottom =
    Platform.OS === "ios"
      ? insets.bottom - HOME_INDICATOR_OVERLAP
      : insets.bottom;

  return StyleSheet.create({
    container: {
      flexDirection: "row",
      backgroundColor: Colors.primary100,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: Colors.tabBorder,
      paddingBottom: Math.max(16, bottom),
    },
    containerCompact: {
      paddingBottom: Math.max(4, bottom),
    },
    tab: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      paddingTop: 6,
      paddingBottom: 4,
      gap: 2,
      borderTopWidth: 2,
      borderTopColor: "transparent",
    },
    tabCompact: {
      flexDirection: "row",
      paddingTop: 8,
      paddingBottom: 6,
      gap: 6,
    },
    activeTab: {
      borderTopColor: Colors.main100,
    },
    label: {
      fontSize: 12,
      color: Colors.textSecondary,
    },
    activeLabel: {
      color: Colors.main100,
      fontWeight: "500",
    },
    badge: {
      marginTop: 2,
      minWidth: 28,
      height: 16,
      borderRadius: 8,
      backgroundColor: Colors.textSecondary + "22",
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 5,
    },
    badgeCompact: {
      marginTop: 0,
    },
    activeBadge: {
      backgroundColor: Colors.main300,
    },
    badgeText: {
      fontSize: 10,
      fontWeight: "500",
      color: Colors.textSecondary,
      lineHeight: 14,
    },
    activeBadgeText: {
      color: Colors.main100,
    },
  });
};

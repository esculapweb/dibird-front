import { useState } from "react";
import { StyleSheet, Text, View, Pressable } from "react-native";
import { useTranslation } from "react-i18next";
import { useNavigation } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";

import WidgetError from "./WidgetError";
import { useTheme, ThemeColors } from "../../store/theme-context";
import { useActivity } from "../../hooks/useActivity";
import { whileFocused } from "../../util/whileFocused";
import { SparklineSkeleton } from "./SparklineSkeleton";
import { deltaWindowLabel } from "../../util/activityPeriods";
import {
  ActivityMode,
  ActivityResponse,
  AppStackNavigationProp,
  Filters,
} from "../../types";
import { useContentWidth } from "../../hooks/useContentWidth";

const H_PAD = 16;
const SPARK_H = 52;

const Sparkline = ({
  filters,
  chartType = "bar",
  isFocused,
}: {
  filters: Filters;
  chartType?: "bar" | "dot";
  // Host screen's focus, when it stays mounted under others (MainScreen) —
  // see util/whileFocused. Omitted: always subscribed.
  isFocused?: boolean;
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [mode, setMode] = useState<ActivityMode>("newSpecies");

  const { t } = useTranslation();
  const navigation = useNavigation<AppStackNavigationProp>();
  const width = useContentWidth();
  const { Colors } = useTheme();

  const mainColor = Colors.main100;
  const mutedColor = Colors.main300;
  const styles = stylesFn(Colors, mainColor, mutedColor);

  const { data: activity, isLoading, isError, refetch } = useActivity(
    filters,
    mode,
    isFocused === undefined ? undefined : whileFocused(isFocused),
  );

  const data = activity?.data ?? [];
  const meta = activity?.meta ?? ({} as ActivityResponse["meta"]);

  // The size of a dot; the slots themselves share the width.
  const INNER_W = width - H_PAD * 2 - 32;
  const barW = Math.max(
    Math.floor((INNER_W - (data.length || 1) * 2) / (data.length || 1)),
    3,
  );
  const max = data.length ? Math.max(...data) : 1;
  const RECENT = meta.recent_threshold ?? 0;
  const sparkDelta = meta.delta_label ?? "0";
  const deltaLabel = deltaWindowLabel(t, meta);

  const OPTIONS: { key: ActivityMode; label: string }[] = [
    { key: "newSpecies", label: t("new_species") },
    { key: "observations", label: t("observations") },
  ];

  const BarItem = ({ h, mb, bg }: { h: number; mb: number; bg: string }) =>
    chartType === "dot" ? (
      <View
        style={{
          flex: 1,
          height: SPARK_H,
          justifyContent: "flex-end",
          alignItems: "center",
        }}
      >
        <View
          style={{
            width: barW,
            height: barW,
            borderRadius: barW / 2,
            backgroundColor: bg,
            marginBottom: mb,
          }}
        />
      </View>
    ) : (
      <View
        style={[styles.bar, { height: h, backgroundColor: bg }]}
      />
    );
  const allZero = data.every((v) => v === 0);
  if (isLoading) return <SparklineSkeleton />;
  if (isError && !data.length)
    return <WidgetError title={t("activity")} onRetry={refetch} />;
  if (!data.length || allZero) return null;

  return (
    // The whole card opens the full chart; the mode dropdown inside is its
    // own Pressable and takes the touch first.
    <Pressable
      style={styles.card}
      onPress={() => navigation.navigate("Activity", { filters, mode })}
      testID="sparkline-card"
    >
      <View style={styles.sparkHead}>
        <View style={styles.dropdownWrapper}>
          <Pressable
            onPress={() => setIsOpen((v) => !v)}
            style={styles.dropdownTrigger}
            hitSlop={10}
          >
            <Text style={styles.dropdownText}>
              {mode === "newSpecies" ? t("new_species") : t("observations")}
            </Text>
            <Ionicons
              name={isOpen ? "chevron-up" : "chevron-down"}
              size={14}
              color={Colors.textSecondary}
              style={{ marginTop: 1 }}
            />
          </Pressable>

          {isOpen && (
            <View style={styles.dropdownMenu}>
              {OPTIONS.map((opt) => {
                const active = mode === opt.key;
                return (
                  <Pressable
                    key={opt.key}
                    onPress={() => {
                      setMode(opt.key);
                      setIsOpen(false);
                    }}
                    style={[
                      styles.dropdownItem,
                      active && styles.dropdownItemActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.dropdownItemText,
                        active && styles.dropdownItemTextActive,
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>

        <View style={styles.sparkRight}>
          {meta.delta !== 0 && !!deltaLabel && (
            <Text style={styles.sparkValue}>
              {sparkDelta} {deltaLabel}
            </Text>
          )}
          <Ionicons
            name="chevron-forward"
            size={14}
            color={Colors.textSecondary}
          />
        </View>
      </View>

      <View style={styles.barsContainer}>
        {data.map((v, i) => {
          const h = Math.max(Math.round((v / max) * SPARK_H), 4);
          const mb = Math.max(Math.round((v / max) * (SPARK_H - barW)), 0);
          const isRecent = i >= RECENT;
          const isTall = v >= max * 0.75;
          const bg = isRecent ? mainColor : isTall ? mutedColor : Colors.border;
          return <BarItem key={i} h={h} mb={mb} bg={bg} />;
        })}
      </View>
    </Pressable>
  );
};

export default Sparkline;

const stylesFn = (Colors: ThemeColors, mainColor: string, mutedColor: string) =>
  StyleSheet.create({
    card: {
      marginHorizontal: H_PAD,
      marginBottom: 12,
      backgroundColor: Colors.primary100,
      borderRadius: 14,
      borderWidth: 0.5,
      borderColor: Colors.border,
      padding: 16,
      overflow: "visible",
    },
    sparkHead: {
      flexDirection: "row",
      justifyContent: "space-between",
      marginBottom: 12,
    },
    sparkRight: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
    },
    sparkLabel: {
      fontSize: 13,
      color: Colors.textSecondary,
    },
    sparkValue: {
      fontSize: 13,
      fontWeight: "500",
      color: mainColor,
    },
    barsContainer: {
      flexDirection: "row",
      alignItems: "flex-end",
      height: SPARK_H,
      gap: 2,
    },
    // The bars share the width: a whole number of points per bar left up to a
    // point of each unused, and with the 53 weeks of a year the chart ended
    // 45pt short of the edge.
    bar: {
      flex: 1,
      borderRadius: 3,
    },

    dropdownWrapper: {
      position: "relative",
    },

    dropdownTrigger: {
      flexDirection: "row",
      alignItems: "center",
    },

    dropdownText: {
      fontSize: 13,
      lineHeight: 16,
      color: Colors.textSecondary,
      marginRight: 4,
    },

    chevron: {
      fontSize: 12,
      color: Colors.textSecondary,
    },

    dropdownMenu: {
      position: "absolute",
      top: 26,
      left: 0,
      minWidth: 120,
      backgroundColor: Colors.primary100,
      borderRadius: 10,
      borderWidth: 0.5,
      borderColor: Colors.border,
      paddingVertical: 6,
      zIndex: 10,
      shadowColor: Colors.shadow,
      shadowOpacity: 0.1,
      shadowRadius: 6,
      elevation: 3,
    },

    dropdownItem: {
      paddingHorizontal: 12,
      paddingVertical: 8,
    },

    dropdownItemActive: {
      backgroundColor: mutedColor,
    },

    dropdownItemText: {
      fontSize: 13,
      color: Colors.textSecondary,
    },

    dropdownItemTextActive: {
      color: mainColor,
    },
  });

// t("activity_today")
// t("activity_year")
// t("activity_single_day")
// t("activity_few_days")
// t("activity_month_range")
// t("activity_long_range")
// t("activity_very_long_range")
// t("activity_multi_year")
// t("activity_30d")
// t("activity_all_time")
// t("last_hours")
// t("this_week")
// t("this_month")
// t("this_year_")
// t("last_month")
// t("this_quarter")
// t("last_quarter")
// t("today_vs_yesterday")
// t("last_day")
// t("last_week")
// t("last_year")

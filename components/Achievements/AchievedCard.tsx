import { useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import AchievementBadge from "./AchievementBadge";
import { useTheme, ThemeColors } from "../../store/theme-context";
import { Achievement } from "../../types";
import { AchievementGroup } from "../../util/achievementGroups";
import { formatDateLong } from "../../util/helpers";

interface Props {
  group: AchievementGroup;
  // The code a notification points at.
  highlightId?: string;
}

// The highest earned level of a chain; a tap opens the ones before it, with
// their dates.
const AchievedCard = ({ group, highlightId }: Props) => {
  const { Colors } = useTheme();
  const styles = stylesFn(Colors);
  const [top, ...earlier] = group.levels;

  // Until the first tap the card opens by itself for a notification about one
  // of the levels inside: by the time it is tapped a higher one may be on top.
  const [toggled, setToggled] = useState<boolean>();
  const isOpen =
    toggled ?? earlier.some((item: Achievement) => item.code === highlightId);

  const header = (
    <>
      <AchievementBadge chain={top.chain} level={top.level} earned />
      <View style={styles.text}>
        <Text style={styles.title}>{top.title}</Text>
        <Text style={styles.date}>{formatDateLong(top.achieved_at)}</Text>
      </View>
    </>
  );

  if (earlier.length === 0) return <View style={styles.header}>{header}</View>;

  return (
    <>
      <TouchableOpacity
        style={styles.header}
        activeOpacity={0.7}
        onPress={() => setToggled(!isOpen)}
        accessibilityRole="button"
        accessibilityState={{ expanded: isOpen }}
        testID={`achievement-toggle-${group.key}`}
      >
        {header}
        <Ionicons
          name={isOpen ? "chevron-up" : "chevron-down"}
          size={18}
          color={Colors.textSecondary}
        />
      </TouchableOpacity>
      {isOpen && (
        <View style={styles.levels}>
          {earlier.map((item) => (
            <View
              key={item.code}
              style={styles.level}
              testID={`achievement-level-${item.code}`}
            >
              <Text style={styles.levelTitle}>{item.title}</Text>
              <Text style={styles.levelDate}>
                {formatDateLong(item.achieved_at)}
              </Text>
            </View>
          ))}
        </View>
      )}
    </>
  );
};

export default AchievedCard;

const BADGE = 56;
const GAP = 12;

const stylesFn = (Colors: ThemeColors) =>
  StyleSheet.create({
    header: { flexDirection: "row", alignItems: "center", gap: GAP },
    text: { flex: 1 },
    title: { fontSize: 15, fontWeight: "600", color: Colors.textMain },
    date: { fontSize: 13, color: Colors.textSecondary, marginTop: 2 },
    // In line with the title above.
    levels: { marginLeft: BADGE + GAP, marginTop: 8, gap: 6 },
    level: {
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "space-between",
      columnGap: 8,
    },
    levelTitle: { fontSize: 14, color: Colors.textMain },
    levelDate: { fontSize: 13, color: Colors.textSecondary },
  });

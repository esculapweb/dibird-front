import { StyleSheet, Text, View } from "react-native";

import { useTheme, ThemeColors } from "../../store/theme-context";
import { AchievementGoal } from "../../types";
import { goalShare } from "../../util/mainGoal";
import AchievementBadge from "./AchievementBadge";

interface Props {
  goal: AchievementGoal;
  // For a goal in one country: the one over all of them is in the same list.
  country?: string;
}

// A goal with its progress, the outline of the badge: a row of the achievements
// screen.
const GoalProgress = ({ goal, country }: Props) => {
  const { Colors } = useTheme();
  const styles = stylesFn(Colors);

  return (
    <View style={styles.row}>
      <AchievementBadge
        chain={goal.chain}
        level={goal.level}
        progress={goalShare(goal)}
      />
      <View style={styles.content}>
        <Text style={styles.title}>
          {[goal.title, country].filter(Boolean).join(" · ")}
        </Text>
        <View style={styles.numbers}>
          <Text style={styles.hint}>{goal.hint}</Text>
          <Text style={styles.count}>
            {goal.value} / {goal.level}
          </Text>
        </View>
      </View>
    </View>
  );
};

export default GoalProgress;

const stylesFn = (Colors: ThemeColors) =>
  StyleSheet.create({
    row: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 },
    content: { flex: 1 },
    title: { fontSize: 15, fontWeight: "600", color: Colors.textMain },
    numbers: {
      flexDirection: "row",
      justifyContent: "space-between",
      gap: 8,
      marginTop: 2,
    },
    hint: { flexShrink: 1, fontSize: 13, color: Colors.textSecondary },
    count: { fontSize: 13, color: Colors.textSecondary },
  });

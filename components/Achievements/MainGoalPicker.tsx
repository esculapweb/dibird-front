import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { useTranslation } from "react-i18next";

import RadioGroup from "../ui/RadioGroup";
import { useSetMainGoal } from "../../hooks/useAchievements";
import { BottomSheet } from "../../services/bottomSheet";
import { useTheme, ThemeColors } from "../../store/theme-context";
import { AchievementsResponse } from "../../types";
import {
  MAIN_GOAL_AUTO,
  MAIN_GOAL_NONE,
  mainGoalChoice,
} from "../../util/mainGoal";

// What the goal card of the main screen is about: the row with the current
// choice, and the sheet that changes it. Here and not in the settings, because
// the goals to choose from are the list right below.
//
// A chain is chosen, not a level: once it is earned, the next one takes its
// place. A goal in one country is not on the list, it exists only under the
// filter of that country (util/mainGoal.ts).
const MainGoalPicker = ({ data }: { data: AchievementsResponse }) => {
  const { t } = useTranslation();
  const { Colors } = useTheme();
  const styles = stylesFn(Colors);
  const { mutate } = useSetMainGoal();

  const choice = mainGoalChoice(data);
  const options = [
    { label: t("main_goal_auto"), value: MAIN_GOAL_AUTO },
    ...(data.goals ?? []).map((goal) => ({ label: goal.title, value: goal.chain })),
    { label: t("main_goal_none"), value: MAIN_GOAL_NONE },
  ];

  const openSheet = () => {
    BottomSheet.showContent({
      title: t("main_goal"),
      renderContent: (dismiss: () => void) => (
        <BottomSheetScrollView
          style={styles.sheet}
          contentContainerStyle={styles.sheetContent}
        >
          <RadioGroup
            testID="main-goal"
            value={choice}
            options={options}
            onChange={(value) => {
              if (value !== choice) mutate(value);
              dismiss();
            }}
          />
        </BottomSheetScrollView>
      ),
    });
  };

  return (
    <TouchableOpacity
      style={styles.row}
      activeOpacity={0.7}
      onPress={openSheet}
      accessibilityRole="button"
      testID="main-goal-picker"
    >
      <Ionicons name="home-outline" size={20} color={Colors.mainInk} />
      <View style={styles.texts}>
        <Text style={styles.label}>{t("main_goal")}</Text>
        <Text style={styles.value}>
          {options.find((option) => option.value === choice)?.label}
        </Text>
      </View>
      <Ionicons
        name="chevron-forward"
        size={18}
        color={Colors.textSecondary}
      />
    </TouchableOpacity>
  );
};

export default MainGoalPicker;

const stylesFn = (Colors: ThemeColors) =>
  StyleSheet.create({
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 10,
      paddingHorizontal: 16,
      marginBottom: 6,
      borderRadius: 14,
      backgroundColor: Colors.primary100,
    },
    texts: { flex: 1 },
    label: { fontSize: 13, color: Colors.textSecondary },
    value: {
      fontSize: 15,
      fontWeight: "600",
      color: Colors.textMain,
      marginTop: 1,
    },
    sheet: {
      alignSelf: "center",
      width: "100%",
      maxWidth: 680,
      backgroundColor: Colors.primary100,
    },
    sheetContent: { paddingHorizontal: 16, paddingVertical: 50 },
  });

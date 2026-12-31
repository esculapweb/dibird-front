import { useEffect } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import Toast from "react-native-toast-message";

import AchievementBadge from "../Achievements/AchievementBadge";
import { useTheme, ThemeColors } from "../../store/theme-context";
import { useFilters } from "../../store/filters-context";
import { useProfile } from "../../store/profile-context";
import {
  useAchievements,
  useTakeNewAchievements,
} from "../../hooks/useAchievements";
import { useMainGoal } from "../../hooks/useMainGoal";
import { track } from "../../services/analytics";
import { isE2eProfile } from "../../util/e2eAccounts";
import {
  goalShare,
  isCountryGoal,
  MAIN_GOAL_NONE,
  mainGoalChoice,
} from "../../util/mainGoal";
import { whileFocused } from "../../util/whileFocused";
import { AppStackNavigationProp } from "../../types";

const H_PAD = 16;
const TOAST_MS = 5000;

// The main goal (util/mainGoal.ts) on the main screen, and the way to the achievements
// (docs/ACHIEVEMENTS_PLAN.md): what brings people back is not the badge they
// have but the one that is three species away.
//
// It says how much is left, in words and with no bar of its own: the checklist
// card on the same screen is "seen of total" with a bar, and next to it a goal
// drawn the same way could not be told apart. The progress is the outline of
// the badge.
//
// New achievements are announced here too. The card's query wakes up when the
// main screen regains focus, which is where a save ends sooner or later; an
// observer that is always on would add a request to every save
// (docs/API_REQUEST_STORM_PLAN.md).
//
// A failure is not shown: the card is an extra, and its absence breaks nothing.
const NextGoalCard = ({ isFocused }: { isFocused: boolean }) => {
  const navigation = useNavigation<AppStackNavigationProp>();
  const { t } = useTranslation();
  const { Colors } = useTheme();
  const styles = stylesFn(Colors);
  const { profile } = useProfile();
  const { territory } = useFilters();
  const { data } = useAchievements(whileFocused(isFocused));
  const takeNew = useTakeNewAchievements();

  useEffect(() => {
    if (!isFocused) return;
    const fresh = takeNew(data?.achieved);
    // A toast, not a sheet: right after a save the store rating and the photo
    // permission may ask theirs (services/promptMoment.ts). Never on the e2e
    // accounts, where it would cover whatever the flow checks next.
    if (fresh.length === 0 || isE2eProfile(profile?.user)) return;

    Toast.show({
      type: "success",
      text1:
        fresh.length === 1
          ? t("achievement_new")
          : t("achievements_new_count", { count: fresh.length }),
      text2: fresh.map((item) => item.title).join(", "),
      visibilityTime: TOAST_MS,
      onPress: () => {
        Toast.hide();
        navigation.navigate("Achievements", { highlightId: fresh[0].code });
      },
    });
  }, [data, isFocused, takeNew]);

  const { goal, country } = useMainGoal(data);
  // Whose goal it is, when the numbers around are of one country. Empty while
  // the name of the country is loading.
  const scope = !goal || territory == null
    ? undefined
    : isCountryGoal(goal)
      ? country
      : t("all_countries");
  const earned = data?.achieved?.length ?? 0;

  // Switched off by the user (MainGoalPicker). The toast above stays, and so
  // does the way to the screen, in the drawer.
  if (mainGoalChoice(data) === MAIN_GOAL_NONE) return null;
  // Nothing started yet: WelcomeCard is there for that.
  if (!goal && earned === 0) return null;

  return (
    <TouchableOpacity
      style={styles.card}
      activeOpacity={0.85}
      onPress={() => {
        if (goal) track("next_goal_tapped", { chain: goal.chain });
        navigation.navigate("Achievements");
      }}
      testID="next-goal-card"
    >
      {goal ? (
        <>
          <AchievementBadge
            chain={goal.chain}
            level={goal.level}
            progress={goalShare(goal)}
            size={64}
          />
          <View style={styles.texts}>
            <Text style={styles.label}>
              {[t("next_goal"), scope].filter(Boolean).join(" · ")}
            </Text>
            <Text style={styles.left}>{goal.hint}</Text>
            <Text style={styles.title}>{goal.title}</Text>
          </View>
        </>
      ) : (
        // Every chain is finished or on hold: the way to the screen stays.
        <View style={styles.plain}>
          <Ionicons name="ribbon" size={22} color={Colors.main100} />
          <Text style={styles.plainTitle}>{t("achievements")}</Text>
        </View>
      )}
      <Ionicons
        name="chevron-forward"
        size={20}
        color={Colors.textSecondary}
      />
    </TouchableOpacity>
  );
};

export default NextGoalCard;

const stylesFn = (Colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      marginHorizontal: H_PAD,
      marginBottom: 12,
      padding: 14,
      borderRadius: 14,
      backgroundColor: Colors.primary100,
    },
    texts: { flex: 1 },
    label: { fontSize: 12, fontWeight: "600", color: Colors.mainInk },
    left: {
      fontSize: 18,
      fontWeight: "700",
      color: Colors.textMain,
      marginTop: 1,
    },
    title: { fontSize: 13, color: Colors.textSecondary, marginTop: 2 },
    plain: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10 },
    plainTitle: { fontSize: 15, fontWeight: "600", color: Colors.textMain },
  });

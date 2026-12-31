import { useCallback, useEffect, useRef, useState } from "react";
import {
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useRoute } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import Layout from "../components/ui/Layout";
import { ListSkeleton } from "../components/ui/Skeleton";
import ErrorOverlay from "../components/Error/ErrorOverlay";
import AchievedCard from "../components/Achievements/AchievedCard";
import GoalProgress from "../components/Achievements/GoalProgress";
import MainGoalPicker from "../components/Achievements/MainGoalPicker";
import { useAchievements, useTakeNewAchievements } from "../hooks/useAchievements";
import { useMainGoal } from "../hooks/useMainGoal";
import { useTheme, ThemeColors } from "../store/theme-context";
import { track } from "../services/analytics";
import { groupAchievements } from "../util/achievementGroups";
import { AppStackRouteProp } from "../types";

// How much of the list stays visible above the row the push points at.
const SCROLL_MARGIN = 60;

const AchievementsScreen = () => {
  const { t } = useTranslation();
  const { Colors } = useTheme();
  const styles = stylesFn(Colors);
  const insets = useSafeAreaInsets();
  const route = useRoute<AppStackRouteProp<"Achievements">>();
  const highlightId = route.params?.highlightId;

  // "always": a push is about something this device's cache does not know yet.
  const { data, isLoading, isError, refetch } = useAchievements({
    refetchOnMount: "always",
  });
  const takeNew = useTakeNewAchievements();
  const { goal: first, country } = useMainGoal(data);

  // Kept apart from `is_new`, which is gone from the data a moment later, when
  // the server has been told that they were shown.
  const [newCodes, setNewCodes] = useState<string[]>([]);
  useEffect(() => {
    const fresh = takeNew(data?.achieved);
    if (fresh.length > 0) {
      setNewCodes((codes) => [...codes, ...fresh.map((item) => item.code)]);
    }
  }, [data, takeNew]);

  useEffect(() => {
    track("achievements_viewed");
  }, []);

  const [isRefreshing, setIsRefreshing] = useState(false);
  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await refetch();
    } finally {
      setIsRefreshing(false);
    }
  }, [refetch]);

  // Scrolling to the row a notification is about, once per notification: the
  // rows are laid out again on every refetch, and the user has moved on.
  const scrollRef = useRef<ScrollViewInstance>(null);
  const rowOffsets = useRef<Record<string, number>>({});
  const scrolledTo = useRef<string | undefined>(undefined);
  const scrollToHighlighted = useCallback(() => {
    if (!highlightId || scrolledTo.current === highlightId) return;
    const y = rowOffsets.current[highlightId];
    if (y == null) return;
    scrolledTo.current = highlightId;
    scrollRef.current?.scrollTo({ y: Math.max(y - SCROLL_MARGIN, 0) });
  }, [highlightId]);
  // Another notification tapped with the screen already open: no new layout.
  useEffect(scrollToHighlighted, [scrollToHighlighted]);

  if (isLoading)
    return (
      <Layout>
        <ListSkeleton thumbSize={56} />
      </Layout>
    );

  if (isError && !data)
    return (
      <ErrorOverlay
        title={t("achievements_unavailable")}
        message={t("failed_to_load_data")}
        onPress={async () => {
          await refetch();
        }}
      />
    );

  const groups = groupAchievements(data?.achieved ?? []);
  // The goal of the main screen's card on top, the rest in the server's order.
  // It is not among the rest when it is the one of a country.
  const others = (data?.goals ?? []).filter((goal) => goal !== first);
  const goals = first ? [first, ...others] : others;

  return (
    <Layout>
      <ScrollView
        ref={scrollRef}
        testID="achievements-list"
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + 16 },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => {
              void handleRefresh();
            }}
            tintColor={Colors.textMain}
            colors={[Colors.textMain]}
          />
        }
      >
        {data && <MainGoalPicker data={data} />}

        {goals.length > 0 && (
          <Text style={styles.section} accessibilityRole="header">
            {t("achievements_in_progress")}
          </Text>
        )}
        {goals.map((goal) => (
          <View key={goal.code} style={styles.card} testID={`goal-${goal.chain}`}>
            <GoalProgress
              goal={goal}
              country={goal === first ? country : undefined}
            />
          </View>
        ))}

        <Text style={styles.section} accessibilityRole="header">
          {t("achievements_achieved")}
        </Text>
        {groups.length === 0 && (
          <Text style={styles.empty}>{t("achievements_empty")}</Text>
        )}
        {/* Direct children of the scroll view, so that onLayout's `y` is the
            offset to scroll to. */}
        {groups.map((group) => {
          const codes = group.levels.map((item) => item.code);
          const isPointedAt = !!highlightId && codes.includes(highlightId);
          return (
            <View
              key={group.key}
              style={[
                styles.achieved,
                (isPointedAt || codes.some((code) => newCodes.includes(code))) &&
                  styles.highlighted,
              ]}
              testID={`achievement-${codes[0]}`}
              onLayout={(event) => {
                for (const code of codes) {
                  rowOffsets.current[code] = event.nativeEvent.layout.y;
                }
                if (isPointedAt) scrollToHighlighted();
              }}
            >
              <AchievedCard group={group} highlightId={highlightId} />
            </View>
          );
        })}
      </ScrollView>
    </Layout>
  );
};

export default AchievementsScreen;

const stylesFn = (Colors: ThemeColors) =>
  StyleSheet.create({
    content: { paddingHorizontal: 12, paddingTop: 8 },
    section: {
      fontSize: 15,
      fontWeight: "600",
      color: Colors.textMain,
      marginTop: 8,
      marginBottom: 8,
      marginLeft: 4,
    },
    card: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      padding: 16,
      marginBottom: 6,
      borderRadius: 14,
      backgroundColor: Colors.primary100,
    },
    achieved: {
      padding: 14,
      marginBottom: 6,
      borderRadius: 14,
      // Always there, so that a highlighted card does not shift its content.
      borderWidth: 2,
      borderColor: Colors.primary100,
      backgroundColor: Colors.primary100,
    },
    highlighted: { borderColor: Colors.main100 },
    empty: {
      fontSize: 14,
      color: Colors.textSecondary,
      marginLeft: 4,
      marginBottom: 8,
    },
  });

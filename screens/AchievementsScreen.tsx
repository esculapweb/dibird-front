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
import AchievementBadge from "../components/Achievements/AchievementBadge";
import GoalProgress from "../components/Achievements/GoalProgress";
import { useAchievements, useTakeNewAchievements } from "../hooks/useAchievements";
import { useMainGoal } from "../hooks/useMainGoal";
import { useTheme, ThemeColors } from "../store/theme-context";
import { track } from "../services/analytics";
import { formatDateLong } from "../util/helpers";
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

  const achieved = data?.achieved ?? [];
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
        {achieved.length === 0 && (
          <Text style={styles.empty}>{t("achievements_empty")}</Text>
        )}
        {/* Direct children of the scroll view, so that onLayout's `y` is the
            offset to scroll to. */}
        {achieved.map((item) => (
          <View
            key={item.code}
            style={[
              styles.card,
              (item.code === highlightId || newCodes.includes(item.code)) &&
                styles.highlighted,
            ]}
            testID={`achievement-${item.code}`}
            onLayout={(event) => {
              rowOffsets.current[item.code] = event.nativeEvent.layout.y;
              if (item.code === highlightId) scrollToHighlighted();
            }}
          >
            <AchievementBadge chain={item.chain} level={item.level} earned />
            <View style={styles.text}>
              <Text style={styles.title}>{item.title}</Text>
              <Text style={styles.date}>{formatDateLong(item.achieved_at)}</Text>
            </View>
          </View>
        ))}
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
      padding: 14,
      marginBottom: 6,
      borderRadius: 14,
      // Always there, so that a highlighted row does not shift its content.
      borderWidth: 2,
      borderColor: Colors.primary100,
      backgroundColor: Colors.primary100,
    },
    highlighted: { borderColor: Colors.main100 },
    text: { flex: 1 },
    title: { fontSize: 15, fontWeight: "600", color: Colors.textMain },
    date: { fontSize: 13, color: Colors.textSecondary, marginTop: 2 },
    empty: {
      fontSize: 14,
      color: Colors.textSecondary,
      marginLeft: 4,
      marginBottom: 8,
    },
  });

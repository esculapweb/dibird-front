import { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIsFocused, useNavigation, useRoute } from "@react-navigation/native";

import FloatingNavbar from "../components/Main/FloatingNavbar";
import Stats from "../components/Main/Stats";
import Sparkline from "../components/Main/Sparkline";
import BirdOfTheDay from "../components/Main/BirdOfTheDay";
import ChecklistHero from "../components/Main/ChecklistHero";
import RareNearby from "../components/Main/RareNearby";
import AlertsCard from "../components/Main/AlertsCard";
import NewSpecies from "../components/Main/NewSpecies";
import QuickActions from "../components/Main/QuickActions";
import Sections from "../components/Main/Sections";
import CatalogCard from "../components/Main/CatalogCard";
import NextGoalCard from "../components/Main/NextGoalCard";
import PhotoYearCard from "../components/Main/PhotoYearCard";
import WelcomeCard from "../components/Main/WelcomeCard";
import WidgetError from "../components/Main/WidgetError";
import FilterSheetContent from "../components/Filters/FilterSheetContent";
import { useSyncedFilters } from "../hooks/useSyncedFilters";
import { useDropdownQuery } from "../hooks/useDropdownQuery";
import { fetchMyCountries, fetchMyDashboardStat } from "../util/fetches";
import { StaleTime } from "../constants/staleTime";
import { whileFocused } from "../util/whileFocused";
import Layout from "../components/ui/Layout";
import { useLanguage } from "../store/language-context";
import {
  AppStackNavigationProp,
  AppStackRouteProp,
  AllowedFilterKey,
} from "../types";
import { BottomSheet } from "../services/bottomSheet";
import { lifelistBucket, setUserProps } from "../services/analytics";
import { useTheme } from "../store/theme-context";
import { useProfileReviewPrompt } from "../hooks/useProfileReviewPrompt";
import { ObserveInteractiveMarker } from "expo-observe";

// Offline, react-query pauses refetches and never settles their promise, so
// the wait for a refresh has to be capped or the spinner spins forever.
const REFRESH_TIMEOUT = 15000;

const MainScreen = () => {
  const { language } = useLanguage();
  // The widgets' queries follow this screen's focus — see util/whileFocused.
  const isFocused = useIsFocused();
  useProfileReviewPrompt();
  const { Colors } = useTheme();
  const insets = useSafeAreaInsets();
  const NAVBAR_HEIGHT = insets.top + 60;
  // Where the content rests: just under the floating navbar's gradient.
  const TOP_INSET = NAVBAR_HEIGHT + 8;

  const allowedFilters: AllowedFilterKey[] = ["territory", "date"];
  const navigation = useNavigation<AppStackNavigationProp>();
  const route = useRoute<AppStackRouteProp<"Main">>();

  const { filters, filtersLoaded, handleFiltersApplied, handleClearFilters } =
    useSyncedFilters({
      route: route,
      navigation,
      screenName: "Main",
      allowSort: false,
      allowedFilters,
    });

  const { query: countriesQuery } = useDropdownQuery({
    type: "CountriesDropdown",
    queryFn: (sort) => fetchMyCountries(false, sort),
    params: [language],
    enabled: filtersLoaded,
  });
  const country = countriesQuery.data?.find(
    (item) => item.value === filters?.territory,
  );

  const queryClient = useQueryClient();
  const [isRefreshing, setIsRefreshing] = useState(false);

  // The dashboard is a dozen widgets, each with its own query — refetching
  // whatever is currently mounted is both simpler and more complete than
  // threading a refetch through every one of them.
  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      // Losing the race only drops the spinner: the paused refetches still
      // run once the network is back, they just stop holding the UI hostage.
      await Promise.race([
        queryClient.refetchQueries({ type: "active" }),
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, REFRESH_TIMEOUT);
        }),
      ]);
    } finally {
      clearTimeout(timer);
      setIsRefreshing(false);
    }
  }, [queryClient]);

  const {
    data: dataStats,
    isLoading: isLoadingDataStat,
    isError: isDataStatError,
    refetch: refetchDataStat,
  } = useQuery({
    queryKey: [
      "DashboardStat",
      filters?.territory ?? null,
      filters?.date?.type ?? null,
      filters?.date?.year ?? null,
      filters?.date?.from ?? null,
      filters?.date?.to ?? null,
    ],
    queryFn: () => fetchMyDashboardStat(filters),
    enabled: filtersLoaded,
    staleTime: StaleTime.TEN_MINUTES,
    ...whileFocused(isFocused),
  });

  // Nothing logged yet: every content widget below hides itself, so without
  // this the screen would be zeros and an icon grid.
  const isNewUser =
    !!dataStats && dataStats.observations === 0 && dataStats.diaries === 0;

  // The size of the life list is the property every retention report is sliced
  // by. It is counted from the unfiltered dashboard only: with a country or a
  // period selected `seen` is a slice, and a user with 300 species would land in
  // the "1-10" bucket just because they were looking at a single month.
  const hasFilters = !!filters?.territory || !!filters?.date;
  useEffect(() => {
    if (!dataStats || hasFilters) return;
    setUserProps({ lifelist_bucket: lifelistBucket(dataStats.seen ?? 0) });
  }, [dataStats, hasFilters]);

  const openFilters = () => {
    BottomSheet.showContent({
      // No `title`/`onReset` here: FilterSheetContent draws its own header
      // inside its scroll view, one measured node (#478).
      renderContent: (dismiss: () => void) => (
        <FilterSheetContent
          onReset={handleClearFilters}
          filters={filters}
          allowed={allowedFilters}
          setFilters={handleFiltersApplied}
          dismiss={dismiss}
        />
      ),
    });
  };

  return (
    <Layout>
      <FloatingNavbar
        onPress={openFilters}
        filters={filters}
        country={country}
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          // Plain padding on both platforms, and deliberately not iOS'
          // `contentInset`: Fabric zeroes a recycled scroll view's inset
          // (RCTScrollViewComponentView's prepareForRecycle) and re-applies
          // props only when they differ from the ones the pooled view came
          // with — so after enough screen churn the strip was silently gone,
          // the top of the scroll became 0, and the stat tiles sat under the
          // floating navbar with no way to scroll up to them.
          paddingTop: TOP_INSET,
          paddingBottom: insets.bottom,
        }}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor={Colors.textMain}
            colors={[Colors.textMain]}
            // Without the inset the spinner would draw at the very top of the
            // scroll view, under the navbar's gradient — so it is placed by
            // hand, clear of the navbar (NAVBAR_HEIGHT + 20 tall). On iOS RN
            // shifts the UIRefreshControl's bounds for this, which survives
            // both layout passes and recycling.
            progressViewOffset={NAVBAR_HEIGHT + 20}
          />
        }
      >
        {isDataStatError && !dataStats ? (
          // Stats and the checklist hero share this one query, so one line
          // covers both rather than two blocks vanishing without a word.
          <WidgetError
            onRetry={refetchDataStat}
            testID="dashboard-stat-error"
          />
        ) : (
          <Stats
            data={dataStats}
            filters={filters}
            isLoading={isLoadingDataStat}
          />
        )}

        {/* Logging a sighting is what the app is for — it shouldn't sit
            below five content blocks. */}
        <QuickActions filters={filters} />

        {isNewUser && <WelcomeCard />}

        {/* Right under the buttons: a goal is a reason to press them. And away
            from ChecklistHero, which is about what is already seen. */}
        <NextGoalCard isFocused={isFocused} />

        <Sparkline filters={filters} chartType="bar" isFocused={isFocused} />

        <ChecklistHero
          data={dataStats}
          country={country}
          filters={filters}
          isLoading={isLoadingDataStat}
        />

        {/* Photo year sits high on purpose: a new feature, and the next
            thing after the user's own counts (see PhotoYearCard). */}
        <PhotoYearCard />

        {/* Above the "rare nearby" list rather than below it: the card explains
            that no notification will arrive about these very birds. */}
        <AlertsCard />

        <RareNearby filters={filters} />

        <BirdOfTheDay filters={filters} isFocused={isFocused} />

        <CatalogCard />

        <NewSpecies
          filters={filters}
          filtersLoaded={filtersLoaded}
          isFocused={isFocused}
        />

        <Sections />
      </ScrollView>

      {/* TTI (OBSERVE_PLAN.md §3): the first frame with the dashboard counts,
          which on a warm cache is the restored react-query data, not the
          network. The other widgets load on their own and are not waited for. */}
      {dataStats && <ObserveInteractiveMarker />}
    </Layout>
  );
};

export default MainScreen;

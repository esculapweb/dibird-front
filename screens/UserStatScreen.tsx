import { useState, useCallback, useMemo, useRef } from "react";
import { View, Text, StyleSheet, Share, Platform } from "react-native";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { useNavigation, useRoute } from "@react-navigation/native";

import ListScreen from "./ListScreen";
import { fetchStat, fetchWholeStat, fetchUserProfile } from "../util/fetches";
import { filterStatSpecies } from "../util/speciesSearch";
import { StaleTime } from "../constants/staleTime";
import StatCard from "../components/Stats/StatCard";
import Tabs from "../components/ui/Tabs";
import { useFilters } from "../store/filters-context";
import { useTheme, ThemeColors } from "../store/theme-context";
import ProfileAvatar from "../components/Profile/ProfileAvatar";
import { useProfileDisplay } from "../hooks/Profile/useProfileDisplay";
import { buildShareUrl } from "../util/helpers";
import { useOpenSpecies } from "../hooks/useOpenSpecies";
import { track } from "../services/analytics";
import { overflowButton } from "../components/ui/overflowMenu";
import { useModeration } from "../hooks/useModeration";
import {
  AppStackNavigationProp,
  AppStackRouteProp,
  IconButtonConfig,
  emptyPaginatedResponse,
  EmptyStateProps,
  Filters,
  PaginatedResponse,
  seenMode,
  SpeciesItem,
  StatPaginatedResponse,
} from "../types";

const UserStatScreen = () => {
  const { t } = useTranslation();
  const openSpecies = useOpenSpecies();
  const navigation = useNavigation<AppStackNavigationProp>();
  const route = useRoute<AppStackRouteProp<"UserStat">>();
  const { profileId } = route.params;
  const { report, block } = useModeration();
  const { seenMode, setSeenMode } = useFilters();
  const { Colors } = useTheme();
  const styles = stylesFn(Colors);
  const [currentFilters, setCurrentFilters] = useState<Filters | null>(null);
  const [currentSort, setCurrentSort] = useState<string | null>(null);
  const openFilterModalRef = useRef<(() => void) | null>(null);

  const [speciesCounts, setSpeciesCounts] = useState<{
    seen: number;
    total: number;
  } | null>(null);

  const handleFirstPageData = useCallback(
    (page: StatPaginatedResponse<SpeciesItem>) => {
      const total =
        typeof page.total_species === "number" ? page.total_species : 0;
      const seen =
        typeof page.seen_species === "number" ? page.seen_species : 0;
      setSpeciesCounts({ seen, total });
    },
    [],
  );

  const { data: userProfile } = useQuery({
    queryKey: ["userProfile", profileId],
    queryFn: () => fetchUserProfile(profileId),
    enabled: !!profileId,
    staleTime: StaleTime.TEN_MINUTES,
  });

  const firstName = userProfile?.user_data_public.first_name;
  const lastName = userProfile?.user_data_public.last_name;
  const username = userProfile?.user_data_public.username ?? "";
  const { fullName } = useProfileDisplay({ firstName, lastName, username });

  const [noItems, setNoItems] = useState<EmptyStateProps>({
    icon: "stats-chart" as const,
    message: t("no_stat_yet"),
    actions: [],
  });

  // `whole` — every row at once, for the search on the device.
  const loadRows = useCallback(
    (
      filters: Filters,
      sort: string | null,
      search: string,
      page: number,
      whole: boolean,
    ) => {
      const safeFilters = { ...filters };

      if (!safeFilters.territory && seenMode !== "seen") {
        return Promise.resolve<PaginatedResponse<SpeciesItem>>(
          emptyPaginatedResponse(),
        );
      }

      safeFilters.seen =
        seenMode === "seen" ? true : seenMode === "unseen" ? false : null;

      const fetchRows = whole ? fetchWholeStat : fetchStat;
      return fetchRows(safeFilters, sort, search, page);
    },
    [seenMode],
  );

  const fetchData = useCallback(
    (filters: Filters, sort: string | null, search: string, page: number) =>
      loadRows(filters, sort, search, page, false),
    [loadRows],
  );

  const statSearch = useMemo(
    () => ({
      fetchAll: (
        filters: Filters,
        sort: string | null,
        search: string,
        page: number,
      ) => loadRows(filters, sort, search, page, true),
      filter: filterStatSpecies,
    }),
    [loadRows],
  );

  // Without a country only the observed species make a list (see loadRows).
  const hasRowsToSearch = !!currentFilters?.territory || seenMode === "seen";

  const handleShare = useCallback(async () => {
    const url = buildShareUrl(
      `users/stat/${profileId}`,
      currentFilters,
      currentSort,
    );
    track("share_tapped", { type: "user_stat" });
    await Share.share(Platform.OS === "ios" ? { url } : { message: url });
  }, [profileId, currentFilters, currentSort]);

  // Sharing, reporting and blocking all live in the menu: the screen's own
  // tools are sorting and filtering, and this is the only place in the app
  // that shows a stranger as a person — which is where Apple's UGC rule
  // expects both moderation actions to be reachable.
  const headerRightEnd = useMemo<IconButtonConfig[]>(
    () => [
      overflowButton(
        [
          {
            label: t("share"),
            icon: "share-social-outline",
            onPress: () => {
              void handleShare();
            },
          },
          {
            label: t("report_user"),
            icon: "flag-outline",
            opensAnotherSheet: true,
            testID: "report-user-button",
            onPress: () => report({ target_profile: profileId }),
          },
          {
            label: t("block_user"),
            icon: "ban-outline",
            danger: true,
            opensAnotherSheet: true,
            testID: "block-user-button",
            // Their records leave the feed on the spot; standing on their
            // statistics afterwards makes no sense.
            onPress: () =>
              block(profileId, { onDone: () => navigation.goBack() }),
          },
        ],
        { title: fullName },
      ),
    ],
    [fullName, t, handleShare, report, block, profileId, navigation],
  );

  const customHeaderBadge = useCallback(
    (res: StatPaginatedResponse<SpeciesItem>): number | string | undefined => {
      if (
        typeof res?.seen_species !== "number" ||
        typeof res?.total_species !== "number"
      ) {
        return undefined;
      }
      return `${res.seen_species} / ${res.total_species}`;
    },
    [],
  );

  const renderItem = useCallback(
    ({ item, index }: { item: SpeciesItem; index: number }) => (
      <StatCard
        item={item}
        index={index}
        seenMode={seenMode}
        onPress={() => openSpecies(item.segment, "user_stat")}
        onSpeciesPress={() => openSpecies(item.segment, "user_stat")}
      />
    ),
    [seenMode, openSpecies],
  );

  const tabOptions = [
    {
      value: "seen" as const,
      icon: "eye" as const,
      iconInactive: "eye-outline" as const,
      labelKey: t("seen"),
      count: speciesCounts?.seen ?? undefined,
    },
    {
      value: "all" as const,
      icon: "apps" as const,
      iconInactive: "apps-outline" as const,
      labelKey: t("all"),
      count: speciesCounts?.total ?? undefined,
    },
    {
      value: "unseen" as const,
      icon: "eye-off" as const,
      iconInactive: "eye-off-outline" as const,
      labelKey: t("not_seen"),
      count:
        speciesCounts !== null
          ? speciesCounts.total - speciesCounts.seen
          : undefined,
    },
  ];

  const topEl = userProfile && (
    <View style={styles.profileHeader}>
      <ProfileAvatar
        avatar={userProfile.avatar}
        firstName={firstName}
        lastName={lastName}
        username={username}
        size={44}
      />
      <Text style={styles.fullName}>{fullName}</Text>
    </View>
  );

  return (
    <ListScreen
      route={route}
      fetchFunction={fetchData}
      title={t("statistics")}
      errorTitle={t("stat_unavailable")}
      renderItem={renderItem}
      noItems={noItems}
      tabsMode={seenMode}
      getItemId={(item) => item.species_id}
      allowSort={true}
      extraFilters={{ user_id: profileId }}
      allowedFilters={["territory", "species", "date"]}
      onOpenFilterModal={(fn) => {
        openFilterModalRef.current = fn;
      }}
      onFiltersChange={async (val) => {
        if (!val?.territory && seenMode !== "seen") {
          setNoItems({
            icon: "stats-chart" as const,
            message: t("select_territory_to_view_not_seen"),
            actions: [
              {
                label: t("select_territory"),
                onPress: () => openFilterModalRef.current?.(),
              },
            ],
          });
        }
        setCurrentFilters(val);
      }}
      onSortChange={async (val) => setCurrentSort(val)}
      headerRightEnd={headerRightEnd}
      customHeaderBadge={customHeaderBadge}
      onFirstPageData={handleFirstPageData}
      topEl={topEl}
      topElFullWidth
      searchOnDevice={statSearch}
      searchPlaceholder={hasRowsToSearch ? t("search_species_hint") : null}
      // The search looks through the open tab only — see StatScreen.
      searchEmptyActions={
        seenMode === "all" || !currentFilters?.territory
          ? undefined
          : [
              {
                label: t("search_all_species"),
                onPress: () => setSeenMode("all"),
              },
            ]
      }
      bottomEl={
        <Tabs
          tabOptions={tabOptions}
          tabsMode={seenMode}
          setTabsMode={(val) => setSeenMode(val as seenMode)}
        />
      }
    />
  );
};

export default UserStatScreen;

const stylesFn = (Colors: ThemeColors) =>
  StyleSheet.create({
    profileHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 8,
      paddingVertical: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: Colors.border,
      gap: 12,
    },
    fullName: {
      fontSize: 16,
      fontWeight: "600",
      color: Colors.textMain,
    },
  });

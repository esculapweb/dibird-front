import {
  ComponentType,
  isValidElement,
  useEffect,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  ReactNode,
} from "react";
import {
  StyleSheet,
  Pressable,
  View,
  ListRenderItem,
  Text,
  FlatListProps,
} from "react-native";
import { useTranslation } from "react-i18next";
import { useNavigation, RouteProp } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Bone, ListSkeleton, SkeletonGroup } from "../components/ui/Skeleton";
import FilterSheetContent from "../components/Filters/FilterSheetContent";
import SortLine from "../components/Sort/SortLine";
import SortSheetContent from "../components/Sort/SortSheetContent";
import IconsHeader from "../components/ui/IconsHeader";
import FilterChips from "../components/Filters/FilterChips";
import { useList } from "../hooks/useList";
import { useIsCompactHeight } from "../hooks/useIsCompactHeight";
import ItemsList, { LIST_SIDE_PADDING } from "../components/ui/ItemsList";
import SearchInput from "../components/ui/SearchInput";
import HeaderTitleWithBadge from "../components/ui/HeaderTitleWithBadge";
import ErrorOverlay from "../components/Error/ErrorOverlay";
import { useSyncedFilters } from "../hooks/useSyncedFilters";
import { useTheme, ThemeColors } from "../store/theme-context";
import { WHOLE_LIST_KEY } from "../constants/queryKeys";
import Layout from "../components/ui/Layout";
import { BottomSheet } from "../services/bottomSheet";
import {
  AppStackNavigationProp,
  ScreenWithFiltersParamList,
  ScreenWithFiltersOnly,
  AllFiltersKey,
  AllowedFilterKey,
  seenMode,
  Filters,
  IconType,
  IconButtonConfig,
  EmptyStateAction,
  EmptyStateProps,
  ItemSection,
  FetchFunction,
  Coords,
  StatPaginatedResponse,
} from "../types";

interface ListScreenProps<T, RouteName extends ScreenWithFiltersOnly> {
  route: RouteProp<ScreenWithFiltersParamList, RouteName>;
  fetchFunction: FetchFunction<T>;
  allowedFilters?: AllowedFilterKey[];
  errorTitle: string;
  onAdd?: () => void;
  // What `onAdd` adds, for a screen reader: the button is a bare icon.
  addLabel?: string;
  renderItem: ListRenderItem<T>;
  noItems: EmptyStateProps;
  showSearch?: boolean;
  // Puts a search field above the list, always in sight, instead of
  // `showSearch`'s one inside the filter sheet. The list follows every
  // keystroke, so it is meant for one that searches on the device
  // (`arrangeItems` or `searchOnDevice`). Null takes the field away for now (the checklist has
  // nothing to search without a country) and its text stops counting.
  searchPlaceholder?: string | null;
  // For a list that arrives in pages: while there is something in the field
  // above, `fetchAll` replaces fetchFunction (under a query key of its own) and
  // `filter` narrows what it brought. The pages already on screen are searched
  // meanwhile. Memoise it — a new object re-filters the list.
  searchOnDevice?: {
    fetchAll: FetchFunction<T>;
    filter: (items: T[], search: string) => T[];
  };
  // Offered next to "clear search" when the field above matches nothing.
  searchEmptyActions?: EmptyStateAction[];
  title: string;
  tabsMode?: seenMode;
  listHeader?: FlatListProps<T>["ListHeaderComponent"];
  extraFilters?: Filters | null;
  headerRightBeginning?: IconButtonConfig[];
  headerRightEnd?: IconButtonConfig[];
  fabIcon?: IconType;
  // A second round button stacked above the add button (the diary's voice
  // checklist microphone). Takes the add button's place when there is none.
  secondaryFab?: {
    icon: IconType;
    // Turns the round button into a pill with this text next to the icon,
    // for an action an icon alone would not explain.
    label?: string;
    onPress: () => void;
    accessibilityLabel: string;
    testID?: string;
  };
  getItemId?: (item: T) => string | number;
  onFiltersChange?: (val: Filters | null) => Promise<void>;
  onSortChange?: (val: string | null) => Promise<void>;
  locationCoords?: Coords | null;
  locationAvailable?: boolean;
  onLocationUnavailable?: () => void;
  allowSort?: boolean;
  // Sort options and saved sort under another name than the route's — see
  // useSyncedFilters.
  sortKey?: string;
  // For a list that arrives whole: narrows, searches and sorts it on the
  // device. Sort and search then stay out of the request and of the query key,
  // so changing them is instant and works offline. Memoise it — a new function
  // re-arranges the list.
  arrangeItems?: (items: T[], sort: string | null, search: string) => T[];
  // Splits the list into titled groups (ItemsList's getSection), which usually
  // only makes sense under some of the sorts. Both this and what it returns
  // should be stable functions.
  sectionsForSort?: (
    sort: string | null,
  ) => ((item: T) => ItemSection | null) | undefined;
  // Keep `noItems` for an empty list narrowed by filters too, instead of the
  // generic "nothing found". A search with no matches still gets the latter.
  noItemsWhenFiltered?: boolean;
  staleTime?: number;
  onOpenFilterModal?: (fn: () => void) => void;
  showHeaderBadge?: boolean;
  customHeaderBadge?: (
    res: StatPaginatedResponse<T>,
  ) => string | number | undefined;
  // Something the screen's own fetchFunction varies by, beyond filters/sort/
  // search — see useList's queryKeyExtra.
  queryKeyExtra?: string | null;
  topEl?: ReactNode;
  // For a topEl that reaches the screen edges by design (a header with a
  // divider under it) and pads its own content.
  topElFullWidth?: boolean;
  bottomEl?: ReactNode;
  // Draws the loaded items itself instead of the standard scrolling list, for
  // a screen whose data reads as something other than rows (the observations
  // map). Everything around it — filters, chips, header badge, the error and
  // loading overlays — stays shared, which is the point of routing a map
  // through ListScreen at all. Infinite scroll has no meaning here, so a
  // fetchFunction paired with this one is expected to return everything at
  // once (see fetchObservationPlaces).
  //
  // `empty` carries what ItemsList would have used to pick an empty state, so
  // a custom body can tell "nothing here yet" from "nothing matches the
  // filters" without recomputing it.
  renderContent?: (
    items: T[],
    empty: { type?: "filtered" | string; onClear: () => void },
  ) => ReactNode;
  fabBottomOffset?: number;
  onFirstPageData?: (page: StatPaginatedResponse<T>) => void;
  // Lays the items out as a grid — see ItemsList.
  numColumns?: number;
}

// FlatList accepts both an element and a component as its header. Next to the
// controls or the sort line the header becomes a plain child, where a component
// is not a valid one ("Functions are not valid as a React child") and renders
// nothing — the diary passes a component and lost its card in phone landscape.
const renderListHeader = (
  ListHeader: FlatListProps<unknown>["ListHeaderComponent"],
): ReactNode => {
  if (!ListHeader || isValidElement(ListHeader)) return ListHeader;
  // isValidElement does not narrow the element out of the union in this branch.
  const HeaderComponent = ListHeader as ComponentType;
  return <HeaderComponent />;
};

const ListScreen = <T, RouteName extends ScreenWithFiltersOnly>({
  route,
  fetchFunction,
  allowedFilters = ["territory", "place", "date", "species"],
  errorTitle,
  onAdd,
  addLabel,
  renderItem,
  noItems,
  showSearch = false,
  searchPlaceholder,
  searchOnDevice,
  searchEmptyActions,
  title,
  tabsMode,
  listHeader,
  extraFilters,
  headerRightBeginning,
  headerRightEnd,
  fabIcon,
  secondaryFab,
  getItemId,
  onFiltersChange,
  onSortChange,
  locationCoords,
  locationAvailable = true,
  onLocationUnavailable,
  allowSort = true,
  sortKey,
  arrangeItems,
  sectionsForSort,
  noItemsWhenFiltered = false,
  staleTime,
  onOpenFilterModal,
  showHeaderBadge = true,
  customHeaderBadge,
  queryKeyExtra,
  topEl,
  topElFullWidth = false,
  bottomEl,
  renderContent,
  fabBottomOffset = 0,
  onFirstPageData,
  numColumns,
}: ListScreenProps<T, RouteName>) => {
  const screenName = route.name;
  const { t } = useTranslation();
  const { Colors } = useTheme();
  const insets = useSafeAreaInsets();
  const isCompactHeight = useIsCompactHeight();
  const styles = stylesFn(
    Colors,
    fabBottomOffset + insets.bottom,
    FAB_EDGE_OFFSET + insets.right,
  );
  const resolvedGetItemId = (item: T): string | number =>
    getItemId
      ? getItemId(item)
      : (item as unknown as { id: string | number }).id;
  const keyExtractor = (item: T, _: number) =>
    `${screenName}-${resolvedGetItemId(item)}`;
  const navigation = useNavigation<AppStackNavigationProp>();

  const {
    filters,
    filtersLoaded,
    hasActiveFilters,
    removeFilter,
    filterHints,
    sort,
    setSort,
    sortOptions,
    sortReady,
    search,
    setSearch,
    debouncedSearch,
    isSearchActive,
    handleFiltersApplied,
    handleClearFilters,
    handleClearFiltersSearch,
  } = useSyncedFilters({
    route,
    navigation,
    screenName,
    sortKey,
    allowSort,
    allowedFilters,
  });

  // The debounce is there to spare requests, and an inline search makes none.
  const inlineSearch = searchPlaceholder ? search : "";
  const isInlineSearchActive = inlineSearch.trim().length > 0;
  const hasSheetSearch = searchPlaceholder === undefined;
  const arrangeSearch = hasSheetSearch ? debouncedSearch : inlineSearch;

  const activeDeviceSearch = isInlineSearchActive ? searchOnDevice : undefined;
  const activeFetch = activeDeviceSearch?.fetchAll ?? fetchFunction;

  const fetchDataWrapper = useCallback(
    (filters: Filters, sort: string | null, search: string, page: number) => {
      return activeFetch(filters, sort, search, page, locationCoords);
    },
    [activeFetch, locationCoords],
  );

  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
    isPlaceholderData,
    isError,
    error,
    refetch,
  } = useList({
    screenName,
    fetchFunction: fetchDataWrapper,
    filters,
    sort: arrangeItems ? null : sort,
    search: arrangeItems || !hasSheetSearch ? "" : debouncedSearch,
    tabsMode,
    extraFilters,
    locationCoords,
    queryKeyExtra: activeDeviceSearch ? WHOLE_LIST_KEY : queryKeyExtra,
    enabled: sortReady && filtersLoaded,
    staleTime,
  });

  useEffect(() => {
    if (data?.pages[0]) {
      onFirstPageData?.(data.pages[0] as StatPaginatedResponse<T>);
    }
  }, [data?.pages[0], onFirstPageData]);

  // The dedup walks every loaded page, and with infinite scroll that grows
  // without bound — no reason to redo it on renders that only changed the
  // search string or a header option. getItemId is left out of the deps on
  // purpose: screens pass it inline, so it is a new function every render and
  // would defeat the memo, while what it returns for a given item never
  // changes.
  const items = useMemo(() => {
    const rawItems = data?.pages.flatMap((page) => page.results) ?? [];
    const objects = new Set();
    const uniqueItems = rawItems.filter((item) => {
      const id = resolvedGetItemId(item);
      if (objects.has(id)) return false;
      objects.add(id);
      return true;
    });
    if (activeDeviceSearch)
      return activeDeviceSearch.filter(uniqueItems, inlineSearch);
    return arrangeItems
      ? arrangeItems(uniqueItems, sort, arrangeSearch)
      : uniqueItems;
    // sort/search only matter to arrangeItems; for every other list they
    // arrive together with new pages anyway.
  }, [
    data?.pages,
    arrangeItems,
    arrangeItems && sort,
    arrangeItems && arrangeSearch,
    activeDeviceSearch,
    activeDeviceSearch && inlineSearch,
  ]);

  // Even fetchAll has a page limit; a list over it is read to the end.
  const hasMoreToSearch =
    !!activeDeviceSearch && !isPlaceholderData && !!hasNextPage && !isError;
  useEffect(() => {
    if (hasMoreToSearch && !isFetchingNextPage) fetchNextPage();
  }, [hasMoreToSearch, isFetchingNextPage]);

  // The pull-to-refresh spinner has to follow the pull, not the query.
  // `isRefetching` is true for *any* background fetch: a page of infinite
  // scroll, or a refetch some other screen started by invalidating with
  // `refetchType: "all"` — which is exactly what saving an observation does
  // (invalidateObservationCaches). Wired straight to RefreshControl that put
  // a spinner over a list nobody pulled, and anything that re-invalidates on
  // a timer (the photo queue's backoff retries) kept putting it back, so it
  // read as a loader that never goes away. Local state instead, the shape
  // MainScreen already uses.
  const [isPullRefreshing, setIsPullRefreshing] = useState(false);

  const handlePullRefresh = useCallback(async () => {
    setIsPullRefreshing(true);
    try {
      await refetch();
    } finally {
      setIsPullRefreshing(false);
    }
  }, [refetch]);

  const isEmpty = items.length === 0;

  // What is on screen is still the previous list (or a part of the one being
  // searched) — too early to say that nothing was found.
  const isSearchPending =
    isInlineSearchActive && (isPlaceholderData || hasMoreToSearch);
  // The field must stay: the error overlay would replace it together with the
  // way back to the list that did load.
  const isSearchFailed = isInlineSearchActive && isError && !data;

  const emptyType =
    !isLoading && !isSearchPending && isEmpty
      ? isInlineSearchActive
        ? "search"
        : (hasSheetSearch && isSearchActive) ||
            (hasActiveFilters && !noItemsWhenFiltered)
          ? "filtered"
          : "initial"
      : undefined;

  const clearSearch = () => setSearch("");

  // Not ItemsList's "filtered" state: its only way out is resetting every
  // filter, and a mistyped name must not cost the user their country.
  const emptyState: EmptyStateProps =
    emptyType === "search"
      ? {
          icon: "search-outline",
          message: isSearchFailed ? error.message : t("nothing_found"),
          actions: [
            ...(isSearchFailed
              ? [{ label: t("try_again"), onPress: () => void refetch() }]
              : (searchEmptyActions ?? [])),
            { label: t("clear_search"), onPress: clearSearch },
          ],
        }
      : noItems;

  const handleLoadMore = () => {
    if (hasNextPage && !isFetchingNextPage) {
      fetchNextPage();
    }
  };

  const iconCount = [
    ...(headerRightBeginning || []),
    1,
    ...(headerRightEnd || []),
  ].filter(Boolean).length;

  useEffect(() => {
    onFiltersChange?.(filters);
  }, [filters]);

  useEffect(() => {
    onSortChange?.(sort);
  }, [sort]);

  // `focusKey` comes from a tap on a chip: the sheet then opens on that very
  // filter rather than at the top of the list.
  const openFilterSheet = (focusKey?: AllFiltersKey) =>
    BottomSheet.showContent({
      // No `title`/`onReset` here: FilterSheetContent draws its own header
      // inside its scroll view, one measured node (#478).
      renderContent: (dismiss: () => void) => (
        <FilterSheetContent
          onReset={handleClearFilters}
          filters={filters}
          allowed={allowedFilters}
          setFilters={handleFiltersApplied}
          extraTerritory={extraFilters?.territory}
          dismiss={dismiss}
          showSearch={showSearch}
          initialSearch={search}
          onSearchChange={setSearch}
          focusKey={focusKey}
        />
      ),
    });

  const openSortSheet = () =>
    BottomSheet.showContent({
      title: t("sorting"),
      renderContent: (dismiss: () => void) => (
        <SortSheetContent
          screen={sortKey ?? screenName}
          options={sortOptions}
          sort={sort}
          setSort={setSort}
          locationAvailable={locationAvailable}
          onLocationUnavailable={onLocationUnavailable}
          dismiss={dismiss}
        />
      ),
    });

  // The header reaches the navigator through setOptions, and it used to be
  // rebuilt on every single render — every dependency list below that named an
  // unmemoised callback (handleClearFilters is a fresh function each render)
  // saw a change each time. A button replaced under the finger swallows the
  // tap, which is what "the sheet just doesn't open" looked like.
  //
  // The opener can't be memoised — it closes over filters/search and would go
  // stale the moment the effect stopped re-running — so it lives in a ref,
  // refreshed on each render, behind the stable callbacks the header and
  // onOpenFilterModal actually receive. Assigning during render rather than in
  // an effect keeps a press that lands before the effect flushes from opening
  // the sheet on the previous render's values.
  const openFilterSheetRef = useRef(openFilterSheet);
  openFilterSheetRef.current = openFilterSheet;

  const handleFilterPress = useCallback(() => openFilterSheetRef.current(), []);
  const handleFilterEdit = useCallback(
    (key: AllFiltersKey) => openFilterSheetRef.current(key),
    [],
  );

  useEffect(() => {
    onOpenFilterModal?.(handleFilterPress);
  }, [onOpenFilterModal, handleFilterPress]);

  const badgeCount = () => {
    if (!data?.pages[0]) return;
    if (customHeaderBadge)
      return customHeaderBadge(data.pages[0] as StatPaginatedResponse<T>);
    if (showHeaderBadge) return data.pages[0]?.pagination?.count ?? 0;
  };

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <IconsHeader
          key={`header-icons-${iconCount}`}
          hasActiveFilters={hasActiveFilters}
          onFilterPress={handleFilterPress}
          headerRightBeginning={headerRightBeginning}
          headerRightEnd={headerRightEnd}
        />
      ),
    });
  }, [
    navigation,
    hasActiveFilters,
    iconCount,
    headerRightBeginning,
    headerRightEnd,
    handleFilterPress,
  ]);

  // Keyed by what the header shows rather than by `data`: the title and the
  // badge can change with no new data (a tab switch over a list that is
  // already loaded), and used to keep the previous value then.
  const headerTitle = title ?? t(route.name);
  const headerBadge = badgeCount();

  useLayoutEffect(() => {
    navigation.setOptions({
      headerTitle: () => (
        <HeaderTitleWithBadge title={headerTitle} badgeCount={headerBadge} />
      ),
    });
  }, [navigation, headerTitle, headerBadge]);

  // isError also fires when a load-more (page > 1) fetch fails while earlier
  // pages already loaded successfully — react-query keeps `data` populated
  // with those pages in that case. Only replace the whole screen with the
  // error overlay when there's nothing to show yet (page 1 itself failed);
  // otherwise keep the already-loaded items and just let load-more silently
  // stop (hasNextPage still reflects the last successful page, so scrolling
  // to the end will simply retry).
  if (isError && !data && !isSearchFailed)
    return (
      <ErrorOverlay
        title={errorTitle}
        message={error.message}
        onPress={async () => {
          await refetch();
        }}
        logo
      />
    );
  // The first page renders inside the normal layout rather than replacing it,
  // so the view switch, filter chips and FAB stay put when the items arrive.
  const isInitialLoading = isLoading || (!data && !isSearchFailed);
  // A custom body (the map) gets a plain block rather than rows.
  const loadingContent = renderContent ? (
    <SkeletonGroup style={styles.blockSkeleton} testID="list-skeleton">
      <Bone height="100%" radius={0} />
    </SkeletonGroup>
  ) : (
    <ListSkeleton numColumns={numColumns} />
  );

  const chips = hasActiveFilters && (
    <FilterChips
      filters={filters}
      onRemove={removeFilter}
      onEdit={handleFilterEdit}
      extraFilters={extraFilters}
      hints={filterHints}
      allowed={allowedFilters}
    />
  );
  const controlsInList = isCompactHeight && !isInitialLoading && !renderContent;
  const searchField = !!searchPlaceholder && (
    <SearchInput
      value={search}
      onChange={setSearch}
      onClear={clearSearch}
      placeholder={searchPlaceholder}
      // In the list (landscape) the side padding is the list's own.
      style={controlsInList ? styles.searchInList : styles.searchPinned}
      testID="list-search-input"
    />
  );
  const controls = isCompactHeight ? (
    <>
      {searchField}
      {(topEl || chips) && (
        <View
          style={[styles.controlsRow, !controlsInList && styles.sideInset]}
          testID="list-controls-row"
        >
          {chips && <View style={styles.controlsChips}>{chips}</View>}
          {topEl && <View style={styles.controlsTop}>{topEl}</View>}
        </View>
      )}
    </>
  ) : (
    <>
      {/* topEl sits outside the list, so it misses the padding ItemsList's
          contentContainerStyle gives everything inside it — without this the
          view switch is pressed flat against the navigation header and the
          screen edges, unlike the same switch in the checklist's list header. */}
      {topEl && (
        <View
          style={[styles.topEl, !topElFullWidth && styles.sideInset]}
          testID="list-top-el"
        >
          {topEl}
        </View>
      )}
      {/* Under topEl: it can be a header saying whose list this is. */}
      {searchField}
      {chips}
    </>
  );

  return (
    <Layout
      bottom={
        <>
          {onAdd && (
            <Pressable
              style={styles.fab}
              onPress={onAdd}
              accessibilityRole="button"
              accessibilityLabel={addLabel}
              testID="list-add-button"
            >
              <Ionicons
                name={fabIcon ?? "add"}
                size={28}
                color={Colors.textOpposite}
              />
            </Pressable>
          )}
          {secondaryFab && (
            <Pressable
              style={[
                styles.fab,
                secondaryFab.label && styles.fabExtended,
                onAdd && styles.fabStacked,
              ]}
              onPress={secondaryFab.onPress}
              accessibilityRole="button"
              accessibilityLabel={secondaryFab.accessibilityLabel}
              testID={secondaryFab.testID}
            >
              <Ionicons
                name={secondaryFab.icon}
                size={secondaryFab.label ? 22 : 26}
                color={Colors.textOpposite}
              />
              {secondaryFab.label && (
                <Text style={styles.fabLabel}>{secondaryFab.label}</Text>
              )}
            </Pressable>
          )}
          {bottomEl}
        </>
      }
    >
      {/* In portrait the controls stay pinned above the list. In phone
          landscape they would leave the list a strip about one row tall, so
          there they share one row and scroll away with the list — though only
          once it is a list: the skeleton and a custom body (the map) keep them
          pinned, so they don't jump while the first page loads. */}
      {!controlsInList && controls}
      {isInitialLoading ? (
        loadingContent
      ) : renderContent ? (
        renderContent(items, {
          type: emptyType,
          onClear: handleClearFiltersSearch,
        })
      ) : (
        <ItemsList
          data={items}
          // A tab bar under the list (bottomEl) already clears the inset.
          bottomInset={!bottomEl}
          onEndReached={handleLoadMore}
          isLoadingMore={isFetchingNextPage || isSearchPending}
          emptyType={emptyType}
          onClear={handleClearFiltersSearch}
          renderItem={renderItem}
          keyExtractor={keyExtractor}
          noItems={emptyState}
          keyboardDismissMode={searchPlaceholder ? "on-drag" : undefined}
          listHeader={
            controlsInList || allowSort ? (
              <>
                {controlsInList && controls}
                {renderListHeader(listHeader)}
                {allowSort && <SortLine sort={sort} onPress={openSortSheet} />}
              </>
            ) : (
              listHeader
            )
          }
          onRefresh={handlePullRefresh}
          isRefreshing={isPullRefreshing}
          numColumns={numColumns}
          getSection={sectionsForSort?.(sort)}
        />
      )}
    </Layout>
  );
};

export default ListScreen;

// In landscape the side safe area (notch / camera cutout) is ~60pt wide, so a
// bare 20pt offset left the FAB inside it, against the rounded screen corner.
const FAB_EDGE_OFFSET = 20;

const stylesFn = (
  Colors: ThemeColors,
  fabBottomOffset: number,
  fabRightOffset: number,
) =>
  StyleSheet.create({
    topEl: { paddingTop: 8 },
    // The same as ItemsList's own side padding, so what is pinned above the
    // list lines up with its rows.
    sideInset: { paddingHorizontal: LIST_SIDE_PADDING },
    searchPinned: {
      marginTop: 8,
      marginHorizontal: LIST_SIDE_PADDING,
      marginBottom: 0,
    },
    searchInList: { marginBottom: 0 },
    controlsRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    // The chips scroll sideways on their own, so they give way to topEl.
    controlsChips: { flexShrink: 1 },
    controlsTop: { flex: 1, paddingTop: 8 },
    blockSkeleton: { flex: 1 },
    fab: {
      position: "absolute",
      bottom: fabBottomOffset,
      right: fabRightOffset,
      width: 56,
      height: 56,
      borderRadius: 28,
      justifyContent: "center",
      alignItems: "center",
      backgroundColor: Colors.main100,
      shadowColor: Colors.shadow,
      shadowOpacity: 0.3,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 3 },
      elevation: 6,
    },
    // Above the add button: its 56pt height plus a 16pt gap.
    fabStacked: {
      bottom: fabBottomOffset + 72,
    },
    fabExtended: {
      width: "auto",
      flexDirection: "row",
      gap: 8,
      paddingHorizontal: 20,
    },
    fabLabel: {
      fontSize: 16,
      fontWeight: "600",
      color: Colors.textOpposite,
    },
  });

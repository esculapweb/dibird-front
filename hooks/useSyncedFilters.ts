import { useState, useEffect, useRef, useCallback } from "react";
import { useFocusEffect, RouteProp } from "@react-navigation/native";

import { loadSort } from "../util/storageHelper";
import { normalizeValue } from "../util/helpers";
import { parseDeepLinkParams } from "../util/parseDeepLinkParams";
import { useFilters } from "../store/filters-context";
import { sortOptionsList } from "../util/sortOptionsList";
import { sortLabelKey } from "../util/sortLabel";
import { useDebounce } from "./useDebounce";
import { track } from "../services/analytics";
import { useLocation } from "../store/location-context";
import {
  Filters,
  AllowedFilterKey,
  AllFiltersKey,
  AppStackNavigationProp,
  ScreenWithFiltersOnly,
  ScreenWithFiltersParamList,
  ScreenWithFilters,
} from "../types";

export const useSyncedFilters = <RouteName extends ScreenWithFiltersOnly>({
  route,
  navigation,
  screenName,
  sortKey = screenName,
  allowSort = true,
  allowedFilters,
}: {
  route: RouteProp<ScreenWithFiltersParamList, RouteName>;
  navigation: AppStackNavigationProp;
  screenName: RouteName;
  // Which sortOptionsList entry (and saved preference) applies, when it is not
  // simply the screen's own — a screen whose tabs sort by different things
  // passes one per tab and may change it while mounted.
  sortKey?: string;
  allowSort?: boolean;
  allowedFilters: AllowedFilterKey[];
}) => {
  const {
    territory,
    setTerritory,
    date,
    setDate,
    place,
    setPlace,
    species,
    setSpecies,
    filtersReady,
  } = useFilters();

  const params = route.params as ScreenWithFilters | undefined;

  const [filters, setFilters] = useState<Filters>({});
  const [sort, setSort] = useState<string | null>(null);
  const [sortReady, setSortReady] = useState(false);

  const [filtersLoaded, setFiltersLoaded] = useState(false);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search);
  const sortOptions = sortOptionsList(sortKey) as {
    label: string;
    value: string;
  }[];
  const [filterHints, setFilterHints] = useState<{
    speciesName?: string;
  }>({});
  const [ignoreContextSync, setIgnoreContextSync] = useState(false);
  const initFiltersRef = useRef(false);
  const overrideAppliedRef = useRef(false);
  const lastDeepLinkKeyRef = useRef<string | null>(null);
  const { locationCoords, permissionStatus, requestLocation } = useLocation();
  const userChangedSortRef = useRef(false);
  const defaultSortRef = useRef<string | null>(null);

  const hasActiveFilters: boolean = filters
    ? allowedFilters.some((key) => {
        const v = filters[key];
        return Array.isArray(v) ? v.length > 0 : v != null;
      })
    : false;

  const isSearchActive: boolean = debouncedSearch.length > 0;

  // #90: one event per search, not per pause while typing — only the switch
  // from no search to a search counts. The query itself stays out (see
  // search_used in services/analytics.ts).
  const wasSearchActiveRef = useRef(false);
  useEffect(() => {
    if (isSearchActive && !wasSearchActiveRef.current) {
      track("search_used", { screen: screenName });
    }
    wasSearchActiveRef.current = isSearchActive;
  }, [isSearchActive]);
  const isDistanceSort = (val: string | null): boolean =>
    val === "distance" || val === "-distance";

  const handleFiltersApplied = (newFilters: Filters): void => {
    setIgnoreContextSync(false);
    setFilters(newFilters);
  };

  const handleClearFilters = async () => {
    setIgnoreContextSync(true);
    await setDate(null);
    await setTerritory(null);
    await setPlace(null);
    await setSpecies(null);
    setFilters({});
  };

  const handleClearSearch = (): void => setSearch("");

  const handleSetSort = useCallback((val: string | null): void => {
    userChangedSortRef.current = true;
    setSort(val);
  }, []);

  const handleClearFiltersSearch = (): void => {
    handleClearSearch();
    handleClearFilters();
  };

  function resetFilterContext(key: AllFiltersKey): void {
    if (key === "date") setDate(null);
    if (key === "territory") {
      setTerritory(null);
      setPlace(null);
      setSpecies(null);
    }
    if (key === "place") setPlace(null);
    if (key === "species") setSpecies(null);
  }

  function applyFilterRemoval(filters: Filters, key: AllFiltersKey): Filters {
    switch (key) {
      case "date":
        return { ...filters, date: null };
      case "territory":
        return { ...filters, territory: null, place: null, species: null };
      case "place":
        return { ...filters, place: null };
      case "species":
        return { ...filters, species: null };
      case "favourite":
        return { ...filters, favourite: null };
      case "want_to_visit":
        return { ...filters, want_to_visit: null };
      case "unsynced":
        return { ...filters, unsynced: null };
      case "private":
        return { ...filters, private: null };
      case "source":
        return { ...filters, source: null };
      case "has_photo":
        return { ...filters, has_photo: null };
      case "first_seen":
        return { ...filters, first_seen: null };
      case "radius":
        return { ...filters, radius: null };
      default:
        return filters;
    }
  }

  const removeFilter = (key: AllFiltersKey): void => {
    setIgnoreContextSync(true);
    resetFilterContext(key);

    if (!params?.filtersOverride && !overrideAppliedRef.current) {
      setFilters((prev) => applyFilterRemoval(prev, key));
    }
  };

  // The key whose order is in `sort`; null until there is one, which is how a
  // screen mounted with allowSort off (the checklist tree) stays.
  const loadedSortKeyRef = useRef<string | null>(null);

  const loadAndApplySort = async () => {
    if (!allowSort) {
      setSortReady(true);
      return;
    }
    loadedSortKeyRef.current = sortKey;

    const storedSort = (await loadSort(sortKey)) as string | null;
    const resolved = normalizeValue(
      storedSort,
      sortOptions.map((i) => i.value),
    );

    defaultSortRef.current = resolved;

    const shouldFallback =
      isDistanceSort(resolved) &&
      (permissionStatus === "denied" || locationCoords === null);

    setSort(
      shouldFallback
        ? (sortOptions.find((o) => !isDistanceSort(o.value))?.value ?? resolved)
        : resolved,
    );
    setSortReady(true);

    // Silently: restoring a sort saved in some earlier session is the app's
    // initiative, not the user's, and a system dialog on merely opening a
    // screen is exactly what App.tsx's startup fetch avoids for the same
    // reason. Nothing is lost — a distance sort can only have been saved from a
    // session that already had a fix, so the permission is granted and the
    // silent request returns coordinates just the same; the effect below then
    // swaps the fallback sort back to distance. Where it is not granted the
    // screen quietly keeps the fallback, and the dialog appears where the user
    // asks for the location themselves (the alerts card, the place editor,
    // "locate me" on the map).
    if (isDistanceSort(resolved) && permissionStatus !== "denied") {
      requestLocation(undefined, { prompt: false });
    }
  };

  // A link's order wins over the saved one. Without an order, or with one the
  // app has no name for, the list opens as it would without the link: leaving
  // the choice to the server meant a list that can't say how it is sorted.
  const applyLinkSort = async (linkSort: string | null | undefined) => {
    if (!linkSort || !sortLabelKey(linkSort)) {
      await loadAndApplySort();
      return;
    }
    loadedSortKeyRef.current = sortKey;
    setSort(linkSort);
    setSortReady(true);
  };

  useEffect(() => {
    const initFilters = async () => {
      if (params?.filtersOverride && !initFiltersRef.current) {
        const { speciesName, ...overrideFilters } = params.filtersOverride;
        setFilters(overrideFilters as Filters);
        setFilterHints({ speciesName });
        setIgnoreContextSync(true);
        initFiltersRef.current = true;

        await applyLinkSort(params?.o);

        navigation.setParams({ filtersOverride: undefined });
        setTimeout(() => {
          setFiltersLoaded(true);
        }, 0);
        return;
      }

      if (initFiltersRef.current) return;

      const {
        filters: deepFilters,
        sort: deepSort,
        hasParams,
      } = parseDeepLinkParams(params);

      if (hasParams) {
        // Re-navigating to an already mounted screen (e.g. deep link with a
        // new ?o=...) updates route.params without remounting, so we must
        // re-apply whenever the resolved filters/sort actually change.
        const deepLinkKey = JSON.stringify({ deepFilters, deepSort });
        if (lastDeepLinkKeyRef.current === deepLinkKey) return;
        lastDeepLinkKeyRef.current = deepLinkKey;

        overrideAppliedRef.current = true;
        setFilters({ ...deepFilters } as Filters);
        setIgnoreContextSync(true);
        await applyLinkSort(deepSort);
        setFiltersLoaded(true);
        return;
      }

      if (overrideAppliedRef.current) return;
      if (!filtersReady) return;

      setFilters({
        territory: territory ?? null,
        place: place ?? null,
        date: date ?? null,
        species: species ?? null,
      });

      await loadAndApplySort();
      setFiltersLoaded(true);
    };
    initFilters();
  }, [filtersReady, params]);

  // The initial sort is loaded by initFilters above; this is only for a
  // mounted screen: a sortKey that changes (a tab switch), or sorting that
  // becomes available (the checklist always opens as a tree, and its list used
  // to come up with no order at all, the saved one ignored).
  useEffect(() => {
    if (!sortReady || !allowSort || loadedSortKeyRef.current === sortKey)
      return;
    userChangedSortRef.current = false;
    loadAndApplySort();
    // sortReady: a tab switched before the first order was in is caught up with.
  }, [sortKey, allowSort, sortReady]);

  useFocusEffect(
    useCallback(() => {
      if (params?.filtersOverride) return;
      if (!filtersLoaded) return;

      setFilters((prev) => {
        if (!prev) return prev;

        let newFilters = { ...prev };
        let changed = false;

        if (!ignoreContextSync) {
          const prevDate = JSON.stringify(prev.date ?? null);
          const contextDate = JSON.stringify(date ?? null);
          if (prevDate !== contextDate) {
            newFilters.date = date ?? null;
            changed = true;
          }

          const prevTerritory = prev.territory ?? null;
          const contextTerritory = territory ?? null;
          if (prevTerritory !== contextTerritory) {
            newFilters.territory = contextTerritory;
            newFilters.place = null;
            newFilters.species = null;
            changed = true;
          } else {
            const prevPlace = prev.place ?? null;
            const contextPlace = place ?? null;
            if (prevPlace !== contextPlace) {
              newFilters.place = contextPlace;
              changed = true;
            }
            const prevSpecies = prev.species ?? null;
            const contextSpecies = species ?? null;
            if (prevSpecies !== contextSpecies) {
              newFilters.species = contextSpecies;
              changed = true;
            }
          }
        }

        if (
          species == null &&
          newFilters.species != null &&
          !ignoreContextSync
        ) {
          newFilters.species = null;
          changed = true;
        }

        return changed ? newFilters : prev;
      });
    }, [date, territory, place, species, filtersLoaded, ignoreContextSync]),
  );

  useEffect(() => {
    if (
      locationCoords &&
      isDistanceSort(defaultSortRef.current) &&
      !userChangedSortRef.current
    ) {
      setSort(defaultSortRef.current);
    }
  }, [locationCoords]);

  return {
    filters,
    filtersLoaded,
    hasActiveFilters,
    removeFilter,
    filterHints,
    sort,
    setSort: handleSetSort,
    sortOptions,
    // Not ready while a list that has just become sortable reads its order: it
    // would be fetched without one first.
    sortReady:
      sortReady && (!allowSort || sort !== null || sortOptions.length === 0),
    search,
    setSearch,
    debouncedSearch,
    isSearchActive,
    handleFiltersApplied,
    handleClearFilters,
    handleClearFiltersSearch,
    handleClearSearch,
  };
};

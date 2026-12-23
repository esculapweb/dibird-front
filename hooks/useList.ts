import { useCallback, useEffect, useMemo, useRef } from "react";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { useFocusEffect } from "@react-navigation/native";
import { useLanguage } from "../store/language-context";
import { stableStringify, roundCoords } from "../util/helpers";
import { subscribeToReconnect } from "../services/sync/networkStatus";
import { FetchFunction, Filters, PaginatedResponse, seenMode, Coords} from "../types";

interface useListProps<T> {
  screenName: string;
  fetchFunction: FetchFunction<T>;
  filters: Filters | null;
  sort: string | null;
  search?: string | null;
  tabsMode?: seenMode;
  extraFilters?: Filters | null;
  locationCoords?: Coords | null;
  // Anything else the screen varies its request by that isn't a filter, a
  // sort or a search — it lives inside the fetch function's closure, which
  // this hook can't see, so react-query would keep serving the pages fetched
  // under the previous value (see StatScreen's checklist layout switch).
  // Appended to the key, so the prefix-matched invalidations still hit.
  queryKeyExtra?: string | null;
  enabled: boolean;
  staleTime?: number;
  // Focus-driven subscription (util/whileFocused) for a list on a screen that
  // stays mounted under others. When given, it also replaces the focus
  // revalidation below — see the comment there.
  focusOptions?: { subscribed: boolean; gcTime: number };
}

export const useList = <T>({
  screenName,
  fetchFunction,
  filters,
  sort,
  search,
  tabsMode,
  extraFilters,
  locationCoords,
  queryKeyExtra,
  enabled,
  staleTime,
  focusOptions,
}: useListProps<T>) => {
  const { language } = useLanguage();

  const mergedFilters = useMemo(() => {
    const f = filters ?? {};
    const e = extraFilters ?? {};

    return { ...f, ...e };
  }, [filters, extraFilters]);

  const filtersKey = useMemo(
    () => stableStringify(mergedFilters ?? {}),
    [mergedFilters],
  );

  const locationKey = useMemo(() => {
    const rounded = roundCoords(locationCoords);
    if (!rounded) return null;
    return `${rounded[0]},${rounded[1]}`;
  }, [locationCoords]);

  const queryKey = useMemo(() => {
    return [
      screenName,
      filtersKey,
      sort ?? null,
      search ?? "",
      tabsMode ?? null,
      language,
      locationKey,
      queryKeyExtra ?? null,
    ];
  }, [
    screenName,
    filtersKey,
    sort,
    search,
    tabsMode,
    language,
    locationKey,
    queryKeyExtra,
  ]);

  const query = useInfiniteQuery<PaginatedResponse<T>>({
    queryKey,
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      fetchFunction(mergedFilters, sort, search ?? "", pageParam as number),
    getNextPageParam: (lastPage) => {
      const { pagination } = lastPage;
      return pagination.current < pagination.final
        ? pagination.current + 1
        : undefined;
    },
    // keepPreviousData rather than an equivalent inline arrow: react-query
    // reuses the previous placeholder only when the identity of this option
    // matches the previous render's, and an inline one misses that check every
    // render, re-deriving the placeholder and re-walking every loaded page
    // through structural sharing each time. Harmless here in the end (plain
    // objects do get deduped back to the same reference, so nothing notifies),
    // but useDropdownQuery's mapped Map did not — see the render-loop comment
    // there.
    placeholderData: keepPreviousData,
    staleTime: staleTime ?? 1000 * 60,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    enabled,
    ...focusOptions,
  });

  // Revalidate when the screen comes back into focus. React Navigation keeps a
  // screen mounted while you navigate on top of it, so a list opened once has
  // nothing left that would ever refresh it: refetchOnMount never fires again,
  // refetchOnWindowFocus is off (and dead in RN anyway — nothing wires
  // react-query's focusManager to AppState), and an invalidation only helps for
  // changes this device made. Everything else was frozen for the rest of the
  // session — most visibly in the rating, where another user's new avatar or
  // species count could not appear at all.
  //
  // Read through a ref rather than depending on `isStale`: as a dependency it
  // would re-run the effect on every staleness flip while the screen is already
  // focused, firing a second refetch on top of the one an invalidation had just
  // started. Staleness (staleTime, 1 minute by default) is what keeps hopping
  // between two screens from costing a request each time.
  const queryRef = useRef(query);
  queryRef.current = query;
  // The first focus is the screen mounting, and a fresh observer landing on
  // stale data is refetchOnMount's job — without this the two would fire the
  // same request twice on every list that opens onto a persisted cache.
  const focusedOnceRef = useRef(false);

  //
  // With focusOptions the observer re-subscribes on focus, and that already
  // refetches a stale query (same staleTime check as on mount). Refetching
  // here too would race it: refetch() cancels and re-fires, two requests.
  const hasFocusSubscription = focusOptions !== undefined;

  useFocusEffect(
    useCallback(() => {
      if (!enabled || hasFocusSubscription) return;
      if (!focusedOnceRef.current) {
        focusedOnceRef.current = true;
        return;
      }
      if (queryRef.current.isStale && !queryRef.current.isFetching) {
        queryRef.current.refetch();
      }
    }, [enabled, hasFocusSubscription]),
  );

  // While offline, page 1 can come back from the cache's "relaxed match"
  // fallback (fetchAbstract in util/fetches.ts) — the same page number, but
  // fetched under a different sort and merely resorted client-side, e.g. the
  // nearest-100-by-distance reordered alphabetically rather than the true
  // first-100-by-name. Concatenating that with later pages fetched for real
  // once back online produces a list that's sorted within each page but not
  // across the boundary. Refetch from the server as soon as connectivity
  // returns so every loaded page reflects the actual requested order.
  // query.refetch is intentionally left out of the deps — it's a stable
  // method on the underlying observer, so re-subscribing only when the query
  // identity changes (not on every render) is enough.
  useEffect(() => {
    if (!enabled) return undefined;
    return subscribeToReconnect(() => {
      query.refetch();
    });
  }, [enabled, queryKey]);

  return query;
};

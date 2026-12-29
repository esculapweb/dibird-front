import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { NEARBY_THRESHOLD_M, NearbyPlace, useNearbyPlaces } from "./useNearbyPlaces";
import { useIsOnline } from "../useIsOnline";
import { useLanguage } from "../../store/language-context";
import { fetchMyPlaces, fetchPlacesForMap } from "../../util/fetches";
import { distanceKm } from "../../util/helpers";
import { loadDismissedMerges, saveDismissedMerge } from "../../util/storageHelper";
import { StaleTime } from "../../constants/staleTime";
import { PlaceItem } from "../../types";

export interface MergeCandidate {
  place: PlaceItem;
  distanceM: number;
}

/** The other places within `NEARBY_THRESHOLD_M` of `origin`, nearest first. */
export const findMergeCandidates = (
  origin: PlaceItem,
  places: PlaceItem[] | undefined,
): MergeCandidate[] =>
  (places ?? [])
    // A place the server does not have yet cannot be merged there.
    .filter((place) => place.id > 0 && place.id !== origin.id)
    .map((place) => ({
      place,
      distanceM: Math.round(
        distanceKm(origin.location.coordinates, place.location.coordinates) * 1000,
      ),
    }))
    .filter(({ distanceM }) => distanceM <= NEARBY_THRESHOLD_M)
    .sort((a, b) => a.distanceM - b.distanceM);

/**
 * The place to keep unless the user says otherwise: the one with the most
 * observations, the first of them on a tie.
 */
export const defaultKeeper = (places: PlaceItem[]): PlaceItem =>
  places.reduce((best, place) =>
    place.observation_count > best.observation_count ? place : best,
  );

/** What the merge screen works with: this place and everything it can be merged with. */
export const useMergeCandidates = (place: PlaceItem) => {
  const { language } = useLanguage();

  const query = useQuery({
    // "Places" first, so every place mutation's invalidation reaches it.
    queryKey: ["Places", "merge", place.territory, language],
    // The full rows, unlike the dropdown's: the screen shows how many records
    // each place holds, and that is what decides which one to keep.
    queryFn: () => fetchPlacesForMap({ territory: place.territory }),
    staleTime: StaleTime.FIVE_MINUTES,
  });

  const places = query.data?.results;
  // The row from the list over the one handed in: PlaceDetailScreen's counts
  // may be narrowed by its date filter, these never are.
  const origin = useMemo(
    () => places?.find((item) => item.id === place.id) ?? place,
    [places, place],
  );
  const candidates = useMemo(
    () => findMergeCandidates(origin, places),
    [origin, places],
  );

  return { ...query, origin, candidates };
};

/**
 * The neighbour of a place that is probably the same spot saved twice, for the
 * card on PlaceDetailScreen. Null offline, where nothing can be merged, and for
 * a pair the user has already called different.
 */
export const useMergeSuggestion = (
  place: PlaceItem | undefined,
): { suggestion: NearbyPlace | null; dismiss: () => void } => {
  const online = useIsOnline();
  const placeId = place?.id ?? 0;
  const enabled = online && placeId > 0 && !place?._pendingSync;

  // Null until read: showing the card and then taking it away would be worse
  // than showing it a moment later.
  const [dismissed, setDismissed] = useState<number[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    setDismissed(null);
    if (placeId > 0) {
      loadDismissedMerges(placeId).then((ids) => {
        if (!cancelled) setDismissed(ids);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [placeId]);

  const { data } = useQuery({
    queryKey: ["PlacesDropdown", "merge", place?.territory],
    queryFn: () => fetchMyPlaces(place?.territory ?? null, null, "name"),
    enabled,
    staleTime: StaleTime.ONE_DAY,
    gcTime: StaleTime.ONE_DAY,
  });

  const places = useMemo(
    () =>
      data?.filter(
        (item) =>
          Number(item.value) > 0 && !dismissed?.includes(Number(item.value)),
      ),
    [data, dismissed],
  );

  const { nearest, isStrong } = useNearbyPlaces({
    coords: place?.location?.coordinates,
    places,
    excludeId: placeId,
  });

  const suggestion = enabled && dismissed && isStrong ? nearest : null;
  const suggestedId = suggestion ? Number(suggestion.place.value) : null;

  const dismiss = useCallback(() => {
    if (suggestedId == null) return;
    setDismissed((ids) => [...(ids ?? []), suggestedId]);
    saveDismissedMerge(placeId, suggestedId);
  }, [placeId, suggestedId]);

  return { suggestion, dismiss };
};

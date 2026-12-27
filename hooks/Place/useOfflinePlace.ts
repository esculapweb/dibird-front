import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import api from "../../services/api";
import { useApiError } from "../useApiError";
import { useMutationWithTranslation } from "../useMutationWithTranslation";
import { useLanguage } from "../../store/language-context";
import { isConnected } from "../../services/sync/networkStatus";
import { cachedQueryRead } from "../../services/cacheFallback";
import {
  dataOfDeleted,
  forgetDeletedEntity,
  isDeletedOnServer,
} from "../../services/deletedEntities";
import { runPlaceSync } from "../../services/sync/placeSync";
import { schedulePlaceReminder, cancelPlaceReminder } from "../../services/placeReminders";
import * as placeRepository from "../repositories/placeRepository";
import { fetchDiaries } from "../../util/fetches";
import { INVALIDATION_MAP } from "../../util/invalidationMap";
import { AppError, Filters, PlaceFormData, PlaceItem } from "../../types";
import { track } from "../../services/analytics";

const PLACE_URL = "/myapi/place2/";

// Place-specific replacements for hooks/useItem.ts's generic useItem /
// useCreateItem / useUpdateItem / useDeleteItem — mirrors
// hooks/Diary/useOfflineDiary.ts. Community keeps using the generic
// (online-only) hooks unchanged.

const invalidatePlaceCaches = (queryClient: ReturnType<typeof useQueryClient>) => {
  INVALIDATION_MAP.Place.update.forEach((key) =>
    queryClient.invalidateQueries({ queryKey: key, exact: false, refetchType: "all" }),
  );
};

export const usePlaceItem = (
  id: number | null | undefined,
  params?: Record<string, unknown>,
  // Item already known from wherever navigation originated (a list card, a
  // just-completed create mutation, ...). Seeds the query cache so the
  // screen renders immediately instead of spinning, and — the part that
  // actually matters offline — gives the query cache "existing" data to fall
  // back to if the detail fetch below fails. Without this, the very first
  // fetch of a given place id has nothing to fall back to and the offline
  // error surfaces even though the item is right there on the list screen
  // the user tapped it from. Mirrors useObservationItem/useDiaryItem.
  initialItem?: PlaceItem | null,
) => {
  const { showErrorToast } = useApiError();
  const queryClient = useQueryClient();
  const { language } = useLanguage();

  const query = useQuery({
    // `language` is part of the key because a place's territory_data.name comes
    // back localized by the request's Accept-Language — without it, switching
    // language reads back the stale previous-language copy (staleTime is a
    // day). Mirrors useObservationItem / useItem / useDiaryItem.
    queryKey: ["Place", id, language, params ?? null],
    queryFn: ({ queryKey }) => {
      // See services/deletedEntities.ts — same as useObservationItem.
      if (isDeletedOnServer("Place", id)) {
        return Promise.resolve(dataOfDeleted<PlaceItem>(queryClient, queryKey));
      }
      if (id! < 0) {
        const local = placeRepository.getPlace(id!);
        if (!local) throw new Error("Place not found locally");
        return Promise.resolve(placeRepository.withPendingObservationCount(local));
      }

      return cachedQueryRead(
        queryClient,
        queryKey,
        "useOfflinePlace",
        () => {
          // Offline (or any request failure) fallback: the local snapshot may
          // not reflect the currently active date filter (counts are
          // date-scoped server-side) — showing the last-known unfiltered
          // counts is still strictly better than an error screen.
          const local = placeRepository.getPlace(id!);
          return local ? placeRepository.withPendingObservationCount(local) : null;
        },
        async () => {
          const res = await api.get(`${PLACE_URL}${id}/`, { params });
          placeRepository.upsertFromServer(res.data);
          // Even on a successful live fetch, an observation just created
          // against this place may not have synced yet (its own sync is a
          // separate queue) — fold it in so the count doesn't lag behind what
          // the user just did. See placeRepository.withPendingObservationCount.
          return placeRepository.withPendingObservationCount(res.data);
        },
      );
    },
    enabled: !!id,
    staleTime: 1000 * 60 * 60 * 24,
    gcTime: 1000 * 60 * 60 * 24,
    refetchOnWindowFocus: false,
    ...(initialItem && initialItem.id === id
      ? { initialData: initialItem, initialDataUpdatedAt: 0 }
      : {}),
  });

  useEffect(() => {
    if (query.isError && !query.data) {
      showErrorToast(query.error, "usePlaceItem");
    }
  }, [query.isError, query.error, query.data]);

  return query;
};

// place.diary_count (both the server field and
// placeRepository.withPendingObservationCount's offline adjustment) mirrors
// the backend's own definition for the place endpoint: a count of
// diary-linked *observations*, not a distinct count of diaries — a single
// diary with two observations at this place legitimately makes that number
// 2. The Diaries list itself is the one place that's inherently distinct
// (one row per Diary), so its own paginated `count` for this place is the
// accurate number to show on the "diaries" stat card.
export const usePlaceDiaryCount = (
  placeId: number | null | undefined,
  filters: Filters | null,
) => {
  return useQuery({
    queryKey: ["Diaries", "count", placeId, filters],
    queryFn: async () => {
      const res = await fetchDiaries(filters!, null, undefined, 1);
      return res.pagination.count;
    },
    enabled: !!placeId && placeId > 0 && !!filters,
    staleTime: 1000 * 60 * 60 * 24,
    gcTime: 1000 * 60 * 60 * 24,
    refetchOnWindowFocus: false,
  });
};

export const useCreatePlace = () => {
  const queryClient = useQueryClient();

  return useMutationWithTranslation<PlaceItem, AppError, PlaceFormData>({
    mutationFn: async (payload) => {
      const clientRequestId = placeRepository.makeClientRequestId();

      if (isConnected()) {
        try {
          const res = await api.post(PLACE_URL, {
            ...payload,
            client_request_id: clientRequestId,
          });
          placeRepository.upsertFromServer(res.data);
          return res.data;
        } catch (e) {
          const err = e as AppError;
          if (!err.isNetworkError && !err.isTimeout) throw err;
        }
      }

      const item = placeRepository.createLocal(payload, clientRequestId);
      runPlaceSync();
      return item;
    },
    // A reminder picked in the create form, scheduled on either path — same
    // as useUpdatePlace below.
    onSuccess: (item) => {
      track("place_created");
      return schedulePlaceReminder(item);
    },
    onSettled: () => invalidatePlaceCaches(queryClient),
  });
};

export const useUpdatePlace = (id: number | null | undefined) => {
  const queryClient = useQueryClient();

  return useMutationWithTranslation<PlaceItem, AppError, Partial<PlaceFormData>>({
    mutationFn: async (payload) => {
      if (id == null) throw new Error("Missing place id");
      // A temp id whose create has synced meanwhile — target the real place.
      // See placeRepository.toServerId.
      const targetId = placeRepository.toServerId(id);

      if (targetId > 0 && isConnected()) {
        try {
          const res = await api.patch(`${PLACE_URL}${targetId}/`, payload);
          placeRepository.upsertFromServer(res.data);
          return res.data;
        } catch (e) {
          const err = e as AppError;
          if (!err.isNetworkError && !err.isTimeout) throw err;
        }
      }

      // Unlike Diary/Observation, PlaceDetailScreen's query key includes a
      // date-scoped `params` tuple, so a plain ["Place", id] cache lookup
      // wouldn't reliably match — read the authoritative local snapshot
      // instead (placeRepository.updateLocal already falls back to it when
      // no currentItem is passed, this just skips the redundant RQ lookup).
      const currentItem = placeRepository.getPlace(targetId);
      const item = placeRepository.updateLocal(targetId, payload, currentItem);
      if (targetId > 0) runPlaceSync();
      return item;
    },
    // Both paths above, online and queued, end here — so a reminder set
    // offline is scheduled right away, and a rename reaches the reminder text.
    onSuccess: (item) => schedulePlaceReminder(item),
    onSettled: () => invalidatePlaceCaches(queryClient),
  });
};

export const useDeletePlace = () => {
  const queryClient = useQueryClient();

  return useMutationWithTranslation<void, AppError, number>({
    mutationFn: async (rawId: number) => {
      // Same temp-id redirect as useUpdatePlace.
      const id = placeRepository.toServerId(rawId);

      if (id > 0 && isConnected()) {
        try {
          await api.delete(`${PLACE_URL}${id}/`);
          placeRepository.removeLocal(id);
          // Before onSettled's invalidation, which would otherwise refetch it.
          forgetDeletedEntity(queryClient, "Place", id);
          return;
        } catch (e) {
          const err = e as AppError;
          if (!err.isNetworkError && !err.isTimeout) throw err;
        }
      }

      placeRepository.deleteLocal(id);
      if (id > 0) runPlaceSync();
    },
    // The reminder moved to the real id when the create synced (placeSync).
    onSuccess: (_data, id) => cancelPlaceReminder(placeRepository.toServerId(id)),
    onSettled: () => invalidatePlaceCaches(queryClient),
  });
};

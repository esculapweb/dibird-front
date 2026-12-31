import { useEffect, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import api from "../../services/api";
import { useApiError } from "../useApiError";
import { useMutationWithTranslation } from "../useMutationWithTranslation";
import { useProfile } from "../../store/profile-context";
import { useLanguage } from "../../store/language-context";
import { isConnected } from "../../services/sync/networkStatus";
import { cachedQueryRead } from "../../services/cacheFallback";
import {
  dataOfDeleted,
  forgetDeletedEntity,
  isDeletedOnServer,
} from "../../services/deletedEntities";
import { track } from "../../services/analytics";
import { onObservationsCreated } from "../../services/reviewPrompt";
import { markFirstObservationTracked } from "../../util/storageHelper";
import { clientTime } from "../../util/timeHelpers";
import { runObservationSync } from "../../services/sync/observationSync";
import * as observationRepository from "../repositories/observationRepository";
import * as diaryRepository from "../repositories/diaryRepository";
import * as placeRepository from "../repositories/placeRepository";
import { INVALIDATION_MAP } from "../../util/invalidationMap";
import {
  AppError,
  ObservationFormData,
  ObservationItem,
  PlaceDropdownItem,
  SpeciesDropdownItem,
} from "../../types";

const OBSERVATION_URL = "/myapi/observation2/";

// Observation-specific replacements for hooks/useItem.ts's generic useItem /
// useCreateItem / useUpdateItem / useDeleteItem — used only by
// ObservationDetailScreen and ObservationEditorScreen. Diary has its own
// equivalent (hooks/Diary/useOfflineDiary.ts); Place/Community still use the
// generic (online-only) hooks unchanged.

// Exported for ObservationDetailScreen's failed-edit banner: discarding or
// retrying a stuck mutation changes the list exactly as much as an ordinary
// create/update/delete does, and it used to invalidate nothing at all.
export const invalidateObservationCaches = (
  queryClient: ReturnType<typeof useQueryClient>,
) => {
  // ["Observation"] (no id) is included here with exact:false, which prefix-matches
  // ["Observation", anyId] too, so a single shared list covers add/update/delete.
  //
  // refetchType: "active" (the default) — only what is on screen refetches now;
  // everything else is marked stale and refetches when it is next shown. This
  // used to be "all", so an unmounted list never opened on pre-save data, but
  // "all" refetches every variant of every key cached within gcTime (old
  // filters, other tabs, the tree and flat checklist layouts): 11 GETs per save,
  // and adding species from the checklist every few seconds hit the API's
  // 120/min throttle (18.12.2026, docs/API_REQUEST_STORM_PLAN.md §2). The cost
  // is a frame of pre-save data on a screen opened later. MainScreen's widgets
  // also drop their subscription while out of focus (util/whileFocused), or
  // they'd count as active under the checklist and refetch after every save.
  //
  // The background sync keeps "all" (services/sync/syncBatch.ts): it runs once
  // per reconnect and is already batched.
  INVALIDATION_MAP.Observation.update.forEach((key) =>
    queryClient.invalidateQueries({ queryKey: key, exact: false }),
  );
};

// An observation created/edited inside a diary that itself hasn't synced yet
// (temp negative id) must never send that temp id to the server — it means
// nothing outside this device. Resolves it through diaryRepository (same
// alias-row mechanism observations use for their own temp ids): already a
// real id or null → unchanged; parent diary discarded before it ever synced →
// cleared to null; parent diary just not synced *yet* → left as the same
// negative id (still meaningless to the server) but flagged via
// `diaryStillPending` so the caller skips the online attempt entirely instead
// of POSTing/PATCHing a payload with a temp id in it.
const resolveObservationDiary = (payload: ObservationFormData) => {
  if (payload.diary == null)
    return {
      payload,
      diaryStillPending: false,
      diaryTerritory: null,
      diaryPlace: null,
      diaryPlaceData: null,
      diaryDateTime: null,
      diaryPrivate: null,
    };
  const resolved = diaryRepository.resolveDiaryId(payload.diary);
  const diaryStillPending = resolved != null && resolved < 0;
  // A diary-scoped form never carries its own territory, place, date_time or
  // private (see ObservationEditorScreen's buildObservationPayload) — the
  // offline synthesis in observationRepository needs them explicitly (as
  // SynthesizeExtras.diaryTerritory/diaryPlace/diaryPlaceData/diaryDateTime/
  // diaryPrivate) or they default to blank/now/false, which then wins over
  // any better fallback everywhere this observation is later read back.
  // `resolved` (not the original temp id) works here whether the diary has
  // synced yet or not: getDiary resolves both the temp id and, once
  // replaceLocalWithServer has run, the real id.
  const diary = resolved != null ? diaryRepository.getDiary(resolved) : null;
  const diaryTerritory = diary?.territory ?? null;
  const diaryPlace = diary?.place ?? null;
  const diaryPlaceData = diary?.place_data ?? null;
  const diaryDateTime = diary?.date_time ?? null;
  const diaryPrivate = diary?.private ?? null;
  return {
    payload: { ...payload, diary: resolved === undefined ? null : resolved },
    diaryStillPending,
    diaryTerritory,
    diaryPlace,
    diaryPlaceData,
    diaryDateTime,
    diaryPrivate,
  };
};

export const useObservationItem = (
  id: number | null | undefined,
  // Item already known from wherever navigation originated (a list card, a
  // just-completed create/update mutation, ...). Seeds the query cache so the
  // screen renders immediately instead of spinning, and — the part that
  // actually matters offline — gives the query cache "existing" data to fall
  // back to if the detail fetch below fails, the same way an already-cached
  // query would. Without this, the very first fetch of a given observation id
  // has nothing to fall back to and the offline error surfaces even though
  // the item is right there on the list screen the user tapped it from.
  initialItem?: ObservationItem | null,
) => {
  const { showErrorToast } = useApiError();
  const queryClient = useQueryClient();
  const { profile } = useProfile();
  const { language } = useLanguage();

  // The list endpoint's `is_owner` has been observed to disagree with the
  // detail endpoint's for the same observation. Online this is invisible —
  // the real detail fetch below lands almost immediately and overwrites it —
  // but offline we can be stuck showing this seed indefinitely, so don't
  // trust the list's is_owner verbatim: recompute it from owner id vs the
  // (offline-cached) current profile, which both endpoints should agree on.
  const seededInitialItem = useMemo(() => {
    if (!initialItem || initialItem.id !== id) return undefined;
    if (!profile?.user || !initialItem.owner) return initialItem;
    return { ...initialItem, is_owner: initialItem.owner.id === profile.user };
  }, [initialItem, id, profile?.user]);

  const query = useQuery({
    // `language` is part of the key because species_data (name_lang, segment)
    // and territory_data.name come back localized by the request's
    // Accept-Language — without it, switching language reads back the stale
    // previous-language copy (staleTime is a day), leaving the detail screen
    // showing the old name and, worse, an old-language `segment` that the
    // "about species" tap can't resolve. See ObservationDetailScreen /
    // CommunityDetailScreen (which have the same fix in useItem).
    queryKey: ["Observation", id, language],
    // Deliberately untyped (matches the generic useItem this replaces): the
    // real API response and ObservationItem drift in a few display-only fields
    // (e.g. diary_data) that aren't worth reconciling as part of this change.
    queryFn: ({ queryKey }) => {
      // Deleted on the server: any invalidation sweep would only fetch a 404.
      // See services/deletedEntities.ts.
      if (isDeletedOnServer("Observation", id)) {
        return Promise.resolve(dataOfDeleted(queryClient, queryKey));
      }
      // Temp ids from an unsynced offline create never exist server-side.
      if (id! < 0) {
        const local = observationRepository.getObservation(id!);
        if (!local) throw new Error("Observation not found locally");
        return Promise.resolve(local);
      }

      return cachedQueryRead(
        queryClient,
        queryKey,
        "useOfflineObservation",
        () => observationRepository.getObservation(id!) ?? null,
        async () => {
          const res = await api.get(`${OBSERVATION_URL}${id}/`);
          observationRepository.upsertFromServer(res.data);
          return res.data;
        },
      );
    },
    enabled: !!id,
    staleTime: 1000 * 60 * 60 * 24,
    gcTime: 1000 * 60 * 60 * 24,
    refetchOnWindowFocus: false,
    ...(seededInitialItem
      ? { initialData: seededInitialItem, initialDataUpdatedAt: 0 }
      : {}),
  });

  useEffect(() => {
    // TanStack sets isError on *any* failed fetch, background ones included,
    // and does not clear `data` when that happens — so isError alone doesn't
    // mean "nothing to show". Only toast when there's truly no data (from
    // cache or the initialData seeded above); the screen's own ErrorOverlay
    // gate uses the same `isError && !data` condition.
    if (query.isError && !query.data) {
      showErrorToast(query.error, "useObservationItem");
    }
  }, [query.isError, query.error, query.data]);

  return query;
};

interface MutateVars {
  payload: ObservationFormData;
  speciesData?: SpeciesDropdownItem | null;
  placeData?: PlaceDropdownItem | null;
}

export const useCreateObservation = () => {
  const queryClient = useQueryClient();
  const { profile } = useProfile();

  return useMutationWithTranslation<ObservationItem, AppError, MutateVars>({
    mutationFn: async ({ payload, speciesData, placeData }) => {
      // Identifies this logical create attempt across every retry of it (the
      // live attempt below and any later queued retry both send the same
      // value as client_request_id) so a backend that recognizes a repeat can
      // return the already-created row instead of making another one — see
      // requeuePendingMutation's call site in observationSync.ts for the retry
      // side. Without matching backend support this field is currently inert.
      const clientRequestId = observationRepository.makeClientRequestId();
      const {
        payload: resolvedPayload,
        diaryStillPending,
        diaryTerritory,
        diaryPlace,
        diaryPlaceData,
        diaryDateTime,
        diaryPrivate,
      } = resolveObservationDiary(placeRepository.withCurrentPlace(payload));

      if (isConnected() && !diaryStillPending) {
        try {
          const res = await api.post(OBSERVATION_URL, {
            ...resolvedPayload,
            client_request_id: clientRequestId,
            client_time: clientTime(),
          });
          observationRepository.upsertFromServer(res.data);
          return res.data;
        } catch (e) {
          const err = e as AppError;
          // On React Native, normalizeApiError (services/errors.ts) classifies
          // almost every no-response failure as isTimeout rather than
          // isNetworkError — RN's networking layer reports connection-refused
          // the same generic "Network Error" way it reports a real timeout, and
          // a timeout value is always configured, so the isNetworkError branch
          // there is effectively unreachable in practice. Requiring it here
          // meant a genuinely-down backend (e.g. a paused local dev container,
          // which freezes the process and can't have committed anything) also
          // got treated as ambiguous and rethrown instead of queued — which
          // then crashed downstream (see ObservationEditorScreen's
          // extractApiError, fixed separately for a response-less error).
          if (!err.isNetworkError && !err.isTimeout) throw err;
        }
      }

      const item = observationRepository.createLocal(
        resolvedPayload,
        { speciesData, placeData, diaryTerritory, diaryPlace, diaryPlaceData, diaryDateTime, diaryPrivate },
        profile,
        clientRequestId,
      );
      runObservationSync(); // in case connectivity just flickered back
      return item;
    },
    // Creation is counted rather than a successful upload: an offline record is
    // the same observation to the user, it is simply still in the sync queue.
    onSuccess: async () => {
      track("observation_created");
      // Not awaited: react-query holds the caller's own onSuccess (the
      // editor's goBack) until this one resolves.
      void onObservationsCreated(1, profile?.user);
      if (await markFirstObservationTracked()) {
        track("first_observation_created");
      }
    },
    onSettled: () => invalidateObservationCaches(queryClient),
  });
};

interface CreateManyVars {
  // All items belong to the same diary and differ only in species — see the
  // multi-species picker in ObservationEditorScreen.
  items: { payload: ObservationFormData; speciesData?: SpeciesDropdownItem | null }[];
}

export const useCreateObservations = () => {
  const queryClient = useQueryClient();
  const { profile } = useProfile();

  return useMutationWithTranslation<ObservationItem[], AppError, CreateManyVars>({
    mutationFn: async ({ items }) => {
      if (items.length === 0) return [];
      // One diary for the whole batch, so it is resolved once.
      const {
        payload: resolved,
        diaryTerritory,
        diaryPlace,
        diaryPlaceData,
        diaryDateTime,
        diaryPrivate,
      } = resolveObservationDiary(items[0].payload);

      // Unlike useCreateObservation, there is no live POST here even when
      // online: a checklist of a hundred species would keep the editor waiting
      // on a hundred sequential requests. Writing everything to the outbox
      // returns at once, the diary list shows the rows through its overlay, and
      // each row's own client_request_id keeps the queued retries idempotent.
      const created = observationRepository.createLocalMany(
        items.map(({ payload, speciesData }) => ({
          payload: { ...payload, diary: resolved.diary },
          extras: { speciesData, diaryTerritory, diaryPlace, diaryPlaceData, diaryDateTime, diaryPrivate },
          clientRequestId: observationRepository.makeClientRequestId(),
        })),
        profile,
      );
      runObservationSync();
      return created;
    },
    // Counted per observation so the metric stays comparable with one-by-one adds.
    onSuccess: async (created) => {
      created.forEach(() => track("observation_created"));
      if (created.length > 0) void onObservationsCreated(created.length, profile?.user);
      if (created.length > 0 && (await markFirstObservationTracked())) {
        track("first_observation_created");
      }
    },
    onSettled: () => invalidateObservationCaches(queryClient),
  });
};

// One update, online first: PATCH when it can reach the server, otherwise
// the local copy is changed and the update queued. Shared by the editor's
// single update and the voice checklist's batch of quantity additions.
const updateObservation = async (
  queryClient: ReturnType<typeof useQueryClient>,
  profile: ReturnType<typeof useProfile>["profile"],
  language: string,
  id: number,
  { payload, speciesData, placeData }: MutateVars,
): Promise<ObservationItem> => {
  // A temp id whose create has synced meanwhile — target the real
  // observation. See observationRepository.toServerId.
  const targetId = observationRepository.toServerId(id);
  const {
    payload: resolvedPayload,
    diaryStillPending,
    diaryTerritory,
    diaryPlace,
    diaryPlaceData,
    diaryDateTime,
    diaryPrivate,
  } = resolveObservationDiary(placeRepository.withCurrentPlace(payload));

  if (targetId > 0 && isConnected() && !diaryStillPending) {
    try {
      const res = await api.patch(`${OBSERVATION_URL}${targetId}/`, resolvedPayload);
      observationRepository.upsertFromServer(res.data);
      return res.data;
    } catch (e) {
      const err = e as AppError;
      if (!err.isNetworkError && !err.isTimeout) throw err;
    }
  }

  const currentItem =
    queryClient.getQueryData<ObservationItem>(["Observation", targetId, language]) ??
    null;
  const item = observationRepository.updateLocal(
    targetId,
    resolvedPayload,
    currentItem,
    { speciesData, placeData, diaryTerritory, diaryPlace, diaryPlaceData, diaryDateTime, diaryPrivate },
    profile,
  );
  if (targetId > 0) runObservationSync();
  return item;
};

export const useUpdateObservation = (id: number | null | undefined) => {
  const queryClient = useQueryClient();
  const { profile } = useProfile();
  const { language } = useLanguage();

  return useMutationWithTranslation<ObservationItem, AppError, MutateVars>({
    mutationFn: async (vars) => {
      if (id == null) throw new Error("Missing observation id");
      return updateObservation(queryClient, profile, language, id, vars);
    },
    onSettled: () => invalidateObservationCaches(queryClient),
  });
};

interface UpdateManyVars {
  items: ({ id: number } & MutateVars)[];
}

// Several updates in a row — the voice checklist adding spoken counts to
// observations already in the diary. One at a time, like the editor's single
// update: offline each is a local write, online each a PATCH. A failure stops
// the batch and is shown (useMutationWithTranslation); the updates before it
// stay, and the caller tells the user what did not go through.
export const useUpdateObservations = () => {
  const queryClient = useQueryClient();
  const { profile } = useProfile();
  const { language } = useLanguage();

  return useMutationWithTranslation<ObservationItem[], AppError, UpdateManyVars>({
    mutationFn: async ({ items }) => {
      const updated: ObservationItem[] = [];
      for (const { id, ...vars } of items) {
        updated.push(await updateObservation(queryClient, profile, language, id, vars));
      }
      return updated;
    },
    onSettled: () => invalidateObservationCaches(queryClient),
  });
};

export const useDeleteObservation = () => {
  const queryClient = useQueryClient();

  return useMutationWithTranslation<void, AppError, number>({
    mutationFn: async (rawId: number) => {
      // Same temp-id redirect as useUpdateObservation.
      const id = observationRepository.toServerId(rawId);

      if (id > 0 && isConnected()) {
        try {
          await api.delete(`${OBSERVATION_URL}${id}/`);
          observationRepository.removeLocal(id);
          // Before onSettled's invalidation, which would otherwise refetch it.
          forgetDeletedEntity(queryClient, "Observation", id);
          return;
        } catch (e) {
          const err = e as AppError;
          if (!err.isNetworkError && !err.isTimeout) throw err;
        }
      }

      observationRepository.deleteLocal(id);
      if (id > 0) runObservationSync();
    },
    onSettled: () => invalidateObservationCaches(queryClient),
  });
};

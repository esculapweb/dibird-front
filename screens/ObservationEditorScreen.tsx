import {
  useState,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  Dispatch,
  SetStateAction,
} from "react";
import { Keyboard } from "react-native";
import { useTranslation } from "react-i18next";
import Toast from "react-native-toast-message";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRoute, useNavigation } from "@react-navigation/native";

import { useTheme } from "../store/theme-context";
import LoadingOverlay from "../components/ui/LoadingOverlay";
import ErrorOverlay from "../components/Error/ErrorOverlay";
import ObservationForm from "../components/Observation/ObservationForm";
import {
  useCreateObservation,
  useCreateObservations,
  useObservationItem,
  useUpdateObservation,
} from "../hooks/Observation/useOfflineObservation";
import { useProfile } from "../store/profile-context";
import { setSession } from "../util/sessionStore";
import { setTypedNavigationCallback } from "../util/navigationCallbacks";
import { useEditorForm } from "../hooks/useEditorForm";
import { useCatalogPhotosConsent } from "../hooks/Profile/useCatalogPhotosConsent";
import { useDefaultTerritory } from "../hooks/useDefaultTerritory";
import * as observationRepository from "../hooks/repositories/observationRepository";
import * as observationPhotoRepository from "../hooks/repositories/observationPhotoRepository";
import { runObservationPhotoSync } from "../services/sync/observationPhotoSync";
import { persistPickedPhoto, deleteLocalPhotos } from "../util/photoFiles";
import { fetchDiarySpeciesIds } from "../util/fetches";
import IconsHeader from "../components/ui/IconsHeader";
import Layout from "../components/ui/Layout";
import { useApiError } from "../hooks/useApiError";
import {
  AppError,
  AppStackNavigationProp,
  AppStackRouteProp,
  ErrorExtractor,
  ObservationFormData,
  ObservationItem,
  ObservationPhoto,
  PickedPhoto,
  PlaceData,
  SpeciesDropdownItem,
  Coords,
} from "../types";

const FORM_FIELDS = [
  "species",
  "territory",
  "place",
  "date_time",
  "time",
  "private",
  "quantity",
  "notes",
];

// Ids for photos picked but not saved yet. Negative, like every other temp id
// in the app, and display-only: the repository assigns the real ones when the
// form is submitted.
let stagedIdCounter = 0;
const nextStagedId = () => -(Date.now() * 1000 + (stagedIdCounter++ % 1000));

// The form itself. `observation` comes from the route when the caller has the
// full item, or from ObservationEditorScreen below once it has loaded one by id.
const ObservationEditor = ({
  observation,
}: {
  observation: ObservationItem | undefined;
}) => {
  const { t } = useTranslation();
  const { Colors } = useTheme();
  const { profile } = useProfile();
  const route = useRoute<AppStackRouteProp<"ObservationEditor">>();
  // Opens the species list on arrival when the caller asks for it (a
  // just-created diary) — the field the user has to fill in first.
  const [openSpeciesSignal] = useState(() =>
    route.params?.openSpecies ? 1 : 0,
  );
  // Two or more species picked at once in a diary (see ObservationForm);
  // empty in the ordinary single-species flow.
  const [multiSpecies, setMultiSpecies] = useState<SpeciesDropdownItem[]>([]);
  const isMultiSpecies = multiSpecies.length > 1;
  const queryClient = useQueryClient();
  const navigation = useNavigation<AppStackNavigationProp>();
  const { showErrorToast } = useApiError();
  const { askAfterPhotos } = useCatalogPhotosConsent();

  const {
    defaultTerritory,
    defaultPlace,
    defaultSpecies,
    diaryId,
    diaryDate: diaryDateParam,
    territoryValue: diaryTerritoryValue,
    diaryLocationPrivate,
    returnMode,
  } = route.params || {};
  const isEditMode = !!observation;
  const fallbackTerritory = useDefaultTerritory();

  // Photos are staged, not applied on the spot: leaving the form without
  // saving must not upload anything, exactly like every other field here.
  // `photos` is what the strip renders — the already-known ones minus what the
  // user removed, plus what they just picked.
  const [photos, setPhotos] = useState<ObservationPhoto[]>(
    observation?.photos ?? [],
  );
  const [removedPhotos, setRemovedPhotos] = useState<ObservationPhoto[]>([]);
  // Files written by ImageManipulator into the cache directory. They are
  // copied somewhere durable only on save (see util/photoFiles.ts) — the other
  // way round, an abandoned edit would leave files nothing ever deletes.
  const stagedUrisRef = useRef<Map<number, PickedPhoto>>(new Map());

  const handlePickPhotos = useCallback((pickedPhotos: PickedPhoto[]) => {
    const now = new Date().toISOString();
    const picked = pickedPhotos.map((pickedPhoto) => {
      const id = nextStagedId();
      stagedUrisRef.current.set(id, pickedPhoto);
      return {
        id,
        image: null,
        thumbnail: null,
        sort_order: 0,
        created_at: now,
        local_uri: pickedPhoto.uri,
        taken_at: pickedPhoto.takenAt,
        taken_day: pickedPhoto.takenDay,
        _pendingSync: "pending" as const,
      };
    });
    setPhotos((prev) => [...prev, ...picked]);
  }, []);

  const handleRemovePhoto = useCallback((photo: ObservationPhoto) => {
    setPhotos((prev) => prev.filter((p) => p.id !== photo.id));

    if (stagedUrisRef.current.has(photo.id)) {
      // Never left this screen — drop the cache file right away.
      const uri = stagedUrisRef.current.get(photo.id)?.uri;
      stagedUrisRef.current.delete(photo.id);
      deleteLocalPhotos([uri]);
      return;
    }

    setRemovedPhotos((prev) => [...prev, photo]);
  }, []);

  // Anything still staged when the screen goes away was never saved.
  useEffect(
    () => () => {
      // Empty after a successful save — commitPhotos clears the map.
      deleteLocalPhotos([...stagedUrisRef.current.values()].map((p) => p.uri));
    },
    [],
  );

  // Applies the staged photo changes to an observation that now definitely
  // exists locally (it may still carry a temp id — the photo queue resolves
  // that the same way observationSync resolves a parent diary).
  const commitPhotos = useCallback(
    async (observationId: number) => {
      const staged = [...stagedUrisRef.current.values()];
      stagedUrisRef.current.clear();

      removedPhotos.forEach((photo) =>
        deleteLocalPhotos([
          observationPhotoRepository.queueDelete(observationId, photo),
        ]),
      );
      setRemovedPhotos([]);

      if (staged.length > 0) {
        const persisted = await Promise.all(
          staged.map((p) => persistPickedPhoto(p.uri)),
        );
        observationPhotoRepository.queueUploads(
          observationId,
          persisted.map((uri, index) => ({ uri, takenAt: staged[index].takenAt })),
        );
      }

      if (staged.length > 0 || removedPhotos.length > 0) {
        runObservationPhotoSync();
      }
    },
    [removedPhotos],
  );

  const {
    itemWithParsedDate: observationWithParsedDate,
    formData,
    setFormData,
    errors,
    setErrors,
    territoryValue,
    setTerritoryValue,
    speciesValue,
    setSpeciesValue,
    placeValue,
    setPlaceValue,
    speciesData,
    setSpeciesData,
    placeData,
    setPlaceData,
    validateForm,
  } = useEditorForm({
    item: observation ?? null,
    // Callers that know the country pass it; the rest get the app's own guess
    // rather than an empty required field (which also keeps the place
    // dropdown, gated on a territory, disabled). `defaultTerritory: null` is
    // not "nothing to say" but "I looked and there is no country worth
    // offering" — Species detail sends it when the guess falls outside the
    // species' range — so only an absent param opts into the fallback.
    defaultTerritory:
      defaultTerritory !== undefined
        ? defaultTerritory
        : (diaryTerritoryValue ?? fallbackTerritory),
    defaultPlace,
    defaultSpecies,
    profile,
    hasSpecies: true,
    requiredFields: ["territory", "species", "date_time"],
    diaryId,
    defaultLocationPrivate: diaryLocationPrivate ?? true,
  });

  // The date of an observation inside a diary belongs to the diary, so the form
  // shows it read-only. An edit already carries it on the item; a create is
  // told by DiaryDetail.
  const diaryDate = observationWithParsedDate?.date_time ?? diaryDateParam;

  const { data: diarySpeciesIds } = useQuery({
    queryKey: ["DiarySpecies", diaryId],
    queryFn: () => fetchDiarySpeciesIds(diaryId!),
    enabled: !!diaryId,
    staleTime: 0,
  });

  const existingSpecies: Set<string | number> = new Set(
    (diarySpeciesIds ?? []).filter(
      (id: number) => id !== observationWithParsedDate?.species,
    ),
  );
  // Extends the server-driven set above with species from local, not-yet-synced
  // observations for this diary (offline creates/edits) — otherwise a species
  // added while offline stays pickable again until it syncs.
  if (diaryId != null) {
    for (const id of observationRepository.getPendingSpeciesForDiary(
      diaryId,
      observationWithParsedDate?.id,
    )) {
      existingSpecies.add(id);
    }
  }

  const buildObservationPayload = (
    data: ObservationFormData,
  ): ObservationFormData => {
    const isDiary = !!data.diary;

    if (isDiary) {
      return {
        species: data.species,
        diary: data.diary,
        time: data.time ?? null,
        quantity: data.quantity ?? null,
        notes: data.notes ?? "",
        location_private: data.location_private ?? true,
      };
    }

    return {
      species: data.species,
      territory: data.territory,
      place: data.place ?? null,
      date_time: data.date_time,
      time: data.time ?? null,
      private: data.private ?? false,
      quantity: data.quantity ?? null,
      notes: data.notes ?? "",
      location_private: data.location_private ?? true,
    };
  };

  const createObservationMutation = useCreateObservation();
  const createObservationsMutation = useCreateObservations();
  const updateObservationMutation = useUpdateObservation(
    observationWithParsedDate?.id,
  );

  const extractApiError = useCallback<ErrorExtractor>(
    (err) => ({
      title: isEditMode ? t("update_failed") : t("create_failed"),
      message:
        // err.response is undefined for any response-less failure (offline,
        // timeout, unreachable backend) — Object.values(undefined) throws, so
        // this only ever ran the happy path where the server actually replied.
        (err?.response?.data
          ? Object.values(err.response.data).flat().join("\n")
          : "") ||
        (isEditMode
          ? t("could_not_update_observation")
          : t("could_not_create_observation")),
    }),
    [t],
  );

  const handleMutateError = (e: AppError) => {
    const data = e?.response?.data;
    if (!data) {
      showErrorToast(
        e,
        "ObservationEditorScreen:handleMutateError",
        extractApiError,
      );
      return;
    }
    const errorField = FORM_FIELDS.find((field) => data?.[field]);
    if (errorField) {
      setErrors((prev) => ({ ...prev, [errorField]: data[errorField] }));
    } else {
      showErrorToast(
        e,
        "ObservationEditorScreen:handleMutateError",
        extractApiError,
      );
    }
  };

  const handleSaveObservation = useCallback(() => {
    if (!validateForm()) return;
    if (speciesValue === null || !territoryValue || !formData.date_time) return;

    const payload = buildObservationPayload({
      ...formData,
      species: speciesValue,
      territory: territoryValue,
      place: placeValue,
    });

    if (isMultiSpecies) {
      createObservationsMutation.mutate(
        {
          // Quantity and notes are hidden for a set, but values typed in
          // before the second species was picked are still in formData.
          items: multiSpecies.map((item) => ({
            payload: {
              ...payload,
              species: item.value as number,
              quantity: null,
              notes: "",
            },
            speciesData: item,
          })),
        },
        {
          onSuccess: () => {
            queryClient.invalidateQueries({
              queryKey: ["DiarySpecies", diaryId],
            });
            Keyboard.dismiss();
            navigation.goBack();
          },
          onError: handleMutateError,
        },
      );
    } else if (isEditMode) {
      updateObservationMutation.mutate(
        { payload, speciesData, placeData },
        {
          onSuccess: async () => {
            // The id is already known here, unlike on create — no need to
            // depend on what the update response happens to carry.
            if (observationWithParsedDate?.id != null) {
              const addsPhotos = stagedUrisRef.current.size > 0;
              await commitPhotos(observationWithParsedDate.id);
              // A diary's observation follows the diary, so the form has no
              // privacy of its own to read.
              const isPrivate = payload.diary
                ? observationWithParsedDate.private
                : payload.private;
              if (addsPhotos && !isPrivate) askAfterPhotos();
            }
            Keyboard.dismiss();
            navigation.goBack();
          },
          onError: handleMutateError,
        },
      );
    } else {
      createObservationMutation.mutate(
        { payload, speciesData, placeData },
        {
          onSuccess: async (item) => {
            const addsPhotos = stagedUrisRef.current.size > 0;
            await commitPhotos(item.id);
            if (addsPhotos && !item.private) askAfterPhotos();
            setSession("lastDate", payload.date_time);
            setSession("lastTerritory", payload.territory);
            Keyboard.dismiss();
            if (returnMode === "back") {
              navigation.goBack();
            } else {
              requestAnimationFrame(() =>
                navigation.replace("ObservationDetail", {
                  observationId: item.id,
                  initialObservation: item,
                }),
              );
            }
          },
          onError: handleMutateError,
        },
      );
    }
  }, [
    formData,
    speciesValue,
    territoryValue,
    placeValue,
    speciesData,
    placeData,
    isEditMode,
    returnMode,
    updateObservationMutation,
    createObservationMutation,
    createObservationsMutation,
    isMultiSpecies,
    multiSpecies,
    queryClient,
    diaryId,
    navigation,
    handleMutateError,
    validateForm,
    commitPhotos,
    observationWithParsedDate?.id,
  ]);

  const handleAddNewPlace = useCallback((initialCoords?: Coords) => {
    setTypedNavigationCallback<[number, number, PlaceData]>(
      "onPlaceCreated",
      (newPlaceId, newPlaceTerritory, newPlaceData) => {
        setPlaceValue(newPlaceId);
        setPlaceData({
          value: newPlaceData.id,
          // The place was just created by this user, so it always has a name;
          // null is what the server sends for someone else's place.
          label: newPlaceData.name ?? "",
          ...newPlaceData,
          name: newPlaceData.name ?? undefined,
          preview: newPlaceData.preview ?? undefined,
          location: newPlaceData.location ?? undefined,
        });

        if (newPlaceTerritory && newPlaceTerritory !== territoryValue) {
          setTerritoryValue(newPlaceTerritory);
          setFormData((prev) => ({
            ...prev,
            place: newPlaceId,
            territory: newPlaceTerritory,
          }));
          Toast.show({
            type: "info",
            text1: t("country_changed"),
            text2: t("country_changed_hint"),
          });
        } else {
          setFormData((prev) => ({ ...prev, place: newPlaceId }));
        }
      },
    );
    navigation.navigate("PlaceEditor", {
      returnToScreen: "ObservationEditor",
      initialCoords,
    });
  }, [navigation, territoryValue]);

  const handleEditDiary = useCallback(() => {
    if (!diaryId) return;
    navigation.navigate("DiaryDetail", { diaryId });
  }, [diaryId, navigation]);

  const headerRightBeginning = useMemo(
    () => [
      {
        condition: true,
        onPress: handleSaveObservation,
        icon: "checkmark-circle" as const,
        size: 36,
        tintColor: Colors.main100,
        disabled: isEditMode
          ? updateObservationMutation.isPending
          : createObservationMutation.isPending ||
            createObservationsMutation.isPending,
        accessibilityLabel: t("save"),
        testID: "observation-save-button",
      },
    ],
    [
      handleSaveObservation,
      isEditMode,
      createObservationMutation.isPending,
      createObservationsMutation.isPending,
      updateObservationMutation.isPending,
      Colors.main100,
    ],
  );

  useLayoutEffect(() => {
    navigation.setOptions({
      title: isEditMode ? t("edit_observation") : t("new_observation"),
      headerRight: () => (
        <IconsHeader headerRightBeginning={headerRightBeginning} />
      ),
    });
  }, [navigation, isEditMode, headerRightBeginning]);

  if (
    isEditMode
      ? updateObservationMutation.isPending
      : createObservationMutation.isPending ||
        createObservationsMutation.isPending
  ) {
    return <LoadingOverlay />;
  }

  return (
    <Layout withKeyboard={true}>
      <ObservationForm
        formData={formData}
        setFormData={
          setFormData as Dispatch<SetStateAction<ObservationFormData>>
        }
        errors={errors}
        setErrors={setErrors}
        territoryValue={territoryValue}
        setTerritoryValue={setTerritoryValue}
        speciesValue={speciesValue}
        setSpeciesValue={setSpeciesValue}
        placeValue={placeValue}
        setPlaceValue={setPlaceValue}
        speciesData={speciesData}
        setSpeciesData={setSpeciesData}
        placeData={placeData}
        setPlaceData={setPlaceData}
        onAddNewPlace={handleAddNewPlace}
        isDiaryMode={!!diaryId}
        isEditMode={isEditMode}
        diaryDate={diaryDate}
        onEditDiary={handleEditDiary}
        existingSpecies={existingSpecies}
        photos={photos}
        onPickPhotos={handlePickPhotos}
        onRemovePhoto={handleRemovePhoto}
        openSpeciesSignal={openSpeciesSignal}
        multiSpecies={multiSpecies}
        setMultiSpecies={!!diaryId && !isEditMode ? setMultiSpecies : undefined}
      />
    </Layout>
  );
};

/**
 * Edit mode takes either the full `observation` or just its `observationId` —
 * the latter from a row that has only a trimmed shape (a diary's observation
 * list), which the form can't be filled from. The item is then loaded the way
 * ObservationDetailScreen loads it (query cache → local mirror → GET, so an
 * observation already on this device opens offline too), and the form is
 * mounted only once it is there: useEditorForm reads its item once, on mount.
 */
const ObservationEditorScreen = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<AppStackNavigationProp>();
  const route = useRoute<AppStackRouteProp<"ObservationEditor">>();
  const { observation, observationId } = route.params || {};
  const loadById = !observation && observationId != null;

  const { data, isError, error, refetch } = useObservationItem(
    loadById ? observationId : null,
  );

  // The form sets the real title once mounted; until then the header would
  // show the bare route name.
  useLayoutEffect(() => {
    if (loadById) navigation.setOptions({ title: t("edit_observation") });
  }, [navigation, loadById, t]);

  if (!loadById) return <ObservationEditor observation={observation} />;

  if (data) return <ObservationEditor observation={data as ObservationItem} />;

  if (isError) {
    return (
      <ErrorOverlay
        title={t("observations_unavailable")}
        message={error.message}
        onPress={async () => {
          await refetch();
        }}
        logo
      />
    );
  }

  return <LoadingOverlay />;
};

export default ObservationEditorScreen;

import { useLayoutEffect, useCallback, useMemo, useEffect, useRef } from "react";
import { ObserveInteractiveMarker } from "expo-observe";
import { View, Text, StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";
import { useFocusEffect, useNavigation, useRoute } from "@react-navigation/native";
import { useQueryClient } from "@tanstack/react-query";
import BottomSheet from "@gorhom/bottom-sheet";
import Toast from "react-native-toast-message";

import { useTheme, ThemeColors } from "../store/theme-context";
import { isoToFlagEmoji, formatDate, formatDateTime } from "../util/helpers";
import PlaceDetailSkeleton from "../components/Place/PlaceDetailSkeleton";
import ErrorOverlay from "../components/Error/ErrorOverlay";
import IconsHeader from "../components/ui/IconsHeader";
import { overflowButton } from "../components/ui/overflowMenu";
import StatCard from "../components/ui/StatCard";
import FilterChips from "../components/Filters/FilterChips";
import FailedEditBanner from "../components/Profile/FailedEditBanner";
import PlaceReminderBlock from "../components/Place/PlaceReminderBlock";
import NearbyPlaceSuggestion from "../components/Place/NearbyPlaceSuggestion";
import { requestPushPermission } from "../hooks/usePushNotifications";

import {
  usePlaceItem,
  usePlaceDiaryCount,
  useUpdatePlace,
  useDeletePlace,
} from "../hooks/Place/useOfflinePlace";
import { useMergeSuggestion } from "../hooks/Place/usePlaceMerge";
import * as placeRepository from "../hooks/repositories/placeRepository";
import { runPlaceSync } from "../services/sync/placeSync";
import { useFilters } from "../store/filters-context";
import { AppStackNavigationProp, AppStackRouteProp } from "../types";
import { buildDateParams } from "../util/helpers";
import { useApiError } from "../hooks/useApiError";
import { isValidationError } from "../hooks/useMutationWithTranslation";
import { useConfirmDelete } from "../hooks/useConfirmDelete";
import MapSheetLayout from "../components/Map/MapSheetLayout";
import { track } from "../services/analytics";

const H_PAD = 12;

const PlaceDetailScreen = () => {
  const navigation = useNavigation<AppStackNavigationProp>();
  const route = useRoute<AppStackRouteProp<"PlaceDetail">>();
  const { placeId, initialPlace } = route.params;

  useEffect(() => {
    track("place_viewed");
  }, [placeId]);
  const type = "Place";

  // Same defensive retry as PlacesScreen/DiaryDetailScreen: NetInfo's
  // reconnect event can be missed/racy, so opportunistically retry the queue
  // whenever this screen is focused rather than relying solely on that
  // background listener.
  useFocusEffect(
    useCallback(() => {
      runPlaceSync();
    }, []),
  );

  const updateMutation = useUpdatePlace(placeId);
  const confirmDelete = useConfirmDelete();
  const deleteMutation = useDeletePlace();
  const { Colors } = useTheme();
  const { t } = useTranslation();
  const styles = stylesFn(Colors);
  const { showErrorToast } = useApiError();
  const { date, setDate } = useFilters();

  const queryClient = useQueryClient();

  const dateParams = useMemo(() => buildDateParams(date ?? undefined), [date]);

  const {
    data: place,
    isLoading,
    isError,
    error,
    refetch,
  } = usePlaceItem(
    placeId,
    Object.keys(dateParams).length ? dateParams : undefined,
    initialPlace,
  );

  // An offline create resolves to a real server id in the background; once
  // that happens, "graduate" this screen from the temp id to the real one so
  // any further edit/delete call targets the right id.
  useEffect(() => {
    if (place && place.id !== placeId) {
      navigation.setParams({ placeId: place.id });
    }
  }, [place, placeId, navigation]);

  const failedMutation = place?._syncError
    ? placeRepository.getFailedMutationFor(placeId)
    : null;

  const handleRetrySync = useCallback(async () => {
    if (!failedMutation) return;
    placeRepository.retryMutation(failedMutation.id, placeId);
    await runPlaceSync();
    await refetch();
  }, [failedMutation, placeId, refetch]);

  const handleDiscardSync = useCallback(() => {
    if (!failedMutation) return;
    placeRepository.discardMutation(failedMutation.id, placeId);
    refetch();
  }, [failedMutation, placeId, refetch]);

  // useUpdatePlace already toasts every failure but a validation error (see
  // isValidationError) — the onErrors below report only that one, instead of
  // showing the same toast a second time.
  const handleFavourite = useCallback(() => {
    if (!place) return;
    updateMutation.mutate(
      { favourite: !place.favourite },
      {
        onError: (e) => {
          if (isValidationError(e)) {
            showErrorToast(e, `PlaceDetailScreen:toggleFavourite:${placeId}`);
          }
        },
      },
    );
  }, [place, updateMutation.mutate]);

  // Leaving the list takes the reminder with it: a reminder for a place the
  // user no longer plans to visit would only be noise.
  const handleWantToVisit = useCallback(() => {
    if (!place) return;
    const wantToVisit = !place.want_to_visit;
    updateMutation.mutate(
      wantToVisit
        ? { want_to_visit: true }
        : { want_to_visit: false, visit_reminder_at: null },
      {
        onError: (e) => {
          if (isValidationError(e)) {
            showErrorToast(e, `PlaceDetailScreen:toggleWantToVisit:${placeId}`);
          }
        },
      },
    );
  }, [place, updateMutation.mutate]);

  const sheetRef = useRef<BottomSheet>(null);
  // The reminder is the last thing in the sheet: at the resting height the iOS
  // date wheel unfolds under the edge of the screen, and the tap looks lost.
  // Left raised afterwards — the save button comes up below the wheel's place.
  const handleReminderDateOpen = useCallback(() => {
    sheetRef.current?.expand();
  }, []);

  // The OS dialog is asked for here, at the moment the user wants the
  // reminder — the same rule as requestPushPermission's other callers. A
  // refusal still saves the moment: it reaches the user's other devices and
  // is scheduled here once the permission is granted in the OS settings.
  const handleSaveReminder = useCallback(
    async (iso: string | null) => {
      if (iso && !(await requestPushPermission())) {
        Toast.show({
          type: "info",
          text1: t("reminder_permission_denied"),
          text2: t("reminder_permission_denied_hint"),
        });
      }
      updateMutation.mutate(
        { visit_reminder_at: iso },
        {
          onError: (e) => {
            if (isValidationError(e)) {
              showErrorToast(e, `PlaceDetailScreen:saveReminder:${placeId}`);
            }
          },
        },
      );
    },
    [updateMutation.mutate, t],
  );

  const headerRightBeginning = useMemo(
    () => [
      {
        condition: !!place,
        onPress: () => navigation.navigate("PlaceEditor", { place }),
        icon: "create-outline" as const,
        disabled: !place || updateMutation.isPending,
        accessibilityLabel: t("edit"),
        testID: "place-edit-button",
      },
    ],
    [
      place,
      handleFavourite,
      updateMutation.isPending,
      navigation,
      Colors.main100,
    ],
  );

  const handleDelete = useCallback(() => {
    if (!place) return;
    confirmDelete({
      message: t("delete_place_message"),
      runDelete: ({ onSuccess, onError }) =>
        deleteMutation.mutate(placeId, {
          onSuccess: () => {
            navigation.goBack();
            onSuccess();
          },
          onError,
        }),
      tag: `PlaceDetailScreen:deletePlace:${placeId}`,
    });
  }, [place, placeId, deleteMutation, navigation, confirmDelete]);

  const { suggestion: mergeSuggestion, dismiss: dismissMergeSuggestion } =
    useMergeSuggestion(place);

  const handleMerge = useCallback(
    (preselectedId?: number) => {
      if (place) navigation.navigate("PlaceMerge", { place, preselectedId });
    },
    [place, navigation],
  );

  const filtersOverride = useMemo(() => {
    if (!place) return null;
    return {
      territory: place.territory,
      place: placeId,
      date: date ?? null,
    };
  }, [place, placeId, date]);

  const handleObservationsPress = useCallback(() => {
    if (place && filtersOverride)
      navigation.push("Observations", {
        filtersOverride,
      });
  }, [place, filtersOverride, navigation]);

  const handleSpeciesPress = useCallback(() => {
    if (place && filtersOverride)
      navigation.push("Stat", {
        filtersOverride,
        seenMode: "seen",
      });
  }, [place, filtersOverride, navigation]);

  const handleDiariesPress = useCallback(() => {
    if (place && filtersOverride)
      navigation.push("Diaries", {
        filtersOverride,
      });
  }, [place, filtersOverride, navigation]);

  const { data: diaryCount } = usePlaceDiaryCount(
    place && place.id > 0 ? place.id : null,
    filtersOverride,
  );

  useEffect(() => {
    queryClient.invalidateQueries({ queryKey: [type, placeId], exact: false });
  }, [date]);

  // Only editing stays an icon. The favourite row carries the state in its own
  // icon instead (a filled star when it is on), which is the one thing the
  // header pictogram did that a menu row would otherwise lose.
  const headerRightEnd = useMemo(
    () => [
      overflowButton([
        {
          condition: !!place,
          label: place?.favourite
            ? t("remove_from_favourites")
            : t("add_to_favourites"),
          icon: place?.favourite ? "star" : "star-outline",
          testID: "place-favourite-button",
          onPress: handleFavourite,
        },
        {
          condition: !!place,
          label: place?.want_to_visit
            ? t("remove_from_want_to_visit")
            : t("add_to_want_to_visit"),
          icon: place?.want_to_visit ? "flag" : "flag-outline",
          testID: "place-want-to-visit-button",
          onPress: handleWantToVisit,
        },
        {
          // Nothing to merge until the server knows the place.
          condition: !!place && place.id > 0,
          label: t("merge_places_menu"),
          icon: "git-merge-outline",
          testID: "place-merge-button",
          onPress: () => handleMerge(),
        },
        {
          label: t("delete_place"),
          icon: "trash-outline",
          danger: true,
          opensAnotherSheet: true,
          testID: "place-delete-button",
          onPress: handleDelete,
        },
      ]),
    ],
    [t, place, handleFavourite, handleWantToVisit, handleMerge, handleDelete],
  );

  useLayoutEffect(() => {
    if (!place) return;

    navigation.setOptions({
      headerRight: () => (
        <IconsHeader
          headerRightBeginning={headerRightBeginning}
          headerRightEnd={headerRightEnd}
        />
      ),
    });
  }, [navigation, headerRightBeginning, headerRightEnd, place]);

  if (isError && !place) {
    return (
      <ErrorOverlay
        title={t("places_unavailable")}
        message={error.message}
        onPress={async () => {
          await refetch();
        }}
        logo
      />
    );
  }

  if (isLoading || !place) {
    return <PlaceDetailSkeleton />;
  }

  const [lng, lat] = place.location.coordinates;

  // No pull-to-refresh here: a downward drag folds the sheet.
  return (
    <MapSheetLayout
      sheetRef={sheetRef}
      testID="place-detail-sheet"
      fitContent
      mapProps={{ currentCoords: [lng, lat], showCoords: true }}
    >
      {/* First, so the folded sheet still says which place this is. */}
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1}>
            {place.name}
          </Text>
          <Text style={styles.subtitle} numberOfLines={1}>
            {isoToFlagEmoji(place.territory_data.code)}{" "}
            {place.territory_data.name}
          </Text>
        </View>
      </View>

      {place._syncError && failedMutation && (
        <View style={{ paddingHorizontal: H_PAD }}>
          <FailedEditBanner
            failedEdit={{ message: place._syncError, createdAt: Date.now() }}
            onRetry={handleRetrySync}
            onDiscard={handleDiscardSync}
          />
        </View>
      )}
      {/* Above the numbers: below them its buttons end up under the fold of the
          half-open sheet. */}
      {mergeSuggestion && (
        <View style={styles.mergeSuggestion}>
          <NearbyPlaceSuggestion
            nearest={mergeSuggestion}
            others={[]}
            isStrong
            variant="merge"
            onSelect={(neighbour) => handleMerge(Number(neighbour.value))}
            onDismiss={dismissMergeSuggestion}
          />
        </View>
      )}
      <FilterChips
        filters={{ date: date ?? null }}
        onRemove={() => setDate(null)}
        allowed={["date"]}
        hints={{}}
      />
      <View style={styles.statsRow}>
        <StatCard
          value={place.species_count}
          label={t("species")}
          onPress={handleSpeciesPress}
        />
        <StatCard
          value={place.observation_count}
          label={t("observations")}
          onPress={handleObservationsPress}
        />
        <StatCard
          value={diaryCount ?? place.diary_count}
          label={t("diaries")}
          onPress={handleDiariesPress}
        />
      </View>

      {place.want_to_visit && (
        <PlaceReminderBlock
          reminderAt={place.visit_reminder_at}
          onSave={handleSaveReminder}
          disabled={updateMutation.isPending}
          onDateOpen={handleReminderDateOpen}
        />
      )}

      <View style={styles.meta}>
        <Text style={styles.metaText}>
          {t("created")}: {formatDateTime(place.created_at)}
        </Text>
        {formatDate(place.created_at) !== formatDate(place.updated_at) && (
          <Text style={styles.metaText}>
            {t("updated")}: {formatDateTime(place.updated_at)}
          </Text>
        )}
      </View>
      {/* TTI (OBSERVE_PLAN.md §3): first frame past the skeleton, i.e. with
          the place from cache or from the network, whichever came first. */}
      <ObserveInteractiveMarker />
    </MapSheetLayout>
  );
};

export default PlaceDetailScreen;

const stylesFn = (Colors: ThemeColors) =>
  StyleSheet.create({
    header: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: H_PAD,
      paddingBottom: H_PAD,
    },
    title: {
      fontSize: 18,
      fontWeight: "700",
      color: Colors.textMain,
    },
    subtitle: {
      fontSize: 14,
      color: Colors.textSecondary,
      marginTop: 2,
      lineHeight: 28,
    },

    mergeSuggestion: {
      paddingHorizontal: H_PAD,
      paddingBottom: H_PAD,
    },

    meta: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: Colors.border,
      padding: H_PAD,
    },
    metaText: {
      fontSize: 12,
      color: Colors.textSecondary,
      marginBottom: 2,
    },

    statsRow: {
      flexDirection: "row",
      gap: H_PAD,
      padding: H_PAD,
    },
  });

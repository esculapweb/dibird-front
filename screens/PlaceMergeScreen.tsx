import { useCallback, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useNavigation, useRoute } from "@react-navigation/native";
import Toast from "react-native-toast-message";

import { useTheme, ThemeColors } from "../store/theme-context";
import Layout from "../components/ui/Layout";
import FlatButtonBottom from "../components/ui/FlatButtonBottom";
import { ListSkeleton } from "../components/ui/Skeleton";
import EmptyState from "../components/Empty/EmptyState";
import ErrorOverlay from "../components/Error/ErrorOverlay";
import PlacesMap from "../components/Map/PlacesMap";
import MergePlaceRow from "../components/Place/MergePlaceRow";
import { useMergePlaces } from "../hooks/Place/useOfflinePlace";
import { defaultKeeper, useMergeCandidates } from "../hooks/Place/usePlaceMerge";
import * as placeRepository from "../hooks/repositories/placeRepository";
import { useApiError } from "../hooks/useApiError";
import { useIsCompactHeight } from "../hooks/useIsCompactHeight";
import { useIsOnline } from "../hooks/useIsOnline";
import { isValidationError } from "../hooks/useMutationWithTranslation";
import { BottomSheet } from "../services/bottomSheet";
import { runPlaceSync } from "../services/sync/placeSync";
import { AppStackNavigationProp, AppStackRouteProp } from "../types";

const MAP_HEIGHT = 220;

const PlaceMergeScreen = () => {
  const { t } = useTranslation();
  const { Colors } = useTheme();
  const styles = stylesFn(Colors);
  const navigation = useNavigation<AppStackNavigationProp>();
  const route = useRoute<AppStackRouteProp<"PlaceMerge">>();
  const { place, preselectedId } = route.params;

  const online = useIsOnline();
  const isCompactHeight = useIsCompactHeight();
  const { showErrorToast } = useApiError();
  const mergeMutation = useMergePlaces();
  const { origin, candidates, isLoading, isError, data, error, refetch } =
    useMergeCandidates(place);

  const [selectedIds, setSelectedIds] = useState<number[]>(
    preselectedId != null ? [preselectedId] : [],
  );
  // Null while the user has not chosen: the default follows the selection.
  const [chosenKeeperId, setChosenKeeperId] = useState<number | null>(null);
  const [isPreparing, setIsPreparing] = useState(false);

  // Read off the candidates rather than the ids alone: one that disappeared on
  // a refetch (deleted on another device) must not reach the request.
  const selected = useMemo(
    () => [
      origin,
      ...candidates
        .map((candidate) => candidate.place)
        .filter((item) => selectedIds.includes(item.id)),
    ],
    [origin, candidates, selectedIds],
  );
  const keeper =
    selected.find((item) => item.id === chosenKeeperId) ?? defaultKeeper(selected);
  const merged = selected.filter((item) => item.id !== keeper.id);

  const mapPlaces = useMemo(
    () => [origin, ...candidates.map((candidate) => candidate.place)],
    [origin, candidates],
  );

  const toggle = useCallback(
    (id: number) => {
      if (id === origin.id) return;
      setSelectedIds((ids) =>
        ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id],
      );
    },
    [origin.id],
  );

  // An edit of these places still waiting in the queue would be sent after the
  // merge and land on the wrong place, so the queue goes first.
  const flushQueuedEdits = async (): Promise<boolean> => {
    const ids = selected.map((item) => item.id);
    if (!placeRepository.hasQueuedMutations(ids)) return true;
    setIsPreparing(true);
    try {
      await runPlaceSync();
    } finally {
      setIsPreparing(false);
    }
    return !placeRepository.hasQueuedMutations(ids);
  };

  const runMerge = () =>
    mergeMutation
      .mutateAsync({ targetId: keeper.id, mergeIds: merged.map((item) => item.id) })
      .then(
        (item) => {
          Toast.show({ type: "success", text1: t("merge_places_done") });
          // Back to the detail screen this was opened from, now showing the
          // place that stayed — which may not be the one it was opened for.
          navigation.popTo("PlaceDetail", { placeId: item.id, initialPlace: item });
        },
        (e) => {
          // The rest is already toasted — see isValidationError.
          if (isValidationError(e)) {
            showErrorToast(e, `PlaceMergeScreen:merge:${keeper.id}`);
          }
        },
      );

  const handleMerge = async () => {
    if (!(await flushQueuedEdits())) {
      Toast.show({
        type: "info",
        text1: t("merge_places_unsynced"),
        text2: t("merge_places_unsynced_hint"),
      });
      return;
    }

    const observations = merged.reduce((sum, p) => sum + p.observation_count, 0);
    const diaries = merged.reduce((sum, p) => sum + (p.diary_place_count ?? 0), 0);

    const names = merged.map((p) => t("quoted_name", { name: p.name })).join(", ");

    BottomSheet.show({
      title: t("merge_places_confirm_title"),
      description: [
        observations > 0 &&
          t("merge_places_confirm_observations", {
            count: observations,
            name: keeper.name,
          }),
        diaries > 0 &&
          t("merge_places_confirm_diaries", { count: diaries, name: keeper.name }),
        t("merge_places_confirm_deleted", { count: merged.length, names }),
        t("merge_places_confirm_final"),
      ]
        .filter(Boolean)
        .join(" "),
      confirmText: t("merge_places_merge"),
      cancelText: t("cancel"),
      danger: true,
      onConfirm: runMerge,
    });
  };

  if (isError && !data) {
    return (
      <ErrorOverlay
        title={t("places_unavailable")}
        message={error?.message ?? ""}
        onPress={async () => {
          await refetch();
        }}
        logo
      />
    );
  }

  if (isLoading) {
    return (
      <Layout>
        <ListSkeleton />
      </Layout>
    );
  }

  if (candidates.length === 0) {
    return (
      <Layout>
        <EmptyState icon="location-outline" message={t("merge_places_none")} />
      </Layout>
    );
  }

  const canMerge = online && merged.length > 0;

  return (
    <View style={styles.screen}>
      {/* On its side the phone has no height to spare for both. */}
      {!isCompactHeight && (
        <View style={styles.map}>
          <PlacesMap
            places={mapPlaces}
            includeEmpty
            showLegend={false}
            myLocationRightOffset={0}
            selectedId={keeper.id}
            onSelectPlace={(item) => toggle(item.id)}
          />
        </View>
      )}

      <Layout
        withScroll
        contentContainerStyle={styles.content}
        bottom={
          <FlatButtonBottom
            onPress={handleMerge}
            disabled={!canMerge}
            loading={isPreparing || mergeMutation.isPending}
            textColor={canMerge ? undefined : Colors.textSecondary}
            icon="git-merge-outline"
            testID="merge-places-button"
          >
            {online ? t("merge_places_merge") : t("merge_places_offline")}
          </FlatButtonBottom>
        }
      >
        <Text style={styles.hint}>{t("merge_places_hint")}</Text>

        {[{ place: origin, distanceM: null }, ...candidates].map(
          ({ place: item, distanceM }) => (
            <MergePlaceRow
              key={item.id}
              place={item}
              distanceM={distanceM}
              selected={selected.includes(item)}
              onToggle={item.id === origin.id ? undefined : () => toggle(item.id)}
              isKeeper={item.id === keeper.id}
              onKeep={() => setChosenKeeperId(item.id)}
            />
          ),
        )}
      </Layout>
    </View>
  );
};

export default PlaceMergeScreen;

const stylesFn = (Colors: ThemeColors) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: Colors.primary100,
    },
    map: {
      height: MAP_HEIGHT,
    },
    content: {
      padding: 12,
      gap: 10,
    },
    hint: {
      fontSize: 13,
      color: Colors.textSecondary,
    },
  });

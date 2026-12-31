import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";

import ListScreen from "./ListScreen";
import Tabs from "../components/ui/Tabs";
import PhotoViewerModal from "../components/ui/PhotoViewerModal";
import CatalogPhotosCard from "../components/Profile/CatalogPhotosCard";
import { shareButton } from "../components/ui/overflowMenu";
import { Config } from "../constants/config";
import { useProfile } from "../store/profile-context";
import { useTheme, ThemeColors } from "../store/theme-context";
import { useApiError } from "../hooks/useApiError";
import { useMutationWithTranslation } from "../hooks/useMutationWithTranslation";
import { useOpenSpecies } from "../hooks/useOpenSpecies";
import { useCatalogPhotosConsent } from "../hooks/Profile/useCatalogPhotosConsent";
import { track } from "../services/analytics";
import { formatDateLong } from "../util/helpers";
import { sharePhotoCollection } from "../util/share";
import {
  arrangePhotoCollection,
  photoCollectionSections,
  photoSpeciesName,
} from "../util/photoCollection";
import {
  fetchOnlyObservationOfSpecies,
  fetchPhotoCollection,
  fetchPhotoCollectionFrames,
  fetchPhotoCollectionMissing,
  setPhotoAsCover,
} from "../util/fetches";
import {
  AppStackNavigationProp,
  AppStackRouteProp,
  Filters,
  PaginatedResponse,
  PhotoCollectionItem,
  PhotoCollectionPage,
  PhotoCollectionRow,
  PhotoCollectionTab,
  PhotoMissingItem,
  TabOption,
} from "../types";

const COLUMNS = 3;

// Only what the endpoints filter by: ListScreen also carries the shared place
// and species, which would split the offline cache for nothing.
const collectionFilters = (filters: Filters | null) => ({
  territory: filters?.territory ?? null,
  date: filters?.date ?? null,
});

// Photo year: a profile's photographed species, one best frame each, plus —
// on one's own collection — the species seen in the period but never
// photographed: the shot list for the next outing. Filtered by the same shared
// territory/period as the ratings, so the place in the header matches the
// photo rating the user came from. See PHOTO_YEAR_PLAN.md.
const PhotoCollectionScreen = () => {
  const { t } = useTranslation();
  const { Colors } = useTheme();
  const styles = useMemo(() => stylesFn(Colors), [Colors]);
  const navigation = useNavigation<AppStackNavigationProp>();
  const route = useRoute<AppStackRouteProp<"PhotoCollection">>();
  const openSpecies = useOpenSpecies();
  const { showErrorToast } = useApiError();
  const queryClient = useQueryClient();

  // A link always names its owner, so one's own collection can arrive with an
  // id as well (and as a string): it still gets the "not photographed" tab.
  const { profile } = useProfile();
  const linkedId = route.params?.profileId;
  const isOwn = linkedId == null || Number(linkedId) === profile?.user;
  const profileId = isOwn ? undefined : Number(linkedId);
  const [tab, setTab] = useState<PhotoCollectionTab>("photographed");
  const [page, setPage] = useState<PhotoCollectionPage | null>(null);
  const [currentFilters, setCurrentFilters] = useState<Filters | null>(null);
  const [currentSort, setCurrentSort] = useState<string | null>(null);
  // The items outlive `visible`: PhotoViewerModal renders nothing without
  // photos, and dropping them on close would cut its fade-out short.
  const [viewer, setViewer] = useState<{
    visible: boolean;
    items: PhotoCollectionItem[];
    index: number;
    // The species whose frames are paged through; null — one best frame of
    // every species on screen.
    framesOf: number | null;
    // Which of those frames is on the species' tile.
    coverId: number | null;
  }>({ visible: false, items: [], index: 0, framesOf: null, coverId: null });
  const [framesLoading, setFramesLoading] = useState(false);
  // Closing the viewer abandons the request: its answer must not reopen it.
  const framesRequestRef = useRef(0);
  const closeViewer = () => {
    framesRequestRef.current += 1;
    setFramesLoading(false);
    setViewer((prev) => ({ ...prev, visible: false }));
  };

  useEffect(() => {
    track("photo_collection_viewed", { own: isOwn });
  }, [isOwn]);

  // Both lists in one page: the server sends each of them whole, so the tab,
  // the sort and the search only re-arrange what is already here, and both
  // tabs know their count from the start.
  const fetchPage = useCallback(
    async (filters: Filters): Promise<PhotoCollectionPage> => {
      const params = collectionFilters(filters);
      const [collection, missing] = await Promise.all([
        fetchPhotoCollection(profileId, params),
        isOwn ? fetchPhotoCollectionMissing(params) : null,
      ]);
      const results: PhotoCollectionRow[] = [
        ...collection.results.map((item) => ({
          kind: "photographed" as const,
          ...item,
        })),
        ...(missing?.results ?? []).map((item) => ({
          kind: "missing" as const,
          ...item,
        })),
      ];

      return {
        results,
        pagination: {
          count: results.length,
          per_page: results.length,
          current: 1,
          final: 1,
          next: null,
          previous: null,
        },
        rank: collection.rank,
        photographed_count: collection.count,
        missing_count: missing?.count ?? null,
      };
    },
    [profileId, isOwn],
  );

  const handleFirstPage = useCallback(
    (first: PaginatedResponse<PhotoCollectionRow>) =>
      setPage(first as PhotoCollectionPage),
    [],
  );

  // What is on screen, in its order, for the viewer to page through. The sort
  // and the search live in ListScreen, so this is where the result passes by;
  // it is only read on a tap.
  const shownRef = useRef<PhotoCollectionRow[]>([]);
  const arrangeItems = useCallback(
    (rows: PhotoCollectionRow[], sort: string | null, search: string) => {
      shownRef.current = arrangePhotoCollection(rows, tab, sort, search);
      return shownRef.current;
    },
    [tab],
  );

  const openViewer = (item: PhotoCollectionItem) => {
    // A hidden tile (someone else's private observation) has no frame to show.
    const items = shownRef.current.filter(
      (row): row is Extract<PhotoCollectionRow, { kind: "photographed" }> =>
        row.kind === "photographed" && row.photo != null,
    );
    const index = items.findIndex(
      (row) => row.species_data.id === item.species_data.id,
    );
    if (index >= 0)
      setViewer({ visible: true, items, index, framesOf: null, coverId: null });
  };

  // Swaps the open viewer over to every counted frame of the species, starting
  // from the one already on screen.
  const openFrames = async (index: number) => {
    const item = viewer.items[index];
    if (!item) return;
    const request = ++framesRequestRef.current;
    setFramesLoading(true);
    try {
      const { results } = await fetchPhotoCollectionFrames(
        item.species_data.id,
        collectionFilters(currentFilters),
      );
      if (request !== framesRequestRef.current) return;
      setFramesLoading(false);
      // Nothing counted any more (deleted on another device): stay put.
      if (results.length === 0) return;
      const coverId = item.photo?.id ?? null;
      setViewer({
        visible: true,
        items: results.map((frame) => ({ ...item, ...frame })),
        // -1 when the tile is out of date and its frame no longer counts.
        index: Math.max(
          0,
          results.findIndex((frame) => frame.photo.id === coverId),
        ),
        framesOf: item.species_data.id,
        coverId,
      });
    } catch (error) {
      if (request !== framesRequestRef.current) return;
      // The toast lives in the root view, under the viewer's native modal.
      closeViewer();
      showErrorToast(error, "photoCollectionFrames");
    }
  };

  const coverMutation = useMutationWithTranslation({
    mutationFn: ({ photoId }: { photoId: number; speciesId: number }) =>
      setPhotoAsCover(photoId),
    onSuccess: (_data, { photoId, speciesId }) => {
      // The viewer may be on another species by now.
      setViewer((prev) =>
        prev.framesOf === speciesId ? { ...prev, coverId: photoId } : prev,
      );
      // Every slice of the collection the frame is in, not only this one.
      queryClient.invalidateQueries({ queryKey: ["PhotoCollection"] });
    },
    // The toast lives in the root view, under the viewer's native modal.
    onError: closeViewer,
  });

  const makeCover = (index: number) => {
    const item = viewer.items[index];
    if (item?.photo)
      coverMutation.mutate({
        photoId: item.photo.id,
        speciesId: item.species_data.id,
      });
  };
  const isCover = (index: number) =>
    viewer.items[index]?.photo?.id === viewer.coverId;

  // Where a forgotten photo gets attached: the species' own observations on
  // the slice this list shows, or the observation itself when it is the only
  // one — a list of one row is a stop with nothing to choose.
  const openObservations = async (item: PhotoMissingItem) => {
    const slice = collectionFilters(currentFilters);
    if (item.observations_count === 1) {
      const observation = await fetchOnlyObservationOfSpecies(
        slice,
        item.species_data.id,
      );
      if (observation) {
        navigation.navigate("ObservationDetail", {
          observationId: observation.id,
          initialObservation: observation,
        });
        return;
      }
    }
    navigation.navigate("Observations", {
      filtersOverride: {
        ...slice,
        place: null,
        species: item.species_data.id,
        speciesName: photoSpeciesName(item.species_data),
      },
    });
  };

  const renderTile = (item: PhotoCollectionItem) => {
    const uri = item.photo?.thumbnail
      ? `${Config.mediaUrl}/${item.photo.thumbnail}`
      : null;
    const openItsSpecies = () =>
      openSpecies(item.species_data.segment, "photo_collection");

    return (
      <Pressable
        testID={`photo-collection-tile-${item.species_data.id}`}
        style={styles.tile}
        onPress={() => (item.photo ? openViewer(item) : openItsSpecies())}
        onLongPress={openItsSpecies}
      >
        {uri ? (
          <Image source={{ uri }} style={styles.tileImage} contentFit="cover" />
        ) : (
          <View style={[styles.tileImage, styles.placeholder]}>
            <Ionicons
              name="lock-closed-outline"
              size={22}
              color={Colors.textSecondary}
            />
            <Text style={styles.placeholderText}>{t("photo_hidden")}</Text>
          </View>
        )}
        {item.photos_count > 1 && (
          <View
            style={styles.framesBadge}
            testID={`photo-collection-frames-${item.species_data.id}`}
          >
            <Ionicons name="images" size={10} color="#fff" />
            <Text style={styles.captionText}>{item.photos_count}</Text>
          </View>
        )}
        <View style={styles.caption}>
          <Text style={styles.captionText} numberOfLines={1}>
            {photoSpeciesName(item.species_data)}
          </Text>
        </View>
      </Pressable>
    );
  };

  // Two buttons side by side rather than one inside the other: iOS folds a
  // nested one into its parent, and it is lost to VoiceOver and Maestro.
  const renderMissing = (item: PhotoMissingItem) => (
    <View style={styles.missingRow}>
      <Pressable
        testID={`photo-missing-row-${item.species_data.id}`}
        style={({ pressed }) => [styles.missingText, pressed && styles.pressed]}
        onPress={() => openObservations(item)}
        accessibilityRole="button"
      >
        <Text style={styles.missingName} numberOfLines={1}>
          {photoSpeciesName(item.species_data)}
        </Text>
        <Text style={styles.missingMeta}>
          {t("photo_missing_seen_times", { count: item.observations_count })}
          {item.last_seen ? ` · ${formatDateLong(item.last_seen)}` : ""}
        </Text>
      </Pressable>
      {/* A taxon without a page of its own (a subspecies) has no segment. */}
      {!!item.species_data.segment && (
        <Pressable
          testID={`photo-missing-species-${item.species_data.id}`}
          style={({ pressed }) => [
            styles.missingSpecies,
            pressed && styles.pressed,
          ]}
          onPress={() =>
            openSpecies(item.species_data.segment, "photo_collection")
          }
          accessibilityRole="button"
          accessibilityLabel={t("species_single")}
        >
          <Ionicons
            name="information-circle-outline"
            size={22}
            color={Colors.textSecondary}
          />
        </Pressable>
      )}
    </View>
  );

  // A link always names the owner, one's own collection included. Someone
  // else's private one never gets here: the server answers 404.
  const ownerId = profileId ?? profile?.user;
  const isPrivate = isOwn && !!profile?.private;

  // For those who added their photos before the question existed: the sheet
  // only comes up after a new one (useCatalogPhotosConsent).
  const { needsAnswer, answer } = useCatalogPhotosConsent();
  const showConsent = isOwn && needsAnswer && !!page?.photographed_count;

  const headerRightEnd = useMemo(
    () => [
      shareButton({
        // The "not photographed" tab is for the owner alone: a link would
        // open the other one, so there is nothing to share from here.
        condition: tab === "photographed" && ownerId != null,
        onPress: () => {
          if (ownerId == null) return;
          void sharePhotoCollection(
            { id: ownerId, private: isPrivate },
            t,
            currentFilters,
            currentSort,
          );
        },
      }),
    ],
    [t, tab, ownerId, isPrivate, currentFilters, currentSort],
  );

  const listHeader =
    tab === "missing" ? (
      <Text style={styles.hint}>{t("photo_missing_hint")}</Text>
    ) : (
      <View style={styles.header} testID="photo-collection-header">
        <Text style={styles.headerCount}>
          {t("photo_collection_species_count", {
            count: page?.photographed_count ?? 0,
          })}
        </Text>
        {page?.rank != null && (
          <Text style={styles.headerRank}>
            {t("photo_collection_rank", { rank: page.rank })}
          </Text>
        )}
        {showConsent && (
          <CatalogPhotosCard
            onAnswer={(allowed) => {
              void answer(allowed, "collection");
            }}
          />
        )}
      </View>
    );

  const noItems =
    tab === "missing"
      ? {
          icon: "checkmark-circle-outline" as const,
          // Both lists empty means nothing was seen at all — "everything is
          // photographed" would be praise for nothing.
          message: page?.photographed_count
            ? t("photo_missing_empty")
            : t("photo_missing_no_observations"),
        }
      : isOwn
        ? {
            icon: "camera-outline" as const,
            message: t("photo_collection_empty_own"),
            actions: [
              {
                label: t("add_observation"),
                onPress: () =>
                  navigation.navigate("ObservationEditor", {
                    // undefined, not null — see ObservationsScreen.
                    defaultTerritory: currentFilters?.territory ?? undefined,
                    returnMode: "back",
                  }),
              },
            ],
          }
        : {
            icon: "camera-outline" as const,
            message: t("photo_collection_empty"),
          };

  const tabOptions: TabOption<PhotoCollectionTab>[] = [
    {
      value: "photographed",
      icon: "camera",
      iconInactive: "camera-outline",
      labelKey: t("photo_collection_tab_photographed"),
      count: page?.photographed_count,
    },
    {
      value: "missing",
      icon: "eye",
      iconInactive: "eye-outline",
      labelKey: t("photo_collection_tab_missing"),
      count: page?.missing_count ?? undefined,
    },
  ];

  // The viewer is a native modal over the whole app: it has to go before the
  // next screen is pushed, or that screen opens underneath it.
  const leaveViewer = (index: number, go: (item: PhotoCollectionItem) => void) => {
    const item = viewer.items[index];
    closeViewer();
    if (item) go(item);
  };

  return (
    <>
      <ListScreen<PhotoCollectionRow, "PhotoCollection">
        route={route}
        fetchFunction={fetchPage}
        // Whose collection it is lives in fetchPage's closure.
        queryKeyExtra={String(profileId ?? "me")}
        errorTitle={t("photo_collection_unavailable")}
        title={isOwn ? t("my_photo_collection") : t("photo_collection")}
        allowedFilters={["territory", "date"]}
        showSearch
        sortKey={tab === "missing" ? "PhotoCollectionMissing" : "PhotoCollection"}
        arrangeItems={arrangeItems}
        sectionsForSort={
          tab === "photographed" ? photoCollectionSections : undefined
        }
        onFiltersChange={async (val) => setCurrentFilters(val)}
        onSortChange={async (val) => setCurrentSort(val)}
        headerRightEnd={headerRightEnd}
        onFirstPageData={handleFirstPage}
        // The counts are on the tabs and in the list header.
        showHeaderBadge={false}
        getItemId={(row) => `${row.kind}-${row.species_data.id}`}
        renderItem={({ item }) =>
          item.kind === "missing" ? renderMissing(item) : renderTile(item)
        }
        numColumns={tab === "missing" ? 1 : COLUMNS}
        listHeader={listHeader}
        noItems={noItems}
        noItemsWhenFiltered
        bottomEl={
          isOwn ? (
            <Tabs tabOptions={tabOptions} tabsMode={tab} setTabsMode={setTab} />
          ) : undefined
        }
      />
      <PhotoViewerModal
        visible={viewer.visible}
        photos={viewer.items.map((item) => ({
          uri: `${Config.mediaUrl}/${item.photo?.image ?? ""}`,
          credit: [photoSpeciesName(item.species_data), formatDateLong(item.date)]
            .filter(Boolean)
            .join(" · "),
        }))}
        initialIndex={viewer.index}
        photosKey={String(viewer.framesOf ?? "collection")}
        onClose={closeViewer}
        actions={[
          {
            label: (index) =>
              t("photo_all_frames", {
                total: viewer.items[index]?.photos_count,
              }),
            icon: "images-outline",
            testID: "photo-viewer-frames",
            loading: framesLoading,
            isVisible: (index) =>
              isOwn &&
              viewer.framesOf === null &&
              (viewer.items[index]?.photos_count ?? 0) > 1,
            onPress: openFrames,
          },
          {
            label: t("photo_make_cover"),
            icon: "star-outline",
            testID: "photo-viewer-make-cover",
            loading: coverMutation.isPending,
            isVisible: (index) => viewer.framesOf !== null && !isCover(index),
            onPress: makeCover,
          },
          {
            label: t("photo_is_cover"),
            icon: "star",
            testID: "photo-viewer-is-cover",
            disabled: true,
            isVisible: (index) => viewer.framesOf !== null && isCover(index),
            onPress: () => {},
          },
          {
            label: t("species_single"),
            icon: "information-circle-outline",
            testID: "photo-viewer-species",
            // A taxon without a page of its own (a subspecies) has no segment.
            isVisible: (index) => !!viewer.items[index]?.species_data.segment,
            onPress: (index) =>
              leaveViewer(index, (item) =>
                openSpecies(item.species_data.segment, "photo_collection"),
              ),
          },
          {
            label: t("observation"),
            icon: "binoculars-outline",
            testID: "photo-viewer-observation",
            isVisible: (index) => viewer.items[index]?.observation_id != null,
            onPress: (index) =>
              leaveViewer(index, (item) => {
                if (item.observation_id == null) return;
                navigation.navigate(
                  isOwn ? "ObservationDetail" : "CommunityDetail",
                  { observationId: item.observation_id },
                );
              }),
          },
        ]}
      />
    </>
  );
};

export default PhotoCollectionScreen;

const stylesFn = (Colors: ThemeColors) =>
  StyleSheet.create({
    header: {
      paddingVertical: 8,
    },
    headerCount: {
      fontSize: 18,
      fontWeight: "600",
      color: Colors.textMain,
    },
    headerRank: {
      marginTop: 2,
      fontSize: 13,
      color: Colors.textSecondary,
    },
    // Fills the grid cell ItemsList gives it.
    tile: {
      width: "100%",
      aspectRatio: 1,
      borderRadius: 8,
      overflow: "hidden",
      backgroundColor: Colors.primary100,
    },
    tileImage: {
      width: "100%",
      height: "100%",
    },
    placeholder: {
      justifyContent: "center",
      alignItems: "center",
      gap: 4,
    },
    placeholderText: {
      fontSize: 10,
      color: Colors.textSecondary,
    },
    framesBadge: {
      position: "absolute",
      top: 4,
      right: 4,
      flexDirection: "row",
      alignItems: "center",
      gap: 3,
      paddingHorizontal: 5,
      paddingVertical: 2,
      borderRadius: 8,
      backgroundColor: "rgba(0,0,0,0.45)",
    },
    caption: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      paddingHorizontal: 4,
      paddingVertical: 2,
      // A dark scrim in both themes, like the remove button over photo tiles
      // in ObservationPhotos — the caption sits on an arbitrary photo.
      backgroundColor: "rgba(0,0,0,0.45)",
    },
    captionText: {
      fontSize: 10,
      color: "#fff",
    },
    missingRow: {
      flexDirection: "row",
      alignItems: "center",
      marginBottom: 4,
      borderRadius: 12,
      backgroundColor: Colors.primary100,
    },
    pressed: {
      opacity: 0.85,
    },
    missingText: {
      flex: 1,
      paddingVertical: 12,
      paddingLeft: 12,
    },
    missingSpecies: {
      alignSelf: "stretch",
      justifyContent: "center",
      paddingHorizontal: 12,
    },
    missingName: {
      fontSize: 15,
      color: Colors.textMain,
    },
    missingMeta: {
      marginTop: 2,
      fontSize: 12,
      color: Colors.textSecondary,
    },
    hint: {
      paddingVertical: 8,
      fontSize: 13,
      color: Colors.textSecondary,
    },
  });

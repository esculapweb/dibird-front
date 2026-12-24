import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import Layout from "../components/ui/Layout";
import Tabs from "../components/ui/Tabs";
import LoadingOverlay from "../components/ui/LoadingOverlay";
import ErrorOverlay from "../components/Error/ErrorOverlay";
import PhotoViewerModal from "../components/ui/PhotoViewerModal";
import { Config } from "../constants/config";
import { useFilters } from "../store/filters-context";
import { useLanguage } from "../store/language-context";
import { useTheme, ThemeColors } from "../store/theme-context";
import { useOpenSpecies } from "../hooks/useOpenSpecies";
import { useContentWidth } from "../hooks/useContentWidth";
import { track } from "../services/analytics";
import { formatDateLong } from "../util/helpers";
import {
  fetchPhotoCollection,
  fetchPhotoCollectionMissing,
} from "../util/fetches";
import {
  AppStackNavigationProp,
  AppStackRouteProp,
  PhotoCollectionItem,
  PhotoMissingItem,
  TabOption,
} from "../types";

type CollectionTab = "photographed" | "missing";

const COLUMNS = 3;
const GAP = 4;
const H_PAD = 12;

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
  const { language } = useLanguage();
  const { territory, date } = useFilters();
  const openSpecies = useOpenSpecies();
  // Layout caps the content at useContentWidth() on tablets; sizing tiles off
  // the window width overflowed that cap and clipped the third column on iPad.
  const width = useContentWidth();

  const profileId = route.params?.profileId;
  const isOwn = profileId == null;
  const [tab, setTab] = useState<CollectionTab>("photographed");
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  const filters = useMemo(() => ({ territory, date }), [territory, date]);

  useEffect(() => {
    track("photo_collection_viewed", { own: isOwn });
  }, [isOwn]);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: isOwn ? t("my_photo_collection") : t("photo_collection"),
    });
  }, [navigation, isOwn, t]);

  // `language` is in both keys: species names come localized from the server
  // (see the React Query rule in CLAUDE.md).
  const collection = useQuery({
    queryKey: ["PhotoCollection", profileId ?? "me", filters, language],
    queryFn: () => fetchPhotoCollection(profileId, filters),
  });

  const missing = useQuery({
    queryKey: ["PhotoCollectionMissing", filters, language],
    queryFn: () => fetchPhotoCollectionMissing(filters),
    enabled: isOwn && tab === "missing",
  });

  const items = collection.data?.results ?? [];
  // The viewer pages through the frames that can actually be shown; a hidden
  // tile (someone else's private observation) has nothing to open.
  const viewable = items.filter((item) => item.photo);

  const tileSize = (width - H_PAD * 2 - GAP * (COLUMNS - 1)) / COLUMNS;

  const tabOptions: TabOption<CollectionTab>[] = [
    {
      value: "photographed",
      icon: "camera",
      iconInactive: "camera-outline",
      labelKey: t("photo_collection_tab_photographed"),
      count: collection.data?.count,
    },
    {
      value: "missing",
      icon: "eye",
      iconInactive: "eye-outline",
      labelKey: t("photo_collection_tab_missing"),
      count: missing.data?.count,
    },
  ];

  const header = (
    <View style={styles.header} testID="photo-collection-header">
      <Text style={styles.headerCount}>
        {t("photo_collection_species_count", {
          count: collection.data?.count ?? 0,
        })}
      </Text>
      {collection.data?.rank != null && (
        <Text style={styles.headerRank}>
          {t("photo_collection_rank", { rank: collection.data.rank })}
        </Text>
      )}
    </View>
  );

  const renderTile = ({ item }: { item: PhotoCollectionItem }) => {
    const uri = item.photo?.thumbnail
      ? `${Config.mediaUrl}/${item.photo.thumbnail}`
      : null;

    return (
      <Pressable
        testID={`photo-collection-tile-${item.species_data.id}`}
        style={[styles.tile, { width: tileSize, height: tileSize }]}
        onPress={() => {
          const position = viewable.indexOf(item);
          if (position >= 0) setViewerIndex(position);
        }}
        onLongPress={() =>
          item.species_data.segment &&
          openSpecies(item.species_data.segment, "photo_collection")
        }
      >
        {uri ? (
          <Image source={{ uri }} style={styles.tileImage} contentFit="cover" />
        ) : (
          <View style={[styles.tileImage, styles.placeholder]}>
            <Ionicons name="lock-closed-outline" size={22} color={Colors.textSecondary} />
            <Text style={styles.placeholderText}>{t("photo_hidden")}</Text>
          </View>
        )}
        <View style={styles.caption}>
          <Text style={styles.captionText} numberOfLines={1}>
            {item.species_data.name_lang ?? item.species_data.name_latin}
          </Text>
        </View>
      </Pressable>
    );
  };

  const renderMissing = ({ item }: { item: PhotoMissingItem }) => (
    <Pressable
      testID={`photo-missing-row-${item.species_data.id}`}
      style={({ pressed }) => [styles.missingRow, pressed && styles.pressed]}
      onPress={() =>
        item.species_data.segment &&
        openSpecies(item.species_data.segment, "photo_collection")
      }
    >
      <View style={styles.missingText}>
        <Text style={styles.missingName} numberOfLines={1}>
          {item.species_data.name_lang ?? item.species_data.name_latin}
        </Text>
        <Text style={styles.missingMeta}>
          {t("photo_missing_seen_times", { count: item.observations_count })}
          {item.last_seen ? ` · ${formatDateLong(item.last_seen)}` : ""}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={Colors.textSecondary} />
    </Pressable>
  );

  const active = tab === "missing" ? missing : collection;

  let body;
  if (active.isLoading) {
    body = <LoadingOverlay />;
  } else if (active.isError) {
    body = (
      <ErrorOverlay
        title={t("photo_collection_unavailable")}
        message={t("something_went_wrong")}
        onPress={async () => {
          await active.refetch();
        }}
      />
    );
  } else if (tab === "missing") {
    // Separate keys for the two tabs: without them React keeps one FlatList
    // instance across the switch and only changes numColumns (3 → 1), which
    // FlatList refuses ("Changing numColumns on the fly is not supported") —
    // it happens once both tabs are loaded and no loading state sits between.
    body = (
      <FlatList
        key="missing"
        data={missing.data?.results ?? []}
        keyExtractor={(item) => String(item.species_data.id)}
        renderItem={renderMissing}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <Text style={styles.hint}>{t("photo_missing_hint")}</Text>
        }
        ListEmptyComponent={
          <Text style={styles.empty}>{t("photo_missing_empty")}</Text>
        }
      />
    );
  } else {
    body = (
      <FlatList
        key="photographed"
        data={items}
        keyExtractor={(item) => String(item.species_data.id)}
        renderItem={renderTile}
        numColumns={COLUMNS}
        columnWrapperStyle={styles.columns}
        contentContainerStyle={styles.list}
        ListHeaderComponent={header}
        ListEmptyComponent={
          <Text style={styles.empty}>
            {isOwn ? t("photo_collection_empty_own") : t("photo_collection_empty")}
          </Text>
        }
      />
    );
  }

  return (
    <Layout
      bottom={
        isOwn ? (
          <Tabs tabOptions={tabOptions} tabsMode={tab} setTabsMode={setTab} />
        ) : undefined
      }
    >
      {body}
      <PhotoViewerModal
        visible={viewerIndex !== null}
        photos={viewable.map((item) => ({
          uri: `${Config.mediaUrl}/${item.photo?.image ?? ""}`,
          credit: item.species_data.name_lang ?? null,
        }))}
        initialIndex={viewerIndex ?? 0}
        onClose={() => setViewerIndex(null)}
      />
    </Layout>
  );
};

export default PhotoCollectionScreen;

const stylesFn = (Colors: ThemeColors) =>
  StyleSheet.create({
    list: {
      paddingHorizontal: H_PAD,
      paddingBottom: 24,
    },
    columns: {
      gap: GAP,
      marginBottom: GAP,
    },
    header: {
      paddingVertical: 12,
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
    tile: {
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
      paddingVertical: 12,
      paddingHorizontal: 12,
      marginBottom: 4,
      borderRadius: 12,
      backgroundColor: Colors.primary100,
    },
    pressed: {
      opacity: 0.85,
    },
    missingText: {
      flex: 1,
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
      paddingVertical: 12,
      fontSize: 13,
      color: Colors.textSecondary,
    },
    empty: {
      paddingVertical: 32,
      textAlign: "center",
      color: Colors.textSecondary,
    },
  });

import { StyleSheet, Text, View, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { useNavigation } from "@react-navigation/native";

import { useTheme, ThemeColors } from "../../store/theme-context";
import { useFilters } from "../../store/filters-context";
import { useLanguage } from "../../store/language-context";
import { fetchPhotoCollection } from "../../util/fetches";
import { photoRatingTitle } from "../../util/photoRatingTitle";
import { StaleTime } from "../../constants/staleTime";
import { AppStackNavigationProp } from "../../types";

const H_PAD = 16;

// Photo year on the main screen (PHOTO_YEAR_PLAN.md). A card of its own rather
// than a seventh tile in Sections: the tiles are a 3×2 grid, and a new feature
// has to be seen, not found at the bottom. Same shape as CatalogCard.
//
// Same request and shared filters as PhotoCollectionScreen, but a cache entry
// of its own: that screen keeps both of its lists in one paged query. A failure
// is not shown: the card falls back to its teaser line, the feature is still
// one tap away.
const PhotoYearCard = () => {
  const navigation = useNavigation<AppStackNavigationProp>();
  const { t } = useTranslation();
  const { Colors } = useTheme();
  const styles = stylesFn(Colors);
  const { language } = useLanguage();
  const { territory, date } = useFilters();
  const filters = { territory, date };

  const { data } = useQuery({
    queryKey: ["PhotoCollection", "me", filters, language],
    queryFn: () => fetchPhotoCollection(undefined, filters),
    staleTime: StaleTime.ONE_HOUR,
  });

  const count = data?.count ?? 0;
  const subtitle =
    count > 0
      ? [
          t("photo_collection_species_count", { count }),
          data?.rank != null
            ? t("photo_collection_rank", { rank: data.rank })
            : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : t("photo_year_card_teaser");

  return (
    <TouchableOpacity
      style={styles.card}
      activeOpacity={0.85}
      onPress={() => navigation.navigate("PhotoRating")}
      testID="photo-year-card"
    >
      <View style={styles.header}>
        <Ionicons name="camera" size={22} color={Colors.main100} />
        <View style={styles.titles}>
          <Text style={styles.title} testID="photo-year-card-title">
            {photoRatingTitle(date, t)}
          </Text>
          <Text style={styles.subtitle} testID="photo-year-card-subtitle">
            {subtitle}
          </Text>
        </View>
        <Ionicons
          name="chevron-forward"
          size={20}
          color={Colors.textSecondary}
        />
      </View>

      <View style={styles.actions}>
        <TouchableOpacity
          style={styles.action}
          onPress={() => navigation.navigate("PhotoRating")}
          testID="photo-year-card-rating"
        >
          <Ionicons name="trophy" size={16} color={Colors.main100} />
          <Text style={styles.actionText}>{t("rating")}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.action}
          onPress={() => navigation.navigate("PhotoCollection", {})}
          testID="photo-year-card-collection"
        >
          <Ionicons name="images" size={16} color={Colors.main100} />
          <Text style={styles.actionText}>{t("my_photo_collection")}</Text>
        </TouchableOpacity>
      </View>
    </TouchableOpacity>
  );
};

export default PhotoYearCard;

const stylesFn = (Colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      marginHorizontal: H_PAD,
      marginBottom: 12,
      padding: 14,
      borderRadius: 14,
      backgroundColor: Colors.primary100,
    },
    header: { flexDirection: "row", alignItems: "center", gap: 10 },
    titles: { flex: 1 },
    title: {
      fontSize: 15,
      fontWeight: "600",
      color: Colors.textMain,
    },
    subtitle: {
      fontSize: 12,
      color: Colors.textSecondary,
      marginTop: 1,
    },
    actions: { flexDirection: "row", gap: 8, marginTop: 12 },
    // Wider for the longer label, not equal halves: "My photo collection" in
    // Russian did not fit into a half of a 375pt screen.
    action: {
      flexGrow: 1,
      flexShrink: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      paddingVertical: 10,
      paddingHorizontal: 10,
      borderRadius: 10,
      backgroundColor: Colors.main300,
    },
    actionText: {
      flexShrink: 1,
      fontSize: 13,
      fontWeight: "600",
      color: Colors.main100,
    },
  });

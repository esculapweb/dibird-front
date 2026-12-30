import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";

import PhotoViewerModal from "../ui/PhotoViewerModal";
import { BirdSVG } from "../ui/Svgs";
import { useIsCompactHeight } from "../../hooks/useIsCompactHeight";
import { useModeration } from "../../hooks/useModeration";
import { useProfile } from "../../store/profile-context";
import { useTheme, ThemeColors } from "../../store/theme-context";
import { resolveTaxonImage } from "../../util/taxonomy";
import {
  AppStackNavigationProp,
  SpeciesGalleryPhoto,
  SpeciesUserPhoto,
} from "../../types";

// Photos at the top of the species page: Flickr and DiBird users together, in
// the order set in the admin (PHOTO_YEAR_PLAN.md). A user's photo has another
// person behind it, so it alone offers an observation to open and a way to
// complain.
const SpeciesGallery = ({ photos }: { photos: SpeciesGalleryPhoto[] }) => {
  const { t } = useTranslation();
  const { Colors } = useTheme();
  const styles = stylesFn(Colors);
  const isCompactHeight = useIsCompactHeight();
  const navigation = useNavigation<AppStackNavigationProp>();
  const { profile } = useProfile();
  const { report } = useModeration();
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  if (photos.length === 0)
    return (
      <View style={styles.placeholder} testID="species-photo-placeholder">
        <BirdSVG size={64} color={Colors.textSecondary} />
      </View>
    );

  const userPhoto = (index: number): SpeciesUserPhoto | null => {
    const photo = photos[index];
    return photo?.source === "user" ? photo : null;
  };
  const isOwn = (photo: SpeciesUserPhoto) => photo.profile_id === profile?.user;

  // The viewer is a native modal over the whole app: it has to go before the
  // next screen or sheet, or that one opens underneath it.
  const leaveViewer = (index: number, go: (photo: SpeciesUserPhoto) => void) => {
    const photo = userPhoto(index);
    setViewerIndex(null);
    if (photo) go(photo);
  };

  return (
    <>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.gallery}
        contentContainerStyle={styles.galleryContent}
      >
        {photos.map((photo, i) => (
          <Pressable
            key={`${photo.image}-${i}`}
            // In phone landscape a 150pt gallery plus the header and
            // tabs filled the screen and pushed the tab content below it.
            style={[styles.photoWrap, isCompactHeight && styles.photoWrapCompact]}
            onPress={() => setViewerIndex(i)}
            testID={`species-photo-${i}`}
          >
            <Image
              source={{ uri: resolveTaxonImage(photo.thumb) ?? undefined }}
              style={styles.photo}
              contentFit="cover"
              cachePolicy="disk"
            />
            {!!photo.author && (
              <View style={styles.photoCreditBar}>
                <Ionicons name="camera-outline" size={11} color="#fff" />
                <Text style={styles.photoCredit} numberOfLines={1}>
                  {photo.author}
                </Text>
              </View>
            )}
          </Pressable>
        ))}
      </ScrollView>

      <PhotoViewerModal
        visible={viewerIndex !== null}
        photos={photos.map((photo) => ({
          uri: resolveTaxonImage(photo.image) ?? "",
          credit: photo.author,
        }))}
        initialIndex={viewerIndex ?? 0}
        onClose={() => setViewerIndex(null)}
        // A guest has neither: the feed's screens and the complaint both need
        // an account.
        actions={
          profile
            ? [
                {
                  label: t("observation"),
                  icon: "binoculars-outline",
                  testID: "species-photo-observation",
                  isVisible: (index) => !!userPhoto(index),
                  onPress: (index) =>
                    leaveViewer(index, (photo) =>
                      navigation.navigate(
                        isOwn(photo) ? "ObservationDetail" : "CommunityDetail",
                        { observationId: photo.observation_id },
                      ),
                    ),
                },
                {
                  label: t("report_photo"),
                  icon: "flag-outline",
                  testID: "species-photo-report",
                  isVisible: (index) => {
                    const photo = userPhoto(index);
                    return !!photo && !isOwn(photo);
                  },
                  onPress: (index) =>
                    leaveViewer(index, (photo) => report({ photo: photo.photo_id })),
                },
              ]
            : undefined
        }
      />
    </>
  );
};

export default SpeciesGallery;

const stylesFn = (Colors: ThemeColors) =>
  StyleSheet.create({
    gallery: { marginHorizontal: -12, marginBottom: 12 },
    galleryContent: { paddingHorizontal: 12, gap: 8 },
    photoWrap: {
      width: 150,
      height: 150,
      borderRadius: 14,
      overflow: "hidden",
      backgroundColor: Colors.imageBg,
    },
    photoWrapCompact: { width: 100, height: 100 },
    photo: { width: "100%", height: "100%" },
    photoCreditBar: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      flexDirection: "row",
      alignItems: "center",
      gap: 3,
      paddingHorizontal: 6,
      paddingVertical: 4,
      backgroundColor: "rgba(0,0,0,0.45)",
    },
    photoCredit: { flex: 1, fontSize: 10, color: "#fff" },
    placeholder: {
      height: 150,
      borderRadius: 14,
      backgroundColor: Colors.primary200,
      justifyContent: "center",
      alignItems: "center",
      marginBottom: 12,
    },
  });

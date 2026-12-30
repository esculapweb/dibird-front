import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigation, useRoute } from "@react-navigation/native";

import ListScreen from "./ListScreen";
import { overflowButton } from "../components/ui/overflowMenu";
import { fetchPhotoRating } from "../util/fetches";
import { sharePhotoRating } from "../util/share";
import RatingCard from "../components/Rating/RatingCard";
import RatingKindSwitch from "../components/Rating/RatingKindSwitch";
import { useProfile } from "../store/profile-context";
import { useRatingCompareSelection } from "../hooks/useRatingCompareSelection";
import { track } from "../services/analytics";
import {
  AppStackNavigationProp,
  AppStackRouteProp,
  Filters,
  RatingItem,
} from "../types";

// Photo year: who has photographed the most species. The rule for which photo
// counts lives on the server (myapi/services/photo_rating.py) — this screen
// is the ordinary rating list pointed at another endpoint. See
// PHOTO_YEAR_PLAN.md.
const PhotoRatingScreen = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<AppStackNavigationProp>();
  const route = useRoute<AppStackRouteProp<"PhotoRating">>();
  const { profile } = useProfile();

  useEffect(() => {
    track("photo_rating_viewed");
  }, []);

  // Two photographers side by side — RatingsCompare with kind "photos".
  const { selectedIds, toggle, bottomEl } = useRatingCompareSelection("photos");

  const [currentFilters, setCurrentFilters] = useState<Filters | null>(null);
  const [currentSort, setCurrentSort] = useState<string | null>(null);

  // The collection opens on the slice this list shows, so its count and place
  // match the row that was tapped. Left to itself it would take the shared
  // filters, and those differ when the rating came with its own — from the
  // "you were overtaken" push (util/notificationRoute.ts).
  const openCollection = useCallback(
    (profileId?: number) => {
      // Empty before the list has loaded its filters and after "reset"; the
      // shared ones are right in both cases.
      const hasOwnSlice = Object.keys(currentFilters ?? {}).length > 0;
      navigation.navigate("PhotoCollection", {
        ...(profileId != null ? { profileId } : {}),
        ...(hasOwnSlice
          ? {
              filtersOverride: {
                territory: currentFilters?.territory ?? null,
                date: currentFilters?.date ?? null,
              },
            }
          : {}),
      });
    },
    [navigation, currentFilters],
  );

  const headerRightBeginning = useMemo(
    () => [
      {
        condition: true,
        icon: "images-outline" as const,
        onPress: () => openCollection(),
        accessibilityLabel: t("my_photo_collection"),
        testID: "photo-rating-my-collection",
      },
    ],
    [openCollection],
  );

  const headerRightEnd = useMemo(
    () => [
      overflowButton([
        {
          label: t("share"),
          icon: "share-social-outline",
          onPress: () => {
            void sharePhotoRating(currentFilters, currentSort);
          },
        },
      ]),
    ],
    [t, currentFilters, currentSort],
  );

  const noItems = {
    icon: "camera-outline" as const,
    message: t("photo_rating_empty"),
  };

  const renderItem = ({ item }: { item: RatingItem }) => (
    <RatingCard
      item={item}
      profile={profile}
      countIcon="camera-outline"
      isSelected={selectedIds.includes(item.profile_id)}
      onToggle={() => toggle(item.profile_id)}
      onPress={() =>
        // Own row → own collection, which also carries the "seen but not
        // photographed" tab.
        openCollection(
          profile?.user === item.profile_id ? undefined : item.profile_id,
        )
      }
    />
  );

  return (
    <ListScreen
      route={route}
      fetchFunction={fetchPhotoRating}
      errorTitle={t("rating_unavailable")}
      allowedFilters={["territory", "date"]}
      onFiltersChange={async (val) => setCurrentFilters(val)}
      onSortChange={async (val) => setCurrentSort(val)}
      renderItem={renderItem}
      getItemId={(item: RatingItem) => item.profile_id}
      noItems={noItems}
      // Fixed, like the ordinary rating's: the period is in the chip below.
      title={t("photo_rating")}
      topEl={<RatingKindSwitch value="photos" />}
      headerRightBeginning={headerRightBeginning}
      headerRightEnd={headerRightEnd}
      bottomEl={bottomEl}
    />
  );
};

export default PhotoRatingScreen;

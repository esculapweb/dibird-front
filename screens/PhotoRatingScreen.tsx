import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigation, useRoute } from "@react-navigation/native";

import ListScreen from "./ListScreen";
import { fetchPhotoRating } from "../util/fetches";
import RatingCard from "../components/Rating/RatingCard";
import RatingKindSwitch from "../components/Rating/RatingKindSwitch";
import { useProfile } from "../store/profile-context";
import { useFilters } from "../store/filters-context";
import { useRatingCompareSelection } from "../hooks/useRatingCompareSelection";
import { photoRatingTitle } from "../util/photoRatingTitle";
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
  const { date: sharedDate } = useFilters();
  // The filters the list actually applies (a deep link can override the
  // shared ones); until ListScreen reports them, the shared period.
  const [currentFilters, setCurrentFilters] = useState<Filters | null>(null);
  const title = photoRatingTitle(
    currentFilters ? currentFilters.date : sharedDate,
    t,
  );

  useEffect(() => {
    track("photo_rating_viewed");
  }, []);

  // Two photographers side by side — RatingsCompare with kind "photos".
  const { selectedIds, toggle, bottomEl } = useRatingCompareSelection("photos");

  const headerRightBeginning = useMemo(
    () => [
      {
        condition: true,
        icon: "images-outline" as const,
        onPress: () => navigation.navigate("PhotoCollection", {}),
        testID: "photo-rating-my-collection",
      },
    ],
    [navigation],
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
        navigation.navigate(
          "PhotoCollection",
          // Own row → own collection, which also carries the "seen but not
          // photographed" tab.
          profile?.user === item.profile_id ? {} : { profileId: item.profile_id },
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
      renderItem={renderItem}
      getItemId={(item: RatingItem) => item.profile_id}
      noItems={noItems}
      title={title}
      topEl={<RatingKindSwitch value="photos" />}
      headerRightBeginning={headerRightBeginning}
      bottomEl={bottomEl}
    />
  );
};

export default PhotoRatingScreen;

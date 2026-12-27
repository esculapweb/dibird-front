import { useCallback, useEffect, useMemo, useState } from "react";
import { Share, Platform } from "react-native";
import { useTranslation } from "react-i18next";
import { useNavigation, useRoute } from "@react-navigation/native";

import ListScreen from "./ListScreen";
import { overflowButton } from "../components/ui/overflowMenu";
import { fetchRating } from "../util/fetches";
import RatingCard from "../components/Rating/RatingCard";
import RatingKindSwitch from "../components/Rating/RatingKindSwitch";
import { useFilters } from "../store/filters-context";
import { useProfile } from "../store/profile-context";
import { useRatingCompareSelection } from "../hooks/useRatingCompareSelection";
import { buildShareUrl } from "../util/helpers";
import { track } from "../services/analytics";
import {
  AppStackNavigationProp,
  AppStackRouteProp,
  RatingItem,
  Filters
} from "../types";

const RatingScreen = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<AppStackNavigationProp>();
  const route = useRoute<AppStackRouteProp<"Rating">>();

  useEffect(() => {
    track("rating_viewed");
  }, []);

  const { territory } = useFilters();
  const [currentFilters, setCurrentFilters] = useState<Filters | null>(null);
  const [currentSort, setCurrentSort] = useState<string | null>(null);

  const { profile } = useProfile();
  const {
    selectedIds,
    toggle: handleToggle,
    bottomEl,
  } = useRatingCompareSelection("observations");

  const handleAdd = useCallback(async () => {
    // undefined, not null — see ObservationsScreen: it lets the editor fall
    // back to the last saved/profile country instead of opening empty.
    const defaultTerritory = currentFilters?.territory ?? territory ?? undefined;
    const defaultPlace = currentFilters?.place ?? null;
    const defaultSpecies = currentFilters?.species ?? null;
    navigation.navigate("ObservationEditor", {
      defaultTerritory,
      defaultPlace,
      defaultSpecies,
    });
  }, [navigation, currentFilters, territory]);

  const handleShare = useCallback(async () => {
    const url = buildShareUrl("users/", currentFilters, currentSort);
    track("share_tapped", { type: "rating" });
    await Share.share(Platform.OS === "ios" ? { url } : { message: url });
  }, [currentFilters, currentSort]);

  const headerRightEnd = useMemo(
    () => [
      overflowButton([
        {
          label: t("share"),
          icon: "share-social-outline",
          onPress: () => {
            void handleShare();
          },
        },
      ]),
    ],
    [t, handleShare],
  );

  const noItems = {
    icon: "trophy-outline" as const,
    message: t("no_rating_yet"),
    actions: [{ label: t("add_first_observation"), onPress: handleAdd }],
  };

  const renderItem = ({ item }: { item: RatingItem }) => (
    <RatingCard
      item={item}
      isSelected={selectedIds.includes(item.profile_id)}
      onToggle={() => handleToggle(item.profile_id)}
      profile={profile}
    />
  );

  return (
    <ListScreen
      route={route}
      fetchFunction={fetchRating}
      errorTitle={t("rating_unavailable")}
      allowedFilters={["territory", "date"]}
      onFiltersChange={async (val) => setCurrentFilters(val)}
      onSortChange={async (val) => setCurrentSort(val)}
      renderItem={renderItem}
      getItemId={(item: RatingItem) => item.profile_id}
      noItems={noItems}
      title={t("rating")}
      headerRightEnd={headerRightEnd}
      topEl={<RatingKindSwitch value="observations" />}
      bottomEl={bottomEl}
    />
  );
};

export default RatingScreen;

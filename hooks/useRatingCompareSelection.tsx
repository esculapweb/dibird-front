import { useCallback, useState } from "react";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import Toast from "react-native-toast-message";

import FlatButtonBottom from "../components/ui/FlatButtonBottom";
import { useTheme } from "../store/theme-context";
import { AppStackNavigationProp, RatingKind } from "../types";

// Picking two rows of a rating to compare. Shared by the ordinary rating and
// the photo year (PHOTO_YEAR_PLAN.md), which differ only in what they compare:
// `kind` goes into RatingsCompare as is.
export const useRatingCompareSelection = (kind: RatingKind) => {
  const { t } = useTranslation();
  const { Colors } = useTheme();
  const navigation = useNavigation<AppStackNavigationProp>();
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  const toggle = useCallback((profileId: number) => {
    setSelectedIds((prev) => {
      const isSelected = prev.includes(profileId);
      if (isSelected) return prev.filter((id) => id !== profileId);

      if (prev.length >= 2) {
        Toast.show({
          type: "info",
          text1: t("selection_limit"),
          text2: t("you_can_only_compare_two_profiles"),
        });
        return prev;
      }

      return [...prev, profileId];
    });
  }, []);

  const handleCompare = useCallback(() => {
    if (selectedIds.length < 2) return;
    const [profile1, profile2] = selectedIds;
    navigation.navigate(
      "RatingsCompare",
      kind === "photos"
        ? { profile1, profile2, kind }
        : { profile1, profile2 },
    );
  }, [selectedIds, kind]);

  const bottomEl =
    selectedIds.length == 2 ? (
      <FlatButtonBottom onPress={handleCompare} icon="people-outline">
        {t("compare_ratings")}
      </FlatButtonBottom>
    ) : (
      <FlatButtonBottom textColor={Colors.textSecondary}>
        {t("select_two_for_comparison")}
      </FlatButtonBottom>
    );

  return { selectedIds, toggle, bottomEl };
};

import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";

import ViewSwitch from "../ui/ViewSwitch";
import { AppStackNavigationProp } from "../../types";

export type RatingKind = "observations" | "photos";

// Switches between the ordinary rating and the photo rating (PHOTO_YEAR_PLAN.md):
// the same list counted by seen or by photographed species. Two screens rather
// than one with a mode — each has its own endpoint, cache and header — so the
// switch replaces the route instead of pushing: flipping back and forth must
// not pile up screens under the back button. The filters are shared
// (filters-context), so the other list opens on the same country and period.
const RatingKindSwitch = ({ value }: { value: RatingKind }) => {
  const { t } = useTranslation();
  const navigation = useNavigation<AppStackNavigationProp>();

  return (
    <ViewSwitch
      options={[
        {
          value: "observations",
          label: t("rating_kind_observations"),
          icon: "binoculars-outline",
        },
        {
          value: "photos",
          label: t("rating_kind_photos"),
          icon: "camera-outline",
        },
      ]}
      value={value}
      onChange={(next) => {
        if (next === value) return;
        navigation.replace(next === "photos" ? "PhotoRating" : "Rating");
      }}
      testIDPrefix="rating-kind"
    />
  );
};

export default RatingKindSwitch;

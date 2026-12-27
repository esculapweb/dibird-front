import { DateFilter } from "../types";

// Name of the photo year card on the main screen for the period it shows
// (decision 2026-12-18, PHOTO_YEAR_PLAN.md). The rating screen's own header is
// always the neutral "Photo rating" (decision 2026-12-25). The period filter is shared by every screen, so the
// rating is often "all time" — and then it is no "photo year". A single
// calendar year (this one or a picked one) gets the year in the name, which
// sells the feature; any other period gets the neutral name.
//
// Takes `t` rather than calling i18n directly, so the title re-renders with
// the screen on a language switch.
export const photoRatingTitle = (
  date: DateFilter | null | undefined,
  t: (key: string, options?: Record<string, unknown>) => string,
): string => {
  const year =
    date?.type === "this_year"
      ? new Date().getFullYear()
      : date?.type === "year" && date.year
        ? date.year
        : null;

  return year != null ? t("photo_year_title", { year }) : t("photo_rating");
};

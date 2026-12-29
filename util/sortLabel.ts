// The one name of each order, the same in the line above a list and among the
// options it opens: whoever picks an option has to recognise it in the line.
// Hence "what: which way" ("Дата: сначала новые") — it reads on its own, with no
// title to lean on. Keyed by the value alone — a value means the same order on
// every screen that offers it. The orders the website offers in its own lists
// have to be here too: its links open in the app.
const SORT_LABEL_KEY: Record<string, string> = {
  name: "sort_name",
  "-name": "sort_name_desc",
  species_name: "sort_name",
  "-species_name": "sort_name_desc",
  ioc_id: "sort_taxonomic",
  "-ioc_id": "sort_taxonomic_desc",
  "-date_time": "sort_date_newest",
  date_time: "sort_date_oldest",
  "-seen,-date_time": "sort_date_newest",
  "-seen,date_time": "sort_date_oldest",
  "-created_at": "sort_date_newest",
  created_at: "sort_date_oldest",
  "-date": "sort_date_newest",
  date: "sort_date_oldest",
  distance: "sort_distance_nearest",
  "-distance": "sort_distance_farthest",
  "-favourite,name": "sort_favourites_first",
  "favourite,name": "sort_favourites_last",
  "-favourite": "sort_favourites_first",
  favourite: "sort_favourites_last",
  "-seen,name": "sort_seen_first",
  "seen,name": "sort_seen_last",
  "-diary_count": "sort_diaries_most",
  diary_count: "sort_diaries_fewest",
  "-species_count,name": "sort_species_most",
  "species_count,name": "sort_species_fewest",
  "-species_count": "sort_species_most",
  species_count: "sort_species_fewest",
  "-observation_count,name": "sort_observations_most",
  "observation_count,name": "sort_observations_fewest",
  "-observation_count": "sort_observations_most",
  observation_count: "sort_observations_fewest",
  "-observations": "sort_observations_most",
  observations: "sort_observations_fewest",
  "-last_update": "sort_updated_newest",
  last_update: "sort_updated_oldest",
};

// Null for an order the app has no name for. A list never runs on one: a link
// carrying it is treated as carrying none (useSyncedFilters, useScreenSort).
export const sortLabelKey = (
  sort: string | null | undefined,
): string | null => (sort ? (SORT_LABEL_KEY[sort] ?? null) : null);

// SORT_LABEL_KEY, resolved by the sort value at runtime — listed so
// `npm run i18n:extract` keeps them.
// t("sort_name")
// t("sort_name_desc")
// t("sort_taxonomic")
// t("sort_taxonomic_desc")
// t("sort_date_newest")
// t("sort_date_oldest")
// t("sort_distance_nearest")
// t("sort_distance_farthest")
// t("sort_favourites_first")
// t("sort_favourites_last")
// t("sort_seen_first")
// t("sort_seen_last")
// t("sort_species_most")
// t("sort_species_fewest")
// t("sort_diaries_most")
// t("sort_diaries_fewest")
// t("sort_observations_most")
// t("sort_observations_fewest")
// t("sort_updated_newest")
// t("sort_updated_oldest")

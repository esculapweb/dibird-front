import i18n from "../services/i18n";

export const sortOptionsList = (screen: string | undefined) => {
  switch (screen) {
    case "Stat":
    case "UserStat":
      return [
        { label: i18n.t("alphabetic"), value: "name" },
        { label: i18n.t("alphabetic_desc"), value: "-name" },
        { label: i18n.t("taxonomic"), value: "ioc_id" },
        { label: i18n.t("taxonomic_desc"), value: "-ioc_id" },
        { label: i18n.t("date_sort_desc"), value: "-seen,-date_time" },
        { label: i18n.t("date_sort"), value: "-seen,date_time" },
      ];

    case "Observations":
      return [
        { label: i18n.t("date_sort_desc"), value: "-date_time" },
        { label: i18n.t("date_sort"), value: "date_time" },
        { label: i18n.t("alphabetic"), value: "species_name" },
        { label: i18n.t("alphabetic_desc"), value: "-species_name" },
        { label: i18n.t("taxonomic"), value: "ioc_id" },
        { label: i18n.t("taxonomic_desc"), value: "-ioc_id" },
      ];
    case "DiaryDetail":
      return [
        { label: i18n.t("alphabetic"), value: "species_name" },
        { label: i18n.t("alphabetic_desc"), value: "-species_name" },
        { label: i18n.t("taxonomic"), value: "ioc_id" },
        { label: i18n.t("taxonomic_desc"), value: "-ioc_id" },
        { label: i18n.t("date_sort_desc"), value: "-created_at" },
        { label: i18n.t("date_sort"), value: "created_at" },
      ];

    case "Diaries":
      return [
        { label: i18n.t("date_sort_desc"), value: "-date_time" },
        { label: i18n.t("date_sort"), value: "date_time" },
        { label: i18n.t("observation_count"), value: "observation_count,name" },
        {
          label: i18n.t("observation_count_desc"),
          value: "-observation_count,name",
        },
      ];

    case "Places":
      return [
        { label: i18n.t("distance_asc"), value: "distance" },
        { label: i18n.t("distance_desc"), value: "-distance" },
        { label: i18n.t("alphabetic"), value: "name" },
        { label: i18n.t("alphabetic_desc"), value: "-name" },
        { label: i18n.t("favourite_asc"), value: "-favourite,name" },
        { label: i18n.t("favourite_desc"), value: "favourite,name" },
        { label: i18n.t("species_count_desc"), value: "-species_count,name" },
        { label: i18n.t("species_count"), value: "species_count,name" },
        {
          label: i18n.t("observation_count_desc"),
          value: "-observation_count,name",
        },
        { label: i18n.t("observation_count"), value: "observation_count,name" },
      ];

    case "Community":
      return [
        { label: i18n.t("date_sort_desc"), value: "-date_time" },
        { label: i18n.t("date_sort"), value: "date_time" },
        { label: i18n.t("distance_asc"), value: "distance" },
        { label: i18n.t("distance_desc"), value: "-distance" },
        { label: i18n.t("alphabetic"), value: "species_name" },
        { label: i18n.t("alphabetic_desc"), value: "-species_name" },
        { label: i18n.t("taxonomic"), value: "ioc_id" },
        { label: i18n.t("taxonomic_desc"), value: "-ioc_id" },
      ];

    case "PlacesDropdown":
      return [
        { label: i18n.t("distance_asc"), value: "distance" },
        { label: i18n.t("distance_desc"), value: "-distance" },
        { label: i18n.t("favourite_asc"), value: "-favourite,name" },
        { label: i18n.t("favourite_desc"), value: "favourite,name" },
        { label: i18n.t("alphabetic"), value: "name" },
        { label: i18n.t("alphabetic_desc"), value: "-name" },
      ];

    case "CountriesDropdown":
      return [
        { label: i18n.t("favourite_asc"), value: "-favourite,name" },
        { label: i18n.t("favourite_desc"), value: "favourite,name" },
        { label: i18n.t("alphabetic"), value: "name" },
        { label: i18n.t("alphabetic_desc"), value: "-name" },
      ];

    case "SpeciesDropdown":
      return [
        { label: i18n.t("seen_asc"), value: "-seen,name" },
        { label: i18n.t("seen_desc"), value: "seen,name" },
        { label: i18n.t("taxonomic"), value: "ioc_id" },
        { label: i18n.t("taxonomic_desc"), value: "-ioc_id" },
        { label: i18n.t("alphabetic"), value: "name" },
        { label: i18n.t("alphabetic_desc"), value: "-name" },
      ];

    // Photo year: the server orders it with the same keys as Rating.
    case "Rating":
    case "PhotoRating":
      return [
        { label: i18n.t("observation_count_desc"), value: "-observations" },
        { label: i18n.t("observation_count"), value: "observations" },
        { label: i18n.t("last_update_desc"), value: "-last_update" },
        { label: i18n.t("last_update_asc"), value: "last_update" },
      ];

    // The two tabs of the photo collection. Sorted in the app
    // (util/photoCollection.ts): both lists arrive whole.
    case "PhotoCollection":
      return [
        { label: i18n.t("date_sort_desc"), value: "-date" },
        { label: i18n.t("date_sort"), value: "date" },
        { label: i18n.t("alphabetic"), value: "name" },
        { label: i18n.t("alphabetic_desc"), value: "-name" },
        { label: i18n.t("taxonomic"), value: "ioc_id" },
        { label: i18n.t("taxonomic_desc"), value: "-ioc_id" },
      ];
    case "PhotoCollectionMissing":
      return [
        { label: i18n.t("observation_count_desc"), value: "-observations" },
        { label: i18n.t("observation_count"), value: "observations" },
        { label: i18n.t("date_sort_desc"), value: "-date" },
        { label: i18n.t("date_sort"), value: "date" },
        { label: i18n.t("alphabetic"), value: "name" },
        { label: i18n.t("alphabetic_desc"), value: "-name" },
        { label: i18n.t("taxonomic"), value: "ioc_id" },
        { label: i18n.t("taxonomic_desc"), value: "-ioc_id" },
      ];

    // The user's checklist laid out as a plain list ("Списком"). Sorted in
    // the app: the whole checklist arrives in one page, and the tree view it
    // switches from has no order of its own to keep — it is taxonomic by
    // definition. Not offered while the tree is on screen (allowSort).
    case "Checklist":
      return [
        { label: i18n.t("taxonomic"), value: "ioc_id" },
        { label: i18n.t("taxonomic_desc"), value: "-ioc_id" },
        { label: i18n.t("alphabetic"), value: "name" },
        { label: i18n.t("alphabetic_desc"), value: "-name" },
      ];

    // Every taxonomy list (orders/families/genera/species, and the species
    // grouped by genus inside a family) shares one saved preference.
    case "Taxonomy":
      return [
        { label: i18n.t("alphabetic"), value: "name" },
        { label: i18n.t("alphabetic_desc"), value: "-name" },
        { label: i18n.t("taxonomic"), value: "ioc_id" },
        { label: i18n.t("taxonomic_desc"), value: "-ioc_id" },
      ];

    // Countries/territories catalogue. `species_count` is the backend's
    // ordering over the precomputed per-territory counts (TerritoryFilterSet),
    // not something the app can sort locally.
    case "Territory":
      return [
        { label: i18n.t("alphabetic"), value: "name" },
        { label: i18n.t("alphabetic_desc"), value: "-name" },
        { label: i18n.t("species_count_desc"), value: "-species_count" },
        { label: i18n.t("species_count"), value: "species_count" },
      ];

    // Two countries side by side. Sorted in the app, not by the API: the
    // whole species list arrives in one response, and "ioc_id" is the order
    // the server already sent it in (see TerritoryCompareScreen).
    case "TerritoryCompare":
      return [
        { label: i18n.t("taxonomic"), value: "ioc_id" },
        { label: i18n.t("taxonomic_desc"), value: "-ioc_id" },
        { label: i18n.t("alphabetic"), value: "name" },
        { label: i18n.t("alphabetic_desc"), value: "-name" },
      ];

    case "RatingsCompare":
      return [
        { label: i18n.t("taxonomic"), value: "ioc_id" },
        { label: i18n.t("taxonomic_desc"), value: "-ioc_id" },
        { label: i18n.t("alphabetic"), value: "name" },
        { label: i18n.t("alphabetic_desc"), value: "-name" },
      ];

    case "TimezonesDropdown":
      return [{ label: "Default", value: "name" }];

    default:
      return [];
  }
};

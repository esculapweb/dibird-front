import i18n from "../services/i18n";
import { sortLabelKey } from "./sortLabel";

const named = (values: string[]) =>
  values.map((value) => ({
    // A value with no name would show as itself; the test keeps it from
    // getting that far.
    label: i18n.t(sortLabelKey(value) ?? value),
    value,
  }));

export const sortOptionsList = (screen: string | undefined) => {
  switch (screen) {
    case "Stat":
    case "UserStat":
      return named([
        "name",
        "-name",
        "ioc_id",
        "-ioc_id",
        "-seen,-date_time",
        "-seen,date_time",
      ]);

    case "Observations":
      return named([
        "-date_time",
        "date_time",
        "species_name",
        "-species_name",
        "ioc_id",
        "-ioc_id",
      ]);
    case "DiaryDetail":
      return named([
        "species_name",
        "-species_name",
        "ioc_id",
        "-ioc_id",
        "-created_at",
        "created_at",
      ]);

    case "Diaries":
      return named([
        "-date_time",
        "date_time",
        "observation_count,name",
        "-observation_count,name",
      ]);

    case "Places":
      return named([
        "distance",
        "-distance",
        "name",
        "-name",
        "-favourite,name",
        "favourite,name",
        "-species_count,name",
        "species_count,name",
        "-observation_count,name",
        "observation_count,name",
      ]);

    case "Community":
      return named([
        "-date_time",
        "date_time",
        "distance",
        "-distance",
        "species_name",
        "-species_name",
        "ioc_id",
        "-ioc_id",
      ]);

    case "PlacesDropdown":
      return named([
        "distance",
        "-distance",
        "-favourite,name",
        "favourite,name",
        "name",
        "-name",
      ]);

    case "CountriesDropdown":
      return named(["-favourite,name", "favourite,name", "name", "-name"]);

    case "SpeciesDropdown":
      return named([
        "-seen,name",
        "seen,name",
        "ioc_id",
        "-ioc_id",
        "name",
        "-name",
      ]);

    // Photo year: the server orders it with the same keys as Rating.
    case "Rating":
    case "PhotoRating":
      return named([
        "-observations",
        "observations",
        "-last_update",
        "last_update",
      ]);

    // The two tabs of the photo collection. Sorted in the app
    // (util/photoCollection.ts): both lists arrive whole.
    case "PhotoCollection":
      return named(["-date", "date", "name", "-name", "ioc_id", "-ioc_id"]);
    case "PhotoCollectionMissing":
      return named([
        "-observations",
        "observations",
        "-date",
        "date",
        "name",
        "-name",
        "ioc_id",
        "-ioc_id",
      ]);

    // The user's checklist laid out as a plain list ("Списком"). Sorted in
    // the app: the whole checklist arrives in one page, and the tree view it
    // switches from has no order of its own to keep — it is taxonomic by
    // definition. Not offered while the tree is on screen (allowSort).
    case "Checklist":
      return named(["ioc_id", "-ioc_id", "name", "-name"]);

    // Every taxonomy list (orders/families/genera/species, and the species
    // grouped by genus inside a family) shares one saved preference.
    case "Taxonomy":
      return named(["name", "-name", "ioc_id", "-ioc_id"]);

    // Countries/territories catalogue. `species_count` is the backend's
    // ordering over the precomputed per-territory counts (TerritoryFilterSet),
    // not something the app can sort locally.
    case "Territory":
      return named(["name", "-name", "-species_count", "species_count"]);

    // Two countries side by side. Sorted in the app, not by the API: the
    // whole species list arrives in one response, and "ioc_id" is the order
    // the server already sent it in (see TerritoryCompareScreen).
    case "TerritoryCompare":
      return named(["ioc_id", "-ioc_id", "name", "-name"]);

    case "RatingsCompare":
      return named(["ioc_id", "-ioc_id", "name", "-name"]);

    case "TimezonesDropdown":
      return [{ label: "Default", value: "name" }];

    default:
      return [];
  }
};

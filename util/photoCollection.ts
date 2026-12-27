import i18n from "../services/i18n";
import {
  ItemSection,
  PhotoCollectionRow,
  PhotoCollectionTab,
  PhotoSpeciesData,
} from "../types";

export const photoSpeciesName = (species: PhotoSpeciesData): string =>
  species.name_lang ?? species.name_latin ?? "";

const familySection = ({
  species_data: { family },
}: PhotoCollectionRow): ItemSection | null =>
  family
    ? { key: String(family.id), title: family.name_lang ?? family.name_latin }
    : null;

// The grid is split into families under the taxonomic sort only: any other
// order would scatter a family's species over the whole list.
export const photoCollectionSections = (sort: string | null) =>
  sort === "ioc_id" || sort === "-ioc_id" ? familySection : undefined;

const sortValue = (
  row: PhotoCollectionRow,
  field: string,
): string | number | null => {
  switch (field) {
    case "date":
      return (
        (row.kind === "photographed"
          ? (row.first_date ?? row.date)
          : row.last_seen) ?? null
      );
    case "observations":
      return row.kind === "missing" ? row.observations_count : null;
    case "ioc_id":
      return row.species_data.ioc_id ?? null;
    case "name":
      return photoSpeciesName(row.species_data) || null;
    default:
      return null;
  }
};

// One tab of the photo collection, searched and sorted on the device: the
// server sends both lists whole (see PhotoCollectionScreen). Order strings are
// the ones in sortOptionsList ("PhotoCollection", "PhotoCollectionMissing").
export const arrangePhotoCollection = (
  rows: PhotoCollectionRow[],
  tab: PhotoCollectionTab,
  sort: string | null,
  search: string,
): PhotoCollectionRow[] => {
  const needle = search.trim().toLowerCase();
  const visible = rows.filter(
    ({ kind, species_data }) =>
      kind === tab &&
      (!needle ||
        [species_data.name_lang, species_data.name_latin].some((name) =>
          name?.toLowerCase().includes(needle),
        )),
  );
  if (!sort) return visible;

  const desc = sort.startsWith("-");
  const field = sort.replace(/^-/, "");

  return visible.sort((a, b) => {
    const x = sortValue(a, field);
    const y = sortValue(b, field);
    // Rows without a value go last in either direction: someone else's hidden
    // photo has no date, and reversing must not put the placeholders on top.
    // Equal rows keep the server's order (the sort is stable).
    if (x === null || y === null) {
      return Number(x === null) - Number(y === null);
    }
    const order =
      typeof x === "string" && typeof y === "string"
        ? x.localeCompare(y, i18n.language)
        : Number(x) - Number(y);
    return desc ? -order : order;
  });
};

import { SpeciesItem } from "../types";

/**
 * Client-side species search shared by every list that filters species in
 * memory (the species picker, a territory checklist, territory comparison,
 * a taxon's descendants).
 *
 * A species is found by any of its names — Latin, English or Russian —
 * whatever the UI language is (Notion #497): someone with an English UI still
 * types "кукушка". The backend sends the per-language names next to the
 * localized one (`*_name_en` / `*_name_ru`); responses cached before it
 * started doing so simply lack them, and the search falls back to the names
 * that are there.
 *
 * ё in the query is meant: "щёгол" is the redshank (Щёголь), not the
 * goldfinch (щегол). Without ё the two letters are the same, so "королек"
 * finds "Королёк"; with ё a list is matched strictly first and only falls
 * back to the ё-insensitive match when nothing matched strictly — older names
 * are often written with е. Same rule as the backend search (api/search.py,
 * TaxonMetaFilterSet.filter_name in the Django repo).
 */

// Lowercase, ё → е (unless `keepYo`), accents stripped, hyphens and runs of
// spaces collapsed to a single space. "Пеночка-теньковка" is found by
// "пеночка теньковка", and "королек" by "Королёк".
export const normalizeSearchText = (value: string, keepYo = false): string => {
  const lower = value.toLowerCase();
  return (
    (keepYo ? lower : lower.replace(/ё/g, "е"))
      // NFD splits "é" into "e" + a combining accent, which is then dropped.
      // "й" and "ё" are split the same way ("и"/"е" + a mark); dropping the
      // mark would merge them with "и"/"е", so they are protected first.
      .replace(/й/g, "\u0000")
      .replace(/ё/g, "\u0001")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\u0000/g, "й")
      .replace(/\u0001/g, "ё")
      .replace(/[-‐‑‒–—\s]+/g, " ")
      .trim()
  );
};

type Names = readonly (string | null | undefined)[];

const matches = (query: string, names: Names, keepYo: boolean): boolean => {
  const needle = normalizeSearchText(query, keepYo);
  if (!needle) return true;
  return names.some(
    (name) => !!name && normalizeSearchText(name, keepYo).includes(needle),
  );
};

// True when the query is empty or is a substring of any of the names, ё and
// е being the same letter. Missing names (null/undefined/"") are skipped.
// For a list, use createSearchMatcher — it also honours ё in the query.
export const matchesSearch = (query: string, names: Names): boolean =>
  matches(query, names, false);

/**
 * The search predicate for one list: strict about ё when the query has it and
 * some item of `items` matches strictly, ё-insensitive otherwise. The choice
 * is made over the whole list, so pass every item the search can show (all
 * rows of the current tab, genera and species alike).
 */
export const createSearchMatcher = <T>(
  query: string,
  items: readonly T[],
  namesOf: (item: T) => Names,
): ((item: T) => boolean) => {
  if (query.toLowerCase().includes("ё")) {
    const strict = (item: T) => matches(query, namesOf(item), true);
    if (items.some(strict)) return strict;
  }
  return (item: T) => matches(query, namesOf(item), false);
};

// The rows of the statistics list (/myapi/stat2/) that match the query.
export const filterStatSpecies = (
  items: SpeciesItem[],
  search: string,
): SpeciesItem[] =>
  items.filter(
    createSearchMatcher(search, items, (item) => [
      item.sp_name_lang,
      item.sp_latin,
      item.sp_name_en,
      item.sp_name_ru,
    ]),
  );

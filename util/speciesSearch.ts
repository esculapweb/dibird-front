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
 */

// Lowercase, ё → е, accents stripped, hyphens and runs of spaces collapsed to
// a single space. "Пеночка-теньковка" is found by "пеночка теньковка", and
// "королек" by "Королёк".
export const normalizeSearchText = (value: string): string =>
  value
    .toLowerCase()
    .replace(/ё/g, "е")
    // NFD splits "é" into "e" + a combining accent, which is then dropped.
    // "й" is split the same way into "и" + breve; dropping the breve would
    // make "й" match "и", so it is protected before the split.
    .replace(/й/g, "\u0000")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\u0000/g, "й")
    .replace(/[-‐‑‒–—\s]+/g, " ")
    .trim();

// True when the query is empty or is a substring of any of the names.
// Missing names (null/undefined/"") are skipped.
export const matchesSearch = (
  query: string,
  names: readonly (string | null | undefined)[],
): boolean => {
  const needle = normalizeSearchText(query);
  if (!needle) return true;
  return names.some(
    (name) => !!name && normalizeSearchText(name).includes(needle),
  );
};

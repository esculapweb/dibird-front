import { createSearchMatcher } from "./speciesSearch";
import { ChecklistItem } from "../types";

// How deeply each kind of group header nests, so the search filter knows
// which pending headers a new one replaces.
const GROUP_LEVEL: Record<string, number> = { order: 0, family: 1, genus: 2 };

/**
 * Searches the rows of a checklist — the country page's and the personal one,
 * as a tree or as a plain list of species. Both arrive whole, so this runs on
 * the device.
 *
 * Filtering has to keep a group header only while something under it
 * survives. Headers are held back as a pending chain (order, then family)
 * and flushed the moment a species below them matches — so a family whose
 * birds all fell out disappears, but the order above it stays if another
 * family under it still has some.
 */
export const filterChecklistRows = (
  rows: ChecklistItem[],
  search: string,
): ChecklistItem[] => {
  if (!search.trim()) return rows;

  // Any of the names — Latin, English, Russian — whatever the UI language
  // (Notion #497). Only species rows are matched; ё in the query is
  // decided over all of them.
  const matches = createSearchMatcher(
    search,
    rows.filter((row) => row.type === "species"),
    (row) => [row.name_lang, row.latin, row.name_en, row.name_ru],
  );

  const kept: ChecklistItem[] = [];
  let pending: ChecklistItem[] = [];

  for (const row of rows) {
    if (row.type !== "species") {
      // A header replaces any pending header of its own level or deeper,
      // and keeps the shallower ones it still sits under.
      const level = GROUP_LEVEL[row.type] ?? 0;
      pending = pending.filter((p) => (GROUP_LEVEL[p.type] ?? 0) < level);
      pending.push(row);
      continue;
    }
    if (matches(row)) {
      kept.push(...pending, row);
      pending = [];
    }
  }
  return kept;
};

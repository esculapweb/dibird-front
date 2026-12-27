/**
 * State of the voice checklist confirmation sheet, without React
 * (VOICE_INPUT_PLAN.md, phase 3; Notion #291): the rows heard so far, the
 * user's corrections to them, and what saving them does to the diary.
 *
 * Decisions of the plan applied here:
 * - 3: a species named again — in the same phrase (the matcher) or in another
 *   "say more" round (mergeRows) — is one row with the quantities summed;
 * - 4: a species already in the diary is not added again; a quantity said for
 *   it is added to the recorded one, and without a quantity nothing changes.
 */
import { VoiceMatchEntry } from "./speciesVoiceMatch";
import {
  DiarySpeciesObservation,
  ObservationFormData,
  ObservationItem,
  SpeciesDropdownItem,
} from "../types";

export interface VoiceRow {
  // Stable across edits, for list keys and edits by row.
  key: string;
  // What the recognizer heard for this row, normalized. Not shown in the
  // sheet (see rowsFromEntries).
  heard: string;
  // The species, once known: matched, or picked among the candidates.
  species: SpeciesDropdownItem | null;
  // Options to pick from while `species` is null.
  candidates: SpeciesDropdownItem[];
  quantity: number | null;
}

// The territory's species names in the recognition language — that is the
// UI language: a Russian recognizer is not going to spell "Dipper", and Latin
// is not spoken. A parenthesized second name ("Деревенская ласточка
// (касатка)") is a name of its own. Shared by the recognizer hints below and
// the custom language model (iOS 17+, see services/speechLanguageModel.ts).
export const recognitionNames = (
  species: readonly SpeciesDropdownItem[],
  language: string,
): string[] => {
  const names = new Set<string>();
  for (const item of species) {
    const name = language.startsWith("ru")
      ? (item.name_ru ?? item.name_lang)
      : (item.name_en ?? item.name_lang);
    if (!name) continue;
    for (const part of name.split(/[()]/)) {
      const phrase = part.trim();
      if (phrase) names.add(phrase);
    }
  }
  return [...names];
};

// Words shorter than this are left out of the hints as separate words: short
// ones are everyday words already ("сыч" aside), and would only crowd the list.
const MIN_HINT_WORD = 4;

// Phrases to hand the recognizer as expected (iOS contextualStrings, Android
// 13+ EXTRA_BIASING_STRINGS), so that it writes "оляпка" rather than the
// everyday words that sound like it ("алика"). Whole names first, then each
// of their words on its own (hyphen splits too: "Орлан-белохвост" →
// "белохвост"): in the field test (2026-12-22) whole-name hints still left
// rare words cut into everyday ones ("хохла ты жаворонк", "истреби нае сова"),
// and a hint for the rare word alone may be what tips the recognizer.
export const recognitionHints = (
  species: readonly SpeciesDropdownItem[],
  language: string,
): string[] => {
  const names = recognitionNames(species, language);
  const hints = new Set(names);
  for (const name of names) {
    const words = name.split(/[\s-]+/);
    // A one-word name is a hint already.
    if (words.length < 2) continue;
    for (const word of words) {
      if (word.length >= MIN_HINT_WORD) hints.add(word.toLowerCase());
    }
  }
  return [...hints];
};

// Which reading of one final result to match: the final text, or one of the
// partial ones heard before it, whichever makes the most sure species. The
// recognizer's final pass sometimes drops a word its partials had: "great
// tit" shown, then "great" left a few seconds later, and a choice of every
// "Great …" (iPhone, 2026-12-24). A tie keeps the final text, which mostly
// corrects the partials ("алика" → "оляпка"); among partials the later wins.
export const chooseReading = (
  match: (phrase: string) => VoiceMatchEntry<SpeciesDropdownItem>[],
  final: string,
  drafts: readonly string[],
): string => {
  const sure = (text: string) => match(text).filter((e) => e.status === "matched").length;
  let best = final;
  let bestSure = sure(final);
  for (let i = drafts.length - 1; i >= 0; i--) {
    const count = sure(drafts[i]);
    if (count > bestSure) {
      best = drafts[i];
      bestSure = count;
    }
  }
  return best;
};

let lastKey = 0;
const nextKey = (): string => `voice-${++lastKey}`;

// Words that matched no species are left out: the sheet shows species, not
// what the recognizer wrote ("ко мне жарко" for "Камнешарка" — user's
// decision, 2026-12-24). A name lost this way is simply said again.
export const rowsFromEntries = (
  entries: VoiceMatchEntry<SpeciesDropdownItem>[],
): VoiceRow[] =>
  entries
    .filter((entry) => entry.status !== "none")
    .map((entry) => ({
      key: nextKey(),
      heard: entry.heard,
      species: entry.status === "matched" ? entry.item : null,
      candidates: entry.status === "ambiguous" ? entry.candidates.map((c) => c.item) : [],
      quantity: entry.quantity,
    }));

// Quantities of one species named twice. A row without a number adds nothing:
// "зяблик, зяблик два" is two, "зяблик, зяблик" has no count (same rule as the
// matcher).
const sumQuantities = (a: number | null, b: number | null): number | null =>
  a === null && b === null ? null : (a ?? 0) + (b ?? 0);

// Appends `added` to `rows`, folding a species already there into its row.
export const mergeRows = (rows: VoiceRow[], added: VoiceRow[]): VoiceRow[] => {
  const result = [...rows];
  for (const row of added) {
    const same = row.species
      ? result.findIndex((r) => r.species?.value === row.species?.value)
      : -1;
    if (same >= 0) {
      result[same] = {
        ...result[same],
        quantity: sumQuantities(result[same].quantity, row.quantity),
      };
    } else {
      result.push(row);
    }
  }
  return result;
};

// Numbers of the preview rows, going on from the rows (1-based), and the
// count of species shown. A preview row of a species already in the rows
// takes that row's number: mergeRows folds it in when the round ends.
// Ambiguous rows never fold, as in mergeRows.
export const numberPreview = (
  rows: VoiceRow[],
  preview: VoiceRow[],
): { numbers: number[]; total: number } => {
  let total = rows.length;
  const numbers = preview.map((row) => {
    const same = row.species
      ? rows.findIndex((r) => r.species?.value === row.species?.value)
      : -1;
    return same >= 0 ? same + 1 : ++total;
  });
  return { numbers, total };
};

// The user picked a species for an ambiguous row. If that species already has
// a row, the two become one.
export const chooseSpecies = (
  rows: VoiceRow[],
  key: string,
  species: SpeciesDropdownItem,
): VoiceRow[] => {
  const row = rows.find((r) => r.key === key);
  if (!row) return rows;
  const rest = rows.filter((r) => r.key !== key);
  const chosen = { ...row, species, candidates: [] };
  const same = rest.findIndex((r) => r.species?.value === species.value);
  if (same < 0) return rows.map((r) => (r.key === key ? chosen : r));
  return rest.map((r, i) =>
    i === same ? { ...r, quantity: sumQuantities(r.quantity, row.quantity) } : r,
  );
};

export const setRowQuantity = (
  rows: VoiceRow[],
  key: string,
  quantity: number | null,
): VoiceRow[] => rows.map((r) => (r.key === key ? { ...r, quantity } : r));

export const removeRow = (rows: VoiceRow[], key: string): VoiceRow[] =>
  rows.filter((r) => r.key !== key);

// Parses what was typed into a row's quantity field: empty clears it, anything
// that is not a positive whole number is rejected (null result, `valid: false`).
export const parseQuantityInput = (
  text: string,
): { valid: boolean; quantity: number | null } => {
  const trimmed = text.trim();
  if (!trimmed) return { valid: true, quantity: null };
  if (!/^\d+$/.test(trimmed)) return { valid: false, quantity: null };
  const value = Number(trimmed);
  return value > 0 ? { valid: true, quantity: value } : { valid: false, quantity: null };
};

export type ExistingObservation = Omit<DiarySpeciesObservation, "species">;

/**
 * The diary's observations by species, as this device knows them: the server
 * list (cached for offline), then local changes the server has not seen yet
 * on top — offline creates, edits (a changed species or quantity) and deletes.
 * Without the local layer a species added offline a minute ago would be added
 * again, and a quantity would be added to a stale count.
 */
export const existingBySpecies = (
  server: readonly DiarySpeciesObservation[],
  local: readonly ObservationItem[],
  deletedIds: ReadonlySet<number>,
  diaryId: number,
): Map<number, ExistingObservation> => {
  const byId = new Map<number, DiarySpeciesObservation>();
  for (const row of server) byId.set(row.id, row);
  for (const item of local) {
    if (item.diary !== diaryId) continue;
    byId.set(item.id, {
      id: item.id,
      species: item.species,
      quantity: item.quantity ?? null,
      time: item.time ?? null,
      notes: item.notes ?? null,
      location_private: item.location_private ?? true,
    });
  }
  const result = new Map<number, ExistingObservation>();
  for (const { species, ...observation } of byId.values()) {
    if (deletedIds.has(observation.id) || result.has(species)) continue;
    result.set(species, observation);
  }
  return result;
};

export type RowOutcome =
  // A new observation.
  | { kind: "create"; species: SpeciesDropdownItem; quantity: number | null }
  // The quantity said is added to the one recorded.
  | {
      kind: "add";
      species: SpeciesDropdownItem;
      existing: ExistingObservation;
      from: number | null;
      to: number;
    }
  // Already in the diary and no quantity said: nothing to do.
  | { kind: "exists"; species: SpeciesDropdownItem }
  // No species yet (a choice to make): nothing to do.
  | { kind: "unresolved" };

export const rowOutcome = (
  row: VoiceRow,
  existing: ReadonlyMap<number, ExistingObservation>,
): RowOutcome => {
  if (!row.species) return { kind: "unresolved" };
  const recorded = existing.get(row.species.value as number);
  if (!recorded) return { kind: "create", species: row.species, quantity: row.quantity };
  if (row.quantity === null) return { kind: "exists", species: row.species };
  return {
    kind: "add",
    species: row.species,
    existing: recorded,
    from: recorded.quantity,
    to: (recorded.quantity ?? 0) + row.quantity,
  };
};

export interface SavePlan {
  creates: { payload: ObservationFormData; speciesData: SpeciesDropdownItem }[];
  adds: { id: number; payload: ObservationFormData; speciesData: SpeciesDropdownItem }[];
}

/**
 * What "Add" writes. Payloads have the shape the editor sends for a diary
 * observation (ObservationEditorScreen's buildObservationPayload): an update
 * carries the whole observation, not only the quantity, because a local edit
 * replaces the stored fields with the payload's — a bare quantity would blank
 * time and notes.
 */
export const buildSavePlan = (
  rows: readonly VoiceRow[],
  existing: ReadonlyMap<number, ExistingObservation>,
  diaryId: number,
  defaultLocationPrivate: boolean,
): SavePlan => {
  const plan: SavePlan = { creates: [], adds: [] };
  for (const row of rows) {
    const outcome = rowOutcome(row, existing);
    if (outcome.kind === "create") {
      plan.creates.push({
        payload: {
          species: outcome.species.value as number,
          diary: diaryId,
          time: null,
          quantity: outcome.quantity,
          notes: "",
          location_private: defaultLocationPrivate,
        },
        speciesData: outcome.species,
      });
    } else if (outcome.kind === "add") {
      plan.adds.push({
        id: outcome.existing.id,
        payload: {
          species: outcome.species.value as number,
          diary: diaryId,
          time: outcome.existing.time,
          quantity: outcome.to,
          notes: outcome.existing.notes ?? "",
          location_private: outcome.existing.location_private,
        },
        speciesData: outcome.species,
      });
    }
  }
  return plan;
};

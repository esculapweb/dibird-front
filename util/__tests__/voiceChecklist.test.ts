import { createVoiceMatcher } from "../speciesVoiceMatch";
import {
  buildSavePlan,
  chooseReading,
  chooseSpecies,
  existingBySpecies,
  ExistingObservation,
  mergeRows,
  numberPreview,
  parseQuantityInput,
  recognitionHints,
  recognitionNames,
  removeRow,
  rowOutcome,
  rowsFromEntries,
  setRowQuantity,
  VoiceRow,
} from "../voiceChecklist";
import { DiarySpeciesObservation, ObservationItem, SpeciesDropdownItem } from "../../types";

const sp = (value: number, label: string): SpeciesDropdownItem => ({ value, label });
const chaffinch = sp(1, "Зяблик");
const greatTit = sp(2, "Большая синица");
const longTailedTit = sp(3, "Длиннохвостая синица");
const robin = sp(4, "Зарянка");
const species = [chaffinch, greatTit, longTailedTit, robin];

const match = createVoiceMatcher(species, (s) => [s.label], (s) => s.value);
const hear = (phrase: string) => rowsFromEntries(match(phrase));

const row = (over: Partial<VoiceRow>): VoiceRow => ({
  key: `k-${Math.random()}`,
  heard: "",
  species: null,
  candidates: [],
  quantity: null,
  ...over,
});

const summary = (rows: VoiceRow[]) =>
  rows.map((r) => `${r.species?.label ?? `?${r.heard}`}${r.quantity === null ? "" : `×${r.quantity}`}`);

describe("rowsFromEntries", () => {
  it("turns matcher entries into rows with unique keys", () => {
    const rows = hear("зяблик три, синица, зарянка");
    expect(summary(rows)).toEqual(["Зяблик×3", "?синица", "Зарянка"]);
    expect(rows[1].candidates.map((c) => c.label)).toEqual([
      "Большая синица",
      "Длиннохвостая синица",
    ]);
    expect(new Set(rows.map((r) => r.key)).size).toBe(3);
  });

  it("leaves out words that matched no species", () => {
    expect(summary(hear("зяблик три, кукушкин лён, зарянка"))).toEqual(["Зяблик×3", "Зарянка"]);
    expect(hear("кукушкин лён")).toEqual([]);
  });
});

describe("chooseReading", () => {
  it("takes a partial result that found more species than the final one", () => {
    expect(chooseReading(match, "синица", ["большая", "большая синица"])).toBe("большая синица");
  });

  it("keeps the final result on a tie: it mostly corrects the partials", () => {
    expect(chooseReading(match, "зяблик", ["зяблик", "зябли"])).toBe("зяблик");
    expect(chooseReading(match, "зарянка", ["заря", "зяблик"])).toBe("зарянка");
    expect(chooseReading(match, "синица", [])).toBe("синица");
  });

  it("prefers the later of equally good partials", () => {
    expect(chooseReading(match, "синица", ["зяблик", "зарянка"])).toBe("зарянка");
  });
});

describe("numberPreview", () => {
  it("goes on from the rows and counts the species", () => {
    expect(numberPreview(hear("зяблик, зарянка"), hear("синица, большая синица"))).toEqual({
      numbers: [3, 4],
      total: 4,
    });
  });

  it("gives a species already in the rows that row's number", () => {
    expect(numberPreview(hear("зяблик, зарянка"), hear("зарянка два, большая синица"))).toEqual({
      numbers: [2, 3],
      total: 3,
    });
  });

  it("counts an ambiguous row as its own, as mergeRows does", () => {
    expect(numberPreview(hear("синица"), hear("синица"))).toEqual({ numbers: [2], total: 2 });
    expect(numberPreview([], [])).toEqual({ numbers: [], total: 0 });
  });
});

describe("mergeRows", () => {
  it("sums a species named again in another round", () => {
    const merged = mergeRows(hear("зяблик два, зарянка"), hear("зяблик три"));
    expect(summary(merged)).toEqual(["Зяблик×5", "Зарянка"]);
  });

  it("keeps the count when only one round has it", () => {
    expect(summary(mergeRows(hear("зяблик"), hear("зяблик два")))).toEqual(["Зяблик×2"]);
    expect(summary(mergeRows(hear("зяблик"), hear("зяблик")))).toEqual(["Зяблик"]);
  });

  it("never folds rows without a species", () => {
    expect(summary(mergeRows(hear("синица"), hear("синица")))).toEqual(["?синица", "?синица"]);
  });
});

describe("row edits", () => {
  it("picks a species for an ambiguous row", () => {
    const rows = hear("три синицы");
    const chosen = chooseSpecies(rows, rows[0].key, greatTit);
    expect(summary(chosen)).toEqual(["Большая синица×3"]);
    expect(chosen[0].candidates).toEqual([]);
  });

  it("folds a picked species into its existing row", () => {
    const rows = hear("большая синица два, синица три");
    const chosen = chooseSpecies(rows, rows[1].key, greatTit);
    expect(summary(chosen)).toEqual(["Большая синица×5"]);
  });

  it("sets and clears a quantity, and removes a row", () => {
    const rows = hear("зяблик, зарянка");
    expect(summary(setRowQuantity(rows, rows[0].key, 4))).toEqual(["Зяблик×4", "Зарянка"]);
    // An edit of a row that is gone (removed meanwhile) changes nothing.
    expect(summary(setRowQuantity(hear("зяблик два"), "gone", 1))).toEqual(["Зяблик×2"]);
    expect(summary(removeRow(rows, rows[1].key))).toEqual(["Зяблик"]);
  });
});

describe("parseQuantityInput", () => {
  it("accepts a positive whole number or nothing", () => {
    expect(parseQuantityInput(" 12 ")).toEqual({ valid: true, quantity: 12 });
    expect(parseQuantityInput("")).toEqual({ valid: true, quantity: null });
  });

  it("rejects anything else", () => {
    expect(parseQuantityInput("0").valid).toBe(false);
    expect(parseQuantityInput("2.5").valid).toBe(false);
    expect(parseQuantityInput("-3").valid).toBe(false);
    expect(parseQuantityInput("три").valid).toBe(false);
  });
});

const DIARY = 10;

const serverRow = (over: Partial<DiarySpeciesObservation>): DiarySpeciesObservation => ({
  id: 100,
  species: chaffinch.value as number,
  quantity: 2,
  time: "07:30:00",
  notes: "у кормушки",
  location_private: false,
  ...over,
});

const localItem = (over: Partial<ObservationItem>): ObservationItem =>
  ({
    id: -1,
    diary: DIARY,
    species: robin.value as number,
    quantity: null,
    time: null,
    notes: null,
    location_private: true,
    ...over,
  }) as ObservationItem;

describe("existingBySpecies", () => {
  it("maps the server list by species", () => {
    const existing = existingBySpecies([serverRow({})], [], new Set(), DIARY);
    expect(existing.get(1)).toEqual({
      id: 100,
      quantity: 2,
      time: "07:30:00",
      notes: "у кормушки",
      location_private: false,
    });
  });

  it("adds observations created offline in this diary only", () => {
    const existing = existingBySpecies(
      [],
      [localItem({ id: -5 }), localItem({ id: -6, diary: 99, species: 2 })],
      new Set(),
      DIARY,
    );
    expect([...existing.keys()]).toEqual([robin.value]);
    expect(existing.get(robin.value as number)?.id).toBe(-5);
  });

  it("prefers a local edit over the cached server row", () => {
    const existing = existingBySpecies(
      [serverRow({ quantity: 2 })],
      [localItem({ id: 100, species: 1, quantity: 7, notes: "правка" })],
      new Set(),
      DIARY,
    );
    expect(existing.get(1)).toMatchObject({ id: 100, quantity: 7, notes: "правка" });
  });

  it("follows a local edit that changed the species", () => {
    const existing = existingBySpecies(
      [serverRow({ id: 100, species: 1 })],
      [localItem({ id: 100, species: 4 })],
      new Set(),
      DIARY,
    );
    expect(existing.has(1)).toBe(false);
    expect(existing.get(4)?.id).toBe(100);
  });

  it("drops observations deleted offline", () => {
    const existing = existingBySpecies([serverRow({ id: 100 })], [], new Set([100]), DIARY);
    expect(existing.size).toBe(0);
  });
});

describe("rowOutcome and buildSavePlan", () => {
  const existing = new Map<number, ExistingObservation>([
    [1, { id: 100, quantity: 2, time: "07:30:00", notes: "у кормушки", location_private: false }],
    [4, { id: -7, quantity: null, time: null, notes: null, location_private: true }],
  ]);

  it("creates a species that is not in the diary yet", () => {
    expect(rowOutcome(row({ species: greatTit, quantity: 3 }), existing)).toEqual({
      kind: "create",
      species: greatTit,
      quantity: 3,
    });
  });

  it("adds a said count to the recorded one", () => {
    expect(rowOutcome(row({ species: chaffinch, quantity: 3 }), existing)).toMatchObject({
      kind: "add",
      from: 2,
      to: 5,
    });
    expect(rowOutcome(row({ species: robin, quantity: 3 }), existing)).toMatchObject({
      kind: "add",
      from: null,
      to: 3,
    });
  });

  it("leaves a recorded species alone when no count is said", () => {
    expect(rowOutcome(row({ species: chaffinch }), existing).kind).toBe("exists");
  });

  it("does nothing for rows without a species", () => {
    expect(rowOutcome(row({ candidates: [greatTit] }), existing).kind).toBe("unresolved");
  });

  it("builds diary payloads like the editor, keeping time and notes on an update", () => {
    const plan = buildSavePlan(
      [
        row({ species: greatTit, quantity: 3 }),
        row({ species: longTailedTit }),
        row({ species: chaffinch, quantity: 3 }),
        row({ species: robin }),
        row({ heard: "кукушкин лен" }),
      ],
      existing,
      DIARY,
      true,
    );
    expect(plan.creates).toEqual([
      {
        payload: {
          species: 2,
          diary: DIARY,
          time: null,
          quantity: 3,
          notes: "",
          location_private: true,
        },
        speciesData: greatTit,
      },
      {
        payload: {
          species: 3,
          diary: DIARY,
          time: null,
          quantity: null,
          notes: "",
          location_private: true,
        },
        speciesData: longTailedTit,
      },
    ]);
    expect(plan.adds).toEqual([
      {
        id: 100,
        payload: {
          species: 1,
          diary: DIARY,
          time: "07:30:00",
          quantity: 5,
          notes: "у кормушки",
          location_private: false,
        },
        speciesData: chaffinch,
      },
    ]);
  });
});

describe("recognitionNames and recognitionHints", () => {
  const item = (value: number, names: Partial<SpeciesDropdownItem>): SpeciesDropdownItem => ({
    value,
    label: "Label / Latin",
    ...names,
  });

  it("names in the recognition language, a parenthesized one apart", () => {
    const list = [
      item(1, { name_ru: "Оляпка", name_en: "White-throated Dipper" }),
      item(2, { name_ru: "Деревенская ласточка (касатка)", name_en: "Barn Swallow" }),
    ];
    expect(recognitionNames(list, "ru")).toEqual(["Оляпка", "Деревенская ласточка", "касатка"]);
    expect(recognitionNames(list, "en")).toEqual(["White-throated Dipper", "Barn Swallow"]);
  });

  it("falls back to the UI-language name of a list cached before name_ru/name_en", () => {
    expect(recognitionNames([item(1, { name_lang: "Оляпка" })], "ru")).toEqual(["Оляпка"]);
  });

  it("skips species without a name in that language and repeats", () => {
    const list = [item(1, {}), item(2, { name_ru: "Чеграва" }), item(3, { name_ru: "Чеграва" })];
    expect(recognitionNames(list, "ru")).toEqual(["Чеграва"]);
  });

  it("hints whole names first, then the words of longer names on their own", () => {
    const list = [
      item(1, { name_ru: "Оляпка" }),
      item(2, { name_ru: "Орлан-белохвост" }),
      item(3, { name_ru: "Хохлатый жаворонок" }),
      item(4, { name_ru: "Лесной жаворонок (юла)" }),
    ];
    expect(recognitionHints(list, "ru")).toEqual([
      "Оляпка",
      "Орлан-белохвост",
      "Хохлатый жаворонок",
      "Лесной жаворонок",
      "юла",
      "орлан",
      "белохвост",
      "хохлатый",
      "жаворонок",
      "лесной",
    ]);
  });
});

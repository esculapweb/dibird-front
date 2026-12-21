import { createVoiceMatcher, stemWord, VoiceMatchEntry } from "../speciesVoiceMatch";

interface Species {
  value: number;
  label: string;
  name: string;
  name_en: string | null;
  name_ru: string | null;
}

// Real names of one territory, picked for the traps: shared words
// ("синица", "пеночка", "great", "major"), a name inside another ("Ворон" /
// "Серая ворона"), ё ("Щегол" / "Щёголь"), a magpie that is also "forty"
// ("сорок"), a number inside a name ("Two-barred Crossbill").
const raw: [number, string, string, string][] = [
  [1, "Зяблик", "Common Chaffinch", "Fringilla coelebs"],
  [2, "Большая синица", "Great Tit", "Parus major"],
  [3, "Длиннохвостая синица", "Long-tailed Tit", "Aegithalos caudatus"],
  [4, "Пеночка-весничка", "Willow Warbler", "Phylloscopus trochilus"],
  [5, "Пеночка-теньковка", "Common Chiffchaff", "Phylloscopus collybita"],
  [6, "Пеночка-трещотка", "Wood Warbler", "Phylloscopus sibilatrix"],
  [7, "Обыкновенный поползень", "Eurasian Nuthatch", "Sitta europaea"],
  [8, "Ворон", "Northern Raven", "Corvus corax"],
  [9, "Серая ворона", "Hooded Crow", "Corvus cornix"],
  [10, "Сорока", "Eurasian Magpie", "Pica pica"],
  [11, "Грач", "Rook", "Corvus frugilegus"],
  [12, "Большой пёстрый дятел", "Great Spotted Woodpecker", "Dendrocopos major"],
  [13, "Белокрылый клёст", "Two-barred Crossbill", "Loxia leucoptera"],
  [14, "Щегол", "European Goldfinch", "Carduelis carduelis"],
  [15, "Щёголь", "Spotted Redshank", "Tringa erythropus"],
  [16, "Зарянка", "European Robin", "Erithacus rubecula"],
];
const species: Species[] = raw.map(([value, ru, en, latin]) => ({
  value,
  label: ru,
  name: latin,
  name_en: en,
  name_ru: ru,
}));

const match = createVoiceMatcher(
  species,
  (s) => [s.label, s.name, s.name_en, s.name_ru],
  (s) => s.value,
);

// Compact view of the result: "Зяблик×3", "?Большая синица|Длиннохвостая
// синица", "✗кукушкин лен".
const summarize = (entries: VoiceMatchEntry<Species>[]): string[] =>
  entries.map((e) => {
    const qty = e.quantity === null ? "" : `×${e.quantity}`;
    if (e.status === "matched") return `${e.item.label}${qty}`;
    if (e.status === "ambiguous") return `?${e.candidates.map((c) => c.item.label).join("|")}${qty}`;
    return `✗${e.heard}${qty}`;
  });

const say = (phrase: string) => summarize(match(phrase));

describe("stemWord", () => {
  it("brings Russian inflections to one stem", () => {
    expect(stemWord("синица")).toBe(stemWord("синицы"));
    expect(stemWord("синица")).toBe(stemWord("синицей"));
    expect(stemWord("большая")).toBe(stemWord("большие"));
    expect(stemWord("зяблик")).toBe(stemWord("зябликов"));
  });

  it("keeps short stems whole", () => {
    expect(stemWord("сыч")).toBe("сыч");
  });

  it("drops English plural endings", () => {
    expect(stemWord("tits")).toBe("tit");
    expect(stemWord("finches")).toBe("finch");
    expect(stemWord("grass")).toBe("grass");
  });
});

describe("createVoiceMatcher: species", () => {
  it("finds a species by its Russian name", () => {
    expect(say("зяблик")).toEqual(["Зяблик"]);
  });

  it("splits a list by commas and by «и»/«ещё»", () => {
    expect(say("зяблик, большая синица и зарянка ещё сорока")).toEqual([
      "Зяблик",
      "Большая синица",
      "Зарянка",
      "Сорока",
    ]);
  });

  it("splits an unpunctuated list into species", () => {
    expect(say("зяблик большая синица пеночка весничка зарянка")).toEqual([
      "Зяблик",
      "Большая синица",
      "Пеночка-весничка",
      "Зарянка",
    ]);
  });

  it("accepts inflected names", () => {
    expect(say("больших синиц")).toEqual(["Большая синица"]);
    expect(say("пеночки теньковки")).toEqual(["Пеночка-теньковка"]);
  });

  it("accepts a name said in part when only one species has it", () => {
    expect(say("поползень")).toEqual(["Обыкновенный поползень"]);
    expect(say("теньковка")).toEqual(["Пеночка-теньковка"]);
  });

  it("offers a choice when the part said fits several species", () => {
    expect(say("пеночка")).toEqual(["?Пеночка-весничка|Пеночка-теньковка|Пеночка-трещотка"]);
    expect(say("синица")).toEqual(["?Большая синица|Длиннохвостая синица"]);
  });

  it("forgives a misheard letter", () => {
    expect(say("зяблек")).toEqual(["Зяблик"]);
  });

  it("tells «ворон» from «ворона», whose stems coincide", () => {
    expect(say("ворон")).toEqual(["Ворон"]);
    // "ворона" is the crow, but stems to "ворон": the raven stays an option.
    expect(say("ворона")).toEqual(["?Серая ворона|Ворон"]);
    expect(say("серая ворона")).toEqual(["Серая ворона"]);
  });

  it("tells «щегол» from «щёголь», with or without ё", () => {
    expect(say("щегол")).toEqual(["Щегол"]);
    expect(say("щёголь")).toEqual(["Щёголь"]);
    expect(say("щеголь")).toEqual(["Щёголь"]);
  });

  it("finds species by English and Latin names whatever the UI language", () => {
    expect(say("great tits, chiffchaff, parus major")).toEqual([
      "Большая синица",
      "Пеночка-теньковка",
    ]);
    expect(say("great")).toEqual(["?Большая синица|Большой пёстрый дятел"]);
  });

  it("reports unknown words as one «not found» row", () => {
    expect(say("зяблик, кукушкин лён")).toEqual(["Зяблик", "✗кукушкин лен"]);
  });

  it("ignores filler words", () => {
    expect(say("ну вот зяблик")).toEqual(["Зяблик"]);
  });

  it("returns nothing for an empty phrase", () => {
    expect(match("")).toEqual([]);
    expect(match(" , . ")).toEqual([]);
  });

  it("skips names missing from an old cache", () => {
    const partial = createVoiceMatcher(
      [{ value: 1, label: "Зяблик", name_en: null }],
      (s) => [s.label, s.name_en],
      (s) => s.value,
    );
    expect(partial("зяблик").map((e) => e.status)).toEqual(["matched"]);
    expect(partial("chaffinch").map((e) => e.status)).toEqual(["none"]);
  });
});

describe("createVoiceMatcher: quantity", () => {
  it("leaves the quantity empty when none is said", () => {
    expect(say("зяблик")).toEqual(["Зяблик"]);
  });

  it("keeps «один» as a quantity of 1", () => {
    expect(say("один зяблик")).toEqual(["Зяблик×1"]);
  });

  it("reads number words and digits, before or after the name", () => {
    expect(say("три зяблика")).toEqual(["Зяблик×3"]);
    expect(say("зяблик три")).toEqual(["Зяблик×3"]);
    expect(say("3 зяблика")).toEqual(["Зяблик×3"]);
    expect(say("зяблик 3")).toEqual(["Зяблик×3"]);
  });

  it("binds each number to its own fragment", () => {
    expect(say("зяблик, две большие синицы, поползень")).toEqual([
      "Зяблик",
      "Большая синица×2",
      "Обыкновенный поползень",
    ]);
  });

  it("binds a number to the next name when the list is not split", () => {
    expect(say("зяблик три большие синицы пеночка весничка")).toEqual([
      "Зяблик",
      "Большая синица×3",
      "Пеночка-весничка",
    ]);
    expect(say("три зяблика две сороки")).toEqual(["Зяблик×3", "Сорока×2"]);
  });

  it("binds numbers to the previous name in a «name number» list", () => {
    expect(say("зяблик три сорока две")).toEqual(["Зяблик×3", "Сорока×2"]);
  });

  it("composes multi-word numbers", () => {
    expect(say("двадцать пять грачей")).toEqual(["Грач×25"]);
    expect(say("сто двадцать грачей")).toEqual(["Грач×120"]);
    expect(say("две тысячи грачей")).toEqual(["Грач×2000"]);
    expect(say("two hundred five rooks")).toEqual(["Грач×205"]);
  });

  it("reads oblique forms and approximations", () => {
    expect(say("около двадцати грачей")).toEqual(["Грач×20"]);
    expect(say("примерно пятьдесят грачей")).toEqual(["Грач×50"]);
  });

  it("reads pairs and dozens", () => {
    expect(say("пара зябликов")).toEqual(["Зяблик×2"]);
    expect(say("a couple of great tits")).toEqual(["Большая синица×2"]);
    expect(say("десяток грачей")).toEqual(["Грач×10"]);
  });

  it("takes the upper end of a range", () => {
    expect(say("два три зяблика")).toEqual(["Зяблик×3"]);
    expect(say("3-5 грачей")).toEqual(["Грач×5"]);
  });

  it("sets no quantity for vague amounts", () => {
    expect(say("много грачей")).toEqual(["Грач"]);
    expect(say("стая грачей")).toEqual(["Грач"]);
  });

  it("reads «сорок» as forty, but as magpies after a number", () => {
    expect(say("сорок грачей")).toEqual(["Грач×40"]);
    expect(say("пять сорок")).toEqual(["Сорока×5"]);
    expect(say("пара сорок")).toEqual(["Сорока×2"]);
  });

  it("sums the quantities of a species named twice", () => {
    expect(say("зяблик два ещё зяблик три")).toEqual(["Зяблик×5"]);
    expect(say("зяблик, сорока, зяблик два")).toEqual(["Зяблик×2", "Сорока"]);
    expect(say("зяблик и зяблик")).toEqual(["Зяблик"]);
  });

  it("gives a number said on its own to the species before it", () => {
    expect(say("Зяблик. Три.")).toEqual(["Зяблик×3"]);
    expect(say("зяблик два. Три.")).toEqual(["Зяблик×2"]);
  });

  it("keeps the quantity on a row that needs a choice or was not found", () => {
    expect(say("три синицы")).toEqual(["?Большая синица|Длиннохвостая синица×3"]);
    expect(say("два кукушкина льна")).toEqual(["✗кукушкина льна×2"]);
  });

  it("loses the «two» of «Two-barred Crossbill» to the quantity", () => {
    // Known limitation: the number is read as a count; the species is still
    // found by the rest of its name.
    expect(say("two barred crossbill")).toEqual(["Белокрылый клёст×2"]);
  });
});

describe("createVoiceMatcher: size", () => {
  it("handles a territory-sized list quickly", () => {
    const many: Species[] = Array.from({ length: 2000 }, (_, i) => ({
      value: 100 + i,
      label: `Вид${String.fromCharCode(1072 + (i % 32))}${i} пестрый`,
      name: `Genus${i} species${i}`,
      name_en: `Bird ${i}`,
      name_ru: null,
    }));
    const big = createVoiceMatcher(
      [...species, ...many],
      (s) => [s.label, s.name, s.name_en, s.name_ru],
      (s) => s.value,
    );
    const started = Date.now();
    const result = big("зяблик три большие синицы пеночка весничка зарянка две сороки");
    expect(summarize(result)).toEqual([
      "Зяблик",
      "Большая синица×3",
      "Пеночка-весничка",
      "Зарянка",
      "Сорока×2",
    ]);
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

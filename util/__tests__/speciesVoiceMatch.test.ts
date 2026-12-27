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

  it("reads the digits «40» as the magpie the recognizer turned into a number", () => {
    // Field test 2026-12-22: "… Тулес, Сорока, Ястребиная сова" came out so.
    expect(say("зарянка 40 зяблик")).toEqual(["Зарянка", "Сорока", "Зяблик"]);
    expect(say("40")).toEqual(["Сорока"]);
    expect(say("две 40")).toEqual(["Сорока×2"]);
    // Other digits are still quantities.
    expect(say("41 зяблик")).toEqual(["Зяблик×41"]);
    // The price, by decision of 2026-12-22: forty rooks said as digits are
    // read as a magpie and a rook. Said as a word, «сорок» still counts.
    expect(say("40 грачей")).toEqual(["Сорока", "Грач"]);
    expect(say("сорок грачей")).toEqual(["Грач×40"]);
  });

  it("keeps «40» a quantity where the territory has no magpie", () => {
    const noMagpie = createVoiceMatcher(
      species.filter((s) => s.label !== "Сорока"),
      (s) => [s.label, s.name, s.name_en, s.name_ru],
      (s) => s.value,
    );
    expect(summarize(noMagpie("40 грачей"))).toEqual(["Грач×40"]);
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

// Mishearings from field tests on the species of Belarus (2026-12-22): even
// with the hints and the custom language model, the recognizer cuts rare
// names into everyday words, glues pieces across words and mishears
// unstressed vowels. The sound pass finds the species behind them. Each one
// comes with the neighbours it can be confused with.
describe("createVoiceMatcher: misheard names (sound pass)", () => {
  const belarus: Species[] = [
    "Оляпка", "Орлан-долгохвост", "Орлан-белохвост", "Северная бормотушка",
    "Северная олуша", "Красношейная поганка", "Черношейная поганка",
    "Серощёкая поганка", "Длиннохвостая неясыть", "Длиннохвостая синица",
    "Белоглазый нырок", "Красноголовый нырок", "Круглоносый плавунчик",
    "Камнешарка", "Мухоловка-белошейка", "Мухоловка-пеструшка", "Серая мухоловка",
    "Белощёкая казарка", "Краснозобая казарка", "Домовый сыч", "Домовый воробей",
    "Чеграва", "Тулес", "Сорока", "Ястребиная сова", "Ястребиная славка",
    "Хрустан", "Поручейник", "Хохлатый жаворонок", "Лесной жаворонок",
    "Лебедь-шипун", "Козодой", "Лесной конёк", "Зяблик", "Большая синица",
    "Мородунка", "Бородатая неясыть", "Лесная завирушка", "Сибирская завирушка",
    "Славка-завирушка",
  ].map((ru, i) => ({ value: i + 1, label: ru, name: `Latin ${i}`, name_en: null, name_ru: ru }));
  const hear = (phrase: string) =>
    summarize(
      createVoiceMatcher(belarus, (s) => [s.label, s.name, s.name_ru], (s) => s.value)(phrase),
    );

  it("finds every species of a list dictated on a phone", () => {
    expect(
      hear(
        "Оляпка. Орлан-белохвост орлан долгохвост северная бормотушка красношейная " +
          "поганка длиннохвостая неясыть Круглоносый плавунчик камни шарко мухоловка " +
          "белошейка домовый сыч Чеграва. Тули 40 Ястребиная сова",
      ),
    ).toEqual([
      "Оляпка",
      "Орлан-белохвост",
      "Орлан-долгохвост",
      "Северная бормотушка",
      "Красношейная поганка",
      "Длиннохвостая неясыть",
      "Круглоносый плавунчик",
      "Камнешарка",
      "Мухоловка-белошейка",
      "Домовый сыч",
      "Чеграва",
      "Тулес",
      "Сорока",
      "Ястребиная сова",
    ]);
  });

  it.each([
    ["алика", "Оляпка"],
    ["кругло нос плаву нчик", "Круглоносый плавунчик"],
    ["камни шарко", "Камнешарка"],
    ["ко мне жарко", "Камнешарка"],
    ["мухоловка бело ший к", "Мухоловка-белошейка"],
    ["домовый сечь", "Домовый сыч"],
    ["истреби нае сова", "Ястребиная сова"],
    ["тули", "Тулес"],
    ["хруста", "Хрустан"],
    ["поручений", "Поручейник"],
    ["хохла ты жаворонк", "Хохлатый жаворонок"],
    // 2026-12-24: у heard as а and a dropped к; settled by SOUND_VOWEL_SWAP.
    ["марадона", "Мородунка"],
  ])("«%s» is %s", (phrase, label) => {
    expect(hear(phrase)).toEqual([label]);
  });

  it.each([
    ["орландо хвост", "Орлан-долгохвост"],
    ["северная бату шка", "Северная бормотушка"],
    ["шинная поганка", "Красношейная поганка"],
    ["не рок", "Белоглазый нырок"],
    ["белостока казарка", "Белощёкая казарка"],
    ["длиннохвостая не я", "Длиннохвостая неясыть"],
  ])("«%s» offers %s among the choices, in one row", (phrase, label) => {
    const rows = hear(phrase);
    expect(rows).toHaveLength(1);
    expect(rows[0].slice(1).split("|")).toContain(label);
  });

  it("finds the names of a phone dictation without commas (2026-12-24)", () => {
    expect(hear("белоглазый рок ко мне жарко марадона")).toEqual([
      "Белоглазый нырок",
      "Камнешарка",
      "Мородунка",
    ]);
  });

  // The recognizer ends a result at a pause and punctuates on its own; the
  // hook joins results with ". " (2026-12-24: "лесная завирушка" gave two rows).
  it.each([
    ["Лесная. Завирушка", ["Лесная завирушка"]],
    ["Лесная, завирушка", ["Лесная завирушка"]],
    ["Лесная. Завирушка три", ["Лесная завирушка×3"]],
    ["три лесная. завирушка", ["Лесная завирушка×3"]],
    ["Лесная. Завирушка. Зяблик", ["Лесная завирушка", "Зяблик"]],
    ["Лесной. Конёк, зяблик", ["Лесной конёк", "Зяблик"]],
  ])("glues «%s» across the punctuation", (phrase, expected) => {
    expect(hear(phrase)).toEqual(expected);
  });

  it("does not glue species that are two names", () => {
    expect(hear("зяблик, большая синица")).toEqual(["Зяблик", "Большая синица"]);
    expect(hear("Сибирская завирушка, завирушка")).toEqual([
      "Сибирская завирушка",
      "?Лесная завирушка|Сибирская завирушка|Славка-завирушка",
    ]);
  });

  it("does not glue across a separator word", () => {
    expect(hear("лесная и завирушка")).toHaveLength(2);
  });

  it("keeps a quantity on a misheard name", () => {
    expect(hear("камни шарко три")).toEqual(["Камнешарка×3"]);
  });

  it("does not turn ordinary words into species", () => {
    expect(hear("летит над водой")).toEqual(["✗летит над водой"]);
    expect(hear("не знаю что это")).toEqual(["✗не знаю что"]);
    expect(hear("вижу")).toEqual(["✗вижу"]);
  });

  it("still tells species apart in a run without commas", () => {
    expect(hear("зяблик большая синица домовый воробей")).toEqual([
      "Зяблик",
      "Большая синица",
      "Домовый воробей",
    ]);
  });
});

// English, from a run of the English names of Belarus through the
// recognizer on the Mac (2026-12-24): it writes real words, but glues
// hyphenated names ("longtailed") and gets the vowels wrong ("dock",
// "grave"). The English sound pass (soundKey) finds the species behind them.
describe("createVoiceMatcher: misheard English names (sound pass)", () => {
  const belarus: Species[] = [
    "Long-tailed Tit", "Long-tailed Duck", "Long-tailed Jaeger", "Red-necked Grebe",
    "Red-necked Phalarope", "Little Grebe", "Horned Grebe", "Great Crested Grebe",
    "Taiga Bean Goose", "Osprey", "Northern Wheatear",
    "Northern Shoveler", "Common Goldeneye", "Common Eider", "Tufted Duck", "Wood Duck",
    "Fieldfare", "Grey Heron", "Purple Heron", "Broad-billed Sandpiper", "Rook",
    "Common Chaffinch", "Great Tit",
  ].map((en, i) => ({ value: i + 1, label: en, name: `Latin ${i}`, name_en: en, name_ru: null }));
  const hear = (phrase: string) =>
    summarize(
      createVoiceMatcher(belarus, (s) => [s.label, s.name, s.name_en], (s) => s.value)(phrase),
    );

  it.each([
    ["longtailed tit", "Long-tailed Tit"],
    ["longtailed dock", "Long-tailed Duck"],
    ["longtailed jaeger", "Long-tailed Jaeger"],
    ["rednecked phalarope", "Red-necked Phalarope"],
    ["little grave", "Little Grebe"],
    ["horned grave", "Horned Grebe"],
    ["common golden eye", "Common Goldeneye"],
    ["tufted dock", "Tufted Duck"],
    // A word glued on: the sure part settles it (sureWithin).
    ["tiger bean goose", "Taiga Bean Goose"],
    ["osprey you", "Osprey"],
  ])("«%s» is %s", (phrase, label) => {
    expect(hear(phrase)).toEqual([label]);
  });

  it("finds a run of misheard names without commas", () => {
    expect(hear("longtailed tit horned grave tufted dock common chaffinch")).toEqual([
      "Long-tailed Tit",
      "Horned Grebe",
      "Tufted Duck",
      "Common Chaffinch",
    ]);
  });

  it("offers a name heard too far off as a choice", () => {
    // "-ed" lost and two vowels wrong: 3.5 edits of 12, below the English bar.
    expect(hear("redneck")).toEqual(["?Red-necked Grebe|Red-necked Phalarope"]);
  });

  it("does not turn ordinary words into species", () => {
    // A start of a name is not enough in English ("field" in "fieldfare").
    expect(hear("in the field")).toEqual(["✗field"]);
    // Fillers do not glue into names ("there on" ~ "heron", "by road" ~ "broad").
    expect(hear("over there on the hill")).toEqual(["✗hill"]);
    expect(hear("hold on")).toEqual(["✗hold"]);
    expect(hear("nice weather today")).toEqual(["✗nice weather today"]);
  });
});

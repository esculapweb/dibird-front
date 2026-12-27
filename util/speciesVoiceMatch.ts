/**
 * Turns a recognized phrase ("зяблик, три большие синицы, пеночка") into a
 * list of species with quantities, matched against the species of the
 * diary's territory (VOICE_INPUT_PLAN.md, phase 1; Notion #291).
 *
 * Why not the picker's substring search: recognizers misspell rare names,
 * Russian names are inflected ("три зяблик*а*", "пять пеночек"), and the
 * phrase has no reliable separators between species. So the phrase is cut
 * into words, words are stemmed and compared with a length-aware edit
 * distance, and a run of words is split into species by dynamic programming.
 * Since recognizers also cut names into pieces and glue pieces across words,
 * a second, sound pass compares the words of a span glued together with names
 * by how they sound (see scoreSpanBySound).
 *
 * Every name of a species is searched — Latin, English, Russian — whatever
 * the UI language is (decision 5 of the plan, same as speciesSearch.ts).
 *
 * Quantities (decision 3): number words and digits in both languages are
 * bound to a species, never reported as "species not found". Inside one
 * fragment (between commas, pauses or "и"/"ещё"/"and") the order is guessed
 * from the fragment's shape: a fragment that starts with a name and ends with
 * a number is read as "name number" ("зяблик три синица две"), any other as
 * "number name" ("зяблик три большие синицы" → only the tits are counted).
 * A species named twice has its quantities summed; "один" is a quantity of 1.
 *
 * Pure TS, no React: the matcher is built once per species list
 * (createVoiceMatcher) and applied to each final recognition result.
 */
import { normalizeSearchText } from "./speciesSearch";

type Names = readonly (string | null | undefined)[];

export interface VoiceCandidate<T> {
  item: T;
  // 0..1, see scoreName.
  score: number;
}

export type VoiceMatchEntry<T> =
  | { status: "matched"; item: T; score: number; heard: string; quantity: number | null }
  | {
      status: "ambiguous";
      // Best first, at most MAX_CANDIDATES.
      candidates: VoiceCandidate<T>[];
      heard: string;
      quantity: number | null;
    }
  | { status: "none"; heard: string; quantity: number | null };

// A span scoring at least MATCH_SCORE and ahead of the runner-up by
// MATCH_MARGIN is taken as is; down to MIN_SCORE it is offered with
// alternatives; below that the words are "not found". Tuned on the fixture in
// __tests__/speciesVoiceMatch.test.ts — retune there with the phase 0 data.
const MATCH_SCORE = 0.7;
const MATCH_MARGIN = 0.08;
const MIN_SCORE = 0.5;
const MAX_CANDIDATES = 3;
// The longest species name in words ("малый пестрый дятел" is three).
const MAX_SPAN_WORDS = 4;
// A word equal only after stemming ("синицы" ~ "синица") or within the edit
// distance scores below an exact one, so that "ворона" is not taken for
// "Ворон" (both stem to "ворон") — it becomes a choice between the two.
const STEM_SIM = 0.9;
// A name only partly said ("теньковка" for "Пеночка-теньковка") keeps this
// share of the score plus the rest in proportion to the words said.
const COVERAGE_BASE = 0.8;

// The sound pass (scoreSpanBySound): the span's words glued together and
// compared by sound with names and runs of their words, also glued. It finds
// what the word-by-word pass cannot: a name cut into pieces by the recognizer
// ("камни шарко", "кругло нос плаву нчик"), pieces glued across words
// ("орландо хвост"), and the vowels and short words it hears wrong ("домовый
// сечь", "тули"). Its score is capped below a stem match so that it settles
// only what the words do not.
const SOUND_SIM = 0.85;
// Shorter sound keys are too easy to mistake for one another.
const MIN_SOUND_CHARS = 4;
// Edits allowed, as a share of the longer key.
const SOUND_MAX_EDITS = 0.35;
// Only the start or the end of a name heard ("шинная" for "красношейная"):
// compared with that much of the name, scaled down like a name only partly
// said, and only if at least this share of it was heard.
const SOUND_MIN_PART = 0.6;
// Weaker sound matches are noise: "сорока" offered for "ворона".
const SOUND_MIN_SIM = 0.7;
// English is stricter: its recognizer writes real words, and one of them two
// edits from a name is mostly just a word ("weather" for "eater").
const SOUND_MIN_SIM_EN = 0.75;
// A short word one sound away is usually just another word ("летит" for
// "лебедь"), so below SOUND_SHORT_CHARS a match must be closer than that, and
// a part of a name only counts as its exact start: "тули" for "тулес" (the
// recognizer drops the last syllable), but not "знаю" inside "лесной".
const SOUND_SHORT_CHARS = 6;
const SOUND_SHORT_MIN_SIM = 0.82;
// Prefilter of the sound pass: a name is compared at all only if it shares at
// least this share of the heard key's letter pairs (and at least two). Most
// names share none, and a full comparison of each would make the live preview
// lag on a country's list (2500 species).
const SOUND_MIN_SHARED_PAIRS = 0.4;
// One vowel heard for another costs half an edit in the sound pass: unstressed
// vowels are what the recognizer gets wrong most ("марадона" for "мородунка",
// field test 2026-12-24 — у heard as а, plus a dropped к). soundKey already
// merges о/а and е/и/я/ы; this covers the vowels left (а, и, у).
const SOUND_VOWEL_SWAP = 0.5;
const SOUND_VOWELS = new Set(["а", "и", "у", "a", "e", "i", "o", "u"]);
// Charged per species when a run of words is split (see segment), so that a
// whole name heard with one garbled word ("северная бату шка") beats its sure
// first word plus a guess for the rest.
const ENTRY_COST = 0.1;

// Fragment boundaries besides punctuation. Recognizers rarely punctuate, so
// these words carry most of the structure. ("ещё" is already "еще" here.)
const SEPARATORS = new Set([
  "и", "а", "еще", "потом", "затем", "плюс",
  "and", "plus", "then", "also",
]);

// Dropped words. Vague amounts ("много", "стая") set no quantity — the plan
// skips them rather than guessing.
const STOPWORDS = new Set([
  "ну", "вот", "так", "это", "тоже", "около", "примерно", "приблизительно",
  "где", "то", "штук", "штуки", "штука", "особь", "особи", "особей", "птица",
  "птицы", "птиц", "много", "несколько", "стая", "стайка", "ээ", "эм",
  "the", "a", "an", "of", "about", "around", "approximately", "roughly",
  "some", "many", "several", "flock", "bird", "birds", "um", "uh", "x",
  // Fillers of an English dictation: glued to a neighbour by the sound pass
  // they make names ("there on" ~ "heron", "by road" ~ "broad"). None is a
  // word of a species name.
  "there", "here", "over", "on", "in", "by", "at", "now", "it", "is", "this",
  "that", "just", "so", "okay", "ok",
]);

type NumberWord =
  // A digit of its place: "двадцать" + "пять".
  | { kind: "unit"; value: number }
  // Multiplies what came before it: "две тысячи", "two hundred".
  | { kind: "multiplier"; value: number }
  // A whole quantity on its own: "пара", "dozen".
  | { kind: "standalone"; value: number };

const NUMBER_WORDS = new Map<string, NumberWord>();
const addUnits = (value: number, ...words: string[]) =>
  words.forEach((w) => NUMBER_WORDS.set(w, { kind: "unit", value }));
const addStandalone = (value: number, ...words: string[]) =>
  words.forEach((w) => NUMBER_WORDS.set(w, { kind: "standalone", value }));
const addMultiplier = (value: number, ...words: string[]) =>
  words.forEach((w) => NUMBER_WORDS.set(w, { kind: "multiplier", value }));

// Russian, with the oblique forms heard after "около"/"до" ("около двадцати").
// "сорок" is listed but also is the genitive plural of "сорока" — see
// classifyWords.
addUnits(1, "один", "одна", "одно", "одного", "одной", "одну", "одним");
addUnits(2, "два", "две", "двух", "двум", "двумя");
addUnits(3, "три", "трех", "трем", "тремя");
addUnits(4, "четыре", "четырех", "четырем");
(
  [
    [5, "пять"], [6, "шесть"], [7, "семь"], [8, "восемь"], [9, "девять"],
    [10, "десять"], [11, "одиннадцать"], [12, "двенадцать"], [13, "тринадцать"],
    [14, "четырнадцать"], [15, "пятнадцать"], [16, "шестнадцать"],
    [17, "семнадцать"], [18, "восемнадцать"], [19, "девятнадцать"],
    [20, "двадцать"], [30, "тридцать"],
  ] as const
).forEach(([value, word]) => addUnits(value, word, word.replace(/ь$/, "и")));
addUnits(8, "восьми");
addUnits(40, "сорок");
addUnits(50, "пятьдесят", "пятидесяти");
addUnits(60, "шестьдесят", "шестидесяти");
addUnits(70, "семьдесят", "семидесяти");
addUnits(80, "восемьдесят", "восьмидесяти");
addUnits(90, "девяносто", "девяноста");
addUnits(100, "сто", "ста");
addUnits(200, "двести", "двухсот");
addUnits(300, "триста", "трехсот");
addUnits(400, "четыреста", "четырехсот");
addUnits(500, "пятьсот", "пятисот");
addUnits(600, "шестьсот");
addUnits(700, "семьсот");
addUnits(800, "восемьсот");
addUnits(900, "девятьсот");
addMultiplier(1000, "тысяча", "тысячи", "тысяч");
addStandalone(2, "пара", "пару", "пары", "парочка", "парочку");
addStandalone(10, "десяток", "десятка");
addStandalone(12, "дюжина", "дюжину");
addStandalone(50, "полсотни");
addStandalone(100, "сотня", "сотню", "сотни");

// English. "Two-barred Crossbill" loses its "two" to the quantity; the rest
// still finds the species, with a lower score.
(
  [
    "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
    "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen",
    "seventeen", "eighteen", "nineteen",
  ] as const
).forEach((word, i) => addUnits(i + 1, word));
(
  ["twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"] as const
).forEach((word, i) => addUnits((i + 2) * 10, word));
addMultiplier(100, "hundred");
addMultiplier(1000, "thousand");
addStandalone(2, "couple", "pair");
addStandalone(12, "dozen");

// Strips one inflectional ending so that "синицы"/"синиц"/"синицей" and
// "большие"/"большая" meet. Deliberately crude: both the spoken words and the
// names go through it, so a wrong cut is made on both sides alike, and the
// edit distance absorbs what it misses (the fleeting vowel of "пеночек").
const RU_ENDINGS = [
  "ями", "ами", "ого", "его", "ому", "ему", "ыми", "ими",
  "ах", "ях", "ов", "ев", "ей", "ой", "ий", "ый", "ая", "яя", "ое", "ее", "ые",
  "ие", "ую", "юю", "ых", "их", "ым", "им", "ом", "ем", "ам", "ям",
  "а", "я", "ы", "и", "у", "ю", "е", "о", "ь", "й",
];
const MIN_STEM = 3;

export const stemWord = (word: string): string => {
  if (/[а-яё]/.test(word)) {
    const ending = RU_ENDINGS.find(
      (e) => word.endsWith(e) && word.length - e.length >= MIN_STEM,
    );
    return ending ? word.slice(0, -ending.length) : word;
  }
  // English plurals; Latin names go through the same cut on both sides.
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (/(ch|sh|ss|x)es$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) {
    return word.slice(0, -1);
  }
  return word;
};

// normalizeSearchText (lowercase, ё → е, no accents, hyphen = space), then
// apostrophes dropped ("Cetti's") and any other non-letter, non-digit made a
// space; digits are split from letters ("3х" → "3 х").
const toWords = (text: string): string[] =>
  normalizeSearchText(text)
    .replace(/['’`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/(\p{N})(\p{L})/gu, "$1 $2")
    .replace(/(\p{L})(\p{N})/gu, "$1 $2")
    .split(" ")
    .filter(Boolean);

// Allowed edits grow with the word: none for short words, where one letter
// already makes another word ("сыч"/"сыр").
const maxEdits = (length: number): number =>
  length <= 3 ? 0 : length <= 5 ? 1 : length <= 8 ? 2 : 3;

// `limit`: once every cell of a row exceeds it the distance can only grow, so
// the comparison stops there and returns limit + 1. Keeps the sound pass over
// a whole territory's names cheap: unrelated names are dropped in a few rows.
// `vowelSwap`: the cost of one vowel heard for another (see SOUND_VOWEL_SWAP).
const levenshtein = (a: string, b: string, limit = Infinity, vowelSwap = 1): number => {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] +
          (a[i - 1] === b[j - 1]
            ? 0
            : SOUND_VOWELS.has(a[i - 1]) && SOUND_VOWELS.has(b[j - 1])
              ? vowelSwap
              : 1),
      );
      if (cur[j] < rowMin) rowMin = cur[j];
    }
    if (rowMin > limit) return limit + 1;
    prev = cur;
  }
  return prev[b.length];
};

// What a Russian word sounds like, roughly, for the sound pass: unstressed
// vowels merge (о/а, е/и/я/ы — "камни" for "камне", "сечь" for "сыч"),
// consonants lose their voice (the recognizer hears the final devoiced
// sound), soft and hard signs go, doubled letters become one. Crude on
// purpose, and applied to names and speech alike.
const SOUND_OF: Record<string, string> = {
  о: "а", е: "и", э: "и", я: "и", ы: "и", й: "и", ю: "у",
  б: "п", в: "ф", г: "к", д: "т", ж: "ш", з: "с", щ: "ш", ц: "с",
  ь: "", ъ: "",
};
const russianSoundKey = (words: readonly string[]): string =>
  words
    .join("")
    .replace(/./g, (c) => SOUND_OF[c] ?? c)
    .replace(/(.)\1+/g, "$1");

// The same for English, cruder still: every vowel is one ("dock" for "duck",
// "craig" for "crake"), a silent final e goes, spellings of one sound merge
// (ph/f, ck/c/q/k, z/s). An English recognizer writes real words, so what it
// gets wrong is mostly the vowels and the gluing ("longtailed", "rednecked").
// Field run on the English names of Belarus, 2026-12-24.
const englishSoundKey = (words: readonly string[]): string =>
  words
    .map((word) => (word.length > 3 ? word.replace(/e$/, "") : word))
    .join("")
    .replace(/ph/g, "f")
    .replace(/ck|[cq]/g, "k")
    .replace(/x/g, "ks")
    .replace(/z/g, "s")
    .replace(/y/g, "i")
    .replace(/(.)\1+/g, "$1");

// The sound key in the rules of the words' script: Russian for Cyrillic,
// English for Latin (Latin names fall under it too — harmless, and a
// recognizer set to English spells them as English anyway).
export const soundKey = (words: readonly string[]): string =>
  /[а-я]/.test(words.join("")) ? russianSoundKey(words) : englishSoundKey(words);

interface NameWord {
  surface: string;
  stem: string;
}

interface IndexedName {
  itemIndex: number;
  words: NameWord[];
}

type Token =
  | { kind: "word"; surface: string; stem: string }
  | { kind: "number"; word: NumberWord | null; digits: number | null };

// The magpie as recognizers write it: "сорока" comes out as "40" (field test,
// 2026-12-22 — the formatter turns "сорок-а" into the number). See
// classifyWords.
const MAGPIE = "сорока";
const MAGPIE_DIGITS = "40";

// Classifies the words of one fragment. "сорок" right after a number is the
// magpie ("пять сорок"), not forty. Digits "40" are the magpie, never a
// quantity, where the list has one (`hasMagpie`): a real forty is rare in a
// checklist, a magpie is everywhere, and the recognizer spells the bird
// "40". Only the digits — the word "сорок" is left to the rule above.
const classifyWords = (words: string[], hasMagpie: boolean): Token[] => {
  const tokens: Token[] = [];
  for (const surface of words) {
    if (STOPWORDS.has(surface)) continue;
    if (hasMagpie && surface === MAGPIE_DIGITS) {
      tokens.push({ kind: "word", surface: MAGPIE, stem: stemWord(MAGPIE) });
      continue;
    }
    if (/^\d+$/.test(surface)) {
      tokens.push({ kind: "number", word: null, digits: Number(surface) });
      continue;
    }
    const numberWord = NUMBER_WORDS.get(surface);
    const afterNumber = tokens[tokens.length - 1]?.kind === "number";
    if (numberWord && !(surface === "сорок" && afterNumber)) {
      tokens.push({ kind: "number", word: numberWord, digits: null });
      continue;
    }
    tokens.push({ kind: "word", surface, stem: stemWord(surface) });
  }
  return tokens;
};

const placeOf = (value: number): number => (value >= 100 ? 100 : value >= 10 ? 10 : 1);

// One quantity from a run of number tokens. Words combine while each is of a
// smaller place than the last ("сто двадцать пять", "two hundred five");
// whatever does not combine starts another number, and two numbers in a row
// are a range ("два-три", "3-5"), counted as its upper end.
const parseQuantity = (run: Extract<Token, { kind: "number" }>[]): number | null => {
  const numbers: number[] = [];
  let current: number | null = null;
  let lastPlace = Infinity;
  const flush = () => {
    if (current !== null) numbers.push(current);
    current = null;
    lastPlace = Infinity;
  };
  for (const token of run) {
    if (token.digits !== null) {
      flush();
      numbers.push(token.digits);
      continue;
    }
    const word = token.word;
    if (!word) continue;
    if (word.kind === "standalone") {
      flush();
      numbers.push(word.value);
    } else if (word.kind === "multiplier") {
      current = (current ?? 1) * word.value;
      lastPlace = word.value;
    } else {
      const place = placeOf(word.value);
      if (current !== null && place < lastPlace) {
        current += word.value;
      } else {
        flush();
        current = word.value;
      }
      lastPlace = place;
    }
  }
  flush();
  const positive = numbers.filter((n) => n > 0);
  return positive.length ? Math.max(...positive) : null;
};

export const createVoiceMatcher = <T>(
  items: readonly T[],
  namesOf: (item: T) => Names,
  keyOf: (item: T) => string | number,
): ((phrase: string) => VoiceMatchEntry<T>[]) => {
  const names: IndexedName[] = [];
  // Stem of a name word → names containing it, for candidate lookup.
  const byStem = new Map<string, IndexedName[]>();
  items.forEach((item, itemIndex) => {
    const seen = new Set<string>();
    for (const name of namesOf(item)) {
      if (!name) continue;
      const surfaces = toWords(name);
      const key = surfaces.join(" ");
      if (!surfaces.length || seen.has(key)) continue;
      seen.add(key);
      const indexed: IndexedName = {
        itemIndex,
        words: surfaces.map((surface) => ({ surface, stem: stemWord(surface) })),
      };
      names.push(indexed);
      for (const { stem } of indexed.words) {
        const list = byStem.get(stem);
        if (list) {
          if (list[list.length - 1] !== indexed) list.push(indexed);
        } else {
          byStem.set(stem, [indexed]);
        }
      }
    }
  });
  const stems = [...byStem.keys()];
  const hasMagpie = names.some((name) => name.words.some((w) => w.surface === MAGPIE));

  // Sound keys of every run of consecutive words of every name
  // ("Белоглазый нырок" → белоглазый, нырок, белоглазыйнырок), each with its
  // share of the whole name, for names heard only in part. Russian and
  // English names each by their own rules (see soundKey).
  interface SoundTarget {
    itemIndex: number;
    key: string;
    share: number;
  }
  const soundTargets: SoundTarget[] = [];
  // Letter pair → indexes of the targets that contain it, for the prefilter.
  const targetsByPair = new Map<string, number[]>();
  const pairsOf = (key: string): Set<string> => {
    const pairs = new Set<string>();
    for (let i = 0; i + 1 < key.length; i++) pairs.add(key.slice(i, i + 2));
    return pairs;
  };
  {
    const seenKeys = new Set<string>();
    for (const name of names) {
      const surfaces = name.words.map((w) => w.surface);
      // Mixed-script names (none expected) have no sound rules.
      const text = surfaces.join("");
      if (/[а-я]/.test(text) && /[a-z]/.test(text)) continue;
      const whole = soundKey(surfaces).length;
      for (let from = 0; from < surfaces.length; from++) {
        for (let to = from + 1; to <= surfaces.length; to++) {
          const key = soundKey(surfaces.slice(from, to));
          const seenKey = `${name.itemIndex}|${key}`;
          if (key.length < MIN_SOUND_CHARS || seenKeys.has(seenKey)) continue;
          seenKeys.add(seenKey);
          const index = soundTargets.length;
          soundTargets.push({ itemIndex: name.itemIndex, key, share: key.length / whole });
          for (const pair of pairsOf(key)) {
            const list = targetsByPair.get(pair);
            if (list) list.push(index);
            else targetsByPair.set(pair, [index]);
          }
        }
      }
    }
  }

  // How well a heard sound key sounds like a target key, 0 if not enough.
  // `wholeName`: the key is a whole name, the only comparison where a vowel
  // swap is cheaper (SOUND_VOWEL_SWAP) — against a single word of a longer
  // name it makes everyday words sound like it ("не знаю" ~ "лесной").
  const soundSim = (heard: string, key: string, wholeName: boolean): number => {
    const short = heard.length < SOUND_SHORT_CHARS;
    let sim = 0;
    const longest = Math.max(heard.length, key.length);
    const allowed = Math.floor(longest * SOUND_MAX_EDITS);
    if (Math.abs(heard.length - key.length) <= allowed) {
      const distance = levenshtein(heard, key, allowed, wholeName ? SOUND_VOWEL_SWAP : 1);
      if (distance <= allowed) sim = 1 - distance / longest;
    }
    const part = heard.length / key.length;
    // Russian only: an English recognizer writes whole words, so a start or
    // an end of a name heard is just another word ("field" in "fieldfare").
    if (part < 1 && part >= SOUND_MIN_PART && /[а-я]/.test(heard)) {
      const partScale = COVERAGE_BASE + (1 - COVERAGE_BASE) * part;
      if (short) {
        if (key.startsWith(heard)) sim = Math.max(sim, partScale);
      } else {
        const partAllowed = Math.floor(heard.length * SOUND_MAX_EDITS);
        for (const piece of [key.slice(0, heard.length), key.slice(-heard.length)]) {
          const distance = levenshtein(heard, piece, partAllowed);
          if (distance <= partAllowed) {
            sim = Math.max(sim, (1 - distance / heard.length) * partScale);
          }
        }
      }
    }
    const minSim = short
      ? SOUND_SHORT_MIN_SIM
      : /[а-я]/.test(heard)
        ? SOUND_MIN_SIM
        : SOUND_MIN_SIM_EN;
    return sim >= minSim ? sim : 0;
  };

  // Item index → best sound score for a spoken sound key. Cached: the live
  // preview re-matches the whole phrase on every partial result.
  const soundCache = new Map<string, Map<number, number>>();
  const scoreSpanBySound = (spoken: SpanWord[]): Map<number, number> => {
    const heard = soundKey(spoken.map((w) => w.surface));
    const cached = soundCache.get(heard);
    if (cached) return cached;
    const result = new Map<number, number>();
    if (heard.length >= MIN_SOUND_CHARS && /[а-яa-z]/.test(heard)) {
      const pairs = pairsOf(heard);
      const needed = Math.max(2, Math.ceil(pairs.size * SOUND_MIN_SHARED_PAIRS));
      const shared = new Map<number, number>();
      for (const pair of pairs) {
        for (const index of targetsByPair.get(pair) ?? []) {
          shared.set(index, (shared.get(index) ?? 0) + 1);
        }
      }
      for (const [index, count] of shared) {
        if (count < needed) continue;
        const { itemIndex, key, share } = soundTargets[index];
        const sim = soundSim(heard, key, share === 1);
        if (!sim) continue;
        const score = SOUND_SIM * sim * (COVERAGE_BASE + (1 - COVERAGE_BASE) * share);
        if (score > (result.get(itemIndex) ?? 0)) result.set(itemIndex, score);
      }
    }
    soundCache.set(heard, result);
    return result;
  };

  // Spoken stem → name stems within the allowed edits, with their similarity.
  // Cached: a word is compared with the whole vocabulary once per matcher.
  const similarCache = new Map<string, Map<string, number>>();
  const similarStems = (stem: string): Map<string, number> => {
    const cached = similarCache.get(stem);
    if (cached) return cached;
    const result = new Map<string, number>();
    for (const other of stems) {
      const longest = Math.max(stem.length, other.length);
      const allowed = maxEdits(Math.min(stem.length, other.length));
      if (Math.abs(stem.length - other.length) > allowed) continue;
      const distance = other === stem ? 0 : levenshtein(stem, other);
      if (distance <= allowed) result.set(other, STEM_SIM * (1 - distance / longest));
    }
    similarCache.set(stem, result);
    return result;
  };

  type SpanWord = Extract<Token, { kind: "word" }>;

  // How well the spoken words name this name: every spoken word must match a
  // different word of the name (order is free); the mean similarity is scaled
  // down for name words left unsaid. `exact` counts words heard verbatim, to
  // order equal scores: "ворона" puts the crow before the raven.
  const scoreName = (
    spoken: SpanWord[],
    name: IndexedName,
  ): { score: number; exact: number } | null => {
    if (spoken.length > name.words.length) return null;
    const used = new Set<number>();
    let total = 0;
    let exact = 0;
    for (const word of spoken) {
      const similar = similarStems(word.stem);
      let best = -1;
      let bestSim = 0;
      name.words.forEach((nameWord, i) => {
        if (used.has(i)) return;
        const sim = nameWord.surface === word.surface ? 1 : (similar.get(nameWord.stem) ?? 0);
        if (sim > bestSim) {
          bestSim = sim;
          best = i;
        }
      });
      if (best < 0) return null;
      used.add(best);
      total += bestSim;
      if (bestSim === 1) exact++;
    }
    const coverage = spoken.length / name.words.length;
    return {
      score: (total / spoken.length) * (COVERAGE_BASE + (1 - COVERAGE_BASE) * coverage),
      exact,
    };
  };

  // Species for a span of words, best first, each scored by its best name.
  // Cached: segment scores the same spans again for each split it tries.
  const spanCache = new Map<string, VoiceCandidate<T>[]>();
  const scoreSpan = (spoken: SpanWord[]): VoiceCandidate<T>[] => {
    const cacheKey = spoken.map((w) => w.surface).join(" ");
    const cached = spanCache.get(cacheKey);
    if (cached) return cached;
    const scored = scoreSpanUncached(spoken);
    spanCache.set(cacheKey, scored);
    return scored;
  };
  const scoreSpanUncached = (spoken: SpanWord[]): VoiceCandidate<T>[] => {
    const candidates = new Set<IndexedName>();
    for (const stem of similarStems(spoken[0].stem).keys()) {
      byStem.get(stem)?.forEach((name) => candidates.add(name));
    }
    const best = new Map<number, { score: number; exact: number }>();
    for (const name of candidates) {
      const scored = scoreName(spoken, name);
      const current = best.get(name.itemIndex);
      if (scored && (!current || scored.score > current.score)) {
        best.set(name.itemIndex, scored);
      }
    }
    for (const [itemIndex, score] of scoreSpanBySound(spoken)) {
      const current = best.get(itemIndex);
      if (!current || score > current.score) best.set(itemIndex, { score, exact: 0 });
    }
    return [...best]
      .filter(([, { score }]) => score >= MIN_SCORE)
      // Scores within float noise are equal ("ворона": 1 × 0.9 vs 0.9 × 1).
      .sort(([, a], [, b]) =>
        Math.abs(b.score - a.score) > 1e-9 ? b.score - a.score : b.exact - a.exact,
      )
      .map(([itemIndex, { score }]) => ({ item: items[itemIndex], score }));
  };

  const isSure = ([top, second]: VoiceCandidate<T>[]): boolean =>
    !!top && top.score >= MATCH_SCORE && (!second || top.score - second.score >= MATCH_MARGIN);

  // A span whose best guess is also a sure match of a part of it: the rest is
  // a word the recognizer glued on ("tiger bean goose", "osprey you" —
  // English run on Belarus, 2026-12-24). The whole span is still the better
  // split (more words covered), so without this a sure species would become
  // a choice.
  const sureWithin = (span: SpanWord[], item: T): boolean => {
    for (let length = span.length - 1; length >= 1; length--) {
      for (let from = 0; from + length <= span.length; from++) {
        const part = scoreSpan(span.slice(from, from + length));
        if (isSure(part) && part[0].item === item) return true;
      }
    }
    return false;
  };

  type Piece =
    | { kind: "entry"; entry: VoiceMatchEntry<T> }
    | { kind: "number"; quantity: number | null };

  // Splits a run of words into species and unknown words, maximizing the
  // total of score × words, so a whole name beats its parts ("большая синица"
  // is one species, not "Большой баклан?" + "синица?"). Unknown words score 0
  // and adjacent ones become one "not found" entry.
  const segment = (words: SpanWord[]): VoiceMatchEntry<T>[] => {
    const best: ({ value: number; entries: VoiceMatchEntry<T>[] } | undefined)[] = [
      { value: 0, entries: [] },
    ];
    const offer = (at: number, value: number, entries: VoiceMatchEntry<T>[]) => {
      const current = best[at];
      if (!current || value > current.value) best[at] = { value, entries };
    };
    for (let i = 0; i < words.length; i++) {
      const from = best[i];
      if (!from) continue;
      const word = words[i];
      const last = from.entries[from.entries.length - 1];
      offer(
        i + 1,
        from.value,
        last?.status === "none"
          ? [...from.entries.slice(0, -1), { ...last, heard: `${last.heard} ${word.surface}` }]
          : [...from.entries, { status: "none", heard: word.surface, quantity: null }],
      );
      for (let length = 1; length <= MAX_SPAN_WORDS && i + length <= words.length; length++) {
        const span = words.slice(i, i + length);
        const candidates = scoreSpan(span);
        if (!candidates.length) continue;
        const heard = span.map((w) => w.surface).join(" ");
        const [top] = candidates;
        const entry: VoiceMatchEntry<T> =
          isSure(candidates) || sureWithin(span, top.item)
            ? { status: "matched", item: top.item, score: top.score, heard, quantity: null }
            : {
                status: "ambiguous",
                candidates: candidates.slice(0, MAX_CANDIDATES),
                heard,
                quantity: null,
              };
        offer(
          i + length,
          from.value + top.score * length - ENTRY_COST,
          [...from.entries, entry],
        );
      }
    }
    return best[words.length]?.entries ?? [];
  };

  const addQuantity = (entry: VoiceMatchEntry<T>, quantity: number | null) => {
    if (quantity === null) return;
    entry.quantity = (entry.quantity ?? 0) + quantity;
  };

  // One name cut in two by punctuation: the recognizer ends a result at a
  // pause and adds its own commas, so "Лесная. Завирушка" comes from one name
  // said with a breath in the middle (field test, 2026-12-24). The last entry
  // of a fragment and the first of the next become one if their words,
  // segmented together, are one sure species — "зяблик, зарянка" stays two.
  // Not across separator words: "и", "ещё" are said on purpose.
  const glue = (
    a: VoiceMatchEntry<T>,
    b: VoiceMatchEntry<T>,
  ): Extract<VoiceMatchEntry<T>, { status: "matched" }> | null => {
    const words: SpanWord[] = `${a.heard} ${b.heard}`
      .split(" ")
      .map((surface) => ({ kind: "word", surface, stem: stemWord(surface) }));
    if (words.length > MAX_SPAN_WORDS) return null;
    const joined = segment(words);
    if (joined.length !== 1 || joined[0].status !== "matched") return null;
    const quantity =
      a.quantity === null && b.quantity === null ? null : (a.quantity ?? 0) + (b.quantity ?? 0);
    return { ...joined[0], quantity };
  };

  return (phrase: string) => {
    const result: VoiceMatchEntry<T>[] = [];
    // `afterPunctuation`: the fragment follows a punctuation mark, not a
    // separator word (see glue).
    const fragments = phrase
      .split(/[,.;:!?\n]+/)
      .flatMap((fragment) => {
        // Separator words cut a fragment further.
        const parts: string[][] = [[]];
        for (const word of toWords(fragment)) {
          if (SEPARATORS.has(word)) parts.push([]);
          else parts[parts.length - 1].push(word);
        }
        return parts.map((words, i) => ({ words, afterPunctuation: i === 0 }));
      })
      .filter(({ words }) => words.length > 0);

    // The last entry of the previous fragment, if the fragment ended in words
    // (a number after it binds the two pieces to different things).
    let tail: VoiceMatchEntry<T> | null = null;
    for (const { words, afterPunctuation } of fragments) {
      const tokens = classifyWords(words, hasMagpie);
      if (!tokens.length) continue;

      // Alternating runs of words and numbers, in spoken order.
      const pieces: Piece[] = [];
      for (let i = 0; i < tokens.length; ) {
        const kind = tokens[i].kind;
        let j = i;
        while (j < tokens.length && tokens[j].kind === kind) j++;
        const run = tokens.slice(i, j);
        if (kind === "number") {
          pieces.push({
            kind: "number",
            quantity: parseQuantity(run as Extract<Token, { kind: "number" }>[]),
          });
        } else {
          segment(run as SpanWord[]).forEach((entry) => pieces.push({ kind: "entry", entry }));
        }
        i = j;
      }

      const entries = pieces.flatMap((p) => (p.kind === "entry" ? [p.entry] : []));
      if (!entries.length) {
        // A fragment of numbers only ("зяблик. Три.") counts the species
        // before it, unless that one already has a quantity.
        const previous = result[result.length - 1];
        if (previous && previous.quantity === null) {
          pieces.forEach((p) => p.kind === "number" && addQuantity(previous, p.quantity));
        }
        tail = null;
        continue;
      }

      const nameFirst = tokens[0].kind === "word";
      const numberLast = tokens[tokens.length - 1].kind === "number";
      const postfix = nameFirst && numberLast;
      pieces.forEach((piece, index) => {
        if (piece.kind !== "number") return;
        const before = pieces
          .slice(0, index)
          .reverse()
          .find((p): p is Extract<Piece, { kind: "entry" }> => p.kind === "entry");
        const after = pieces
          .slice(index + 1)
          .find((p): p is Extract<Piece, { kind: "entry" }> => p.kind === "entry");
        const target = postfix ? (before ?? after) : (after ?? before);
        if (target) addQuantity(target.entry, piece.quantity);
      });

      const glued =
        tail && afterPunctuation && tokens[0].kind === "word" ? glue(tail, entries[0]) : null;
      if (glued) {
        result[result.length - 1] = glued;
        entries[0] = glued;
        result.push(...entries.slice(1));
      } else {
        result.push(...entries);
      }
      tail = tokens[tokens.length - 1].kind === "word" ? entries[entries.length - 1] : null;
    }

    // A species named twice is one row with the quantities summed. Only
    // certain matches merge: an ambiguous row is still a question to the user.
    const merged: VoiceMatchEntry<T>[] = [];
    const byKey = new Map<string | number, Extract<VoiceMatchEntry<T>, { status: "matched" }>>();
    for (const entry of result) {
      if (entry.status !== "matched") {
        merged.push(entry);
        continue;
      }
      const key = keyOf(entry.item);
      const existing = byKey.get(key);
      if (existing) {
        if (entry.quantity !== null) addQuantity(existing, entry.quantity);
        existing.score = Math.max(existing.score, entry.score);
      } else {
        byKey.set(key, entry);
        merged.push(entry);
      }
    }
    return merged;
  };
};

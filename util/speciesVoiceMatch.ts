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

const levenshtein = (a: string, b: string): number => {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    prev = cur;
  }
  return prev[b.length];
};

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

// Classifies the words of one fragment. "сорок" right after a number is the
// magpie ("пять сорок"), not forty.
const classifyWords = (words: string[]): Token[] => {
  const tokens: Token[] = [];
  for (const surface of words) {
    if (STOPWORDS.has(surface)) continue;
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
  const scoreSpan = (spoken: SpanWord[]): VoiceCandidate<T>[] => {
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
    return [...best]
      .filter(([, { score }]) => score >= MIN_SCORE)
      // Scores within float noise are equal ("ворона": 1 × 0.9 vs 0.9 × 1).
      .sort(([, a], [, b]) =>
        Math.abs(b.score - a.score) > 1e-9 ? b.score - a.score : b.exact - a.exact,
      )
      .map(([itemIndex, { score }]) => ({ item: items[itemIndex], score }));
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
        const [top, second] = candidates;
        const entry: VoiceMatchEntry<T> =
          top.score >= MATCH_SCORE && (!second || top.score - second.score >= MATCH_MARGIN)
            ? { status: "matched", item: top.item, score: top.score, heard, quantity: null }
            : {
                status: "ambiguous",
                candidates: candidates.slice(0, MAX_CANDIDATES),
                heard,
                quantity: null,
              };
        offer(i + length, from.value + top.score * length, [...from.entries, entry]);
      }
    }
    return best[words.length]?.entries ?? [];
  };

  const addQuantity = (entry: VoiceMatchEntry<T>, quantity: number | null) => {
    if (quantity === null) return;
    entry.quantity = (entry.quantity ?? 0) + quantity;
  };

  return (phrase: string) => {
    const result: VoiceMatchEntry<T>[] = [];
    const fragments = phrase
      .split(/[,.;:!?\n]+/)
      .flatMap((fragment) => {
        // Separator words cut a fragment further.
        const parts: string[][] = [[]];
        for (const word of toWords(fragment)) {
          if (SEPARATORS.has(word)) parts.push([]);
          else parts[parts.length - 1].push(word);
        }
        return parts;
      })
      .filter((words) => words.length > 0);

    for (const words of fragments) {
      const tokens = classifyWords(words);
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

      result.push(...entries);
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

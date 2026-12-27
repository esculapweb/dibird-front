/**
 * On-device custom language model for voice dictation of species (iOS 17+;
 * VOICE_INPUT_PLAN.md, Notion #291).
 *
 * Why: hints (contextualStrings) only tip the recognizer between words it
 * already knows. Rare names are not among them, so it cuts them into
 * everyday words ("истреби нае сова", "хохла ты жаворонк") or swaps them for
 * one ("фильм" for "филин"). A custom model teaches it the names themselves.
 *
 * Optional all the way: no native module (Android, Jest, a binary built before
 * the module), an older iOS or a failed preparation — the caller gets null and
 * dictation runs with the hints alone, as before.
 */
import SpeechLanguageModel, {
  PreparedLanguageModel,
} from "../modules/speech-language-model";

export type { PreparedLanguageModel };

// Names the training data; one for every list.
const IDENTIFIER = "com.dibird.app.species";
// Weight of each name against the recognizer's own language model. A guess
// for the phase 0 check on the phone; raise it if names still lose to
// everyday words, lower it if everyday speech starts turning into names.
const PHRASE_COUNT = 50;

// A short stable hash (djb2) of the list, for the on-disk cache key.
const hashOf = (text: string): string => {
  let hash = 5381;
  for (let i = 0; i < text.length; i++) {
    hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
  }
  return (hash >>> 0).toString(36);
};

// One preparation per list per app run; the module keeps the compiled model on
// disk across runs. A failure is not remembered, so a later sheet retries.
const prepared = new Map<string, Promise<PreparedLanguageModel | null>>();

export const isSpeechLanguageModelSupported = (): boolean =>
  !!SpeechLanguageModel?.isSupported();

export const prepareSpeechLanguageModel = (
  locale: string,
  phrases: readonly string[],
): Promise<PreparedLanguageModel | null> => {
  if (!SpeechLanguageModel || !isSpeechLanguageModelSupported() || !phrases.length) {
    // Diagnostics for the check on the phone: which way "no model" came out.
    if (__DEV__) {
      console.warn(
        `[speechLanguageModel] ${locale}: no model — ${
          !SpeechLanguageModel
            ? "native module missing (binary built without modules/speech-language-model)"
            : !isSpeechLanguageModelSupported()
              ? "iOS below 17"
              : "empty list"
        }`,
      );
    }
    return Promise.resolve(null);
  }
  const key = `${locale}-${phrases.length}-${hashOf(phrases.join("\n"))}`;
  const existing = prepared.get(key);
  if (existing) return existing;

  const started = Date.now();
  if (__DEV__) {
    // Empty: the locale takes no custom pronunciations — a hint it may take
    // no custom model at all.
    console.warn(
      `[speechLanguageModel] ${locale}: ${
        SpeechLanguageModel.supportedPhonemes(locale).length
      } phonemes supported, compiling ${phrases.length} phrases`,
    );
  }
  const promise = SpeechLanguageModel.prepare({
    locale,
    identifier: IDENTIFIER,
    key,
    phrases: [...phrases],
    count: PHRASE_COUNT,
  })
    .then((model) => {
      // Diagnostics for the check on the phone (phase 0): how long a list
      // takes to compile, and whether the locale takes custom models at all.
      if (__DEV__) {
        console.warn(
          `[speechLanguageModel] ${locale}: ${phrases.length} phrases ready in ${Date.now() - started} ms`,
        );
      }
      return model;
    })
    .catch((e: unknown) => {
      // Not an error for the user: dictation goes on with the hints alone.
      prepared.delete(key);
      if (__DEV__) console.warn(`[speechLanguageModel] ${locale}: preparation failed`, e);
      return null;
    });
  prepared.set(key, promise);
  return promise;
};

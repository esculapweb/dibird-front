import ExpoModulesCore
import Speech

// Builds an on-device custom language model for SFSpeechRecognizer from a list
// of phrases — the species names of a diary's territory — so that the
// recognizer writes "оляпка" instead of the everyday words that sound like it
// (VOICE_INPUT_PLAN.md, Notion #291). The prepared model is handed to the
// recognition request through the iosCustomLanguageModel option that
// patches/expo-speech-recognition+57.1.1.patch adds.
//
// iOS 17+ only (SFCustomLanguageModelData). The model is used only by
// on-device recognition, which useSpeechInput always requires.
public class SpeechLanguageModelModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SpeechLanguageModel")

    Function("isSupported") { () -> Bool in
      if #available(iOS 17, *) { return true }
      return false
    }

    // X-SAMPA symbols the locale accepts for custom pronunciations. Empty
    // means the locale takes no pronunciations — and is a cheap hint whether
    // it takes custom models at all.
    Function("supportedPhonemes") { (locale: String) -> [String] in
      if #available(iOS 17, *) {
        return SFCustomLanguageModelData.supportedPhonemes(locale: Locale(identifier: locale))
      }
      return []
    }

    // Exports the training data and compiles it into a model. Slow (seconds),
    // so the result is kept on disk under `key`: the caller derives the key
    // from the locale and the phrases, and the same list is not compiled twice.
    AsyncFunction("prepare") { (options: PrepareOptions) async throws -> [String: String] in
      guard #available(iOS 17, *) else { throw UnsupportedException() }

      let fileManager = FileManager.default
      let base = try fileManager
        .url(for: .cachesDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
        .appendingPathComponent("SpeechLanguageModel", isDirectory: true)
      let dir = base.appendingPathComponent(options.key, isDirectory: true)
      let languageModel = dir.appendingPathComponent("lm")
      let vocabulary = dir.appendingPathComponent("vocab")
      let result = ["languageModel": languageModel.path, "vocabulary": vocabulary.path]

      if fileManager.fileExists(atPath: languageModel.path)
        && fileManager.fileExists(atPath: vocabulary.path)
      {
        return result
      }

      // One list at a time is all the app needs: older models go, so the
      // caches do not grow with every territory visited.
      try? fileManager.removeItem(at: base)
      try fileManager.createDirectory(at: dir, withIntermediateDirectories: true)

      let data = SFCustomLanguageModelData(
        locale: Locale(identifier: options.locale),
        identifier: options.identifier,
        version: options.key
      )
      for phrase in options.phrases where !phrase.isEmpty {
        data.insert(
          phraseCount: SFCustomLanguageModelData.PhraseCount(phrase: phrase, count: options.count))
      }
      let asset = dir.appendingPathComponent("training.bin")
      try await data.export(to: asset)

      let configuration = SFSpeechLanguageModel.Configuration(
        languageModel: languageModel, vocabulary: vocabulary)
      do {
        // Not the clientIdentifier: variant, deprecated since iOS 26; this one
        // is there since iOS 17 as well.
        try await SFSpeechLanguageModel.prepareCustomLanguageModel(
          for: asset, configuration: configuration)
      } catch {
        // A half-written model must not pass for a ready one next time.
        try? fileManager.removeItem(at: dir)
        throw error
      }
      return result
    }
  }
}

struct PrepareOptions: Record {
  // Recognition locale, "ru-RU".
  @Field var locale: String = ""
  // Names the model's training data (SFCustomLanguageModelData); same for
  // every list.
  @Field var identifier: String = ""
  // Cache key of this list (locale + phrases), safe as a directory name.
  @Field var key: String = ""
  @Field var phrases: [String] = []
  // Weight of each phrase relative to the recognizer's own language model.
  @Field var count: Int = 1
}

final class UnsupportedException: Exception {
  override var reason: String {
    "Custom speech language models need iOS 17 or later"
  }
}

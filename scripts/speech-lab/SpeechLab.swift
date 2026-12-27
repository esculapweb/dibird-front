// Speech lab: runs recordings through Apple's on-device recognizer on this Mac,
// the same engine and the same custom language model the app uses on iPhone
// (modules/speech-language-model, VOICE_INPUT_PLAN.md, Notion #291), so that
// hints, model weights and pronunciations can be tried in minutes instead of
// a native build per attempt. See README.md next to this file.
//
// Each recording is recognized four ways:
//   PLAIN — nothing added;
//   HINTS — contextualStrings only (what every platform gets);
//   MODEL — the custom language model only;
//   BOTH  — hints + model, as the app runs on iOS 17+.
//
// Usage (through run.sh, which builds the .app this needs — macOS grants
// speech recognition only to an app bundle with a usage description):
//   SpeechLab --names names.txt [--hints hints.txt] [--count 50]
//             [--pron pron.txt] [--weight 0.8] [--punct] [--locale ru-RU]
//             file.aiff...
// names.txt / hints.txt: one phrase per line. pron.txt: "word|X-SAMPA" lines.

import Foundation
import Speech

setbuf(stdout, nil)

struct Options {
  var names: [String] = []
  var hints: [String]?
  var count = 50
  var pronunciations: [(String, String)] = []
  var weight: Double?
  var punctuation = false
  var locale = Locale(identifier: "ru-RU")
  var files: [URL] = []
}

func readLines(_ path: String) -> [String] {
  guard let text = try? String(contentsOfFile: path, encoding: .utf8) else {
    print("cannot read \(path)")
    exit(2)
  }
  return text.split(whereSeparator: \.isNewline).map { $0.trimmingCharacters(in: .whitespaces) }
    .filter { !$0.isEmpty }
}

func parseOptions() -> Options {
  var options = Options()
  var args = CommandLine.arguments.dropFirst().makeIterator()
  while let arg = args.next() {
    switch arg {
    case "--names": options.names = readLines(args.next() ?? "")
    case "--hints": options.hints = readLines(args.next() ?? "")
    case "--count": options.count = Int(args.next() ?? "") ?? options.count
    case "--weight": options.weight = Double(args.next() ?? "")
    case "--punct": options.punctuation = true
    case "--locale": options.locale = Locale(identifier: args.next() ?? "ru-RU")
    case "--pron":
      options.pronunciations = readLines(args.next() ?? "").compactMap { line in
        let parts = line.split(separator: "|", maxSplits: 1).map(String.init)
        return parts.count == 2 ? (parts[0], parts[1]) : nil
      }
    default: options.files.append(URL(fileURLWithPath: arg))
    }
  }
  if options.names.isEmpty || options.files.isEmpty {
    print("usage: SpeechLab --names names.txt [options] file...")
    exit(2)
  }
  return options
}

let options = parseOptions()

func recognize(
  _ url: URL, hints: [String]?, model: SFSpeechLanguageModel.Configuration?
) async -> String {
  guard let recognizer = SFSpeechRecognizer(locale: options.locale) else {
    return "ERR no recognizer for \(options.locale.identifier)"
  }
  let request = SFSpeechURLRecognitionRequest(url: url)
  // As the app: on-device only — the custom model is ignored otherwise.
  request.requiresOnDeviceRecognition = true
  request.addsPunctuation = options.punctuation
  if let hints { request.contextualStrings = hints }
  if let model { request.customizedLanguageModel = model }
  return await withCheckedContinuation { continuation in
    var done = false
    // Since macOS/iOS 18 a pause ends a segment: the result with speech
    // metadata is that segment's final text, and the next one starts afresh,
    // so the last isFinal holds only the last segment. Segments are collected
    // the way expo-speech-recognition does it (speechDuration > 0 = final),
    // and the app's hook joins them with ". " (joinTranscript).
    var segments: [String] = []
    recognizer.recognitionTask(with: request) { result, error in
      if done { return }
      if let result {
        let text = result.bestTranscription.formattedString
        let segmentDone = (result.speechRecognitionMetadata?.speechDuration ?? 0) > 0
        if result.isFinal || segmentDone, !text.isEmpty, segments.last != text {
          segments.append(text)
        }
        if result.isFinal {
          done = true
          continuation.resume(returning: segments.joined(separator: ". "))
        }
      } else if let error {
        done = true
        continuation.resume(
          returning: segments.isEmpty
            ? "ERR \(error.localizedDescription)" : segments.joined(separator: ". "))
      }
    }
  }
}

// The model exactly as SpeechLanguageModelModule.prepare builds it, plus the
// knobs the app does not use yet (pronunciations, weight).
func prepareModel() async throws -> SFSpeechLanguageModel.Configuration {
  let dir = FileManager.default.temporaryDirectory
    .appendingPathComponent("speech-lab-\(UUID().uuidString)", isDirectory: true)
  try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
  let data = SFCustomLanguageModelData(
    locale: options.locale, identifier: "com.dibird.app.species", version: "lab")
  for name in options.names {
    data.insert(phraseCount: SFCustomLanguageModelData.PhraseCount(phrase: name, count: options.count))
  }
  for (word, phonemes) in options.pronunciations {
    data.insert(term: SFCustomLanguageModelData.CustomPronunciation(grapheme: word, phonemes: [phonemes]))
  }
  let asset = dir.appendingPathComponent("training.bin")
  try await data.export(to: asset)

  let languageModel = dir.appendingPathComponent("lm")
  let vocabulary = dir.appendingPathComponent("vocab")
  var configuration = SFSpeechLanguageModel.Configuration(
    languageModel: languageModel, vocabulary: vocabulary)
  if let weight = options.weight {
    if #available(macOS 26, *) {
      configuration = SFSpeechLanguageModel.Configuration(
        languageModel: languageModel, vocabulary: vocabulary, weight: NSNumber(value: weight))
    } else {
      print("--weight needs macOS 26; ignored")
    }
  }
  try await SFSpeechLanguageModel.prepareCustomLanguageModel(for: asset, configuration: configuration)
  return configuration
}

let authorized = DispatchSemaphore(value: 0)
SFSpeechRecognizer.requestAuthorization { status in
  if status != .authorized {
    print("speech recognition not authorized (status \(status.rawValue)):",
          "allow SpeechLab in System Settings → Privacy & Security → Speech Recognition")
    exit(1)
  }
  authorized.signal()
}
authorized.wait()

Task {
  let phonemes = SFCustomLanguageModelData.supportedPhonemes(locale: options.locale)
  print("locale \(options.locale.identifier): \(phonemes.count) phonemes for pronunciations")
  let started = Date()
  let model: SFSpeechLanguageModel.Configuration
  do {
    model = try await prepareModel()
  } catch {
    print("model preparation failed: \(error)")
    exit(1)
  }
  let hints = options.hints ?? options.names
  print(
    "model: \(options.names.count) phrases × \(options.count)",
    options.weight.map { "weight \($0)" } ?? "",
    "— ready in \(Int(Date().timeIntervalSince(started) * 1000)) ms; \(hints.count) hints\n")

  for file in options.files {
    print("== \(file.lastPathComponent)")
    print("PLAIN: \(await recognize(file, hints: nil, model: nil))")
    print("HINTS: \(await recognize(file, hints: hints, model: nil))")
    print("MODEL: \(await recognize(file, hints: nil, model: model))")
    print("BOTH:  \(await recognize(file, hints: hints, model: model))\n")
  }
  exit(0)
}
dispatchMain()

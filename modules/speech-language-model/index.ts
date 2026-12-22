import { requireOptionalNativeModule } from "expo";

export interface PreparedLanguageModel {
  // Paths of the compiled model and vocabulary, as the recognizer's
  // iosCustomLanguageModel option takes them.
  languageModel: string;
  vocabulary: string;
}

interface SpeechLanguageModelNative {
  isSupported(): boolean;
  supportedPhonemes(locale: string): string[];
  prepare(options: {
    locale: string;
    identifier: string;
    key: string;
    phrases: string[];
    count: number;
  }): Promise<PreparedLanguageModel>;
}

// Null on Android, in Jest and in a binary built before this module existed:
// callers then go on without a custom model.
export default requireOptionalNativeModule<SpeechLanguageModelNative>("SpeechLanguageModel");

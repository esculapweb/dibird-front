/**
 * Speech recognition for voice input of species (VOICE_INPUT_PLAN.md, phase 2;
 * Notion #291). Turns what is said into text; matching the text to species is
 * util/speciesVoiceMatch.ts.
 *
 * On-device only (decision 2 of the plan): `requiresOnDeviceRecognition`, so
 * the audio never leaves the phone and the feature works in the field without
 * network. Where the device cannot recognize on its own, `available` is false
 * and the caller hides the microphone button instead of failing on tap.
 *
 * The native module is imported directly: it ships in the 26.12.0 store build
 * (STORE_RELEASE_STEPS.md §1), and with `runtimeVersion: appVersion` an
 * update never reaches a binary of another version, so there is no binary
 * without it to guard against.
 *
 * Recognizer events are global to the app, so a hook instance reacts to them
 * only while it owns the session it started: two screens with a microphone
 * button do not hear each other.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Linking, Platform } from "react-native";
import { useTranslation } from "react-i18next";
import Toast from "react-native-toast-message";
import {
  ExpoSpeechRecognitionErrorCode,
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from "expo-speech-recognition";

import { BottomSheet } from "../services/bottomSheet";
import type { PreparedLanguageModel } from "../services/speechLanguageModel";
import { AppError } from "../types";
import { useApiError } from "./useApiError";

export type SpeechInputStatus = "idle" | "starting" | "listening" | "stopping";

// The recognizer wants a full locale; the app has two languages.
const RECOGNITION_LOCALES: Record<string, string> = { ru: "ru-RU", en: "en-US" };

export const recognitionLocale = (language: string | undefined): string =>
  RECOGNITION_LOCALES[(language ?? "").split("-")[0]] ?? RECOGNITION_LOCALES.en;

// expo-speech-recognition creates a strictly on-device recognizer only from
// Android 13 (API 33, createOnDeviceSpeechRecognizer). Below that it falls back
// to the regular system recognizer with EXTRA_PREFER_OFFLINE — a hint, not a
// guarantee, so speech may reach Google's servers — while
// supportsOnDeviceRecognition() can already be true on Android 12. The privacy
// policy and the store declarations promise on-device only, so the button is
// hidden there (VOICE_INPUT_PLAN.md, log 2026-12-23).
export const MIN_ANDROID_API_FOR_DICTATION = 33;

// Dev builds only: lets dictation be tried on a phone below Android 13, through
// the regular system recognizer and over the network (start() drops the
// on-device requirement), so speech does leave the device. __DEV__ keeps it out of every release and OTA bundle; the flag lives
// in .env.development.local, so it is off unless asked for.
const isOldAndroidDictationForced = (): boolean =>
  __DEV__ &&
  Platform.OS === "android" &&
  Number(Platform.Version) < MIN_ANDROID_API_FOR_DICTATION &&
  process.env.EXPO_PUBLIC_FORCE_ANDROID_DICTATION === "1";

// Static per device, so read once. Whether the language model is installed is
// only known when recognition starts (an error then, see downloadLanguage).
export const isSpeechInputAvailable = (): boolean => {
  if (isOldAndroidDictationForced()) return ExpoSpeechRecognitionModule.isRecognitionAvailable();
  return (
    !(Platform.OS === "android" && Number(Platform.Version) < MIN_ANDROID_API_FOR_DICTATION) &&
    ExpoSpeechRecognitionModule.isRecognitionAvailable() &&
    ExpoSpeechRecognitionModule.supportsOnDeviceRecognition()
  );
};

// SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE: the on-device recognizer supports
// the language, but its model is not downloaded yet. The library reports it as
// "language-not-supported", the same as code 12 (no such language at all).
const ANDROID_LANGUAGE_NOT_DOWNLOADED = 13;

// The download of a language model that has not finished yet. The system dialog
// closes at once and the download (about 50 MB) goes on in the background, so
// the user may tap the microphone again, or reopen the sheet, before it ends —
// hence module state, not the hook's. `dialogShown` tells a running download
// from one whose dialog the system never let open.
let languageDownload: { locale: string; dialogShown: boolean } | null = null;

type SpeechErrorKind =
  | "no_speech"
  | "offline_model"
  | "language_download"
  | "language_download_failed"
  | "failed";

// What the user is told for each recognizer error. `null` — nothing: "aborted"
// is our own abort(). With on-device recognition required, "network" and the
// "not supported"/"not allowed" service errors mean the language model for
// on-device recognition is missing, so they share one message.
const ERROR_KIND: Partial<Record<ExpoSpeechRecognitionErrorCode, SpeechErrorKind | null>> = {
  aborted: null,
  "no-speech": "no_speech",
  "speech-timeout": "no_speech",
  "language-not-supported": "offline_model",
  "service-not-allowed": "offline_model",
  network: "offline_model",
};

const speechError = (kind: SpeechErrorKind, message?: string): AppError =>
  Object.assign(new Error(message || kind), { code: `speech_${kind}` });

// Final results are joined with a sentence break: a pause between them is a
// boundary between species for the matcher, like a comma.
export const joinTranscript = (finals: readonly string[], partial: string): string =>
  [...finals, partial].map((s) => s.trim()).filter(Boolean).join(". ");

export interface StartSpeechOptions {
  // Names to bias the recognizer towards (iOS contextualStrings, Android 13+
  // EXTRA_BIASING_STRINGS). How many help rather than slow the start is a
  // phase 0 question.
  contextualStrings?: string[];
  // On-device model trained on those names (iOS 17+, see
  // services/speechLanguageModel.ts); null — none, hints only.
  customLanguageModel?: PreparedLanguageModel | null;
}

export const useSpeechInput = () => {
  const { t, i18n } = useTranslation();
  const { showErrorToast } = useApiError();

  const [available] = useState(isSpeechInputAvailable);
  const [status, setStatusState] = useState<SpeechInputStatus>("idle");
  const [finals, setFinals] = useState<string[]>([]);
  const [partial, setPartial] = useState("");
  // The partial results each final one came after, one list per final: the
  // final pass sometimes drops a word the partials had ("great tit" → "great",
  // iPhone, 2026-12-24), so the caller may prefer one of them.
  const [drafts, setDrafts] = useState<string[][]>([]);
  const segmentDrafts = useRef<string[]>([]);
  // The last final result taken, to recognize its repeat (see "result").
  const lastFinal = useRef("");
  const [volume, setVolume] = useState(0);

  const statusRef = useRef<SpeechInputStatus>("idle");
  const ownsSession = useRef(false);
  // One message per session: a "no-speech" error is followed by "nomatch" on
  // some recognizers, and the user should not get two toasts for one silence.
  const errorShown = useRef(false);
  const heardAnything = useRef(false);

  const setStatus = useCallback((next: SpeechInputStatus) => {
    statusRef.current = next;
    setStatusState(next);
  }, []);

  const toastSpeechError = useCallback(
    (kind: SpeechErrorKind, message?: string) => {
      showErrorToast(speechError(kind, message), "useSpeechInput", () => ({
        title: t(`speech_${kind}`),
        message: t(`speech_${kind}_hint`),
      }));
    },
    [showErrorToast, t],
  );

  const showSpeechError = useCallback(
    (kind: SpeechErrorKind, message?: string) => {
      if (errorShown.current) return;
      errorShown.current = true;
      toastSpeechError(kind, message);
    },
    [toastSpeechError],
  );

  // Android keeps language models per recognition service, and there are often
  // two: the on-device recognizer we use (Android System Intelligence on Pixel)
  // and the default one (Speech Services by Google), which is where the phone
  // settings download languages to. A model downloaded there does not help us,
  // so the download is asked of our recognizer itself: it shows a system dialog.
  const downloadLanguage = useCallback(async () => {
    const locale = recognitionLocale(i18n.language);
    const toastScheduled = () =>
      Toast.show({
        type: "info",
        text1: t("speech_language_scheduled"),
        text2: t("speech_language_scheduled_hint"),
      });
    if (languageDownload?.locale === locale && languageDownload.dialogShown) {
      toastScheduled();
      return;
    }

    // Shown right away, not on failure: if the system does not let the service
    // open its dialog, the promise below never settles. Otherwise the dialog
    // covers the toast.
    showSpeechError("language_download");
    const download = { locale, dialogShown: false };
    languageDownload = download;
    // The dialog is another app's activity, so ours goes to the background.
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") return;
      download.dialogShown = true;
      appState.remove();
    });
    try {
      const { status: outcome } =
        await ExpoSpeechRecognitionModule.androidTriggerOfflineModelDownload({ locale });
      if (outcome === "download_success") {
        Toast.show({
          type: "success",
          text1: t("speech_language_ready"),
          text2: t("speech_language_ready_hint"),
        });
      } else if (outcome === "download_scheduled") {
        toastScheduled();
      }
      // "opened_dialog" (Android 13) comes at once and says nothing of the outcome.
    } catch (e) {
      // The dialog was declined, or the download failed: the service answers
      // the same way to both. Past the one-message-per-session guard, as the
      // toast above has already used it.
      toastSpeechError("language_download_failed", e instanceof Error ? e.message : String(e));
    } finally {
      appState.remove();
      if (languageDownload === download) languageDownload = null;
    }
  }, [i18n.language, showSpeechError, toastSpeechError, t]);

  const showPermissionSheet = useCallback(() => {
    BottomSheet.show({
      title: t("speech_permission_denied"),
      description: t("speech_permission_denied_hint"),
      confirmText: t("open_settings"),
      cancelText: t("cancel"),
      onConfirm: () => {
        void Linking.openSettings();
      },
    });
  }, [t]);

  const reset = useCallback(() => {
    setFinals([]);
    setPartial("");
    setDrafts([]);
    segmentDrafts.current = [];
    lastFinal.current = "";
  }, []);

  const start = useCallback(
    async ({
      contextualStrings,
      customLanguageModel,
    }: StartSpeechOptions = {}): Promise<boolean> => {
      if (!available || statusRef.current !== "idle") return false;
      setStatus("starting");
      reset();
      errorShown.current = false;
      heardAnything.current = false;

      try {
        // Microphone and, on iOS, the speech recognizer. Whether on-device
        // recognition on iOS needs the latter at all is a phase 0 question;
        // asking for both is what the library documents.
        const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
        if (!permission.granted) {
          setStatus("idle");
          // Right after the system dialog was declined the user has just
          // answered; the sheet is for later taps, when only settings help.
          if (!permission.canAskAgain) showPermissionSheet();
          return false;
        }

        ownsSession.current = true;
        ExpoSpeechRecognitionModule.start({
          lang: recognitionLocale(i18n.language),
          interimResults: true,
          // Not supported on Android 12 and below: there the session ends after
          // the first pause, and the user taps again.
          continuous: true,
          // Always true for users; see isOldAndroidDictationForced.
          requiresOnDeviceRecognition: !isOldAndroidDictationForced(),
          // Commas and full stops become fragment boundaries for the matcher.
          addsPunctuation: true,
          contextualStrings,
          iosCustomLanguageModel: customLanguageModel ?? undefined,
          volumeChangeEventOptions: { enabled: true, intervalMillis: 150 },
        });
        return true;
      } catch (e) {
        ownsSession.current = false;
        setStatus("idle");
        showSpeechError("failed", e instanceof Error ? e.message : String(e));
        return false;
      }
    },
    [available, i18n.language, reset, setStatus, showPermissionSheet, showSpeechError],
  );

  // Ends listening and lets the recognizer deliver its final result (on iOS
  // the final result only comes after stop).
  const stop = useCallback(() => {
    if (!ownsSession.current || statusRef.current === "idle") return;
    setStatus("stopping");
    ExpoSpeechRecognitionModule.stop();
  }, [setStatus]);

  // Ends listening and drops what was not final yet.
  const abort = useCallback(() => {
    if (!ownsSession.current) return;
    ExpoSpeechRecognitionModule.abort();
  }, []);

  useSpeechRecognitionEvent("start", () => {
    if (ownsSession.current) setStatus("listening");
  });

  useSpeechRecognitionEvent("result", (event) => {
    if (!ownsSession.current) return;
    const transcript = event.results[0]?.transcript ?? "";
    if (transcript.trim()) heardAnything.current = true;
    if (event.isFinal) {
      const text = transcript.trim();
      const segment = segmentDrafts.current;
      // iOS 18+: a pause of about two seconds closes a segment with a final
      // result, and stop() after it delivers that same segment once more.
      // Taken twice, "две горлицы" became four. The repeat comes with no
      // partial results of its own; a phrase really said again has them, and
      // its quantities are meant to be summed.
      const isRepeat = segment.length === 0 && text === lastFinal.current;
      if (text && !isRepeat) {
        lastFinal.current = text;
        setFinals((prev) => [...prev, transcript]);
        setDrafts((prev) => [...prev, segment]);
      }
      segmentDrafts.current = [];
      setPartial("");
    } else {
      const draft = transcript.trim();
      const seen = segmentDrafts.current;
      if (draft && seen[seen.length - 1] !== draft) segmentDrafts.current = [...seen, draft];
      setPartial(transcript);
    }
  });

  useSpeechRecognitionEvent("nomatch", () => {
    if (ownsSession.current && !heardAnything.current) showSpeechError("no_speech");
  });

  useSpeechRecognitionEvent("error", (event) => {
    if (!ownsSession.current) return;
    if (event.error === "not-allowed") {
      errorShown.current = true;
      showPermissionSheet();
      return;
    }
    if (Platform.OS === "android" && event.code === ANDROID_LANGUAGE_NOT_DOWNLOADED) {
      void downloadLanguage();
      return;
    }
    const kind = event.error in ERROR_KIND ? ERROR_KIND[event.error] : "failed";
    // A pause that ends the session after something was heard is not an error.
    if (kind === "no_speech" && heardAnything.current) return;
    if (kind) showSpeechError(kind, `${event.error}: ${event.message}`);
  });

  useSpeechRecognitionEvent("volumechange", (event) => {
    if (ownsSession.current) setVolume(event.value);
  });

  useSpeechRecognitionEvent("end", () => {
    if (!ownsSession.current) return;
    ownsSession.current = false;
    setStatus("idle");
    setVolume(0);
  });

  // Leaving the screen mid-session must not leave the microphone on.
  useEffect(
    () => () => {
      if (ownsSession.current) ExpoSpeechRecognitionModule.abort();
    },
    [],
  );

  return {
    // False: no on-device recognition here — do not show the button.
    available,
    status,
    isListening: status !== "idle",
    // Each final result (a pause on Android, the whole session on iOS).
    finals,
    // What is being recognized right now, replaced as recognition goes on.
    partial,
    // The partial results before each final one, aligned with `finals`.
    drafts,
    // Everything so far, ready for the matcher.
    transcript: joinTranscript(finals, partial),
    // -2..10, below 0 is silence (recognizer's scale).
    volume,
    start,
    stop,
    abort,
    reset,
  };
};

// Keys resolved at runtime in showSpeechError, for the extractor:
// t("speech_no_speech")
// t("speech_no_speech_hint")
// t("speech_offline_model")
// t("speech_offline_model_hint")
// t("speech_language_download")
// t("speech_language_download_hint")
// t("speech_language_download_failed")
// t("speech_language_download_failed_hint")
// t("speech_failed")
// t("speech_failed_hint")

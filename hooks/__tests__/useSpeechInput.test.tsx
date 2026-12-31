jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "ru" } }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));
jest.mock("react-native-toast-message", () => ({ __esModule: true, default: { show: jest.fn() } }));
jest.mock("../../services/bottomSheet", () => ({ BottomSheet: { show: jest.fn() } }));

const mockShowErrorToast = jest.fn();
jest.mock("../useApiError", () => ({
  useApiError: () => ({ showErrorToast: mockShowErrorToast }),
}));

// The native module and its event bus: tests fire recognizer events by hand.
type Listener = (event: unknown) => void;
const mockListeners = new Map<string, Set<Listener>>();
jest.mock("expo-speech-recognition", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    ExpoSpeechRecognitionModule: {
      isRecognitionAvailable: jest.fn(() => true),
      supportsOnDeviceRecognition: jest.fn(() => true),
      requestPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
      start: jest.fn(),
      stop: jest.fn(),
      abort: jest.fn(),
      androidTriggerOfflineModelDownload: jest.fn(),
    },
    useSpeechRecognitionEvent: (name: string, listener: Listener) => {
      useEffect(() => {
        const set = mockListeners.get(name) ?? new Set<Listener>();
        mockListeners.set(name, set);
        set.add(listener);
        return () => {
          set.delete(listener);
        };
      });
    },
  };
});

import { act, renderHook } from "@testing-library/react-native";
import { AppState, Linking, Platform } from "react-native";
import Toast from "react-native-toast-message";
import { ExpoSpeechRecognitionModule } from "expo-speech-recognition";
import { BottomSheet } from "../../services/bottomSheet";
import {
  MIN_ANDROID_API_FOR_DICTATION,
  recognitionLocale,
  useSpeechInput,
} from "../useSpeechInput";

const native = jest.mocked(ExpoSpeechRecognitionModule);

const emit = (name: string, event: unknown = null) =>
  act(() => {
    mockListeners.get(name)?.forEach((listener) => listener(event));
  });

const result = (transcript: string, isFinal: boolean) => ({
  isFinal,
  results: [{ transcript, confidence: 0.9, segments: [] }],
});

const startListening = async () => {
  const hook = await renderHook(() => useSpeechInput());
  await act(async () => {
    await hook.result.current.start();
  });
  await emit("start");
  return hook;
};

beforeEach(() => {
  jest.clearAllMocks();
  native.isRecognitionAvailable.mockReturnValue(true);
  native.supportsOnDeviceRecognition.mockReturnValue(true);
  native.requestPermissionsAsync.mockResolvedValue({
    granted: true,
    canAskAgain: true,
    status: "granted" as never,
    expires: "never",
  });
});

describe("recognitionLocale", () => {
  it("maps the app language to a recognizer locale", () => {
    expect(recognitionLocale("ru")).toBe("ru-RU");
    expect(recognitionLocale("en")).toBe("en-US");
    expect(recognitionLocale("ru-RU")).toBe("ru-RU");
    expect(recognitionLocale(undefined)).toBe("en-US");
    expect(recognitionLocale("de")).toBe("en-US");
  });
});

describe("useSpeechInput", () => {
  it("is unavailable without on-device recognition and does not start", async () => {
    native.supportsOnDeviceRecognition.mockReturnValue(false);
    const { result: hook } = await renderHook(() => useSpeechInput());
    expect(hook.current.available).toBe(false);
    await act(async () => {
      expect(await hook.current.start()).toBe(false);
    });
    expect(native.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(native.start).not.toHaveBeenCalled();
  });

  describe("Android version", () => {
    // Below Android 13 the library cannot force on-device recognition, and the
    // policy promises no speech leaves the phone — the button stays hidden even
    // when the device reports on-device support.
    afterEach(() => jest.restoreAllMocks());

    const renderOn = async (os: "android" | "ios", version: number | string) => {
      jest.replaceProperty(Platform, "OS", os);
      // Version is a getter in the react-native mock, OS a plain property.
      jest.spyOn(Platform, "Version", "get").mockReturnValue(version);
      const { result } = await renderHook(() => useSpeechInput());
      return result.current.available;
    };

    it("hides dictation on Android 12 (API 32)", async () => {
      expect(await renderOn("android", MIN_ANDROID_API_FOR_DICTATION - 1)).toBe(false);
    });

    it("offers dictation from Android 13 (API 33)", async () => {
      expect(await renderOn("android", MIN_ANDROID_API_FOR_DICTATION)).toBe(true);
    });

    describe("with the dev flag for old Android", () => {
      const startOn = async (version: number) => {
        await renderOn("android", version);
        const { result } = await renderHook(() => useSpeechInput());
        await act(async () => {
          await result.current.start();
        });
        return native.start.mock.calls.at(-1)?.[0].requiresOnDeviceRecognition;
      };

      beforeEach(() => {
        process.env.EXPO_PUBLIC_FORCE_ANDROID_DICTATION = "1";
      });
      afterEach(() => {
        delete process.env.EXPO_PUBLIC_FORCE_ANDROID_DICTATION;
      });

      it("allows network recognition below Android 13", async () => {
        expect(await startOn(MIN_ANDROID_API_FOR_DICTATION - 1)).toBe(false);
      });

      it("still requires on-device recognition from Android 13", async () => {
        expect(await startOn(MIN_ANDROID_API_FOR_DICTATION)).toBe(true);
      });
    });

    it("does not apply the API check on iOS", async () => {
      expect(await renderOn("ios", "17.0")).toBe(true);
    });
  });

  it("starts on-device recognition in the UI language", async () => {
    const { result: hook } = await startListening();
    expect(native.start).toHaveBeenCalledWith(
      expect.objectContaining({
        lang: "ru-RU",
        requiresOnDeviceRecognition: true,
        continuous: true,
        interimResults: true,
      }),
    );
    expect(hook.current.status).toBe("listening");
    expect(hook.current.isListening).toBe(true);
  });

  it("passes contextual strings through", async () => {
    const { result: hook } = await renderHook(() => useSpeechInput());
    await act(async () => {
      await hook.current.start({ contextualStrings: ["зяблик", "поползень"] });
    });
    expect(native.start).toHaveBeenCalledWith(
      expect.objectContaining({ contextualStrings: ["зяблик", "поползень"] }),
    );
  });

  it("joins final results with a fragment break and shows the partial one", async () => {
    const { result: hook } = await startListening();
    await emit("result", result("зяблик три", false));
    expect(hook.current.transcript).toBe("зяблик три");
    await emit("result", result("зяблик три", true));
    await emit("result", result("большая синица", false));
    expect(hook.current.finals).toEqual(["зяблик три"]);
    expect(hook.current.partial).toBe("большая синица");
    expect(hook.current.transcript).toBe("зяблик три. большая синица");
  });

  it("keeps the partial results each final one came after", async () => {
    const { result: hook } = await startListening();
    await emit("result", result("great", false));
    await emit("result", result("great tit", false));
    await emit("result", result("great tit", false));
    await emit("result", result("great", true));
    await emit("result", result("coal tit", true));
    expect(hook.current.finals).toEqual(["great", "coal tit"]);
    expect(hook.current.drafts).toEqual([["great", "great tit"], []]);
    await act(async () => hook.current.reset());
    expect(hook.current.drafts).toEqual([]);
  });

  // Event order recorded from Apple's recognizer (macOS 27, 2026-12-28); the
  // library prepends a space to every result after the first final one.
  it("takes a segment repeated on stop once", async () => {
    const { result: hook } = await startListening();
    await emit("result", result("Две кольчатые горлицы", false));
    await emit("result", result("Две кольчатые горлицы", true));
    await act(async () => hook.current.stop());
    await emit("result", result(" Две кольчатые горлицы", true));
    expect(hook.current.finals).toEqual(["Две кольчатые горлицы"]);
    expect(hook.current.drafts).toHaveLength(1);
    expect(hook.current.transcript).toBe("Две кольчатые горлицы");
  });

  it("keeps a phrase really said twice", async () => {
    const { result: hook } = await startListening();
    await emit("result", result("Две кольчатые горлицы", false));
    await emit("result", result("Две кольчатые горлицы", true));
    await emit("result", result(" Две кольчатые", false));
    await emit("result", result(" Две кольчатые горлицы", true));
    expect(hook.current.finals).toHaveLength(2);
    expect(hook.current.drafts).toHaveLength(2);
  });

  it("returns to idle on end and stop asks the recognizer to finish", async () => {
    const { result: hook } = await startListening();
    await act(async () => hook.current.stop());
    expect(native.stop).toHaveBeenCalled();
    expect(hook.current.status).toBe("stopping");
    await emit("end");
    expect(hook.current.status).toBe("idle");
  });

  it("reports the volume while listening", async () => {
    const { result: hook } = await startListening();
    await emit("volumechange", { value: 4.5 });
    expect(hook.current.volume).toBe(4.5);
    await emit("end");
    expect(hook.current.volume).toBe(0);
  });

  it("does not react to a session it did not start", async () => {
    const { result: hook } = await renderHook(() => useSpeechInput());
    await emit("start");
    await emit("result", result("зяблик", true));
    await emit("error", { error: "no-speech", message: "" });
    expect(hook.current.status).toBe("idle");
    expect(hook.current.finals).toEqual([]);
    expect(mockShowErrorToast).not.toHaveBeenCalled();
  });

  it("does not start a second session while one is running", async () => {
    const { result: hook } = await startListening();
    await act(async () => {
      expect(await hook.current.start()).toBe(false);
    });
    expect(native.start).toHaveBeenCalledTimes(1);
  });

  it("starts a new session with an empty transcript", async () => {
    const { result: hook } = await startListening();
    await emit("result", result("зяблик", true));
    await emit("end");
    await act(async () => {
      await hook.current.start();
    });
    expect(hook.current.finals).toEqual([]);
    expect(hook.current.transcript).toBe("");
  });

  describe("permissions", () => {
    it("stays quiet right after the system dialog was declined", async () => {
      native.requestPermissionsAsync.mockResolvedValue({
        granted: false,
        canAskAgain: true,
        status: "denied" as never,
        expires: "never",
      });
      const { result: hook } = await renderHook(() => useSpeechInput());
      await act(async () => {
        expect(await hook.current.start()).toBe(false);
      });
      expect(native.start).not.toHaveBeenCalled();
      expect(BottomSheet.show).not.toHaveBeenCalled();
      expect(hook.current.status).toBe("idle");
    });

    it("offers the settings once the dialog can no longer be shown", async () => {
      jest.spyOn(Linking, "openSettings").mockResolvedValue(undefined);
      native.requestPermissionsAsync.mockResolvedValue({
        granted: false,
        canAskAgain: false,
        status: "denied" as never,
        expires: "never",
      });
      const { result: hook } = await renderHook(() => useSpeechInput());
      await act(async () => {
        await hook.current.start();
      });
      expect(BottomSheet.show).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "speech_permission_denied",
          description: "speech_permission_denied_hint",
          confirmText: "open_settings",
        }),
      );
      const [payload] = jest.mocked(BottomSheet.show).mock.calls[0];
      void payload.onConfirm?.(undefined);
      expect(Linking.openSettings).toHaveBeenCalled();
    });

    it("offers the settings on a not-allowed recognizer error", async () => {
      await startListening();
      await emit("error", { error: "not-allowed", message: "" });
      expect(BottomSheet.show).toHaveBeenCalledWith(
        expect.objectContaining({ title: "speech_permission_denied" }),
      );
      expect(mockShowErrorToast).not.toHaveBeenCalled();
    });
  });

  describe("errors", () => {
    const toastTexts = () => {
      const [error, tag, extractor] = mockShowErrorToast.mock.calls[0];
      return { code: error.code, tag, ...extractor(error) };
    };

    it("tells the user when nothing was heard", async () => {
      await startListening();
      await emit("error", { error: "no-speech", message: "" });
      expect(toastTexts()).toEqual({
        code: "speech_no_speech",
        tag: "useSpeechInput",
        title: "speech_no_speech",
        message: "speech_no_speech_hint",
      });
    });

    it("shows one message for a silence reported twice", async () => {
      await startListening();
      await emit("error", { error: "no-speech", message: "" });
      await emit("nomatch");
      expect(mockShowErrorToast).toHaveBeenCalledTimes(1);
    });

    it("does not call a pause after speech an error", async () => {
      await startListening();
      await emit("result", result("зяблик", true));
      await emit("error", { error: "speech-timeout", message: "" });
      await emit("nomatch");
      expect(mockShowErrorToast).not.toHaveBeenCalled();
    });

    it.each(["language-not-supported", "service-not-allowed", "network"])(
      "explains a missing offline model on %s",
      async (code) => {
        await startListening();
        await emit("error", { error: code, message: "" });
        expect(toastTexts().title).toBe("speech_offline_model");
      },
    );

    // Codes as the on-device service of Android 16 returns them (emulator,
    // 2026-12-31).
    describe("language model not downloaded on Android", () => {
      const NOT_DOWNLOADED = { error: "language-not-supported", message: "", code: 13 };
      const download = native.androidTriggerOfflineModelDownload;
      const codes = () => mockShowErrorToast.mock.calls.map(([error]) => error.code);

      beforeEach(() => {
        jest.replaceProperty(Platform, "OS", "android");
        jest.spyOn(Platform, "Version", "get").mockReturnValue(36 as never);
      });
      afterEach(() => jest.restoreAllMocks());

      it("asks the on-device recognizer to download it", async () => {
        download.mockResolvedValue({ status: "download_success", message: "" });
        await startListening();
        await emit("error", NOT_DOWNLOADED);
        expect(download).toHaveBeenCalledWith({ locale: "ru-RU" });
        expect(codes()).toEqual(["speech_language_download"]);
        expect(Toast.show).toHaveBeenCalledWith(
          expect.objectContaining({ type: "success", text1: "speech_language_ready" }),
        );
      });

      it("says so when the download is only scheduled", async () => {
        download.mockResolvedValue({ status: "download_scheduled", message: "" });
        await startListening();
        await emit("error", NOT_DOWNLOADED);
        expect(Toast.show).toHaveBeenCalledWith(
          expect.objectContaining({ type: "info", text1: "speech_language_scheduled" }),
        );
      });

      it("reports no outcome on Android 13, which gives none", async () => {
        download.mockResolvedValue({ status: "opened_dialog", message: "" });
        await startListening();
        await emit("error", NOT_DOWNLOADED);
        expect(Toast.show).not.toHaveBeenCalled();
      });

      it("tells the user when the download was declined or failed", async () => {
        download.mockRejectedValue(new Error("error_5"));
        await startListening();
        await emit("error", NOT_DOWNLOADED);
        expect(codes()).toEqual(["speech_language_download", "speech_language_download_failed"]);
      });

      describe("while the download is not finished", () => {
        // Starts a download that stays pending; returns how to finish it.
        const startDownload = async (dialogShown: boolean) => {
          const addListener = jest.spyOn(AppState, "addEventListener");
          let fail: (e: Error) => void = () => {};
          download.mockReturnValue(new Promise((_, reject) => (fail = reject)));
          await startListening();
          await emit("error", NOT_DOWNLOADED);
          if (dialogShown) await act(async () => addListener.mock.calls.at(-1)?.[1]("background"));
          await emit("error", NOT_DOWNLOADED);
          // Module state: must not leak into the next test.
          await act(async () => fail(new Error("error_5")));
        };

        it("says it is downloading instead of opening the dialog again", async () => {
          await startDownload(true);
          expect(download).toHaveBeenCalledTimes(1);
          expect(Toast.show).toHaveBeenCalledWith(
            expect.objectContaining({ text1: "speech_language_scheduled" }),
          );
        });

        it("asks again when the dialog never opened", async () => {
          await startDownload(false);
          expect(download).toHaveBeenCalledTimes(2);
          expect(Toast.show).not.toHaveBeenCalled();
        });
      });

      it("does not offer a download for a language the recognizer lacks", async () => {
        await startListening();
        await emit("error", { ...NOT_DOWNLOADED, code: 12 });
        expect(download).not.toHaveBeenCalled();
        expect(codes()).toEqual(["speech_offline_model"]);
      });
    });

    it("is silent about its own abort", async () => {
      await startListening();
      await emit("error", { error: "aborted", message: "" });
      expect(mockShowErrorToast).not.toHaveBeenCalled();
    });

    it("shows a generic message for other errors", async () => {
      await startListening();
      await emit("error", { error: "audio-capture", message: "mic busy" });
      expect(toastTexts()).toMatchObject({ title: "speech_failed", message: "speech_failed_hint" });
    });

    it("shows a generic message when the recognizer fails to start", async () => {
      native.start.mockImplementationOnce(() => {
        throw new Error("boom");
      });
      const { result: hook } = await renderHook(() => useSpeechInput());
      await act(async () => {
        expect(await hook.current.start()).toBe(false);
      });
      expect(hook.current.status).toBe("idle");
      expect(toastTexts().title).toBe("speech_failed");
    });
  });

  it("aborts its session on unmount", async () => {
    const { unmount } = await startListening();
    await unmount();
    expect(native.abort).toHaveBeenCalled();
  });

  it("does not abort on unmount when idle", async () => {
    const { unmount } = await renderHook(() => useSpeechInput());
    await unmount();
    expect(native.abort).not.toHaveBeenCalled();
  });
});

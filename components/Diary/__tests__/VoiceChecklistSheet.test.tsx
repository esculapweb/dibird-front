jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      options ? `${key}:${JSON.stringify(options)}` : key,
    i18n: { language: "ru" },
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));
jest.mock("../../../store/theme-context", () => ({
  useTheme: () => require("../../../screens/mockTheme").mockUseTheme(),
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 48, left: 0, right: 0 }),
}));
jest.mock("@gorhom/bottom-sheet", () => {
  const { ScrollView, TextInput } = require("react-native");
  return { BottomSheetScrollView: ScrollView, BottomSheetTextInput: TextInput };
});
jest.mock("../../../util/fetches", () => ({
  fetchSpecies: jest.fn(),
  fetchDiarySpeciesObservations: jest.fn(),
}));
jest.mock("../../../store/language-context", () => ({
  useLanguage: () => ({ language: "ru" }),
}));
jest.mock("../../../store/filters-context", () => ({
  useFilters: () => ({ date: null }),
}));
jest.mock("../../../hooks/useDropdownQuery", () => ({ useDropdownQuery: jest.fn() }));
jest.mock("../../../util/storageHelper", () => ({
  hasSeenVoiceIntro: jest.fn(),
  markVoiceIntroSeen: jest.fn(async () => {}),
}));
jest.mock("../../../hooks/repositories/observationRepository", () => ({
  getOverlay: jest.fn(),
}));
const mockCreate = jest.fn();
const mockUpdate = jest.fn();
jest.mock("../../../hooks/Observation/useOfflineObservation", () => ({
  useCreateObservations: () => ({ mutateAsync: mockCreate }),
  useUpdateObservations: () => ({ mutateAsync: mockUpdate }),
}));

// Recognition is driven by the test: `mockSpeech.set` changes what the hook
// returns, as recognizer events would.
const mockStart = jest.fn(async () => true);
const mockStop = jest.fn();
const mockSpeech: { set: (patch: Record<string, unknown>) => void } = { set: () => {} };
jest.mock("../../../hooks/useSpeechInput", () => {
  const { useState } = jest.requireActual("react");
  // `transcript` in a patch is what is being heard (the partial result);
  // `finals` and `drafts` are set directly where a test needs them.
  return {
    recognitionLocale: () => "ru-RU",
    joinTranscript: (finals: string[], partial: string) =>
      [...finals, partial].map((t) => t.trim()).filter(Boolean).join(". "),
    useSpeechInput: () => {
      const [state, setState] = useState({
        status: "idle",
        isListening: false,
        transcript: "",
        finals: [] as string[],
        drafts: [] as string[][],
        volume: 0,
      });
      mockSpeech.set = (patch) => setState((prev: object) => ({ ...prev, ...patch }));
      return {
        ...state,
        partial: state.transcript,
        available: true,
        start: mockStart,
        stop: mockStop,
        reset: () =>
          setState((prev: object) => ({ ...prev, transcript: "", finals: [], drafts: [] })),
      };
    },
  };
});

// The custom language model (iOS 17+). Off by default, as on Android: the
// "custom language model" block below turns it on.
let mockModelSupported = false;
const mockPrepareModel = jest.fn(
  async (..._args: unknown[]): Promise<{ languageModel: string; vocabulary: string } | null> => null,
);
jest.mock("../../../services/speechLanguageModel", () => ({
  isSpeechLanguageModelSupported: () => mockModelSupported,
  prepareSpeechLanguageModel: (...args: unknown[]) => mockPrepareModel(...args),
}));

import { StyleSheet } from "react-native";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider, notifyManager } from "@tanstack/react-query";
import { useDropdownQuery } from "../../../hooks/useDropdownQuery";
import { fetchDiarySpeciesObservations } from "../../../util/fetches";
import * as observationRepository from "../../../hooks/repositories/observationRepository";
import VoiceChecklistSheet from "../VoiceChecklistSheet";
import { hasSeenVoiceIntro, markVoiceIntroSeen } from "../../../util/storageHelper";
import { DiarySpeciesObservation, SpeciesDropdownItem } from "../../../types";

// Query results land inside the act that awaited them, not a tick later
// outside it (same as useOfflineObservation.test.tsx).
notifyManager.setScheduler((callback) => callback());

const DIARY = 10;
const species: SpeciesDropdownItem[] = [
  { value: 1, label: "Зяблик", name_ru: "Зяблик" },
  { value: 2, label: "Большая синица", name_ru: "Большая синица" },
  { value: 3, label: "Длиннохвостая синица", name_ru: "Длиннохвостая синица" },
  { value: 4, label: "Зарянка", name_ru: "Зарянка" },
  { value: 5, label: "Сорока", name_ru: "Сорока" },
];

let queryClient: QueryClient;
const dismiss = jest.fn();

const renderSheet = async () => {
  render(
    <QueryClientProvider client={queryClient}>
      <VoiceChecklistSheet
        diaryId={DIARY}
        territory={7}
        defaultLocationPrivate={true}
        dismiss={dismiss}
      />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(fetchDiarySpeciesObservations).toHaveBeenCalled());
};

// One listening round: the sheet hears `phrase`, then the session ends.
const say = async (phrase: string) => {
  await act(async () => mockSpeech.set({ status: "listening", isListening: true, transcript: phrase }));
  await act(async () => mockSpeech.set({ status: "idle", isListening: false }));
};

// State updates land only inside an awaited act in this testing-library.
const press = (element: Parameters<typeof fireEvent.press>[0]) =>
  act(async () => fireEvent.press(element));

const existingRow = (over: Partial<DiarySpeciesObservation>): DiarySpeciesObservation => ({
  id: 100,
  species: 4,
  quantity: 2,
  time: "07:30:00",
  notes: "у кормушки",
  location_private: false,
  ...over,
});

beforeEach(() => {
  jest.clearAllMocks();
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  jest.mocked(useDropdownQuery).mockReturnValue({
    query: { data: species, isLoading: false },
  } as never);
  jest.mocked(fetchDiarySpeciesObservations).mockResolvedValue([]);
  jest.mocked(observationRepository.getOverlay).mockReturnValue({
    pendingCreates: [],
    patchesById: new Map(),
    deletedIds: new Set(),
  });
  jest.mocked(hasSeenVoiceIntro).mockResolvedValue(true);
  mockCreate.mockResolvedValue([]);
  mockUpdate.mockResolvedValue([]);
});

afterEach(() => queryClient.clear());

it("starts listening by itself once the species list is there", async () => {
  await renderSheet();
  expect(mockStart).toHaveBeenCalledTimes(1);
});

it("keeps the end of the list clear of the system bar", async () => {
  await renderSheet();

  const { contentContainerStyle } = screen.getByTestId("voice-checklist-sheet").props;
  expect(StyleSheet.flatten(contentContainerStyle).paddingBottom).toBe(48);
});

it("tells the recognizer which names to expect: the territory's species", async () => {
  await renderSheet();
  expect(mockStart).toHaveBeenCalledWith({
    contextualStrings: [
      "Зяблик",
      "Большая синица",
      "Длиннохвостая синица",
      "Зарянка",
      "Сорока",
      "большая",
      "синица",
      "длиннохвостая",
    ],
    // No native module in Jest: no custom model, hints only.
    customLanguageModel: null,
  });
});

describe("first use", () => {
  it("explains dictation once before listening", async () => {
    jest.mocked(hasSeenVoiceIntro).mockResolvedValue(false);
    await renderSheet();

    expect(screen.getByTestId("voice-intro")).toBeTruthy();
    expect(screen.getByText("voice_intro_text")).toBeTruthy();
    expect(mockStart).not.toHaveBeenCalled();

    await press(screen.getByTestId("voice-intro-start-button"));
    expect(markVoiceIntroSeen).toHaveBeenCalled();
    expect(mockStart).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("voice-intro")).toBeNull();
  });

  it("goes straight to listening once the intro was seen", async () => {
    await renderSheet();
    expect(screen.queryByTestId("voice-intro")).toBeNull();
    expect(mockStart).toHaveBeenCalledTimes(1);
  });
});

it("explains a species list that was never loaded instead of listening", async () => {
  jest.mocked(useDropdownQuery).mockReturnValue({
    query: { data: [], isLoading: false },
  } as never);
  await renderSheet();
  expect(screen.getByTestId("voice-species-list-missing")).toBeTruthy();
  expect(mockStart).not.toHaveBeenCalled();
});

it("numbers the rows and shows how many species, the preview included", async () => {
  await renderSheet();
  expect(screen.queryByTestId("voice-species-total")).toBeNull();
  await say("зяблик, зарянка");
  expect(screen.getByText("1.")).toBeTruthy();
  expect(screen.getByText("2.")).toBeTruthy();
  expect(screen.getByText('voice_species_total:{"count":2}')).toBeTruthy();

  // A second round: the known species keeps its number, a new one goes on.
  await act(async () =>
    mockSpeech.set({ status: "listening", isListening: true, transcript: "зарянка, сорока" }),
  );
  expect(screen.getAllByText("2.")).toHaveLength(2);
  expect(screen.getByText("3.")).toBeTruthy();
  expect(screen.getByText('voice_species_total:{"count":3}')).toBeTruthy();
});

it("matches a final result by a partial one that found more species", async () => {
  await renderSheet();
  // The final pass dropped a word the partial result had ("great tit" →
  // "great" on the iPhone, 2026-12-24).
  await act(async () =>
    mockSpeech.set({
      status: "listening",
      isListening: true,
      finals: ["синица"],
      drafts: [["большая", "большая синица"]],
    }),
  );
  expect(screen.getByText("Большая синица")).toBeTruthy();
  await act(async () => mockSpeech.set({ status: "idle", isListening: false }));
  expect(screen.getByText("Большая синица")).toBeTruthy();
  expect(screen.queryByText("voice_choose_species")).toBeNull();
});

it("shows a live preview while listening and a stop button", async () => {
  await renderSheet();
  await act(async () =>
    mockSpeech.set({ status: "listening", isListening: true, transcript: "три зяблика" }),
  );
  expect(screen.getByText("Зяблик  ×3")).toBeTruthy();
  // Species only, never the recognizer's raw text.
  expect(screen.queryByText("три зяблика")).toBeNull();
  await press(screen.getByTestId("voice-stop-button"));
  expect(mockStop).toHaveBeenCalled();
});

it("adds what was heard to the diary in one tap", async () => {
  await renderSheet();
  await say("зяблик, три большие синицы");

  expect(screen.getByText('voice_add_count:{"count":2}')).toBeTruthy();
  await press(screen.getByTestId("voice-save-button"));

  expect(mockCreate).toHaveBeenCalledWith({
    items: [
      {
        payload: {
          species: 1,
          diary: DIARY,
          time: null,
          quantity: null,
          notes: "",
          location_private: true,
        },
        speciesData: species[0],
      },
      {
        payload: {
          species: 2,
          diary: DIARY,
          time: null,
          quantity: 3,
          notes: "",
          location_private: true,
        },
        speciesData: species[1],
      },
    ],
  });
  expect(mockUpdate).not.toHaveBeenCalled();
  expect(dismiss).toHaveBeenCalled();
});

it("adds a said count to a species already in the diary and leaves the rest of it alone", async () => {
  jest.mocked(fetchDiarySpeciesObservations).mockResolvedValue([
    existingRow({ id: 100, species: 4, quantity: 2 }),
    existingRow({ id: 101, species: 5, quantity: null }),
  ]);
  await renderSheet();
  await waitFor(() => expect(screen.queryByTestId("voice-save-button")).toBeTruthy());
  await say("две зарянки, сорока");

  expect(screen.getByText('voice_exists_change:{"from":2,"to":4}')).toBeTruthy();
  expect(screen.getByText("voice_exists")).toBeTruthy();
  await press(screen.getByTestId("voice-save-button"));

  expect(mockCreate).not.toHaveBeenCalled();
  expect(mockUpdate).toHaveBeenCalledWith({
    items: [
      {
        id: 100,
        payload: {
          species: 4,
          diary: DIARY,
          time: "07:30:00",
          quantity: 4,
          notes: "у кормушки",
          location_private: false,
        },
        speciesData: species[3],
      },
    ],
  });
  expect(dismiss).toHaveBeenCalled();
});

it("counts a species added offline a moment ago as already in the diary", async () => {
  jest.mocked(observationRepository.getOverlay).mockReturnValue({
    pendingCreates: [
      { id: -3, diary: DIARY, species: 1, quantity: 1, time: null, notes: null, location_private: true },
    ] as never,
    patchesById: new Map(),
    deletedIds: new Set(),
  });
  await renderSheet();
  await say("зяблик два");
  await press(screen.getByTestId("voice-save-button"));

  expect(mockCreate).not.toHaveBeenCalled();
  expect(mockUpdate).toHaveBeenCalledWith({
    items: [expect.objectContaining({ id: -3, payload: expect.objectContaining({ quantity: 3 }) })],
  });
});

it("previews an ambiguous name by its candidates and the words heard", async () => {
  await renderSheet();
  await act(async () =>
    mockSpeech.set({ status: "listening", isListening: true, transcript: "синица" }),
  );
  expect(
    screen.getByText(
      'voice_preview_choice:{"heard":"синица","candidates":"Большая синица / Длиннохвостая синица"}',
    ),
  ).toBeTruthy();
});

it("shows nothing for words that matched no species", async () => {
  await renderSheet();
  await say("летит над водой");
  expect(screen.queryByTestId("voice-row-unresolved")).toBeNull();
  expect(screen.queryByText(/летит над водой/)).toBeNull();
  expect(screen.getByText("voice_listening_hint")).toBeTruthy();
});

it("lets the user pick the species of an ambiguous row", async () => {
  await renderSheet();
  await say("синица");

  expect(screen.getByText("voice_choose_species")).toBeTruthy();
  // Why these candidates: the words they were found by.
  expect(screen.getByText('voice_heard_as:{"heard":"синица"}')).toBeTruthy();
  expect(screen.getByText('voice_add_count:{"count":0}')).toBeTruthy();
  await press(screen.getByTestId("voice-row-candidate-3"));
  expect(screen.getByText("Длиннохвостая синица")).toBeTruthy();
  expect(screen.getByText('voice_add_count:{"count":1}')).toBeTruthy();
});

it("lets the user correct a count", async () => {
  await renderSheet();
  await say("три зяблика");

  const chip = screen.getByText("×3");
  await press(chip);
  const input = screen.getByDisplayValue("3");
  await act(async () => fireEvent(input, "endEditing", { nativeEvent: { text: "5" } }));
  expect(screen.getByText("×5")).toBeTruthy();
});

it("ignores a count that is not a positive whole number", async () => {
  await renderSheet();
  await say("три зяблика");

  await press(screen.getByText("×3"));
  await act(async () =>
    fireEvent(screen.getByDisplayValue("3"), "endEditing", { nativeEvent: { text: "0" } }),
  );
  expect(screen.getByText("×3")).toBeTruthy();
});

it("adds a second round to the same rows", async () => {
  await renderSheet();
  await say("зяблик два");
  await press(screen.getByTestId("voice-say-more-button"));
  expect(mockStart).toHaveBeenCalledTimes(2);
  await say("зяблик три, зарянка");

  expect(screen.getByText("×5")).toBeTruthy();
  expect(screen.getByText('voice_add_count:{"count":2}')).toBeTruthy();
});

it("removes a row", async () => {
  await renderSheet();
  await say("зяблик, зарянка");
  const removeButtons = screen.getAllByLabelText("voice_remove_row");
  await press(removeButtons[0]);
  expect(screen.queryByText("Зяблик")).toBeNull();
  expect(screen.getByText('voice_add_count:{"count":1}')).toBeTruthy();
});

it("does not save before it knows what is already in the diary", async () => {
  jest.mocked(fetchDiarySpeciesObservations).mockRejectedValue(new Error("offline, no cache"));
  await renderSheet();
  await waitFor(() => expect(screen.getByTestId("voice-existing-unavailable")).toBeTruthy());
  await say("зяблик");

  await press(screen.getByTestId("voice-save-button"));
  expect(mockCreate).not.toHaveBeenCalled();
});

it("keeps the sheet with what was not saved when an update fails", async () => {
  jest.mocked(fetchDiarySpeciesObservations).mockResolvedValue([
    existingRow({ id: 100, species: 4, quantity: 2 }),
  ]);
  mockUpdate.mockRejectedValue(new Error("server"));
  await renderSheet();
  await waitFor(() => expect(screen.queryByTestId("voice-save-button")).toBeTruthy());
  await say("зяблик, две зарянки");
  await press(screen.getByTestId("voice-save-button"));

  expect(mockCreate).toHaveBeenCalledTimes(1);
  expect(dismiss).not.toHaveBeenCalled();
  // The created chaffinch left the sheet; the robin whose update failed stayed.
  expect(screen.queryByText("Зяблик")).toBeNull();
  expect(screen.getByText("Зарянка")).toBeTruthy();
  expect(screen.getByText('voice_add_count:{"count":1}')).toBeTruthy();
});

describe("custom language model (iOS 17+)", () => {
  const MODEL = { languageModel: "/caches/lm", vocabulary: "/caches/vocab" };

  beforeEach(() => {
    mockModelSupported = true;
  });
  afterEach(() => {
    mockModelSupported = false;
    jest.useRealTimers();
  });

  it("trains it on the territory's names and listens with it once ready", async () => {
    let resolve: (model: typeof MODEL) => void = () => {};
    mockPrepareModel.mockReturnValue(new Promise((r) => (resolve = r)));
    await renderSheet();

    expect(mockPrepareModel).toHaveBeenCalledWith("ru-RU", [
      "Зяблик",
      "Большая синица",
      "Длиннохвостая синица",
      "Зарянка",
      "Сорока",
    ]);
    // Not before the model is there.
    expect(mockStart).not.toHaveBeenCalled();

    await act(async () => resolve(MODEL));
    expect(mockStart).toHaveBeenCalledTimes(1);
    expect(mockStart).toHaveBeenCalledWith(
      expect.objectContaining({ customLanguageModel: MODEL }),
    );
  });

  it("listens with the hints alone when the model could not be made", async () => {
    mockPrepareModel.mockResolvedValue(null);
    await renderSheet();
    await waitFor(() => expect(mockStart).toHaveBeenCalledTimes(1));
    expect(mockStart).toHaveBeenCalledWith(expect.objectContaining({ customLanguageModel: null }));
  });

  it("does not keep the user waiting for a slow first compile", async () => {
    jest.useFakeTimers();
    mockPrepareModel.mockReturnValue(new Promise(() => {}));
    await renderSheet();
    expect(mockStart).not.toHaveBeenCalled();

    await act(async () => jest.advanceTimersByTime(8000));
    // React runs the effect on its fake-timer-driven scheduler, after the act.
    await waitFor(() => expect(mockStart).toHaveBeenCalledTimes(1));
    expect(mockStart).toHaveBeenCalledWith(expect.objectContaining({ customLanguageModel: null }));
  });
});

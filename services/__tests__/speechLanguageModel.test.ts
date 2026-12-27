const mockPrepare = jest.fn();
const mockIsSupported = jest.fn(() => true);
jest.mock("../../modules/speech-language-model", () => ({
  __esModule: true,
  default: {
    isSupported: () => mockIsSupported(),
    supportedPhonemes: () => [],
    prepare: (options: unknown) => mockPrepare(options),
  },
}));

import { prepareSpeechLanguageModel } from "../speechLanguageModel";

const MODEL = { languageModel: "/caches/lm", vocabulary: "/caches/vocab" };

beforeEach(() => {
  mockPrepare.mockReset();
  mockIsSupported.mockReturnValue(true);
  jest.spyOn(console, "warn").mockImplementation(() => {});
});

it("compiles a list once per run and hands back the model", async () => {
  mockPrepare.mockResolvedValue(MODEL);
  const names = ["Оляпка", "Филин"];
  await expect(prepareSpeechLanguageModel("ru-RU", names)).resolves.toEqual(MODEL);
  await expect(prepareSpeechLanguageModel("ru-RU", [...names])).resolves.toEqual(MODEL);
  expect(mockPrepare).toHaveBeenCalledTimes(1);
  expect(mockPrepare).toHaveBeenCalledWith(
    expect.objectContaining({ locale: "ru-RU", phrases: names }),
  );
});

it("keys the cache by locale and list", async () => {
  mockPrepare.mockResolvedValue(MODEL);
  await prepareSpeechLanguageModel("ru-RU", ["Тулес"]);
  await prepareSpeechLanguageModel("ru-RU", ["Хрустан"]);
  await prepareSpeechLanguageModel("en-US", ["Тулес"]);
  const keys = mockPrepare.mock.calls.map(([o]) => o.key);
  expect(new Set(keys).size).toBe(3);
  // A directory name on the phone.
  keys.forEach((key) => expect(key).toMatch(/^[\w-]+$/));
});

it("gives null on a failure and tries again next time", async () => {
  mockPrepare.mockRejectedValueOnce(new Error("locale not supported")).mockResolvedValue(MODEL);
  await expect(prepareSpeechLanguageModel("ru-RU", ["Поручейник"])).resolves.toBeNull();
  await expect(prepareSpeechLanguageModel("ru-RU", ["Поручейник"])).resolves.toEqual(MODEL);
});

it("gives null without asking where custom models are not supported", async () => {
  mockIsSupported.mockReturnValue(false);
  await expect(prepareSpeechLanguageModel("ru-RU", ["Филин"])).resolves.toBeNull();
  expect(mockPrepare).not.toHaveBeenCalled();
});

it("gives null for an empty list", async () => {
  await expect(prepareSpeechLanguageModel("ru-RU", [])).resolves.toBeNull();
  expect(mockPrepare).not.toHaveBeenCalled();
});

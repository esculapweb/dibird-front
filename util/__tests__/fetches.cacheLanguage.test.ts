// What an offline read returns after the UI language was switched (Notion
// #571, #572). Names in the responses are the server's, in the language of the
// request; a cache that ignores it answers in the previous language, and
// react-query then keeps that answer under the new language's key for the whole
// staleTime. Real SQLite: the point is which row the key finds.
jest.mock("../../services/api", () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));
jest.mock("../../services/i18n", () => ({
  __esModule: true,
  default: { language: "ru" },
}));

import { createTestDb } from "../../hooks/repositories/testDb";

type FetchesModule = typeof import("../fetches");

const NETWORK_ERROR = { isNetworkError: true, message: "Network Error" };

let fetches: FetchesModule;
let api: { get: jest.Mock };
let i18n: { language: string };

beforeEach(() => {
  jest.resetModules();
  const db = createTestDb();
  jest.doMock("../../services/db/client", () => ({
    db,
    sqliteDb: {},
    runMigrations: jest.fn(async () => {}),
  }));

  fetches = require("../fetches");
  api = require("../../services/api").default;
  i18n = require("../../services/i18n").default;
  i18n.language = "ru";
  api.get.mockReset();
});

const goOffline = () => api.get.mockRejectedValue(NETWORK_ERROR);

describe("photo collection", () => {
  const collection = (name: string) => ({
    count: 1,
    rank: 1,
    results: [{ species_data: { id: 1, name_lang: name } }],
  });

  it("does not answer in the previous language", async () => {
    api.get.mockResolvedValue({ data: collection("Зарянка") });
    await fetches.fetchPhotoCollection(undefined, null);

    goOffline();
    i18n.language = "en";
    await expect(fetches.fetchPhotoCollection(undefined, null)).rejects.toBe(
      NETWORK_ERROR,
    );
  });

  it("keeps the answers of both languages", async () => {
    api.get.mockResolvedValue({ data: collection("Зарянка") });
    await fetches.fetchPhotoCollection(undefined, null);
    i18n.language = "en";
    api.get.mockResolvedValue({ data: collection("European Robin") });
    await fetches.fetchPhotoCollection(undefined, null);

    goOffline();
    await expect(fetches.fetchPhotoCollection(undefined, null)).resolves.toEqual(
      collection("European Robin"),
    );
    i18n.language = "ru";
    await expect(fetches.fetchPhotoCollection(undefined, null)).resolves.toEqual(
      collection("Зарянка"),
    );
  });
});

describe("species picker", () => {
  const row = (id: number, latin: string, en: string | null, ru: string | null) => ({
    species_id: id,
    sp_name: ru ? `${ru} / ${latin}` : latin,
    sp_name_lang: ru ?? latin,
    sp_latin: latin,
    sp_name_en: en,
    sp_name_ru: ru,
    seen: false,
    ioc_id: id,
  });
  // Alphabetical in Russian, not in English.
  const results = [
    row(1, "Erithacus rubecula", "European Robin", "Зарянка"),
    row(2, "Cuculus canorus", "Common Cuckoo", "Кукушка"),
  ];

  const fetchInRussian = async (order: string) => {
    api.get.mockResolvedValue({ data: { results } });
    await fetches.fetchSpecies(5, order);
    goOffline();
    i18n.language = "en";
  };

  it("is translated and put in the alphabetical order of the new language", async () => {
    await fetchInRussian("name");

    const items = await fetches.fetchSpecies(5, "name");

    expect(items.map((item) => [item.name_lang, item.label])).toEqual([
      ["Common Cuckoo", "Common Cuckoo / Cuculus canorus"],
      ["European Robin", "European Robin / Erithacus rubecula"],
    ]);
  });

  it("is translated when cached under another sort order too", async () => {
    await fetchInRussian("ioc_id");

    const items = await fetches.fetchSpecies(5, "name");

    expect(items.map((item) => item.name_lang)).toEqual([
      "Common Cuckoo",
      "European Robin",
    ]);
  });

  it("is left as it is in the language it was fetched in", async () => {
    await fetchInRussian("name");
    i18n.language = "ru";

    const items = await fetches.fetchSpecies(5, "name");

    expect(items.map((item) => item.label)).toEqual([
      "Зарянка / Erithacus rubecula",
      "Кукушка / Cuculus canorus",
    ]);
  });

  it("repeats the Latin name only once when there is no other", () => {
    i18n.language = "en";
    const [item] = fetches.speciesInCurrentLanguage(
      [
        {
          value: 1,
          label: "Японский конёк / Anthus japonicus",
          name: "Anthus japonicus",
          name_lang: "Японский конёк",
          name_en: "Anthus japonicus",
        },
      ],
      "name",
    );
    expect(item.label).toBe("Anthus japonicus");
  });

  it("keeps an entry cached before the per-language names existed", () => {
    i18n.language = "en";
    const old = [{ value: 1, label: "Зарянка", name_lang: "Зарянка" }];
    expect(fetches.speciesInCurrentLanguage(old, "name")).toBe(old);
  });
});

describe("countries", () => {
  it("are in the current language offline", async () => {
    api.get.mockResolvedValue({
      data: [
        { territory_id: 2, name: "Испания", name_en: "Spain", name_ru: "Испания", code: "ES", favourite: false },
        { territory_id: 1, name: "Австрия", name_en: "Austria", name_ru: "Австрия", code: "AT", favourite: true },
      ],
    });
    await fetches.fetchMyCountries(false, "name");

    goOffline();
    i18n.language = "en";
    const items = await fetches.fetchMyCountries(false, "name");

    expect(items.map((item) => item.label)).toEqual(["Austria", "Spain"]);
  });
});

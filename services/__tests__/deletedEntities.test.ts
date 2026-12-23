import { QueryClient, QueryObserver } from "@tanstack/react-query";

import { dataOfDeleted, forgetDeletedEntity, isDeletedOnServer } from "../deletedEntities";

// The deleted-id set is module state shared by the whole file, so every test
// uses its own ids.

let queryClient: QueryClient;

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});

afterEach(() => {
  queryClient.clear();
});

const seed = (key: unknown[], data: unknown) => queryClient.setQueryData(key, data);
const cached = (key: unknown[]) => queryClient.getQueryCache().find({ queryKey: key, exact: true });

describe("forgetDeletedEntity", () => {
  it("marks the id deleted for its own entity kind only", () => {
    forgetDeletedEntity(queryClient, "Observation", 101);

    expect(isDeletedOnServer("Observation", 101)).toBe(true);
    expect(isDeletedOnServer("Diary", 101)).toBe(false);
    expect(isDeletedOnServer("Observation", 102)).toBe(false);
    expect(isDeletedOnServer("Observation", null)).toBe(false);
  });

  it("ignores temp ids: they never existed server-side", () => {
    forgetDeletedEntity(queryClient, "Observation", -5);
    expect(isDeletedOnServer("Observation", -5)).toBe(false);
  });

  it("drops every unobserved query of that id at once (all languages), leaving other ids alone", () => {
    seed(["Observation", 201, "en"], { id: 201 });
    seed(["Observation", 201, "ru"], { id: 201 });
    seed(["Observation", 202, "en"], { id: 202 });

    forgetDeletedEntity(queryClient, "Observation", 201);

    expect(cached(["Observation", 201, "en"])).toBeUndefined();
    expect(cached(["Observation", 201, "ru"])).toBeUndefined();
    expect(cached(["Observation", 202, "en"])).toBeDefined();
  });

  it("keeps a still-observed query until its last observer leaves", () => {
    // Removing it while observed would make the observer rebuild and refetch it.
    const key = ["Place", 301, "en", null];
    seed(key, { id: 301 });
    const observer = new QueryObserver(queryClient, { queryKey: key, enabled: false });
    const unsubscribe = observer.subscribe(() => {});

    forgetDeletedEntity(queryClient, "Place", 301);
    expect(cached(key)).toBeDefined();

    unsubscribe();
    expect(cached(key)).toBeUndefined();
  });
});

describe("dataOfDeleted", () => {
  it("returns what the query already holds", () => {
    seed(["Diary", 401, "en"], { id: 401, notes: "shown" });
    expect(dataOfDeleted(queryClient, ["Diary", 401, "en"])).toEqual({ id: 401, notes: "shown" });
  });

  it("throws when there is nothing to show (undefined is not valid query data)", () => {
    expect(() => dataOfDeleted(queryClient, ["Diary", 402, "en"])).toThrow();
  });
});

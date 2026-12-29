// Runs the real repositories against a real SQLite schema: the point is that no
// row and no file of the account survives, which mocked clear functions cannot
// show.
const mockDeleteAsync = jest.fn(async (..._args: unknown[]) => {});
jest.mock("expo-file-system/legacy", () => ({
  documentDirectory: "file:///docs/",
  deleteAsync: (...args: unknown[]) => mockDeleteAsync(...args),
}));
jest.mock("../../util/fetches", () => ({
  exportFileUri: () => "file:///docs/dibird_export.zip",
}));
const mockClear = jest.fn();
jest.mock("../queryClient", () => ({ queryClient: { clear: () => mockClear() } }));
const mockClearPersisted = jest.fn(async () => {});
jest.mock("../queryPersist", () => ({
  clearPersistedQueryCache: () => mockClearPersisted(),
}));
let mockLastUserId: number | null = null;
jest.mock("../../util/storageHelper", () => ({
  getLastLoggedInUserId: async () => mockLastUserId,
  setLastLoggedInUserId: async (id: number) => {
    mockLastUserId = id;
  },
}));
const mockReportWarning = jest.fn();
jest.mock("../errors", () => ({
  reportWarning: (...args: unknown[]) => mockReportWarning(...args),
}));

import { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";

import { createTestDb, loadRepos } from "../../hooks/repositories/testDb";
import {
  countryTable,
  diariesListCacheTable,
  diaryTable,
  mutationQueueTable,
  observationPhotoTable,
  observationTable,
  placeTable,
} from "../db/schema";
import * as schema from "../db/schema";

let db: BetterSQLite3Database<typeof schema>;
let localUserData: typeof import("../localUserData");

const queue = (entity: string, status: "pending" | "error" = "pending") =>
  db
    .insert(mutationQueueTable)
    .values({ entity, payload: {}, createdAt: 1, status })
    .run();

beforeEach(() => {
  jest.clearAllMocks();
  mockLastUserId = null;
  db = createTestDb();
  // Binds the module and every repository under it to this test's db.
  localUserData = loadRepos(db, ["../../services/localUserData"])[
    "../../services/localUserData"
  ] as typeof localUserData;
});

describe("hasUnsentChanges", () => {
  it("is false for an empty queue", () => {
    expect(localUserData.hasUnsentChanges()).toBe(false);
  });

  it.each(["observation", "observationPhoto", "diary", "place"])(
    "is true for a queued %s",
    (entity) => {
      queue(entity);
      expect(localUserData.hasUnsentChanges()).toBe(true);
    },
  );

  it("counts a change the server rejected", () => {
    queue("diary", "error");
    expect(localUserData.hasUnsentChanges()).toBe(true);
  });

  // Nothing the person would miss: a read mark, a setting.
  it.each(["notification", "profile", "alertSettings"])(
    "ignores a queued %s",
    (entity) => {
      queue(entity);
      expect(localUserData.hasUnsentChanges()).toBe(false);
    },
  );
});

describe("wipeLocalUserData", () => {
  const seed = () => {
    const row = { data: {}, op: null, status: "synced" as const, updatedAt: 1 };
    db.insert(observationTable).values({ id: 1, ...row }).run();
    db.insert(diaryTable).values({ id: 1, ...row }).run();
    db.insert(placeTable).values({ id: 1, ...row }).run();
    db.insert(observationPhotoTable)
      .values({
        id: -1,
        observationId: 1,
        localUri: "file:///docs/observation-photo-1.jpg",
        op: "upload",
        createdAt: 1,
      })
      .run();
    db.insert(diariesListCacheTable)
      .values({ key: "k", response: {}, updatedAt: 1 })
      .run();
    db.insert(countryTable).values({ value: 1, label: "X", code: "x", favourite: true }).run();
    ["observation", "observationPhoto", "diary", "place"].forEach((e) => queue(e));
  };

  it("leaves no rows, queued changes or caches", async () => {
    seed();

    await localUserData.wipeLocalUserData();

    for (const table of [
      observationTable,
      diaryTable,
      placeTable,
      observationPhotoTable,
      diariesListCacheTable,
      countryTable,
      mutationQueueTable,
    ]) {
      expect(db.select().from(table).all()).toEqual([]);
    }
    expect(mockClear).toHaveBeenCalledTimes(1);
    expect(mockClearPersisted).toHaveBeenCalledTimes(1);
  });

  it("deletes the queued photos and the export archive, even if the last step fails", async () => {
    seed();
    mockClearPersisted.mockRejectedValueOnce(new Error("storage"));

    await expect(localUserData.wipeLocalUserData()).rejects.toThrow("storage");

    expect(mockDeleteAsync.mock.calls.map(([uri]) => uri)).toEqual([
      "file:///docs/observation-photo-1.jpg",
      "file:///docs/dibird_export.zip",
    ]);
  });
});

// Notion #551: the sync queues are sent as soon as a session starts, so the
// previous user's records have to be gone before that.
describe("prepareForSession", () => {
  // As simplejwt builds it: base64url without padding, user_id as a string.
  const token = (claims: object) =>
    ["h", Buffer.from(JSON.stringify(claims)).toString("base64url"), "s"].join(".");

  it("drops what a different user has not sent", async () => {
    mockLastUserId = 10;
    queue("diary");

    await localUserData.prepareForSession(token({ user_id: "99" }));

    expect(localUserData.hasUnsentChanges()).toBe(false);
    expect(mockLastUserId).toBe(99);
  });

  it.each([
    ["the same user comes back", 99],
    ["nobody has signed in here before", null],
  ])("keeps the queue when %s", async (_case, lastUserId) => {
    mockLastUserId = lastUserId;
    queue("diary");

    await localUserData.prepareForSession(token({ user_id: "99" }));

    expect(localUserData.hasUnsentChanges()).toBe(true);
    expect(mockLastUserId).toBe(99);
  });

  // Every payload length modulo 4, and the characters base64url replaces.
  it.each(["", "a", "ab", "abc", "\u00ff\u00fe?>~"])(
    "reads the token whatever its padding (%j)",
    async (jti) => {
      await localUserData.prepareForSession(token({ jti, user_id: "99" }));

      expect(mockLastUserId).toBe(99);
      expect(mockReportWarning).not.toHaveBeenCalled();
    },
  );

  it.each(["garbage", token({}), token({ user_id: "x" })])(
    "lets the person in and touches nothing when the token is unreadable (%s)",
    async (bad) => {
      mockLastUserId = 10;
      queue("diary");

      await expect(localUserData.prepareForSession(bad)).resolves.toBeUndefined();

      expect(localUserData.hasUnsentChanges()).toBe(true);
      expect(mockLastUserId).toBe(10);
      expect(mockReportWarning).toHaveBeenCalledTimes(1);
    },
  );
});

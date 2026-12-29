jest.mock("../referenceRepository", () => ({
  getCachedCountries: jest.fn(() => []),
}));

import { eq } from "drizzle-orm";
import { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";

import { createTestDb, loadRepos } from "../testDb";
import { placeTable, mutationQueueTable } from "../../../services/db/schema";
import * as schema from "../../../services/db/schema";
import {
  ObservationFormData,
  PlaceFormData,
  PlaceItem,
  Profile,
} from "../../../types";

type PlaceRepo = typeof import("../placeRepository");
type ObservationRepo = typeof import("../observationRepository");

const PROFILE: Profile = {
  user_data: {
    username: "jdoe",
    first_name: "Jane",
    last_name: "Doe",
    email: "jane@example.com",
    is_active: true,
  },
  avatar: "",
  avatar_thumbnail: "",
  private: false,
  private_diary: false,
  user: 42,
  registration_ip: "",
  timezone: "Europe/Berlin",
  territory: 5,
};

const placePayload = (overrides: Partial<PlaceFormData> = {}): PlaceFormData => ({
  name: "My Place",
  territory: 5,
  favourite: false,
  location: { type: "Point", coordinates: [1, 2] },
  ...overrides,
});

const serverPlace = (overrides: Partial<PlaceItem> = {}): PlaceItem => ({
  id: 555,
  name: "Server Place",
  favourite: false,
  location: { type: "Point", coordinates: [1, 2] },
  distance: null,
  preview: null,
  diary_count: 0,
  observation_count: 0,
  species_count: 0,
  territory: 5,
  territory_data: { code: "", id: 5, name: "", segment: "" },
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  ...overrides,
});

const observationPayload = (
  overrides: Partial<ObservationFormData> = {},
): ObservationFormData => ({
  species: 100,
  territory: 5,
  date_time: "2026-01-01T00:00:00Z",
  location_private: true,
  ...overrides,
});

let db: BetterSQLite3Database<typeof schema>;
let placeRepository: PlaceRepo;
let observationRepository: ObservationRepo;

beforeEach(() => {
  db = createTestDb();
  const repos = loadRepos(db, ["placeRepository", "observationRepository"]);
  placeRepository = repos.placeRepository as PlaceRepo;
  observationRepository = repos.observationRepository as ObservationRepo;
});

const rawRow = (id: number) =>
  db.select().from(placeTable).where(eq(placeTable.id, id)).all()[0];

const mutations = () =>
  db
    .select()
    .from(mutationQueueTable)
    .where(eq(mutationQueueTable.entity, "place"))
    .all();

describe("createLocal", () => {
  it("inserts an op:create/status:pending row and a matching queue entry", () => {
    const item = placeRepository.createLocal(placePayload(), "req-1");

    const row = rawRow(item.id);
    expect(row?.op).toBe("create");
    expect(row?.status).toBe("pending");
    expect(mutations()).toHaveLength(1);
  });
});

describe("updateLocal", () => {
  it("falls back to `base` (not null/default) for every field absent from a bare partial patch", () => {
    placeRepository.upsertFromServer(serverPlace({ name: "Original Name" }));

    const updated = placeRepository.updateLocal(555, { favourite: true }, null);

    expect(updated.favourite).toBe(true);
    expect(updated.name).toBe("Original Name");
    expect(updated.location).toEqual({ type: "Point", coordinates: [1, 2] });
  });

  // The reminder is cleared with an explicit null, so for it "absent" and
  // "null" must not collapse the way `??` would collapse them.
  it("keeps the stored reminder on an unrelated patch, and clears it on an explicit null", () => {
    placeRepository.upsertFromServer(
      serverPlace({ want_to_visit: true, visit_reminder_at: "2099-01-01T08:00:00Z" }),
    );

    const renamed = placeRepository.updateLocal(555, { name: "Renamed" }, null);
    expect(renamed.want_to_visit).toBe(true);
    expect(renamed.visit_reminder_at).toBe("2099-01-01T08:00:00Z");

    const cleared = placeRepository.updateLocal(555, { visit_reminder_at: null }, renamed);
    expect(cleared.want_to_visit).toBe(true);
    expect(cleared.visit_reminder_at).toBeNull();
  });

  it("amends an unsynced draft in place, rewriting the pending create's payload to the reduced {name,territory,favourite,want_to_visit,visit_reminder_at,location} shape", () => {
    const created = placeRepository.createLocal(placePayload(), "req-1");

    placeRepository.updateLocal(created.id, { favourite: true }, created);

    const row = rawRow(created.id);
    expect(row?.op).toBe("create");
    expect((row?.data as PlaceItem).favourite).toBe(true);

    expect(mutations()).toHaveLength(1);
    expect(mutations()[0].payload).toEqual({
      op: "create",
      localId: created.id,
      data: {
        name: "My Place",
        territory: 5,
        favourite: true,
        want_to_visit: false,
        visit_reminder_at: null,
        location: { type: "Point", coordinates: [1, 2] },
      },
      clientRequestId: "req-1",
    });
  });

  // Regression test: creating a place offline whose name collides with one
  // already on the server fails with a real (non-network) error once synced,
  // leaving the queued create at status "error". Renaming it afterwards must
  // still amend that same queued create (not silently no-op) — otherwise a
  // subsequent retry keeps resending the original stale name and reproduces
  // the same "already exists" error forever.
  it("amends a create that already failed once (status error), not just ones still pending", () => {
    const created = placeRepository.createLocal(placePayload(), "req-1");
    const claimed = placeRepository.claimNextMutation()!;
    placeRepository.requeueFailedMutation(claimed.id, created.id, "Place with this name already exists");
    expect(rawRow(created.id)?.status).toBe("error");

    placeRepository.updateLocal(created.id, { name: "Renamed Place" }, created);

    expect(mutations()).toHaveLength(1);
    expect(mutations()[0].payload).toMatchObject({
      op: "create",
      localId: created.id,
      data: expect.objectContaining({ name: "Renamed Place" }),
    });
  });

  it("enqueues a new update mutation for an already-synced row", () => {
    placeRepository.upsertFromServer(serverPlace());

    placeRepository.updateLocal(555, { favourite: true }, null);

    const row = rawRow(555);
    expect(row?.op).toBe("update");
    expect(mutations()).toHaveLength(1);
    expect(mutations()[0].payload).toMatchObject({ op: "update", localId: 555 });
  });
});

describe("deleteLocal", () => {
  it("deletes an unsynced draft outright and purges its pending queue entry", () => {
    const created = placeRepository.createLocal(placePayload(), "req-1");

    placeRepository.deleteLocal(created.id);

    expect(rawRow(created.id)).toBeUndefined();
    expect(mutations()).toHaveLength(0);
  });

  it("marks a synced row op:delete/status:pending and enqueues a delete mutation", () => {
    placeRepository.upsertFromServer(serverPlace());
    placeRepository.deleteLocal(555);

    const row = rawRow(555);
    expect(row?.op).toBe("delete");
    expect(mutations()).toHaveLength(1);
  });
});

describe("replaceLocalWithServer", () => {
  it("writes both an aliased row at the old temp id and a new row at the server id", () => {
    const created = placeRepository.createLocal(placePayload(), "req-1");

    placeRepository.replaceLocalWithServer(created.id, { ...created, id: 999 });

    expect(rawRow(created.id)?.status).toBe("synced");
    expect(rawRow(999)?.status).toBe("synced");
  });
});

describe("resolvePlaceId", () => {
  it("passes through null/positive ids, resolves a still-pending negative id to itself, and undefined once discarded", () => {
    expect(placeRepository.resolvePlaceId(null)).toBeNull();
    expect(placeRepository.resolvePlaceId(42)).toBe(42);

    const created = placeRepository.createLocal(placePayload(), "req-1");
    expect(placeRepository.resolvePlaceId(created.id)).toBe(created.id);

    expect(placeRepository.resolvePlaceId(-123456)).toBeUndefined();
  });

  // Regression test: a place whose create permanently failed (a real,
  // non-network error) stays in the DB with status "error" rather than being
  // deleted — resolvePlaceId used to return its still-negative id unchanged
  // for this case, indistinguishable from "hasn't synced yet", so an
  // observation/diary referencing it got deferred and retried forever
  // instead of ever being told the place couldn't sync.
  it("resolves to undefined once the place's own create mutation fails for real", () => {
    const created = placeRepository.createLocal(placePayload(), "req-1");
    const claimed = placeRepository.claimNextMutation()!;

    placeRepository.requeueFailedMutation(claimed.id, created.id, "boom");

    expect(placeRepository.resolvePlaceId(created.id)).toBeUndefined();
  });
});

describe("mutation-queue lifecycle", () => {
  it("claimNextMutation removes the oldest pending row; a repeat claim gets the next one, then null", () => {
    placeRepository.createLocal(placePayload(), "req-1");
    placeRepository.createLocal(placePayload(), "req-2");

    const first = placeRepository.claimNextMutation();
    expect((first!.payload as { clientRequestId: string }).clientRequestId).toBe(
      "req-1",
    );
    placeRepository.claimNextMutation();
    expect(placeRepository.claimNextMutation()).toBeNull();
  });

  it("requeueFailedMutation flips the entity row to error; retryMutation clears it again", () => {
    const created = placeRepository.createLocal(placePayload(), "req-1");
    const claimed = placeRepository.claimNextMutation()!;

    placeRepository.requeueFailedMutation(claimed.id, created.id, "boom");
    expect(rawRow(created.id)?.status).toBe("error");

    const [failed] = placeRepository.getFailedMutations();
    placeRepository.retryMutation(failed.id, created.id);
    expect(rawRow(created.id)?.status).toBe("pending");
  });

  it("discardMutation deletes both the queue row and the entity row", () => {
    const created = placeRepository.createLocal(placePayload(), "req-1");
    const [mutation] = mutations();

    placeRepository.discardMutation(mutation.id, created.id);

    expect(rawRow(created.id)).toBeUndefined();
    expect(mutations()).toHaveLength(0);
  });

  // Regression test: discarding a failed *update* on an already-synced place
  // used to delete the entity row outright (same as discarding a failed
  // create). That left deleteLocal() with no existingRow to fall back to,
  // so it wrote a stub PlaceItem missing `location` — which later surfaced
  // in the Places list and crashed PlaceCard on `item.location.coordinates`.
  it("discardMutation on a failed update resets the row to synced instead of deleting it, so a later deleteLocal still has real data", () => {
    placeRepository.upsertFromServer(serverPlace());
    placeRepository.updateLocal(555, { favourite: true }, null);
    const [mutation] = mutations();

    placeRepository.requeueFailedMutation(mutation.id, 555, "boom");
    placeRepository.discardMutation(
      placeRepository.getFailedMutationFor(555)!.id,
      555,
    );

    const row = rawRow(555);
    expect(row?.status).toBe("synced");
    expect(row?.data).toMatchObject({ location: { coordinates: [1, 2] } });

    placeRepository.deleteLocal(555);

    const deleteRow = rawRow(555);
    expect((deleteRow?.data as PlaceItem).location.coordinates).toEqual([1, 2]);
  });
});

describe("withPendingObservationCount / applyOverlay", () => {
  it("mirrors the backend's non-distinct diary_count and counts distinct species among pending creates, without persisting the adjustment", () => {
    placeRepository.upsertFromServer(serverPlace({ id: 555 }));

    observationRepository.createLocal(
      observationPayload({ place: 555, diary: 7, species: 100 }),
      {},
      PROFILE,
      "obs-1",
    );
    observationRepository.createLocal(
      observationPayload({ place: 555, diary: 8, species: 100 }),
      {},
      PROFILE,
      "obs-2",
    );
    observationRepository.createLocal(
      observationPayload({ place: 555, diary: null, species: 200 }),
      {},
      PROFILE,
      "obs-3",
    );

    const adjusted = placeRepository.withPendingObservationCount(
      placeRepository.getPlace(555)!,
    );

    expect(adjusted.observation_count).toBe(3);
    // Only 2 of the 3 pending observations are diary-scoped.
    expect(adjusted.diary_count).toBe(2);
    // 2 distinct species (100, 200) among the 3 pending observations.
    expect(adjusted.species_count).toBe(2);

    // Must be display-only: the raw stored row is untouched by computing it.
    const rawAfter = rawRow(555);
    expect((rawAfter?.data as PlaceItem).observation_count).toBe(0);
  });

  it("only prepends pending creates on page 1", () => {
    placeRepository.createLocal(placePayload(), "req-1");

    const emptyResponse = () => ({
      results: [],
      pagination: { count: 0, per_page: 20, current: 1, final: 1, next: null, previous: null },
    });

    const page1 = placeRepository.applyOverlay(emptyResponse() as never, 1);
    expect(page1.results).toHaveLength(1);

    const page2 = placeRepository.applyOverlay(emptyResponse() as never, 2);
    expect(page2.results).toHaveLength(0);
  });
});

describe("getUnsyncedItems", () => {
  it("returns pending creates plus patched/errored rows (with the pending-observation count folded in), but not synced ones", () => {
    placeRepository.upsertFromServer(serverPlace({ id: 555 }));
    placeRepository.updateLocal(555, { favourite: true }, null);
    const created = placeRepository.createLocal(placePayload(), "req-1");
    observationRepository.createLocal(
      observationPayload({ place: created.id }),
      {},
      PROFILE,
      "obs-1",
    );

    const items = placeRepository.getUnsyncedItems();

    expect(items.map((item) => item.id).sort()).toEqual([555, created.id].sort());
    expect(items.find((item) => item.id === 555)?._pendingSync).toBe("pending");
    expect(items.find((item) => item.id === created.id)?.observation_count).toBe(1);
  });
});

describe("applyDropdownOverlay", () => {
  it("filters deleted ids and prepends pending-create places matching the given territory", () => {
    placeRepository.upsertFromServer(serverPlace({ id: 601, territory: 5 }));
    placeRepository.deleteLocal(601);

    const created = placeRepository.createLocal(
      placePayload({ territory: 5 }),
      "req-1",
    );
    placeRepository.createLocal(placePayload({ territory: 9 }), "req-2");

    const result = placeRepository.applyDropdownOverlay(
      [{ value: 601, label: "Deleted Place" }],
      5,
    );

    expect(result.find((i) => i.value === 601)).toBeUndefined();
    expect(result.some((i) => i.value === created.id)).toBe(true);
    expect(result).toHaveLength(1);
  });
});

describe("clearAllLocal", () => {
  it("wipes both synced mirror rows and pending mutations, plus their queue entries", () => {
    placeRepository.upsertFromServer(serverPlace({ id: 555 }));
    const created = placeRepository.createLocal(placePayload(), "req-1");

    placeRepository.clearAllLocal();

    expect(rawRow(555)).toBeUndefined();
    expect(rawRow(created.id)).toBeUndefined();
    expect(mutations()).toHaveLength(0);
  });
});

describe("makeClientRequestId", () => {
  // Separate id space from the other repositories', same idempotency-key
  // contract: two calls must never collide.
  it("hands out a distinct id every time", () => {
    const ids = new Set(
      Array.from({ length: 50 }, () => placeRepository.makeClientRequestId()),
    );

    expect(ids.size).toBe(50);
  });
});

describe("removeLocal", () => {
  it("drops the mirror row outright", () => {
    placeRepository.upsertFromServer(serverPlace({ id: 555 }));

    placeRepository.removeLocal(555);

    expect(rawRow(555)).toBeUndefined();
  });
});

describe("requeuePendingMutation", () => {
  // A network failure must not burn an attempt or jump the queue.
  it("puts a claimed mutation back with its ordering and attempts intact", () => {
    placeRepository.createLocal(placePayload(), "req-1");
    const claimed = placeRepository.claimNextMutation()!;
    expect(mutations()[0].status).toBe("inflight");

    placeRepository.requeuePendingMutation(claimed.id);

    expect(mutations()).toHaveLength(1);
    const [requeued] = mutations();
    expect(requeued.status).toBe("pending");
    expect(requeued.attempts).toBe(claimed.attempts);
    expect(requeued.createdAt).toBe(claimed.createdAt);
  });
});

// Notion #492: a place created offline stayed unsynced for good after a few
// offline launches. The claim used to delete the queue row before the request
// was even sent, so a process that died while the request was in flight (an
// offline cold start sends it anyway — isConnected() reads true until NetInfo's
// first event) took the only copy of the create with it.
describe("claimed mutation lifecycle (inflight)", () => {
  it("survives a pass that never finished: recovery hands the same create out again", () => {
    const created = placeRepository.createLocal(placePayload(), "req-1");
    const claimed = placeRepository.claimNextMutation()!;
    expect(placeRepository.claimNextMutation()).toBeNull();

    // The process dies here — no requeue, no ack. Next launch:
    placeRepository.recoverInflightMutations();

    const reclaimed = placeRepository.claimNextMutation()!;
    expect(reclaimed.id).toBe(claimed.id);
    expect(reclaimed.payload).toMatchObject({
      op: "create",
      localId: created.id,
      clientRequestId: "req-1",
    });
  });

  it("completeMutation removes the claimed row", () => {
    placeRepository.createLocal(placePayload(), "req-1");
    const claimed = placeRepository.claimNextMutation()!;

    placeRepository.completeMutation(claimed.id);

    expect(mutations()).toHaveLength(0);
  });

  it("does not resurrect a draft deleted while its create was in flight", () => {
    const created = placeRepository.createLocal(placePayload(), "req-1");
    const claimed = placeRepository.claimNextMutation()!;

    placeRepository.deleteLocal(created.id);
    placeRepository.requeuePendingMutation(claimed.id);

    expect(mutations()).toHaveLength(0);
  });

  it("keeps a rename made while the create was in flight when the request fails", () => {
    const created = placeRepository.createLocal(placePayload(), "req-1");
    const claimed = placeRepository.claimNextMutation()!;

    placeRepository.updateLocal(created.id, { name: "Renamed Place" }, created);
    placeRepository.requeuePendingMutation(claimed.id);

    expect(mutations()).toHaveLength(1);
    expect(mutations()[0].payload).toMatchObject({
      data: expect.objectContaining({ name: "Renamed Place" }),
    });
  });

  it("recovery leaves pending and failed rows of other entities alone", () => {
    placeRepository.createLocal(placePayload(), "req-1");
    observationRepository.createLocal(observationPayload(), {}, PROFILE, "req-2");
    observationRepository.claimNextMutation();

    placeRepository.recoverInflightMutations();

    const statusOf = (entity: string) =>
      db
        .select()
        .from(mutationQueueTable)
        .where(eq(mutationQueueTable.entity, entity))
        .all()
        .map((m) => m.status);
    expect(statusOf("place")).toEqual(["pending"]);
    expect(statusOf("observation")).toEqual(["inflight"]);
  });
});

describe("a temp id whose create already synced (alias)", () => {
  const syncDraft = () => {
    const created = placeRepository.createLocal(placePayload(), "req-1");
    const claimed = placeRepository.claimNextMutation()!;
    placeRepository.replaceLocalWithServer(created.id, serverPlace({ id: 555 }));
    placeRepository.completeMutation(claimed.id);
    return created.id;
  };

  it("toServerId maps it to the real id, and leaves other ids alone", () => {
    const tempId = syncDraft();
    const draft = placeRepository.createLocal(placePayload({ name: "Other" }), "req-2");

    expect(placeRepository.toServerId(tempId)).toBe(555);
    expect(placeRepository.toServerId(draft.id)).toBe(draft.id);
    expect(placeRepository.toServerId(-42)).toBe(-42);
    expect(placeRepository.toServerId(777)).toBe(777);
  });

  it("updateLocal queues the update against the real id", () => {
    const tempId = syncDraft();

    const item = placeRepository.updateLocal(tempId, { favourite: true }, null);

    expect(item.id).toBe(555);
    expect(mutations()).toHaveLength(1);
    expect(mutations()[0].payload).toEqual({ op: "update", localId: 555, data: { favourite: true } });
    expect(rawRow(555)?.op).toBe("update");
  });

  it("deleteLocal queues the delete against the real id", () => {
    const tempId = syncDraft();

    placeRepository.deleteLocal(tempId);

    expect(mutations()[0].payload).toEqual({ op: "delete", localId: 555 });
    expect(rawRow(555)?.op).toBe("delete");
  });
});

describe("getOverlay for a delete that failed to sync", () => {
  it("keeps the place visible as a patch instead of hiding it", () => {
    placeRepository.upsertFromServer(serverPlace({ id: 555 }));
    placeRepository.deleteLocal(555);
    const claimed = placeRepository.claimNextMutation()!;
    placeRepository.requeueFailedMutation(claimed.id, 555, "server said no");

    const { deletedIds, patchesById } = placeRepository.getOverlay();

    expect(deletedIds.has(555)).toBe(false);
    expect(patchesById.get(555)?._pendingSync).toBe("error");
  });
});

describe("applyOverlay merging into a server page", () => {
  const pageOf = (results: PlaceItem[], count: number) => ({
    results,
    pagination: { count, per_page: 20, current: 1, final: 1, next: null, previous: null },
  });

  it("hides locally deleted places and subtracts them from the total", () => {
    placeRepository.upsertFromServer(serverPlace({ id: 555 }));
    placeRepository.deleteLocal(555);

    const result = placeRepository.applyOverlay(
      pageOf([serverPlace({ id: 555 })], 10) as never,
      1,
    );

    expect(result.results).toHaveLength(0);
    expect(result.pagination.count).toBe(9);
  });

  it("swaps a server row for its locally patched version", () => {
    placeRepository.upsertFromServer(serverPlace({ id: 555 }));
    placeRepository.updateLocal(555, { favourite: true }, null);

    const result = placeRepository.applyOverlay(
      pageOf([serverPlace({ id: 555, favourite: false })], 1) as never,
      1,
    );

    expect(result.results[0].favourite).toBe(true);
    expect(result.results[0]._pendingSync).toBe("pending");
  });

  it("folds the pending observation count into a server row on the way through", () => {
    placeRepository.upsertFromServer(serverPlace({ id: 555 }));
    observationRepository.createLocal(
      observationPayload({ place: 555, species: 100 }),
      {},
      PROFILE,
      "obs-1",
    );

    const result = placeRepository.applyOverlay(
      pageOf([serverPlace({ id: 555, observation_count: 4 })], 1) as never,
      1,
    );

    expect(result.results[0].observation_count).toBe(5);
  });
});

// useMergePlaces leaves the id of a place merged away as an alias of the one
// that stayed, the same way a synced temp id is one of the real id.
describe("a place merged into another one", () => {
  const merge = () => {
    placeRepository.upsertFromServer(serverPlace({ id: 7 }));
    placeRepository.replaceLocalWithServer(7, serverPlace({ id: 8, name: "Kept" }));
  };

  it("resolves to the place that stayed", () => {
    merge();

    expect(placeRepository.toServerId(7)).toBe(8);
    expect(placeRepository.resolvePlaceId(7)).toBe(8);
    expect(placeRepository.toServerId(8)).toBe(8);
  });

  it("follows a chain: a temp id synced into 7, 7 merged into 8, 8 into 9", () => {
    placeRepository.replaceLocalWithServer(-5, serverPlace({ id: 7 }));
    merge();
    placeRepository.replaceLocalWithServer(8, serverPlace({ id: 9 }));

    expect(placeRepository.toServerId(7)).toBe(9);
    expect(placeRepository.resolvePlaceId(-5)).toBe(9);
  });

  it("withCurrentPlace swaps the merged id and leaves everything else alone", () => {
    merge();

    expect(placeRepository.withCurrentPlace({ place: 7, name: "x" })).toEqual({
      place: 8,
      name: "x",
    });
    for (const payload of [{ place: 8 }, { place: null }, { place: -5 }, {}]) {
      expect(placeRepository.withCurrentPlace(payload)).toBe(payload);
    }
  });

  it("stays out of the places lists", () => {
    merge();
    const { pendingCreates, patchesById, deletedIds } = placeRepository.getOverlay();

    expect(pendingCreates).toEqual([]);
    expect(patchesById.size).toBe(0);
    expect(deletedIds.size).toBe(0);
  });
});

describe("hasQueuedMutations", () => {
  it("sees a waiting edit, a rejected one, and ignores other places", () => {
    placeRepository.upsertFromServer(serverPlace({ id: 7 }));
    expect(placeRepository.hasQueuedMutations([7])).toBe(false);

    placeRepository.updateLocal(7, { name: "New" }, null);
    expect(placeRepository.hasQueuedMutations([7, 8])).toBe(true);
    expect(placeRepository.hasQueuedMutations([8])).toBe(false);

    const claimed = placeRepository.claimNextMutation()!;
    placeRepository.requeueFailedMutation(claimed.id, 7, "boom");
    expect(placeRepository.hasQueuedMutations([7])).toBe(true);
  });
});

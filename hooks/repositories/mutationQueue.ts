import { and, asc, eq, inArray, sql } from "drizzle-orm";

import { db } from "../../services/db/client";
import { mutationQueueTable } from "../../services/db/schema";

export type MutationRow = typeof mutationQueueTable.$inferSelect;

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type DbOrTx = typeof db | Tx;

// Shared claim/ack lifecycle for the drained-by-a-sync-pass queues
// (observation, observationPhoto, diary, place, notification).
//
// A claimed row is marked "inflight" instead of being deleted. It used to be
// deleted on claim and re-inserted on failure, which lost the mutation for
// good whenever the process died between the two: the request is awaited in
// between, and on a cold start offline isConnected() still reports true until
// NetInfo's first event (see services/sync/networkStatus.ts), so every offline
// launch sent the oldest create and waited up to the 10s axios timeout. Closing
// the app inside that window left the entity's own row "pending" forever with
// nothing in the queue to ever sync it (Notion #492: a place created offline,
// several offline launches, stuck unsynced after going back online).
//
// The atomic select+update still keeps two overlapping claims from picking the
// same row — a second pass only sees "pending" rows.

// Any "inflight" row at the start of a pass is a leftover from a pass that
// never finished (process killed, or a request that never settled). Safe only
// because each sync module allows one pass per entity at a time (its inFlight
// promise) — call it at the start of that pass, never from anywhere else.
export const recoverInflightMutations = (entity: string) => {
  db.update(mutationQueueTable)
    .set({ status: "pending" })
    .where(and(eq(mutationQueueTable.entity, entity), eq(mutationQueueTable.status, "inflight")))
    .run();
};

export const claimNextMutation = (entity: string): MutationRow | null =>
  db.transaction((tx) => {
    const [row] = tx
      .select()
      .from(mutationQueueTable)
      .where(and(eq(mutationQueueTable.entity, entity), eq(mutationQueueTable.status, "pending")))
      .orderBy(asc(mutationQueueTable.createdAt))
      .limit(1)
      .all();

    if (!row) return null;

    tx.update(mutationQueueTable)
      .set({ status: "inflight" })
      .where(eq(mutationQueueTable.id, row.id))
      .run();
    return { ...row, status: "inflight" };
  });

// Any status counts: a rejected ("error") mutation is as unsent as a waiting one.
export const hasQueuedMutations = (entities: string[]): boolean =>
  db
    .select({ id: mutationQueueTable.id })
    .from(mutationQueueTable)
    .where(inArray(mutationQueueTable.entity, entities))
    .limit(1)
    .all().length > 0;

// The mutation is done with — applied, or dropped as pointless. A no-op if
// the row is already gone (e.g. the user deleted the unsynced draft meanwhile).
export const completeMutation = (id: number, tx: DbOrTx = db) => {
  tx.delete(mutationQueueTable).where(eq(mutationQueueTable.id, id)).run();
};

// Network/timeout failure or a not-yet-ready dependency: back to "pending",
// keeping its place in the queue (createdAt) and its attempt count. Only the
// status is touched — the stored payload is not overwritten with the sync's
// in-memory copy, so an edit that amended a still-unsynced create while it was
// in flight (see the repositories' updateLocal) is not reverted. Temp ids the
// sync resolved in memory are simply resolved again on the next pass.
export const releaseMutation = (id: number, tx: DbOrTx = db) => {
  tx.update(mutationQueueTable)
    .set({ status: "pending" })
    .where(eq(mutationQueueTable.id, id))
    .run();
};

// A real (non-network) error: the row stays, as "error", for the failed-edit
// UI to retry or discard.
export const failMutation = (id: number, message: string, tx: DbOrTx = db) => {
  tx.update(mutationQueueTable)
    .set({
      status: "error",
      lastError: message,
      attempts: sql`${mutationQueueTable.attempts} + 1`,
    })
    .where(eq(mutationQueueTable.id, id))
    .run();
};

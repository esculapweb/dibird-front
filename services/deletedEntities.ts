import type { Query, QueryClient, QueryKey } from "@tanstack/react-query";

// Detail queries of entities the server has confirmed deleted.
//
// Why not just removeQueries right after the DELETE: the delete hooks
// invalidate in their own onSettled, which runs BEFORE the screen's mutate()
// onSuccess calls goBack() — so the detail screen is still mounted. Removing a
// query that still has an observer does not stop it: on the next render the
// observer builds a fresh query for the same key, finds it stale and fetches
// → 404, and that fresh query then sits in the cache for gcTime (a day). Every
// later mutation's refetchType: "all" sweep then refetches it again (the
// 18.12.2026 incident: 122 requests for one deleted observation in 8 minutes —
// docs/API_REQUEST_STORM_PLAN.md §1).
//
// So instead: the id is remembered for the session, the detail queryFn checks
// it and never goes to the network for it (this covers every invalidation in
// the app without touching each call site), and the query itself is dropped
// from the cache once nothing observes it any more.

export type DeletableEntity = "Observation" | "Diary" | "Place";

const deleted = new Set<string>();
const entryKey = (kind: DeletableEntity, id: number) => `${kind}:${id}`;

export const isDeletedOnServer = (
  kind: DeletableEntity,
  id: number | null | undefined,
): boolean => id != null && deleted.has(entryKey(kind, id));

// What a detail queryFn returns for a deleted id: whatever is already shown,
// so the still-mounted screen doesn't flash an error on its way back.
export const dataOfDeleted = <T>(queryClient: QueryClient, queryKey: QueryKey): T => {
  const data = queryClient.getQueryData<T>(queryKey);
  if (data === undefined) throw new Error("Entity was deleted on the server");
  return data;
};

const removeWhenUnobserved = (queryClient: QueryClient, query: Query) => {
  const cache = queryClient.getQueryCache();
  if (query.getObserversCount() === 0) {
    cache.remove(query);
    return;
  }
  const unsubscribe = cache.subscribe((event) => {
    if (event.query !== query) return;
    if (event.type === "removed") {
      unsubscribe();
    } else if (event.type === "observerRemoved" && query.getObserversCount() === 0) {
      unsubscribe();
      cache.remove(query);
    }
  });
};

// Call after the server confirmed the DELETE (live mutation or sync queue).
// Temp (negative) ids never existed server-side and have no network fetch to
// suppress — they're ignored.
export const forgetDeletedEntity = (
  queryClient: QueryClient,
  kind: DeletableEntity,
  id: number,
) => {
  if (id <= 0) return;
  deleted.add(entryKey(kind, id));
  // Prefix match: one query per language (and per params for Place).
  queryClient
    .getQueryCache()
    .findAll({ queryKey: [kind, id] })
    .forEach((query) => removeWhenUnobserved(queryClient, query));
};

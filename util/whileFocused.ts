import { StaleTime } from "../constants/staleTime";

// Query options for a widget on a screen that stays mounted under others
// (native-stack keeps MainScreen alive while the checklist, an editor, ... sit
// on top of it).
//
// subscribed: false while the screen is out of focus removes the query's
// observer, so the online mutations' invalidation (refetchType: "active", see
// invalidateObservationCaches) only marks it stale instead of refetching it
// behind the user's back — on 18.12.2026 adding species from the checklist
// refetched the whole dashboard after every save (docs/API_REQUEST_STORM_PLAN.md
// §2). Re-subscribing on focus refetches it once if it went stale.
//
// gcTime: with no observer the query would be garbage-collected after the
// default 5 minutes, and coming back to the main screen would show skeletons
// instead of the previous numbers while the refetch runs.
export const whileFocused = (isFocused: boolean) => ({
  subscribed: isFocused,
  gcTime: StaleTime.ONE_DAY,
});

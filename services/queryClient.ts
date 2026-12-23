import { QueryClient, QueryCache, MutationCache } from "@tanstack/react-query";

import { AppError } from "../types";

export const queryClient = new QueryClient({
  queryCache: new QueryCache(),
  mutationCache: new MutationCache(),
  defaultOptions: {
    queries: {
      retry: (failureCount: number, error: Error) => {
        const appError = error as AppError;
        if (appError.code === "UNAUTHORIZED") return false;
        if (appError.isServerError) return false;
        // Gone (404/410): the entity no longer exists, a second request can't
        // change that. Throttled (429): an immediate retry only adds to the
        // burst that tripped the limit — on 18.12.2026 it kept a user's quota
        // exhausted for 10 minutes (docs/API_REQUEST_STORM_PLAN.md).
        if (appError.status === 404 || appError.status === 410) return false;
        if (appError.status === 429) return false;
        return failureCount < 1;
      },
      staleTime: 10_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
    },
    mutations: {},
  },
});

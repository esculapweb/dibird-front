import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { useLanguage } from "../store/language-context";
import { useProfile } from "../store/profile-context";
import { StaleTime } from "../constants/staleTime";
import { useMutationWithTranslation } from "./useMutationWithTranslation";
import {
  fetchAchievements,
  markAchievementsSeen,
  setMainGoal,
} from "../util/fetches";
import { track } from "../services/analytics";
import { logError } from "../services/errors";
import { Achievement, AchievementsResponse } from "../types";

interface Options {
  subscribed?: boolean;
  gcTime?: number;
  refetchOnMount?: "always";
}

// The language is in the key: titles and hints are written by the server.
export const useAchievements = (options: Options = {}) => {
  const { language } = useLanguage();

  return useQuery({
    queryKey: ["Achievements", language],
    queryFn: fetchAchievements,
    staleTime: StaleTime.ONE_HOUR,
    ...options,
  });
};

/**
 * Saves the user's choice of the goal for the main screen. Shown at once and
 * taken back if the server has not got it, offline included: the choice lives in
 * the profile, there is no queue for it.
 */
export const useSetMainGoal = () => {
  const queryClient = useQueryClient();
  const queryKey = ["Achievements"];

  return useMutationWithTranslation({
    mutationFn: setMainGoal,
    onMutate: async (mainGoal: string) => {
      // An answer already on its way would bring the old choice back.
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueriesData<AchievementsResponse>({
        queryKey,
      });
      queryClient.setQueriesData<AchievementsResponse>({ queryKey }, (data) =>
        data ? { ...data, main_goal: mainGoal } : data,
      );
      return { previous };
    },
    onSuccess: (_data, mainGoal) => track("main_goal_chosen", { goal: mainGoal }),
    onError: (_error, _mainGoal, context) => {
      context?.previous.forEach(([key, data]) =>
        queryClient.setQueryData(key, data),
      );
    },
    // Refetched rather than left patched: the offline copy in SQLite needs it.
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });
};

// What was announced in this session, `<profile>:<code>`. `is_new` alone is not
// enough: it stays true in the cache until the server has been told and asked
// again, and offline neither happens. With the profile, because two accounts on
// one phone earn the same codes.
const announced = new Set<string>();

/** Tests only: module state outlives a single test. */
export const resetAnnouncedAchievements = (): void => announced.clear();

/**
 * Takes the levels the user has not been told about yet and marks them as told,
 * here and on the server. Returns them, so that the caller can show them; each
 * is returned once.
 */
export const useTakeNewAchievements = () => {
  const queryClient = useQueryClient();
  const { profile } = useProfile();
  const userId = profile?.user;

  return useCallback(
    (achieved: Achievement[] | undefined): Achievement[] => {
      if (userId == null) return [];

      const fresh = (achieved ?? []).filter(
        (item) => item.is_new && !announced.has(`${userId}:${item.code}`),
      );
      if (fresh.length === 0) return [];

      for (const { code, chain, level } of fresh) {
        announced.add(`${userId}:${code}`);
        track("achievement_earned", { chain, level });
      }

      markAchievementsSeen(fresh.map((item) => item.code))
        // Refetched rather than patched: the offline copy in SQLite has to lose
        // the `is_new` marks too, or the next start would announce them again.
        .then(() =>
          queryClient.invalidateQueries({ queryKey: ["Achievements"] }),
        )
        // Nothing to tell the user: the marks stay, and the next session tries
        // again.
        .catch((e) => logError(e, "markAchievementsSeen"));

      return fresh;
    },
    [queryClient, userId],
  );
};

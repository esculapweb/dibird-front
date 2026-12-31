import { AchievementGoal, AchievementsResponse, DateFilter } from "../types";
import { filterYear } from "./filterYear";

/** How much of the goal is done, 0 to 1. */
export const goalShare = ({ value, level }: AchievementGoal): number =>
  Math.min(Math.max(value / level, 0), 1);

export const isCountryGoal = (goal: AchievementGoal): boolean =>
  goal.chain === "country_year_species";

// The values of `main_goal` that are not a chain, same as on the server.
export const MAIN_GOAL_AUTO = "auto";
export const MAIN_GOAL_NONE = "none";

/**
 * What the user has chosen for the main screen, as far as it can be followed:
 * a chain with no goal left (every level is earned) counts as "auto" until it
 * has one again — the chain of the year does on January 1.
 */
export const mainGoalChoice = (
  data: AchievementsResponse | undefined,
): string => {
  const choice = data?.main_goal ?? MAIN_GOAL_AUTO;
  if (choice === MAIN_GOAL_NONE) return choice;
  return data?.goals?.some((goal) => goal.chain === choice)
    ? choice
    : MAIN_GOAL_AUTO;
};

/**
 * The goal of the card on the main screen, and the first one on the
 * achievements screen (docs/ACHIEVEMENTS_PLAN.md).
 *
 * The chain chosen by the user comes first, whatever the filters are. The rest
 * is about "auto".
 *
 * With the period filter on the current year it is the goal of that year, in the
 * country of the filter if there is one: the numbers around the card are of the
 * same year and country. Otherwise, and when every level of the year is earned,
 * the one the server picked, the least left to do, over all countries. A past
 * year has no goal in the answer, so it takes the second way by itself.
 *
 * Decided here and not by the server: the answer holds every goal anyway, and
 * switching the filter needs no request and works offline.
 */
export const mainGoal = (
  data: AchievementsResponse | undefined,
  date: DateFilter | undefined,
  territory: number | null | undefined,
): AchievementGoal | undefined => {
  const choice = mainGoalChoice(data);
  if (choice === MAIN_GOAL_NONE) return undefined;
  if (choice !== MAIN_GOAL_AUTO)
    return data?.goals.find((goal) => goal.chain === choice);

  // Null means no observations yet, and then the year is not offered either.
  if (!data?.nearest) return undefined;

  const goals = data.goals ?? [];
  const nearest = goals.find((goal) => goal.code === data.nearest);
  const year = filterYear(date);
  if (year == null) return nearest;

  if (territory != null) {
    // Null, unlike a missing one, is a country with every level behind.
    const inCountry = data.country_goals?.[territory];
    const goal = inCountry === undefined ? data.country_goals?.any : inCountry;
    if (goal?.code.startsWith(`country_year_species:${year}:`)) return goal;
  }
  return (
    goals.find((goal) => goal.code.startsWith(`year_species:${year}:`)) ??
    nearest
  );
};

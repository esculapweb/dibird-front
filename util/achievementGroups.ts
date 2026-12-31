import { Achievement } from "../types";

export interface AchievementGroup {
  // The chain; for a yearly one with its year, "year_species:2026".
  key: string;
  // Every earned level of it, the highest first.
  levels: [Achievement, ...Achievement[]];
}

/**
 * Earned levels, one group per chain: "50 families" says "10 families" too, and
 * a row for each buried the other chains (docs/ACHIEVEMENTS_PLAN.md).
 *
 * The key is the code without its level, so each year is on its own, and a chain
 * this build does not know is grouped as well.
 */
export const groupAchievements = (
  achieved: Achievement[],
): AchievementGroup[] => {
  const groups = new Map<string, AchievementGroup>();
  // In the server's order, latest first: a group stands where its latest level
  // does.
  for (const item of achieved) {
    const key = item.code.slice(0, item.code.lastIndexOf(":"));
    const group = groups.get(key);
    if (group) group.levels.push(item);
    else groups.set(key, { key, levels: [item] });
  }
  for (const { levels } of groups.values()) {
    levels.sort((a, b) => b.level - a.level);
  }
  return [...groups.values()];
};

import { DateFilter } from "../types";

/** The calendar year the period filter stands for: this one or a picked one.
 * Null for every other period. */
export const filterYear = (date: DateFilter | undefined): number | null => {
  if (date?.type === "this_year") return new Date().getFullYear();
  if (date?.type === "year") return date.year ?? null;
  return null;
};

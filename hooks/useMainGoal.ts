import { useDropdownQuery } from "./useDropdownQuery";
import { useFilters } from "../store/filters-context";
import { useLanguage } from "../store/language-context";
import { fetchMyCountries } from "../util/fetches";
import { isCountryGoal, mainGoal } from "../util/mainGoal";
import { AchievementsResponse } from "../types";

/** The main goal under the filters shared by all screens, and the name of the
 * country it is about; no name for a goal over all countries. */
export const useMainGoal = (data: AchievementsResponse | undefined) => {
  const { date, territory } = useFilters();
  const { language } = useLanguage();

  const goal = mainGoal(data, date, territory);
  const inCountry = !!goal && isCountryGoal(goal);

  // The list the filter sheet picks from, so normally already in the cache.
  const { query } = useDropdownQuery({
    type: "CountriesDropdown",
    queryFn: (sort) => fetchMyCountries(false, sort),
    params: [language],
    mapResult: true,
    enabled: inCountry,
  });

  return {
    goal,
    country:
      inCountry && territory != null ? query.data?.get(territory) : undefined,
  };
};

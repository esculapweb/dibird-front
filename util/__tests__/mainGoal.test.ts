import { AchievementsResponse, DateFilter } from "../../types";
import { mainGoal, mainGoalChoice } from "../mainGoal";

const goal = (code: string) => ({
  code,
  chain: code.split(":")[0],
  level: 10,
  value: 5,
  title: code,
  hint: "",
});
const data: AchievementsResponse = {
  goals: [goal("species:50"), goal("year_species:2026:25")],
  country_goals: {
    any: goal("country_year_species:2026:any:10"),
    7: goal("country_year_species:2026:7:25"),
    8: null,
  },
  nearest: "species:50",
  achieved: [],
};

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date(2026, 5, 10));
});
afterEach(() => {
  jest.useRealTimers();
});

it.each<[string, DateFilter | undefined, string]>([
  ["this year", { type: "this_year" }, "year_species:2026:25"],
  ["the same year picked by hand", { type: "year", year: 2026 }, "year_species:2026:25"],
  ["a past year", { type: "year", year: 2024 }, "species:50"],
  ["all time", { type: "all" }, "species:50"],
  ["no period", null, "species:50"],
  ["today", { type: "today" }, "species:50"],
  ["a range", { type: "range", from: "2026-01-01", to: "2026-05-01" }, "species:50"],
])("%s", (_name, date, code) => {
  expect(mainGoal(data, date, null)?.code).toBe(code);
});

it("falls back when every level of the year is earned", () => {
  expect(
    mainGoal({ ...data, goals: [goal("species:50")] }, { type: "this_year" }, null)?.code,
  ).toBe("species:50");
});

it("offers nothing without observations, the year included", () => {
  expect(mainGoal({ ...data, nearest: null }, { type: "this_year" }, null)).toBeUndefined();
  expect(mainGoal(undefined, { type: "this_year" }, null)).toBeUndefined();
});

it.each<[string, number, string]>([
  ["a country with records", 7, "country_year_species:2026:7:25"],
  ["a country with nothing this year", 9, "country_year_species:2026:any:10"],
  ["a country with every level behind", 8, "year_species:2026:25"],
])("this year in %s", (_name, territory, code) => {
  expect(mainGoal(data, { type: "this_year" }, territory)?.code).toBe(code);
});

it("a country without the current year does not change the goal", () => {
  expect(mainGoal(data, null, 7)?.code).toBe("species:50");
  expect(mainGoal(data, { type: "year", year: 2024 }, 7)?.code).toBe("species:50");
});

it("an answer cached last year has no goal for this one", () => {
  jest.setSystemTime(new Date(2027, 0, 1));
  expect(mainGoal(data, { type: "this_year" }, 7)?.code).toBe("species:50");
});

describe("chosen by the user", () => {
  const chosen = (main_goal: string): AchievementsResponse => ({
    ...data,
    goals: [...data.goals, goal("families:25")],
    main_goal,
  });

  it.each<[string, DateFilter | undefined, number | null]>([
    ["all time", null, null],
    ["this year", { type: "this_year" }, null],
    ["this year in a country", { type: "this_year" }, 7],
  ])("wins over the filters: %s", (_name, date, territory) => {
    expect(mainGoal(chosen("families"), date, territory)?.code).toBe("families:25");
  });

  it("none", () => {
    expect(mainGoal(chosen("none"), { type: "this_year" }, 7)).toBeUndefined();
    expect(mainGoalChoice(chosen("none"))).toBe("none");
  });

  it("a chain with every level earned gives way to the common rule", () => {
    expect(mainGoalChoice(chosen("weeks"))).toBe("auto");
    expect(mainGoal(chosen("weeks"), null, null)?.code).toBe("species:50");
  });

  it("is automatic in an answer cached before there was a choice", () => {
    expect(mainGoalChoice(data)).toBe("auto");
    expect(mainGoalChoice(undefined)).toBe("auto");
  });
});

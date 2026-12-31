import { groupAchievements } from "../achievementGroups";

const earned = (code: string) => ({
  code,
  chain: code.split(":")[0],
  level: Number(code.split(":").at(-1)),
  title: code,
  achieved_at: "2026-05-10T00:00:00Z",
  is_new: false,
});
const grouped = (...codes: string[]) =>
  groupAchievements(codes.map(earned)).map(({ key, levels }) => [
    key,
    levels.map((item) => item.level),
  ]);

it("one group per chain, where its latest level was", () => {
  expect(
    grouped("families:50", "species:25", "families:25", "species:10", "families:10"),
  ).toEqual([
    ["families", [50, 25, 10]],
    ["species", [25, 10]],
  ]);
});

it("each year is on its own", () => {
  expect(
    grouped("year_species:2026:25", "year_species:2025:50", "year_species:2026:10"),
  ).toEqual([
    ["year_species:2026", [25, 10]],
    ["year_species:2025", [50]],
  ]);
});

it("the highest level is on top whatever the dates are", () => {
  expect(grouped("species:10", "species:25")).toEqual([["species", [25, 10]]]);
});

it("a chain this build does not know, and nothing at all", () => {
  expect(grouped("owls:5", "owls:1")).toEqual([["owls", [5, 1]]]);
  expect(grouped()).toEqual([]);
});

import { photoRatingTitle } from "../photoRatingTitle";

// The photo rating is a "photo year" only when it counts one calendar year;
// the period filter is shared, so any other period gets the neutral name
// (decision 2026-12-18, PHOTO_YEAR_PLAN.md).
const t = (key: string, options?: Record<string, unknown>) =>
  options?.year != null ? `${key}:${options.year}` : key;

describe("photoRatingTitle", () => {
  it("names this year's rating after the current year", () => {
    expect(photoRatingTitle({ type: "this_year" }, t)).toBe(
      `photo_year_title:${new Date().getFullYear()}`,
    );
  });

  it("names a picked year after that year", () => {
    expect(photoRatingTitle({ type: "year", year: 2025 }, t)).toBe(
      "photo_year_title:2025",
    );
  });

  it.each([
    ["no period", null],
    ["all time", { type: "all" as const }],
    ["today", { type: "today" as const }],
    ["a range", { type: "range" as const, from: "2026-01-01", to: "2026-06-30" }],
    ["a year type without a year", { type: "year" as const, year: null }],
  ])("is the neutral rating for %s", (_label, date) => {
    expect(photoRatingTitle(date, t)).toBe("photo_rating");
  });
});

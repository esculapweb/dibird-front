import { ObservationPhoto } from "../../types";
import { suggestDateFromPhotos } from "../photoDateSuggestion";

const photo = (over: Partial<ObservationPhoto>): ObservationPhoto => ({
  id: 1,
  image: "",
  thumbnail: null,
  sort_order: 0,
  created_at: "",
  ...over,
});
const picked = (taken_day: string | null) => photo({ taken_day });

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date(2026, 11, 30, 12));
});
afterEach(() => {
  jest.useRealTimers();
});

it("offers the day a new photo was taken on", () => {
  expect(suggestDateFromPhotos([picked("2026-05-10")], "2026-12-30")).toBe("2026-05-10");
  expect(suggestDateFromPhotos([picked("2026-05-10")], null)).toBe("2026-05-10");
});

it("has nothing to offer without a shooting date", () => {
  expect(suggestDateFromPhotos([], "2026-12-30")).toBeNull();
  expect(suggestDateFromPhotos([picked(null)], "2026-12-30")).toBeNull();
});

it("stays quiet when one of the photos already agrees with the date", () => {
  const photos = [picked("2026-05-10"), picked("2026-05-12"), picked("2026-05-12")];
  expect(suggestDateFromPhotos(photos, "2026-05-10")).toBeNull();
  // An edited observation holds a full timestamp.
  expect(suggestDateFromPhotos(photos, "2026-05-10T00:00:00Z")).toBeNull();
});

it("takes the most frequent day, the first one on a tie", () => {
  expect(
    suggestDateFromPhotos(
      [picked("2024-01-01"), picked("2026-05-10"), picked("2026-05-10")],
      "2026-12-30",
    ),
  ).toBe("2026-05-10");
  expect(
    suggestDateFromPhotos([picked("2026-05-12"), picked("2026-05-10")], "2026-12-30"),
  ).toBe("2026-05-12");
});

it("ignores a camera whose clock is ahead", () => {
  expect(suggestDateFromPhotos([picked("2027-01-05")], "2026-12-30")).toBeNull();
  expect(suggestDateFromPhotos([picked("2026-12-30")], "2026-12-29")).toBe("2026-12-30");
});

// A difference the author has already saved is their decision — unless it costs
// them the point.
it("speaks of a saved photo only when the server refused it for its date", () => {
  const taken_at = new Date(2026, 4, 10, 8).toISOString();
  expect(
    suggestDateFromPhotos([photo({ taken_at, rating_status: "date_mismatch" })], "2026-06-01"),
  ).toBe("2026-05-10");
  expect(
    suggestDateFromPhotos([photo({ taken_at, rating_status: "counted" })], "2026-05-11"),
  ).toBeNull();
});

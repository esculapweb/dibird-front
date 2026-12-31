import { ObservationPhoto } from "../types";
import { toDateOnly } from "./helpers";

// The day a photo has to say about the observation's date, or null.
//
// A photo just picked always counts: the date field holds today or the last
// date entered, not a choice made with this photo in mind. One already saved
// counts only when the server refused it for its date — a day's difference the
// user has already saved is their decision, and must not nag on every edit.
const suggestedDay = (photo: ObservationPhoto): string | null => {
  if (photo.taken_day) return photo.taken_day;
  if (photo.rating_status !== "date_mismatch" || !photo.taken_at) return null;
  return toDateOnly(new Date(photo.taken_at));
};

// The observation date to offer for these photos ("YYYY-MM-DD"), or null when
// there is nothing to offer: no shooting dates, or one of them already is the
// date in the form. With several days the most frequent wins, the first one on
// a tie — a stray old shot must not outvote the outing.
export const suggestDateFromPhotos = (
  photos: ObservationPhoto[],
  currentDate: string | null | undefined,
): string | null => {
  const today = toDateOnly(new Date()) ?? "";
  const days = photos
    .map(suggestedDay)
    // A camera with its clock ahead: an observation cannot be in the future.
    .filter((day): day is string => !!day && day <= today);

  if (days.length === 0) return null;
  if (currentDate && days.includes(currentDate.slice(0, 10))) return null;

  const count = (day: string) => days.filter((d) => d === day).length;
  return days.reduce((best, day) => (count(day) > count(best) ? day : best));
};

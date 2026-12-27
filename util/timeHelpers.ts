export const formatTimeString = (value: string | undefined): string => {
  if (!value) return "";
  const parts = value.split(":");
  if (parts.length < 2) return value;
  return `${parts[0].padStart(2, "0")}:${parts[1].padStart(2, "0")}`;
};

export const dateToTimeString = (date: Date | undefined): string | null => {
  if (!date) return null;
  const h = String(date.getHours()).padStart(2, "0");
  const m = String(date.getMinutes()).padStart(2, "0");
  return `${h}:${m}:00`;
};

/**
 * `client_time` for a create request: the device's wall-clock time at the
 * moment the record was saved (`at`, ms since epoch; defaults to now).
 *
 * The editor sends a date-only `date_time`, and when the user gave no time the
 * backend picks the time of day itself. It used to take "now" in the profile
 * timezone, which is a different calendar day whenever the device is ahead of
 * it — 01:30 on 17 Dec in UTC+3 with a Europe/Paris profile became 17 Dec
 * 23:30 Paris, a day in the future, shown as 18 Dec. With `client_time` it
 * uses the device's own clock instead (myapi WithLocationBaseSerializer).
 * Queued creates pass the mutation's `createdAt`: a record synced hours later
 * keeps the time it was saved at, not the time it reached the server.
 */
export const clientTime = (at: number = Date.now()): string | null =>
  dateToTimeString(new Date(at));

export const timeStringToDate = (value: string | undefined): Date => {
  const base = new Date(); 
  if (!value) return base;
  const parts = value.split(":");
  base.setHours(parseInt(parts[0], 10) || 0);
  base.setMinutes(parseInt(parts[1], 10) || 0);
  base.setSeconds(0);
  base.setMilliseconds(0);
  return base;
};
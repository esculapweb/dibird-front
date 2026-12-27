import {
  formatTimeString,
  dateToTimeString,
  timeStringToDate,
  clientTime,
} from "../timeHelpers";

describe("formatTimeString", () => {
  it("returns an empty string for undefined input", () => {
    expect(formatTimeString(undefined)).toBe("");
  });

  it("pads single-digit hours and minutes", () => {
    expect(formatTimeString("9:5")).toBe("09:05");
  });

  it("returns the value unchanged if it has no separator", () => {
    expect(formatTimeString("930")).toBe("930");
  });
});

describe("dateToTimeString", () => {
  it("returns null for undefined input", () => {
    expect(dateToTimeString(undefined)).toBeNull();
  });

  it("formats a date as zero-padded HH:MM:00", () => {
    const date = new Date(2026, 0, 1, 9, 5);
    expect(dateToTimeString(date)).toBe("09:05:00");
  });
});

describe("clientTime", () => {
  // Device-local wall clock, which is the point: 01:30 on the device must not
  // turn into the server's or the profile's "now" (myapi
  // WithLocationBaseSerializer). jest runs in UTC, so local == UTC here.
  it("formats the given moment as the device's local HH:MM:00", () => {
    expect(clientTime(Date.UTC(2026, 11, 16, 22, 30, 41))).toBe("22:30:00");
  });

  it("defaults to now", () => {
    const now = jest.spyOn(Date, "now").mockReturnValue(Date.UTC(2026, 11, 17, 1, 5));
    try {
      expect(clientTime()).toBe("01:05:00");
    } finally {
      now.mockRestore();
    }
  });
});

describe("timeStringToDate", () => {
  it("returns a Date instance for undefined input", () => {
    expect(timeStringToDate(undefined)).toBeInstanceOf(Date);
  });

  it("parses a valid time string into hours/minutes/seconds", () => {
    const date = timeStringToDate("14:30");
    expect(date.getHours()).toBe(14);
    expect(date.getMinutes()).toBe(30);
    expect(date.getSeconds()).toBe(0);
    expect(date.getMilliseconds()).toBe(0);
  });
});

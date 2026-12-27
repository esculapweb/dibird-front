import { exifTakenAt } from "../exifDate";

// Shooting date for the photo year (PHOTO_YEAR_PLAN.md). The two platforms
// shape the picker's EXIF differently, and an unusable date must come back as
// null — the server counts such a photo instead of rejecting it.
describe("exifTakenAt", () => {
  it("reads DateTimeOriginal with its offset (Android, flat tags)", () => {
    expect(
      exifTakenAt({
        DateTimeOriginal: "2026:05:10 08:30:00",
        OffsetTimeOriginal: "+03:00",
      }),
    ).toBe("2026-05-10T05:30:00.000Z");
  });

  it("reads the nested {Exif} dictionary (iOS)", () => {
    expect(
      exifTakenAt({
        "{Exif}": {
          DateTimeOriginal: "2026:05:10 08:30:00",
          OffsetTimeOriginal: "-02:00",
        },
      }),
    ).toBe("2026-05-10T10:30:00.000Z");
  });

  it("takes a date without an offset as device-local time", () => {
    expect(exifTakenAt({ DateTimeOriginal: "2026:05:10 08:30:00" })).toBe(
      new Date(2026, 4, 10, 8, 30, 0).toISOString(),
    );
  });

  it("falls back to DateTimeDigitized", () => {
    expect(
      exifTakenAt({
        DateTimeDigitized: "2026:05:10 08:30:00",
        OffsetTimeOriginal: "+00:00",
      }),
    ).toBe("2026-05-10T08:30:00.000Z");
  });

  it("ignores plain DateTime — that is the last edit, not the shot", () => {
    expect(exifTakenAt({ DateTime: "2026:05:10 08:30:00" })).toBeNull();
  });

  it.each([
    ["no EXIF at all", undefined],
    ["an empty record", {}],
    ["an unset camera clock", { DateTimeOriginal: "0000:00:00 00:00:00" }],
    ["garbage", { DateTimeOriginal: "yesterday" }],
    ["a non-string value", { DateTimeOriginal: 20260510 }],
  ])("returns null for %s", (_label, exif) => {
    expect(exifTakenAt(exif as Record<string, unknown> | undefined)).toBeNull();
  });
});

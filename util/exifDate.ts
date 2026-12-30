// Shooting date of a picked photo, for the photo-year rating (see
// PHOTO_YEAR_PLAN.md): the server compares it with the observation's date.
//
// Read from the picker's EXIF before ImageManipulator re-encodes the file —
// the re-encode strips EXIF (and GPS with it, which is the point, see
// STORE_RELEASE_STEPS.md), so this is the only moment the date is available.

type ExifRecord = Record<string, unknown>;

// The two platforms shape `asset.exif` differently: Android gives flat EXIF
// tags, iOS nests them by dictionary ("{Exif}", "{TIFF}"). Look in both.
const readTag = (exif: ExifRecord, tag: string): string | null => {
  const flat = exif[tag];
  if (typeof flat === "string") return flat;
  const nested = exif["{Exif}"];
  if (nested && typeof nested === "object") {
    const value = (nested as ExifRecord)[tag];
    if (typeof value === "string") return value;
  }
  return null;
};

// "YYYY:MM:DD HH:MM:SS" — the EXIF date format, colons in the date part too.
const EXIF_DATE = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/;
const OFFSET = /^[+-]\d{2}:\d{2}$/;

// DateTimeDigitized is the fallback for scanners and some editors that drop
// DateTimeOriginal; plain DateTime is the last *modification* and is not
// read on purpose — an edited old photo would pass as new.
const readDateParts = (
  exif: ExifRecord | null | undefined,
): RegExpExecArray | null => {
  if (!exif) return null;
  const raw =
    readTag(exif, "DateTimeOriginal") ?? readTag(exif, "DateTimeDigitized");
  const match = raw ? EXIF_DATE.exec(raw.trim()) : null;
  // Cameras with an unset clock write "0000:00:00 00:00:00".
  return match && Number(match[1]) && Number(match[2]) && Number(match[3])
    ? match
    : null;
};

// The calendar day as the camera wrote it, "YYYY-MM-DD" — what the date field
// of an observation holds (see PickedPhoto.takenDay).
export const exifTakenDay = (
  exif: ExifRecord | null | undefined,
): string | null => {
  const match = readDateParts(exif);
  return match ? `${match[1]}-${match[2]}-${match[3]}` : null;
};

// ISO 8601 instant, or null when the photo carries no usable shooting date.
// The time is taken as the device's local time unless EXIF has an
// OffsetTimeOriginal — older cameras do not write one, and a phone shot that
// is being sorted out is usually still in the time zone it was taken in. The
// server allows three days either way, so an hour or two off does not matter.
export const exifTakenAt = (
  exif: ExifRecord | null | undefined,
): string | null => {
  const match = readDateParts(exif);
  if (!exif || !match) return null;

  const [, y, mo, d, h, mi, s] = match.map(Number);

  const offset = readTag(exif, "OffsetTimeOriginal");
  const date =
    offset && OFFSET.test(offset.trim())
      ? new Date(
          `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6]}${offset.trim()}`,
        )
      : new Date(y, mo - 1, d, h, mi, s);

  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

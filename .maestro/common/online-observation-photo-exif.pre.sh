#!/bin/bash
# Pre-flow setup for online-observation-photo-exif.yaml (see run_maestro in
# run.sh): puts two JPEGs with EXIF shooting dates into the emulator's
# gallery — one "from 2019" and one "from yesterday".
#
# .maestro/fixtures/exif-2019.jpg is a 256×256 gradient with EXIF DateTime,
# DateTimeOriginal and DateTimeDigitized all "2019:06:15 10:00:00". Generated
# once with Pillow in the backend container:
#
#   exif = Image.Exif(); exif[0x0132] = "2019:06:15 10:00:00"
#   ifd = exif.get_ifd(0x8769); ifd[0x9003] = ifd[0x9004] = "2019:06:15 10:00:00"
#   img.save(buf, format="JPEG", exif=exif.tobytes())
#
# The recent one is the same file with those strings swapped for yesterday
# noon, byte for byte (an EXIF date is fixed-width ASCII), so no image tool is
# needed on the host. Yesterday rather than today: the picker labels tiles by
# date, and today's label would be shared with offline-observation-photo's PNG,
# which its own hook touches to "now"; within the server's ±3 days it still
# counts. Noon keeps the date the same whatever the time zone does to it.
#
# The media scanner takes DATE_TAKEN from the EXIF, but only when it trusts it:
# the fixture has no OffsetTimeOriginal, and without a time zone the scanner
# (API 29+) accepts the EXIF date only if the file's mtime is close to it.
# `adb push` stamps mtime "now", which left DATE_TAKEN NULL for both files
# (first run, 2026-12-22, API 36) and the picker labelled them with today's
# date. So mtime is set to the EXIF date before the scan. With that the picker
# labels the tiles "Photo taken on … 2019" / "… <yesterday>" and sorts both below the
# PNG — offline-observation-photo.yaml keeps getting its own picture at
# index 0.
#
# Idempotent: the same files are pushed to the same paths every time.
set -e
cd "$(dirname "$0")/../.."

if [ -z "$TARGET" ]; then
  echo "TARGET is not set — this hook is meant to be called from run.sh." >&2
  exit 1
fi

DIR=/sdcard/Pictures/e2e
OLD="$DIR/e2e-exif-2019.jpg"
RECENT="$DIR/e2e-exif-recent.jpg"

YESTERDAY="$(date -v-1d +%Y:%m:%d) 12:00:00"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
perl -pe "s/2019:06:15 10:00:00/$YESTERDAY/g" \
  .maestro/fixtures/exif-2019.jpg > "$TMP/e2e-exif-recent.jpg"

adb -s "$TARGET" shell mkdir -p "$DIR"
adb -s "$TARGET" push .maestro/fixtures/exif-2019.jpg "$OLD" >/dev/null
adb -s "$TARGET" push "$TMP/e2e-exif-recent.jpg" "$RECENT" >/dev/null
adb -s "$TARGET" shell touch -m -t 201906151000 "$OLD"
adb -s "$TARGET" shell touch -m -t "$(date -v-1d +%Y%m%d)1200" "$RECENT"
for f in "$OLD" "$RECENT"; do
  adb -s "$TARGET" shell am broadcast \
    -a android.intent.action.MEDIA_SCANNER_SCAN_FILE \
    -d "file://$f" >/dev/null
done

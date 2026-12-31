#!/bin/bash
# Pre-flow setup for online-observation-photo-limit.yaml: the emulator's gallery
# with the 2019 photo of online-observation-photo-exif.pre.sh and four pictures
# without EXIF. Those are touched to "now", so they are the newest tiles in the
# picker; offline-observation-photo.pre.sh touches its own later still.
#
# Idempotent: the same files are pushed to the same paths every time.
set -e
cd "$(dirname "$0")/../.."

bash .maestro/common/online-observation-photo-exif.pre.sh

for n in 1 2 3 4; do
  remote="/sdcard/Pictures/e2e/e2e-limit-$n.png"
  adb -s "$TARGET" push assets/icon.png "$remote" >/dev/null
  adb -s "$TARGET" shell touch "$remote"
  adb -s "$TARGET" shell am broadcast \
    -a android.intent.action.MEDIA_SCANNER_SCAN_FILE \
    -d "file://$remote" >/dev/null
done

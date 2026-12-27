#!/bin/bash
# Runs recordings through Apple's on-device recognizer with the app's custom
# language model — see README.md and SpeechLab.swift next to this file.
#
#   npm run speech-lab -- --names names.txt [options] recording.m4a...
#
# Why an .app and `open` instead of a plain binary: macOS grants speech
# recognition only to an app bundle whose Info.plist explains the use; a bare
# command-line tool hangs on the authorization request forever. The first run
# shows the system prompt "SpeechLab would like to access Speech Recognition".
#
# Recordings in any format afconvert reads (Voice Memos .m4a included) are
# converted to 16-bit AIFF first. Paths may be relative: `open` starts the app
# elsewhere, so every file argument is made absolute here.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
BUILD="$HERE/.build"
APP="$BUILD/SpeechLab.app"
BIN="$APP/Contents/MacOS/SpeechLab"

if [ "$(uname)" != "Darwin" ]; then
  echo "speech-lab needs macOS (Apple's Speech framework)" >&2
  exit 1
fi

# Rebuild only when the source changed: every ad-hoc signature is a new app
# to macOS privacy settings, which may ask for the permission again.
if [ ! -x "$BIN" ] || [ "$HERE/SpeechLab.swift" -nt "$BIN" ]; then
  echo "building SpeechLab…"
  mkdir -p "$APP/Contents/MacOS"
  xcrun --sdk macosx swiftc -O "$HERE/SpeechLab.swift" -o "$BIN"
  cat > "$APP/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>com.dibird.speechlab</string>
<key>CFBundleName</key><string>SpeechLab</string>
<key>CFBundleExecutable</key><string>SpeechLab</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>NSSpeechRecognitionUsageDescription</key><string>Runs recordings of species names through on-device speech recognition.</string>
</dict></plist>
PLIST
  codesign -s - --force "$APP" >/dev/null 2>&1
fi

WORK="$(mktemp -d -t speech-lab)"
trap 'rm -rf "$WORK"' EXIT

ARGS=()
for arg in "$@"; do
  if [ -f "$arg" ]; then
    abs="$(cd "$(dirname "$arg")" && pwd)/$(basename "$arg")"
    case "$(echo "${arg##*.}" | tr '[:upper:]' '[:lower:]')" in
      m4a|mp3|wav|aif|aiff|caf|aac|mp4)
        out="$WORK/$(basename "${arg%.*}").aiff"
        afconvert -f AIFF -d BEI16 "$abs" "$out"
        ARGS+=("$out")
        ;;
      *) ARGS+=("$abs") ;;
    esac
  else
    ARGS+=("$arg")
  fi
done

open -W -n --stdout "$WORK/out.log" --stderr "$WORK/err.log" "$APP" --args "${ARGS[@]}"
cat "$WORK/out.log"

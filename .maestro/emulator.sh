# Sourced by run.sh (Android only): getting the device ready for the flows, and
# restarting the emulator in the middle of a batch. All of it works on $TARGET,
# the adb serial run.sh has picked.
#
# Why restart at all: in a long run the emulator degrades. On 2026-12-30, cold
# booted at 17:00, it was up to twice as slow by 17:30, and from 17:35 on
# Maestro's driver kept missing its 120 s deadline: 9 of 46 flows red in two
# hours, with nothing wrong in the app. The cause is unknown; a cold boot cures
# it (docs/RELEASE_CHECKLIST.md §1).

prepare_device() {
  # A prior run that crashed mid-offline-cycle (toggleAirplaneMode flips it
  # on, then a failed assertion aborts the flow before the matching
  # reconnect toggle) leaves the device stuck in airplane mode — every
  # offline-*.yaml flow assumes it starts OFF (toggleAirplaneMode only flips
  # whatever the current state is, it can't be set directly), so an
  # undetected leftover ON state doesn't just fail that one flow again, it
  # cascades into every *other* flow afterward too (login/Metro can't reach
  # the network either) — observed taking down 6/6 flows in one
  # `npm run e2e:android` batch. Force it off unconditionally before every
  # invocation: harmless if it's already off. Only guards the *start* of this
  # invocation — a crash mid-batch, between two flows in the same `maestro
  # test` process, still isn't covered by this alone.
  adb -s "$TARGET" shell cmd connectivity airplane-mode disable || return 1

  # Serve the JS bundle over the adb tunnel instead of the host's LAN IP.
  # In a dev-client build the bundle (and the Fast Refresh / HMR socket)
  # lives on Metro, so `toggleAirplaneMode` cuts the app off from its own
  # code, not just from the API: when the dropped HMR socket makes RN
  # re-fetch the bundle, the reload dies on ENETUNREACH and the dev-client
  # replaces the whole app with its "There was a problem loading the
  # project" screen mid-flow. The flows used to carry `when: visible:
  # "Reload"` guards to paper over that; with the tunnel they never once
  # fired and cost ~7s each, so they are gone — this line is what keeps that
  # screen away.
  # `adb reverse` makes the emulator's own loopback the Metro address, and
  # loopback (unlike wifi/cellular) stays up in airplane mode, so reloads
  # keep working while offline. Verified with `toybox nc` inside the
  # emulator with airplane mode ON: 127.0.0.1:8081 answers 200, while
  # 192.168.0.102:8081 and the API on :8000 both give "Network is
  # unreachable" — i.e. only Metro moves off the radio, the offline test
  # semantics (EXPO_PUBLIC_BASE_URL is a LAN address) are untouched.
  # Paired with the localhost URL in common/android-bootstrap.yaml.
  # Lost with every emulator restart, so it has to be set up again after one.
  adb -s "$TARGET" reverse tcp:8081 tcp:8081 >/dev/null || return 1

  # Disable animations: every screen transition, and the explicit
  # waitForAnimationToEnd waits gating them throughout the flows, otherwise
  # ride out the real (short but nonzero) transition time on every single
  # navigation. Pure test-speed win — nothing in these flows asserts on
  # animation timing itself.
  adb -s "$TARGET" shell settings put global window_animation_scale 0 || return 1
  adb -s "$TARGET" shell settings put global transition_animation_scale 0 || return 1
  adb -s "$TARGET" shell settings put global animator_duration_scale 0 || return 1
}

# Remembers what restart_emulator needs, while the emulator is still healthy: a
# hung one may not tell its AVD name any more. Fails when $TARGET can't be
# restarted from here (a real phone, no emulator binary).
detect_emulator() {
  EMULATOR_AVD=""
  EMULATOR_BIN=""
  case "$TARGET" in
    emulator-*) ;;
    *) return 1 ;;
  esac
  EMULATOR_AVD=$(adb -s "$TARGET" emu avd name 2>/dev/null | head -1 | tr -d '\r')
  local candidate
  for candidate in "$ANDROID_HOME" "$ANDROID_SDK_ROOT" "$HOME/Library/Android/sdk" "$HOME/Android/Sdk"; do
    if [ -n "$candidate" ] && [ -x "$candidate/emulator/emulator" ]; then
      EMULATOR_BIN="$candidate/emulator/emulator"
      break
    fi
  done
  if [ -z "$EMULATOR_AVD" ] || [ -z "$EMULATOR_BIN" ]; then
    EMULATOR_BIN=""
    return 1
  fi
}

# Cold-boots the same AVD on the same port, so $TARGET stays valid. The app, its
# session and its data survive this.
restart_emulator() {
  local port="${TARGET#emulator-}"
  local pid i
  echo "Restarting the emulator ($EMULATOR_AVD, $TARGET)…"

  # The process is found by the console port it listens on: that is this very
  # emulator, whatever else is running. `emu kill` goes to the background because
  # a hung emulator may never answer it.
  pid=$(lsof -nP -t -iTCP:"$port" -sTCP:LISTEN 2>/dev/null | head -1)
  adb -s "$TARGET" emu kill >/dev/null 2>&1 &
  if [ -n "$pid" ]; then
    i=0
    while kill -0 "$pid" 2>/dev/null && [ "$i" -lt 20 ]; do
      sleep 1
      i=$((i + 1))
    done
    kill -9 "$pid" 2>/dev/null || true
    sleep 2
  fi

  # -no-snapshot: a cold boot, and nothing saved on exit either, so the restart
  # does not replace the AVD's quick-boot snapshot. The emulator outlives this
  # script, like the one it replaces.
  mkdir -p .maestro/.logs
  nohup "$EMULATOR_BIN" -avd "$EMULATOR_AVD" -port "$port" -no-snapshot \
    >.maestro/.logs/emulator.log 2>&1 </dev/null &

  # The ping covers the emulator that boots without a network
  # (RELEASE_CHECKLIST.md §1): 10.0.2.2 is the host as the emulator sees it.
  i=0
  until [ "$(adb -s "$TARGET" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ] \
    && adb -s "$TARGET" shell ping -c1 -W2 10.0.2.2 >/dev/null 2>&1; do
    i=$((i + 1))
    if [ "$i" -ge 90 ]; then
      echo "The emulator did not come back with a working network, see .maestro/.logs/emulator.log" >&2
      return 1
    fi
    sleep 2
  done
  # Right after boot the system is still busy, and the app's first start would
  # not fit into the timeouts of common/bootstrap.yaml.
  sleep 25
  prepare_device
}

# Did the flow started after file $1 was touched die on Maestro's driver not
# answering? That is the emulator, not the app. A flow that failed an assertion
# has no such line in its log.
driver_timed_out() {
  find "$HOME/.maestro/tests" -name maestro.log -newer "$1" \
    -exec grep -l "DEADLINE_EXCEEDED" {} + 2>/dev/null | grep -q .
}

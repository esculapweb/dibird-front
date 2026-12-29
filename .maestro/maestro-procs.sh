# Shared by run.sh and run-parallel.sh (sourced, not executed): telling
# Maestro's own processes and debug logs apart by who owns them.

# PIDs of Maestro runs, without the MCP servers. `maestro mcp` is the same
# `maestro.cli.AppKt` main class, one per open Claude session (.mcp.json), and
# not a leftover of anything: killing it takes the Maestro tools away from that
# session.
maestro_run_pids() {
  local pid
  for pid in $(pgrep -f "maestro\.cli\.AppKt" 2>/dev/null); do
    case "$(ps -o command= -p "$pid" 2>/dev/null)" in
      "" | *"maestro.cli.AppKt mcp"*) ;;
      *) echo "$pid" ;;
    esac
  done
  return 0
}

# Reaps leftover runs; why they exist and what they break is described at the
# call in run.sh. MCP servers stay, but one that is used during a run takes the
# device's driver away from it, and every flow after that fails within seconds
# ("Failed to connect to /127.0.0.1:<port>", 2026-12-16) — hence the note.
reap_stale_maestro() {
  local stale
  stale=$(maestro_run_pids)
  if [ -n "$stale" ]; then
    echo "Killing leftover Maestro process(es) from an earlier run: $(echo "$stale" | tr '\n' ' ')" >&2
    # shellcheck disable=SC2086
    kill $stale 2>/dev/null || true
    sleep 2
    stale=$(maestro_run_pids)
    # shellcheck disable=SC2086
    [ -n "$stale" ] && kill -9 $stale 2>/dev/null || true
  fi
  if pgrep -f "maestro\.cli\.AppKt mcp" >/dev/null 2>&1; then
    echo "Note: a Maestro MCP server is running. Don't use its tools on this device until the run is over." >&2
  fi
  return 0
}

# Drops the entries of ~/Library/Logs/maestro whose process is gone. They are
# named <date>_<time>_<pid>: a directory while Maestro runs, a .zip once it has
# finished. Why this matters for a parallel run — in run-parallel.sh.
prune_maestro_logs() {
  local entry name pid
  for entry in "$HOME/Library/Logs/maestro"/*; do
    [ -e "$entry" ] || continue
    name=$(basename "$entry" .zip)
    pid="${name##*_}"
    case "$pid" in
      "" | *[!0-9]*) continue ;;
    esac
    kill -0 "$pid" 2>/dev/null || rm -rf "$entry"
  done
  return 0
}

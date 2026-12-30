#!/bin/bash
# Pre-flow seed for offline-session-revoked.yaml: the account whose session the
# server ends. Not the platform's own: its deletion is how the flow does that.
set -e
bash "$(dirname "$0")/seed-account.sh" second </dev/null

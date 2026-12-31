#!/bin/bash
# Pre-flow seed for account-reset-password.yaml: an account with a known
# password, whatever a previous run changed it to.
set -e
bash "$(dirname "$0")/seed-account.sh" "reset-$PLATFORM" </dev/null

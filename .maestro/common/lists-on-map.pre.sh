#!/bin/bash
# lists-on-map.yaml reads the same account as stats-activity.yaml and changes
# nothing in it.
set -e
bash "$(dirname "$0")/stats-activity.pre.sh"

#!/bin/bash
# Pre-flow cleanup for account-signup.yaml: removes the accounts earlier runs on
# this platform registered. Here and not at the end of the flow, because the API
# only schedules a deletion, and a run that died would leave its account anyway.
set -e
cd "$(dirname "$0")/../.."

BACKEND_DIR="${BACKEND_DIR:-/Users/esculapweb/Py/dibird/docker/dibird_local}"

(cd "$BACKEND_DIR" && docker compose exec -T \
  -e PREFIX="e2e-signup-$PLATFORM-" web python manage.py shell) <<'PY'
import os

from django.contrib.auth.models import User

old = User.objects.filter(
    email__startswith=os.environ["PREFIX"], email__endswith="@dibird.test"
)
print("Removed accounts of earlier runs:", old.count())
old.delete()
PY

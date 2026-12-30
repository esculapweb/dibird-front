#!/bin/bash
# Pre-flow cleanup for export-data.yaml: takes back the export requests of the
# test account and the notifications they left. A request that never finished
# (celery was down) answers the next one with 429 for an hour.
set -e
cd "$(dirname "$0")/../.."
BACKEND_DIR="${BACKEND_DIR:-/Users/esculapweb/Py/dibird/docker/dibird_local}"
if [ -z "$TEST_EMAIL" ]; then
  echo "TEST_EMAIL is not set — this script is meant to be called from run.sh." >&2
  exit 1
fi

(cd "$BACKEND_DIR" && docker compose exec -T \
  -e TEST_EMAIL="$TEST_EMAIL" web python manage.py shell) <<'PY'
import os

from myapi.models import GDPRExportRequest, Notification, Profile

me = Profile.objects.get(user__email__iexact=os.environ["TEST_EMAIL"])
for request in GDPRExportRequest.objects.filter(profile=me):
    if request.file_path and os.path.exists(request.file_path):
        os.remove(request.file_path)
    request.delete()
Notification.objects.filter(profile=me, data__kind="gdpr_export").delete()
print("Export requests:", GDPRExportRequest.objects.filter(profile=me).count())
PY

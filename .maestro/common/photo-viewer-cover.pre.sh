#!/bin/bash
# Pre-flow seed for photo-viewer-cover.yaml: two observations of one species with
# a photo each, so that its tile in the photo collection has a choice of cover.
# The species is one that no other flow photographs. Deleted by the flow; what a
# run that died before that has left goes first.
set -e
cd "$(dirname "$0")/../.."
BACKEND_DIR="${BACKEND_DIR:-/Users/esculapweb/Py/dibird/docker/dibird_local}"
if [ -z "$TEST_EMAIL" ]; then
  echo "TEST_EMAIL is not set — this script is meant to be called from run.sh." >&2
  exit 1
fi

(cd "$BACKEND_DIR" && docker compose exec -T \
  -e TEST_EMAIL="$TEST_EMAIL" web python manage.py shell) <<'PY'
import io
import os
from datetime import timedelta

from django.core.files.base import ContentFile
from django.utils import timezone
from PIL import Image

from myapi.models import Observation, ObservationPhoto, Profile

NOTES = "E2E photo cover"
me = Profile.objects.get(user__email__iexact=os.environ["TEST_EMAIL"])
Observation.objects.filter(profile=me, notes=NOTES).delete()

species = Taxon.objects.get(name="Strigops habroptilus")
now = timezone.now()
for minutes, color in ((10, (150, 40, 90)), (5, (40, 150, 90))):
    observation = Observation.objects.create(
        profile=me,
        territory=me.territory,
        species=species,
        date_time=now - timedelta(minutes=minutes),
        private=True,
        notes=NOTES,
    )
    buffer = io.BytesIO()
    Image.new("RGB", (64, 64), color).save(buffer, format="PNG")
    # phash stays empty, see photo-year.pre.sh.
    ObservationPhoto.objects.create(
        observation=observation,
        image=ContentFile(buffer.getvalue(), name="e2e-cover.png"),
    )
print("Seeded two photos of", species.name)
PY

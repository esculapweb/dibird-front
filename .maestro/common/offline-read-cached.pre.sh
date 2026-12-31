#!/bin/bash
# Pre-flow seed for offline-read-cached.yaml: a place, a diary and an observation
# of the test account's own, dated now, so that they are the first rows of their
# lists. Made on the server on purpose: the flow is about records this device
# has only downloaded. Leftovers of the previous run go first; nothing in the
# batch minds them being there until then.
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

from django.contrib.gis.geos import Point
from django.utils import timezone

from myapi.models import Diary, Observation, Place, Profile

NAME = "E2E Offline Read"
me = Profile.objects.get(user__email__iexact=os.environ["TEST_EMAIL"])
Observation.objects.filter(profile=me, notes=NAME).delete()
Diary.objects.filter(profile=me, name=NAME).delete()
Place.objects.filter(profile=me, name=NAME).delete()

common = dict(profile=me, territory=me.territory)
# Away from the points of the other flows: two places at one spot bring up the
# "same location" card, and it pushes the rest of the sheet off the screen.
Place.objects.create(name=NAME, location=Point(3.06, 50.63), **common)
Diary.objects.create(name=NAME, date_time=timezone.now(), **common)
# Not the kakapo of the other seeds: this record outlives its flow, and
# swipe-cards.yaml checks that no kakapo is left in the list.
Observation.objects.create(
    species=Taxon.objects.get(name="Upupa epops"),
    date_time=timezone.now(),
    notes=NAME,
    private=True,
    **common,
)
print("Seeded a place, a diary and an observation for", me.user.username)
PY

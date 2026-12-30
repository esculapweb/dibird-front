#!/bin/bash
# Pre-flow seed for swipe-cards.yaml: an observation and a diary of the test
# account's own, dated now, so that they are the first rows of their lists.
# The card shows no notes, only the bird, so the bird is one that nobody else
# in the batch logs. Leftovers of a run that died before deleting them go first.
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

from django.utils import timezone

from myapi.models import Diary, Observation, Profile

me = Profile.objects.get(user__email__iexact=os.environ["TEST_EMAIL"])
Observation.objects.filter(profile=me, notes="E2E swipe observation").delete()
Diary.objects.filter(profile=me, name__startswith="E2E Swipe Diary").delete()

common = dict(profile=me, territory=me.territory, date_time=timezone.now())
# A name as wide as the card: Maestro swipes from the middle of the text to the
# edge of the screen, and from a short one at the left there is hardly any way
# to go (seen on Android; on iOS the whole card is one element).
Diary.objects.create(
    name="E2E Swipe Diary with a name that takes the whole line", **common
)
Observation.objects.create(
    species=Taxon.objects.get(name="Strigops habroptilus"),
    notes="E2E swipe observation",
    private=True,
    **common,
)
print("Seeded an observation and a diary for", me.user.username)
PY

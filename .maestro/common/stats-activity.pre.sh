#!/bin/bash
# Pre-flow seed for stats-activity.yaml and lists-on-map.yaml: an account whose
# numbers are known. One place with two observations and one diary, and one more
# observation outside any place — three observations of two species.
#
# A separate account, not the platform's own: there the totals depend on what
# the other flows have left behind, and a map with more than one place on it
# does not put a dot in the middle of the screen, the only spot a flow can tap.
set -e
bash "$(dirname "$0")/seed-account.sh" "lists-$PLATFORM" <<'PY'
from django.contrib.gis.geos import Point
from django.utils import timezone

# Species only: Taxon holds subspecies too, see photo-year.pre.sh.
first, other = Taxon.objects.filter(active=True, ioc_taxon__depth=5).order_by("id")[:2]
now = timezone.now()
place = Place.objects.create(
    profile=second,
    territory=second.territory,
    name="E2E Map Place",
    location=Point(2.3522, 48.8566, srid=4326),
)
common = dict(profile=second, territory=second.territory, date_time=now)
Diary.objects.create(place=place, name="E2E Map Diary", **common)
Observation.objects.create(species=first, place=place, **common)
Observation.objects.create(species=other, place=place, **common)
Observation.objects.create(species=first, **common)
print("Observations:", Observation.objects.filter(profile=second).count())
PY

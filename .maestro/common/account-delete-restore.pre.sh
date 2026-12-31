#!/bin/bash
# Pre-flow seed for account-delete-restore.yaml: the account it deletes, with
# one diary and one observation on the server.
set -e
bash "$(dirname "$0")/seed-account.sh" "delete-$PLATFORM" <<'PY'
from django.utils import timezone

# Any species the feed already has, as in moderation-report-block.pre.sh.
species = (
    Observation.objects.filter(private=False, species__active=True).first().species
)
now = timezone.now()
diary = Diary.objects.create(
    profile=second, territory=second.territory, name="Delete E2E Diary", date_time=now
)
Observation.objects.create(
    profile=second,
    diary=diary,
    species=species,
    territory=second.territory,
    date_time=now,
)
print("Diaries:", Diary.objects.filter(profile=second).count())
PY

#!/bin/bash
# Pre-flow seed for achievements.yaml: an account 24 species into its list,
# so that the main goal is known — "25 species", one to go. "25 species in
# <year>" is as close; which of the two is on the card depends on the period
# filter (util/mainGoal.ts), and the flow accepts either.
#
# A separate account, not the platform's own: there the main goal depends on
# what the other flows have left behind.
#
# The achievements are erased too. They are never revoked, so the ones of the
# previous run would outlive the observations they were given for.
set -e
bash "$(dirname "$0")/seed-account.sh" "achievements-$PLATFORM" <<'PY'
from django.utils import timezone

from myapi.models import ProfileAchievement

ProfileAchievement.objects.filter(profile=second).delete()
second.achievements_started_at = None
# The flow changes it, and a run that failed halfway leaves it changed.
second.main_goal = "auto"
second.save()

# Species only: Taxon holds subspecies too, see photo-year.pre.sh.
species = Taxon.objects.filter(active=True, ioc_taxon__depth=5).order_by("id")[:24]
now = timezone.now()
for item in species:
    Observation.objects.create(
        profile=second, territory=second.territory, species=item, date_time=now
    )
print("Species:", Observation.objects.filter(profile=second).count())
PY

#!/bin/bash
# Pre-flow seed for photo-year.yaml (see run_maestro in run.sh). Builds the
# state the flow walks through, all in the test account's home territory and
# the current year — the slice the "you were overtaken" push is about:
#
#  - the test account gets one *private* observation with a counted photo
#    (notes "E2E photo year"): its own collection must show the frame;
#  - the overtaken push is produced by the real run_rating_push(), run twice
#    as the card asks: first a snapshot of today's place, then a rival
#    (e2e_photo_rival_<id>, public) with two more photographed species than
#    the test account, then the second run — which must create the
#    "overtaken in the photo year" notification;
#  - one more rival species sits only in a *private* observation: in the
#    rival's collection the test account must see the "photo hidden"
#    placeholder instead of the frame.
#
# What this cannot cover, and why it stays a manual check (PHOTO_YEAR_PLAN.md
# "Проверка"): the push itself. send_push_for_notification is replaced with a
# no-op for the duration of the shell — no request leaves for Expo — so the
# flow taps the same notification as a row in the bell, which goes through the
# same routeNotification as a tapped push (util/notificationRoute.ts). A real
# banner on a real device is not exercised.
#
# run_rating_push() only snapshots profiles with a push token. If the test
# account has none (a simulator never gets one), a fake token is created for
# the two runs and deleted afterwards.
#
# Side effect worth knowing: run_rating_push() snapshots every subscriber on
# the local backend, not only the test account, so another profile overtaken
# by the rival can get a notification row too (never a push — see above).
#
# Leftovers from a previous run (own seeded observations, the rival's
# observations, the notification) are removed first, so a failed run does not
# break the next one. The flow deletes its own observation on completion too.
set -e
cd "$(dirname "$0")/../.."

BACKEND_DIR="${BACKEND_DIR:-/Users/esculapweb/Py/dibird/docker/dibird_local}"

if [ -z "$TEST_EMAIL" ]; then
  echo "TEST_EMAIL is not set — this hook is meant to be called from run.sh." >&2
  exit 1
fi

(cd "$BACKEND_DIR" && docker compose exec -T \
  -e TEST_EMAIL="$TEST_EMAIL" web python manage.py shell) <<'PY'
import io
import os
import sys

from django.contrib.auth.models import User
from django.core.files.base import ContentFile
from django.utils import timezone
from PIL import Image

import myapi.services.rating_push as rating_push
from myapi.models import (Notification, Observation, ObservationPhoto, Profile,
                          RatingPlace, UserPushToken)

NOTES = "E2E photo year"
OVERTAKEN_TITLES = ("You were overtaken in the photo year", "Вас обогнали в фотогоде")

me = Profile.objects.get(user__email__iexact=os.environ["TEST_EMAIL"])
if me.territory_id is None:
    sys.exit("photo-year: the test account has no home territory — no push without one")

# A sync that switched it off in a failed run must not silently skip the push.
me.rating_push = True
me.save(update_fields=["rating_push"])

# ---- the rival: a public profile of its own per test account ----
user, _ = User.objects.update_or_create(
    username=f"e2e_photo_rival_{me.pk}",
    defaults={
        # RFC 2606 domain, as in moderation-report-block.pre.sh.
        "email": f"e2e-photo-rival-{me.pk}@dibird.test",
        "first_name": "E2E",
        "last_name": "Rival",
        "is_active": True,
    },
)
rival, _ = Profile.objects.get_or_create(user=user)
rival.territory = me.territory
rival.private = False
rival.rating_push = False
rival.registration_ip = "127.0.0.1"
rival.save()

# ---- leftovers of previous runs ----
Observation.objects.filter(profile=rival).delete()
Observation.objects.filter(profile=me, notes=NOTES).delete()
Notification.objects.filter(profile=me, title__in=OVERTAKEN_TITLES).delete()
RatingPlace.objects.filter(profile=me).delete()

Species = Observation._meta.get_field("species").related_model
now = timezone.now()


def png(color):
    buf = io.BytesIO()
    Image.new("RGB", (64, 64), color).save(buf, format="PNG")
    return ContentFile(buf.getvalue(), name="e2e-photo-year.png")


def observe(profile, species, private, color):
    obs = Observation.objects.create(
        profile=profile,
        species=species,
        territory=me.territory,
        date_time=now,
        private=private,
        notes=NOTES,
    )
    # phash stays empty: the seeded frames are flat colours and would all hash
    # alike, i.e. count as duplicates of one another.
    ObservationPhoto.objects.create(observation=obs, image=png(color))
    return obs


# Species only (depth 5 of the IOC tree), as ObservationSerializer accepts them:
# api_taxon holds the whole tree, subspecies included and active, and the
# newest ids are subspecies with no TaxonMeta in any language. Seeded through
# the ORM, they reached the rival's collection as tiles no real user can get.
SPECIES = Species.objects.filter(active=True, ioc_taxon__depth=5)

# ---- own private observation with a counted photo ----
observe(me, SPECIES.order_by("id").first(), True, (40, 120, 60))

# Silence the push for both runs: only the notification row is wanted.
rating_push.send_push_for_notification = lambda *args, **kwargs: {}

fake_token = None
if not UserPushToken.objects.filter(profile=me).exists():
    fake_token = UserPushToken.objects.create(
        profile=me,
        token=f"ExponentPushToken[e2e-photo-year-{me.pk}]",
        platform=UserPushToken.Platform.ANDROID,
    )

try:
    # ---- run 1: today's place, no rival yet ----
    rating_push.run_rating_push()
    snap = RatingPlace.objects.filter(profile=me, kind=RatingPlace.Kind.PHOTOS).first()
    if snap is None:
        sys.exit("photo-year: no photo-rating snapshot for the test account after run 1")
    if snap.rank > rating_push.TOP_N:
        sys.exit(f"photo-year: test account is #{snap.rank}, outside the top {rating_push.TOP_N} — no push")

    # ---- the rival overtakes: two more photographed species ----
    species = list(
        SPECIES.order_by("-id")[: snap.seen_qty + 3]
    )
    if len(species) < snap.seen_qty + 3:
        sys.exit("photo-year: not enough active species to seed the rival")
    for sp in species[:-1]:
        observe(rival, sp, False, (200, 80, 40))
    # Only in a private observation: the test account must see a placeholder.
    observe(rival, species[-1], True, (40, 80, 200))

    # ---- run 2: the push ----
    rating_push.run_rating_push()
finally:
    if fake_token is not None:
        fake_token.delete()

overtaken = Notification.objects.filter(
    profile=me, title__in=OVERTAKEN_TITLES, is_read=False
)
if not overtaken.exists():
    sys.exit("photo-year: run 2 created no 'overtaken in the photo year' notification")
print("Overtaken notification:", overtaken.first().body)
PY

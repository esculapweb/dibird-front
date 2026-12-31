#!/bin/bash
# Pre-flow seed for moderation-report-kinds.yaml: an author whose content the
# flow complains about. Three public observations, told apart by their notes:
#
#   E2E report photos  — with two photos, one of which gets reported;
#   E2E report text    — reported with "Something else" and a text;
#   E2E report gallery — with a photo that a moderator has picked for the page
#                        of its species, as "Species page: show" in the admin
#                        does (myapi/services/species_card.py).
#
# The reports of the previous run go away with the observations; the one on the
# profile is deleted here — the server answers a second complaint about the same
# target with the first one, and the flow would then check an old row.
set -e
bash "$(dirname "$0")/seed-account.sh" "report-author-$PLATFORM" <<'PY'
import io
import sys

from django.contrib.gis.geos import Point
from django.core.files.base import ContentFile
from django.utils import timezone
from PIL import Image

from myapi.models import ContentReport, ObservationPhoto, UserBlock
from myapi.services import species_gallery
from parsers.models import Flickr

UserBlock.objects.filter(blocker=me, blocked=second).delete()
ContentReport.objects.filter(target_profile=second).delete()
second.private = False
second.catalog_photos = True
second.save()

# The community feed leaves out records without a place.
place = Place.objects.create(
    profile=second,
    name="E2E report place",
    location=Point(2.35, 48.85),
    territory=second.territory,
)


def observe(species, notes):
    return Observation.objects.create(
        profile=second,
        territory=second.territory,
        species=species,
        place=place,
        date_time=timezone.now(),
        private=False,
        notes=notes,
    )


def add_photo(observation, color, order=0, **extra):
    buffer = io.BytesIO()
    Image.new("RGB", (64, 64), color).save(buffer, format="PNG")
    return ObservationPhoto.objects.create(
        observation=observation,
        image=ContentFile(buffer.getvalue(), name="e2e-report.png"),
        sort_order=order,
        **extra,
    )


# Species only: Taxon holds subspecies too, see photo-year.pre.sh.
species = Taxon.objects.filter(active=True, ioc_taxon__depth=5).order_by("id")
photos = observe(species.first(), "E2E report photos")
add_photo(photos, (160, 60, 60))
add_photo(photos, (60, 60, 160), order=1)
observe(species.first(), "E2E report text")

# A species with a Flickr photo of its own and no order set by hand: the user's
# photo then comes second, and the main photo of the species, which every list
# shows, stays what it was.
page = next(
    (
        item
        for item in species[:400]
        if species_gallery.shown_flickr(item.pk).exists()
        and not Flickr.objects.filter(taxon=item, position__isnull=False).exists()
    ),
    None,
)
if page is None:
    sys.exit("moderation-report-kinds: no species with an unsorted Flickr gallery")
picked = add_photo(observe(page, "E2E report gallery"), (60, 160, 60), catalog_species=page)
gallery = species_gallery.gallery(page.pk, me.pk)
if len(gallery) < 2 or gallery[1].photo.pk != picked.pk:
    sys.exit("moderation-report-kinds: the picked photo is not second in the gallery")
print("Seeded three observations; gallery of", page.name)
PY

#!/bin/bash
# Pre-flow seed for privacy-settings.yaml: a public account with one public
# observation and a photo that counts, and no answer yet to "may we show your
# photos on species pages" — the question the card in the photo collection asks.
#
# A separate account, not the platform's own: a run that died half-way would
# leave that one private, and every other flow would start creating private
# records.
set -e
bash "$(dirname "$0")/seed-account.sh" "privacy-$PLATFORM" <<'PY'
import io

from django.core.files.base import ContentFile
from django.utils import timezone
from PIL import Image

from myapi.models import ObservationPhoto

second.private = False
second.private_diary = False
second.catalog_photos = None
second.save()

# Species only: Taxon holds subspecies too, see photo-year.pre.sh.
species = Taxon.objects.filter(active=True, ioc_taxon__depth=5).order_by("id").first()
observation = Observation.objects.create(
    profile=second,
    territory=second.territory,
    species=species,
    date_time=timezone.now(),
    private=False,
)
buffer = io.BytesIO()
Image.new("RGB", (64, 64), (70, 90, 160)).save(buffer, format="PNG")
ObservationPhoto.objects.create(
    observation=observation,
    image=ContentFile(buffer.getvalue(), name="e2e-privacy.png"),
)
print("Seeded a public observation with a photo")
PY

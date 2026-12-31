#!/bin/bash
# Pre-flow seed for offline-account-switch.yaml (see run_maestro in run.sh): the
# second account the flow signs in with, on the local backend.
#
# Seeded rather than a third pair in .env.local: nobody has to register it, and
# the flow is free to demand that it owns no diaries at all. The password is not
# a secret — the account exists only in this machine's database — and is spelled
# out a second time in the flow's own `env`.
#
# Also removes the flow's diary from both accounts: a run that failed because
# the diary did leak would otherwise keep the next one red.
set -e
cd "$(dirname "$0")/../.."

BACKEND_DIR="${BACKEND_DIR:-/Users/esculapweb/Py/dibird/docker/dibird_local}"

if [ -z "$TEST_EMAIL" ]; then
  echo "TEST_EMAIL is not set — this hook is meant to be called from run.sh." >&2
  exit 1
fi

(cd "$BACKEND_DIR" && docker compose exec -T \
  -e TEST_EMAIL="$TEST_EMAIL" web python manage.py shell) <<'PY'
import os

from allauth.account.models import EmailAddress
from django.contrib.auth.models import User

from myapi.models import Diary, Profile

me = Profile.objects.get(user__email__iexact=os.environ["TEST_EMAIL"])

# RFC 2606 domain, same as moderation-report-block.pre.sh: mail can never reach
# a real person.
email = "e2e-second@dibird.test"
user, _ = User.objects.update_or_create(
    username="e2e_second",
    defaults={"email": email, "is_active": True},
)
user.set_password("e2e-second-local-only")
user.save()
# Without a verified address the sign-in is refused.
EmailAddress.objects.update_or_create(
    user=user, email=email, defaults={"verified": True, "primary": True}
)

second, _ = Profile.objects.get_or_create(user=user)
# The first account's country: the thumbnails for it are already on the device,
# and another one would start downloading hundreds of them (RELEASE_CHECKLIST.md
# §1, what that does to the emulator).
second.territory = me.territory
second.registration_ip = "127.0.0.1"
second.save()

Diary.objects.filter(profile=second).delete()
Diary.objects.filter(profile=me, name="Switch E2E Diary").delete()

print("Second account:", email, "diaries:", Diary.objects.filter(profile=second).count())
PY

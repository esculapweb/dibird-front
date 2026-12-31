#!/bin/bash
# Creates — or puts back into its initial state — a throwaway account on the
# local backend, for the flows that need somebody besides the account of the
# platform: the next user of the same device, an account to delete, a password
# to change. Called by those flows' .pre.sh hooks:
#
#   bash .maestro/common/seed-account.sh delete-ios
#
# makes the user e2e_delete-ios with the address e2e-delete-ios@dibird.test. A
# hook of a flow that runs on both platforms puts $PLATFORM into the name, so
# that the two runs never share an account. The password is the same for all of
# them and spelled out again in the flows: it is not a secret, the accounts
# exist only in this machine's database.
#
# More seeding goes to stdin, as Python for the same `manage.py shell` (starting
# a second one costs several seconds). It sees `me`, the Profile of the
# platform's account, and `second`, the seeded one.
#
# Everything the account had is erased, so a flow can count on what it finds.
set -e
cd "$(dirname "$0")/../.."

NAME="$1"
BACKEND_DIR="${BACKEND_DIR:-/Users/esculapweb/Py/dibird/docker/dibird_local}"

if [ -z "$NAME" ]; then
  echo "Usage: $(basename "$0") <name> [< extra.py]" >&2
  exit 1
fi
if [ -z "$TEST_EMAIL" ]; then
  echo "TEST_EMAIL is not set — this script is meant to be called from run.sh." >&2
  exit 1
fi

EXTRA=""
if [ ! -t 0 ]; then
  EXTRA=$(cat)
fi

SEED=$(cat <<'PY'
import os

from allauth.account.models import EmailAddress
from django.contrib.auth.models import User

from myapi.models import Diary, Notification, Observation, Place, Profile

me = Profile.objects.get(user__email__iexact=os.environ["TEST_EMAIL"])

name = os.environ["SEED_NAME"]
# RFC 2606 domain: mail can never reach a real person.
email = f"e2e-{name}@dibird.test"
user, _ = User.objects.update_or_create(
    username=f"e2e_{name}",
    defaults={"email": email, "is_active": True},
)
user.set_password("e2e-second-local-only")
user.save()
# Without a verified address the sign-in is refused.
EmailAddress.objects.update_or_create(
    user=user, email=email, defaults={"verified": True, "primary": True}
)

second, _ = Profile.objects.get_or_create(user=user)
# The country of the platform's account: its thumbnails are already on the
# device, another one would start downloading hundreds of them
# (RELEASE_CHECKLIST.md §1, what that does to the emulator).
second.territory = me.territory
second.registration_ip = "127.0.0.1"
# A run that died between the deletion and the restore leaves the account
# waiting to be erased, and the next sign-in would be refused.
second.deletion_requested_at = None
second.save()

for model in (Observation, Diary, Place, Notification):
    model.objects.filter(profile=second).delete()

print("Seeded account:", email)
PY
)

(cd "$BACKEND_DIR" && docker compose exec -T \
  -e TEST_EMAIL="$TEST_EMAIL" -e SEED_NAME="$NAME" web python manage.py shell) <<EOF_PY
$SEED

$EXTRA
EOF_PY

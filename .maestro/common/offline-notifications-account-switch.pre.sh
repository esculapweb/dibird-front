#!/bin/bash
# Pre-flow seed for offline-notifications-account-switch.yaml: one unread
# notification for the platform's account, two for the next user of the device.
#
# The second user's are an hour OLDER. A local "mark all read" is a cutoff date,
# the newest notification its author had on screen (markAllReadLocal in
# notificationRepository.ts), so newer ones would stay unread even with the bug.
set -e
bash "$(dirname "$0")/seed-account.sh" second <<'PY'
from datetime import timedelta

from django.utils import timezone

# Marked read rather than deleted, as in offline-notifications-mark-all.pre.sh:
# the count is exact and nobody else's notification is lost.
mine = Notification.objects.filter(profile=me)
mine.filter(title__startswith="E2E switch").delete()
mine.filter(is_read=False).update(is_read=True)


def notify(profile, title):
    return Notification.objects.create(
        profile=profile,
        type=Notification.Type.SYSTEM,
        title=title,
        body="Seeded by offline-notifications-account-switch.pre.sh",
    )


notify(me, "E2E switch first user")
for n in (1, 2):
    row = notify(second, f"E2E switch second user {n}")
    # created_at is auto_now_add, so it can only be moved afterwards.
    Notification.objects.filter(pk=row.pk).update(
        created_at=timezone.now() - timedelta(hours=1)
    )
print("Unread:", mine.filter(is_read=False).count(), "and 2")
PY

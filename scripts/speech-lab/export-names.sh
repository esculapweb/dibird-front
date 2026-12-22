#!/bin/bash
# Prints the species names of a territory, one per line, the way the app
# builds them for the recognizer — for run.sh's --names / --hints.
#
#   scripts/speech-lab/export-names.sh <territory_id> [ru|en] [--hints] > names.txt
#
# Default: recognitionNames (util/voiceChecklist.ts) — the name in the
# recognition language, a parenthesized second name on its own line; this is
# what the custom model is trained on. --hints: recognitionHints — the same,
# then each word (≥ 4 letters) of the longer names; this is what the app
# passes as contextualStrings. Keep both in step with voiceChecklist.ts.
#
# Reads /myapi/stat2/ from the LOCAL backend (docker compose in
# $DIBIRD_DOCKER, default ~/Py/dibird/docker/dibird_local), logged in as any
# active user: the local dev database only.
set -euo pipefail

TERRITORY="${1:?usage: export-names.sh <territory_id> [ru|en] [--hints]}"
LANG_CODE="${2:-ru}"
HINTS="${3:-}"
DOCKER_DIR="${DIBIRD_DOCKER:-$HOME/Py/dibird/docker/dibird_local}"

# Both end up inside the Python below: only what it expects gets through.
case "$LANG_CODE" in ru|en) ;; *) echo "language must be ru or en" >&2; exit 2 ;; esac
case "$TERRITORY" in *[!0-9]*) echo "territory must be a number" >&2; exit 2 ;; esac

cd "$DOCKER_DIR"
docker compose exec -T web python manage.py shell -c "
import json, re
from django.contrib.auth import get_user_model
from django.test import Client
user = get_user_model().objects.filter(is_active=True).first()
client = Client(HTTP_ACCEPT_LANGUAGE='$LANG_CODE', HTTP_HOST='localhost')
client.force_login(user)
rows = client.get('/myapi/stat2/', {'territory': $TERRITORY, 'per_page': 2500}).json()['results']
names = []
for row in rows:
    name = row.get('sp_name_$LANG_CODE') or row.get('sp_name_lang')
    if not name:
        continue
    for part in re.split(r'[()]', name):
        part = part.strip()
        if part and part not in names:
            names.append(part)
out = list(names)
if '$HINTS' == '--hints':
    for name in names:
        words = re.split(r'[\s-]+', name)
        if len(words) < 2:
            continue
        for word in words:
            word = word.lower()
            if len(word) >= 4 and word not in out:
                out.append(word)
print('SPEECHLAB_NAMES' + json.dumps(out, ensure_ascii=False))
" 2>/dev/null | sed -n 's/^.*SPEECHLAB_NAMES//p' | python3 -c "import json, sys; print('\n'.join(json.load(sys.stdin)))"

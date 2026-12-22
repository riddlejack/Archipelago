#!/bin/zsh
# The media host's files up to its R2 bucket (October 30, 2026; tools/ship/MEDIA-HOST.md). tools/ship/deploy.sh runs
# it, without --dry-run and with MEDIA_BASE set, before the Pages upload, so no page names a film the bucket lacks.
# Each file goes up under its path in site/public (the address is MEDIA_BASE plus that path, lib/media.ts), once: a
# file whose bytes are already up under its key (the ledger $WORK/media-up.txt) is skipped. Outward: Jack's account.
#
#   tools/ship/media-up.sh <folder> [bucket]     the folder deploy.sh fills ($WORK/<kind>/media); bucket jackriddle-media
set -euo pipefail
S=${1:?folder}; B=${2:-jackriddle-media}
WORK=${WORK:-$HOME/.cache/jackriddle-deploy}
L="$WORK/media-up.txt"
touch "$L"
typeset -A TYPE=(mp4 video/mp4 webm video/webm avif image/avif jpg image/jpeg webp image/webp)
up=0; had=0
cd "$S"
for key in $(find . -type f | cut -c3- | sort); do
  line="$(shasum -a 256 "$key" | cut -d' ' -f1) $B/$key"
  if grep -qxF "$line" "$L"; then had=$((had + 1)); continue; fi
  # an hour's cache: a film re-encoded under its old name is seen within the hour (or purge media.<domain>)
  npx -y wrangler@4 r2 object put "$B/$key" --remote --file "$key" --content-type "${TYPE[${key:e}]:-application/octet-stream}" \
    --cache-control 'public, max-age=3600'
  echo "$line" >>"$L"
  up=$((up + 1))
done
echo "media host: $up files up to $B, $had already there"

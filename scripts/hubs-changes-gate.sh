#!/bin/bash
# jb2hubs' change check on a packed bandage-core: HPRC's pangenome page, drawn by jb2hubs' main with the tarball in
# place of the published package, at its examples, fixed cases and seeded windows, held to the walk file's departures
# and to the baseline jb2hubs lists in scripts/pangenomeUndrawnChanges.json. It fails where a window draws
# worse than its listing, as 32.1.0 to 33.0.0 drew HG02583#1 at gstt1, which the claims sweep did not read.
# Usage: scripts/hubs-changes-gate.sh <bandage-core tarball>; jb2hubs is read from JB2HUBS_REPO or ~/src/jb2hubs.
set -euo pipefail
tgz=$(realpath "$1")
hubs_repo=${JB2HUBS_REPO:-$HOME/src/jb2hubs}
work=$(mktemp -d "${TMPDIR:-/tmp}/hubs-changes-gate.XXXXXX")
trap 'rm -rf "$work"' EXIT
git -C "$hubs_repo" fetch -q origin
git -C "$hubs_repo" archive origin/main scripts website lib hubtools package.json pnpm-workspace.yaml pnpm-lock.yaml |
  tar -x -C "$work"
cd "$work"
printf "  '@jbrowse/bandage-core': file:%s\n" "$tgz" |
  sed -i '/^overrides:$/r /dev/stdin' pnpm-workspace.yaml
pnpm install --no-frozen-lockfile --config.minimum-release-age=0 > install.log 2>&1 || {
  tail -20 install.log >&2
  exit 1
}
node scripts/checkPangenomeChanges.mjs --dataset hprc

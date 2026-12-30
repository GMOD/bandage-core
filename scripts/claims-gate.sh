#!/bin/bash
# Before a release, gfa-to-tabix's claims gate on this package packed: the plugin's, panbandage's and jb2hubs'
# printed rows, counts, hovers and headlines over a few windows, read again zoomed out, in and shifted, held to the
# walk file, with planted faults that must turn it red. jb2hubs' page is read at its main, with this tarball in
# place of the published package. It runs here, on the hosted walk files, from gfa-to-tabix's main
# (docs/walks-container/checks/claims-sweep/gate.sh), found in GFA_TO_TABIX or ~/src/gfa-to-tabix, or cloned to
# ~/work/claims-gate/gfa-to-tabix where neither is there; jb2hubs is read from JB2HUBS_REPO or ~/src/jb2hubs.
# WALKS names a local copy of the human walk file, with the other species' beside it. JOBS=3 takes about 17 minutes,
# and 2 to 4 GB each.
set -euo pipefail
export STORE=${STORE:-$HOME/.local/share/claims-gate-store}
work=$(mktemp -d "${TMPDIR:-/tmp}/claims-gate.XXXXXX")
trap 'rm -rf "$work"' EXIT
sweep=docs/walks-container/checks/claims-sweep
clone=$HOME/work/claims-gate/gfa-to-tabix
found=
for repo in "${GFA_TO_TABIX:-}" "$HOME/src/gfa-to-tabix" "$clone"; do
  if [[ -z $found && -n $repo && -f $repo/$sweep/gate.sh ]]; then
    found=$repo
  fi
done
if [[ -z $found ]]; then
  git clone -q https://github.com/GMOD/gfa-to-tabix "$clone"
  found=$clone
fi
# its main, whatever that checkout has open
git -C "$found" fetch -q origin
mkdir -p "$work/gfa-to-tabix"
git -C "$found" archive origin/main docs/walks-container | tar -x -C "$work/gfa-to-tabix"
gates=$work/gfa-to-tabix/$sweep
hubs_repo=${JB2HUBS_REPO:-$HOME/src/jb2hubs}
git -C "$hubs_repo" fetch -q origin
mkdir -p "$work/hubs"
git -C "$hubs_repo" archive origin/main website/src website/pangenome-lanes/src | tar -x -C "$work/hubs"
git -C "$hubs_repo" archive origin/main hubtools | tar -x -C "$work/hubs"
git -C "$hubs_repo" show origin/main:pnpm-lock.yaml > "$work/hubs/pnpm-lock.yaml"
pnpm pack --pack-destination "$work" > /dev/null
tgz=$(ls "$work"/*.tgz)
bash "$gates/gate.sh" --core "$tgz"
CORE_TGZ=$tgz bash "$gates/hubs-stack.sh" "$work/hubs/website" -
bash "$gates/gate.sh" --core "$tgz" --hubs "$work/hubs/website"
# The sweep reads rows, counts, hovers and headlines but not what the drawing leaves out or invents; jb2hubs' change
# check holds HPRC's windows drawn with this tarball to the walk file and its baseline
scripts/hubs-changes-gate.sh "$tgz"

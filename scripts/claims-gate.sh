#!/bin/bash
# Before a release, gfa-to-tabix's claims gate on this package packed: the plugin's, panbandage's and jb2hubs'
# printed rows, counts, hovers and headlines over a few windows, read again zoomed out, in and shifted, held to the
# walk file, with planted faults that must turn it red. jb2hubs' page is read at its main, with this tarball in
# place of the published package. It runs on ada, where the walk file is, from gfa-to-tabix's main
# (docs/walks-container/checks/claims-sweep/gate-ada.sh), found in GFA_TO_TABIX, ~/src/gfa-to-tabix or ada's
# ~/work/claims-gate/gfa-to-tabix, cloned there where none is; jb2hubs is read from JB2HUBS_REPO or ~/src/jb2hubs.
set -euo pipefail
flag=--core
work=$(mktemp -d "${TMPDIR:-/tmp}/claims-gate.XXXXXX")
trap 'rm -rf "$work"' EXIT
gate=docs/walks-container/checks/claims-sweep/gate-ada.sh
clone=$HOME/work/claims-gate/gfa-to-tabix
runner=
for repo in "${GFA_TO_TABIX:-}" "$HOME/src/gfa-to-tabix" "$clone"; do
  if [[ -z $runner && -n $repo && -f $repo/$gate ]]; then
    runner=$repo/$gate
  fi
done
if [[ -z $runner ]]; then
  git clone -q https://github.com/GMOD/gfa-to-tabix "$clone"
  runner=$clone/$gate
fi
hubs_repo=${JB2HUBS_REPO:-$HOME/src/jb2hubs}
git -C "$hubs_repo" fetch -q origin
mkdir -p "$work/hubs"
git -C "$hubs_repo" archive origin/main website/src website/pangenome-lanes/src | tar -x -C "$work/hubs"
git -C "$hubs_repo" archive origin/main hubtools | tar -x -C "$work/hubs"
git -C "$hubs_repo" show origin/main:pnpm-lock.yaml > "$work/hubs/pnpm-lock.yaml"
pnpm pack --pack-destination "$work" > /dev/null
tgz=$(ls "$work"/*.tgz)
bash "$runner" "$flag" "$tgz"
bash "$runner" "$flag" "$tgz" --hubs "$work/hubs/website"
# The sweep reads rows, counts, hovers and headlines but not what the drawing leaves out or invents; jb2hubs' change
# check holds HPRC's windows drawn with this tarball to the walk file and its baseline
scripts/hubs-changes-gate.sh "$tgz"

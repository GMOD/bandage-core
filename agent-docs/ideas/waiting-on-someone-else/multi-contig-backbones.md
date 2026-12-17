---
name: multi-contig-backbones
description:
  Layouts in reference bp refuse an rGFA whose rank 0 segments lie on several
  contigs; an unmerged branch drew them end to end. Taken up when a real graph
  needs it.
---

# Multi-contig backbones: parked

An rGFA can tag rank 0 segments on more than one contig (`SN`), each counting
its offset (`SO`) from 0. Layouts with x in reference bp would draw chr1 over
chr2, so they refuse such a graph: `hasOneContigBackbone`
(`src/anchoredNodes.ts`) gates `anchored`, `samplerows`, `walkrows`, `ordered`
and `tubemapref` in `src/layoutModes.ts`, and the graph falls through to the
force layout, with a `mode-unavailable` fallback saying its reference lies on N
contigs.

## What the unmerged branch built

The branch `multi-contig` (tip `bb75e97`, on 14.1.0, 10 commits, about 1,600
lines across 48 files, mostly tests) drew such a graph instead of refusing it.
It was deleted on 2026-12-13, 572 commits behind main; `git show bb75e97` reads
it while the object lasts.

- The contigs lay end to end on x, ordered by name, 2% of their bp apart.
  `referenceContigs` on `LayoutResult` gave each contig's offset, `axisLocus`
  mapped an x back to a contig and bp, and a window's optional `refName` picked
  its contig
- The anchored and sample-row layouts, walk rows, the tube map on reference, the
  position ramp and its key, the reference strip, trim and clip, and the force
  layout's turn to the reference all read the contigs apart
- Its ADR 4, "contigs lie end to end on the reference axis", was proposed and
  never accepted

## Why it was not ported

- Of 375 rGFA files found on this machine, two put rank 0 on more than one
  contig, both whole-genome Minigraph-Cactus graphs too big to lay out whole. A
  host shows them one region at a time, and in the HPRC graph no connected
  component holds rank 0 of two contigs, so no region cut does either
- Its fixtures were synthetic; no real file has needed it
- Porting it would mean replaying 1,600 lines onto 572 commits of change, and
  hosts would have to read x through `referenceContigs` before any bp on a
  second contig is right

## If a file needs it

- Add that file as a fixture first
- Contig order should be natural (`chr2` before `chr10`), decided before hosts
  read `referenceContigs`
- Nothing labels the contigs, and walk rows need a picker for which contig their
  reference is

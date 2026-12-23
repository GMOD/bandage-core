# ADR-006: A loop over other ink turns about its foot

**Status:** accepted, 2026-12-12

## Context

- FMMM reads bandage-core's seeds only at its coarsest level
  (graph-fmmm-layout's ADR-003), so a loop off the reference lands wherever the
  finer levels leave it. On some FMMM seeds that is over the reference, over a
  deletion's arc, or over another loop on the same foot.
- Every example was rendered through `bandage-figure` at 1000 px, at 32 FMMM
  seeds, with the node and link order as the pipeline sends it and again
  shuffled: 64 drawings of each of 15 loci. The loci were the BandageJS
  gallery's force examples (KIV-2, MHC class II, CFH, AMY1, chr1 paths, C4 with
  4 samples, E. coli rGFA and pggb, the assembly graph) and yeast chr1, HBB,
  GAP571, the chrY palindrome, RHD and KIR.
- What a reader sees wrong in those drawings, most visible first:
  - MHC class II's 15.9 kb loop lies over the reference's first 3 kb and the
    foot of the 86 kb deletion arc on about half the seeds.
  - E. coli's 47 kb and 65.4 kb loops share a foot and lie over each other on
    about a third of the seeds, and one label is dropped.
  - KIR's 28.3 kb and 10.9 kb loops ring the reference on 8 of 64.
  - Yeast's 5.6 kb loop rings its junction on 5 of 32.
  - KIV-2's repeat and AMY1's copies draw as a knot at every seed, CFH's
    reference curls at its right end, and C4's arches over its 32.7 kb deletion.
    None of these is a loop on one foot
    ([ADR-007](adr-007-the-default-drawings-keep-their-knots.md)).
- Seed 1 in the pipeline's order, the drawing a user gets, shows none of the
  first three on these 15 loci, and yeast's ring. A user's own region is some
  other draw.

## Decision

- After the layout is turned to the reference and its deletion routes are taken,
  `standClear` (`src/layout/standClear.ts`) looks at each group of nodes off the
  reference that links join without crossing it.
- A group stands on one foot where its links to the reference meet within a
  quarter of how far it reaches from them, and its middle lies at least 0.3 of
  that reach from the foot.
  [ADR-012](adr-012-a-big-loop-is-laid-out-as-the-reference-is.md) also keeps
  the links within 15 px of their middle. A bubble's arm, whose feet stand
  apart, and a ring that straddles its own foot are left alone.
- Such a group is moved only where at least three samples of it, 2.5 px apart
  and further from the foot than a quarter of its reach, lie within 5 px of
  other ink at the pane's fit: the reference, a deletion route or another group.
- It is then turned about its foot, its shape kept, by whichever of 23 turns 15
  degrees apart touches least, counting ink within 5 px four times and ink
  within 15 px once. The longest group goes first and the next sees where it
  went.
- The stress engine is not given this step: `clearOfReference` already places
  what lies beside its straight reference.

## Options tried

- **`untangleLoops`, branch `spike/visible-defects` (a0d0f6fd, 685e4b19 before
  its rebase onto main).** It mirrored the part of a loop on the lesser side of
  the reference across the reference's line, then turned unbranching loops whose
  ink came within 6 px of other ink to stand square to the reference or up to 72
  degrees off it.
  - It redrew 57 of yeast's 64 drawings. In 17 of the 32 unshuffled ones the two
    loops already stood on opposite sides and came out as a stiffer upright
    pair, often swapped.
  - Of the 5 where the 5.6 kb loop ringed its junction, the mirror left a
    creased hook in 4.
  - It changed 21 E. coli, 5 KIV-2 and 5 MHC class II drawings with no gain a
    reader would see, and left MHC's 15.9 kb loop on the reference: its
    unbranching chains leave out a loop with a bubble in it.
- **Feet up to half the reach apart** (`FEET_APART_SHARE_OF_REACH` 0.5), to
  reach yeast's 5.6 kb ring, whose feet lie 16 px apart under a 20 px reach. It
  changed 23 more yeast drawings and still left the ring, whose foot lies inside
  it.
- **Counting touches alone**, 30 degrees a turn. MHC's loop came off the
  reference and settled along the deletion arc. The wider 15 px count and the 15
  degree turns moved it to open ground.
- **Without the rule that a group's middle lies off its foot.** Two drawings
  differed. Yeast's two loops at seed 4, which stood on opposite sides, were
  swapped for no gain, and MHC's 46.9 kb loop, which crossed the reference at
  its own foot at one shuffled seed, was tilted and still crossed it.

## Consequences

- On the 64 drawings of each locus, against main:
  - MHC class II: 31 change. In each one looked at, the 15.9 kb loop leaves the
    reference's start and the arc's foot and stands on open ground.
  - E. coli rGFA: 21 change. The 47 kb and 65.4 kb loops part to either side of
    the reference and both are labelled.
  - KIR: 8 change, yeast 12, KIV-2 6. A loop comes off the reference or off its
    neighbour; KIV-2's knot stays. KIR's 10.9 kb loop, 20 px long with its foot
    on its long side, ends flat beside the reference at one seed.
  - AMY1, CFH, C4, chr1 paths, HBB, GAP571, chrY palindrome, RHD, E. coli pggb
    and the assembly graph: none change.
  - The spike changed yeast 57, E. coli 21, KIV-2 5 and MHC class II 5.
  - The shuffled order changes as many as the pipeline's order (14 and 17 of 32
    on MHC, 10 and 11 on E. coli).
- Seed 1 in the pipeline's order draws every one of the 15 as before, and so do
  the repo's figures in `img/`.
- A turned group's links to the reference stretch by at most a quarter of its
  reach, and where its two feet lie apart a half turn crosses them.
- A loop that crosses the reference at its own foot, half to each side, is left
  as FMMM drew it: yeast's 5.6 kb ring at seed 1 and MHC's 46.9 kb loop at one
  shuffled seed. Standing it on one side means folding it, which creased the
  spike's loops.
- KIV-2's and AMY1's knots, CFH's curl and C4's arch are not addressed
  ([ADR-007](adr-007-the-default-drawings-keep-their-knots.md)).
- `forceLayout` samples every drawn node once at 2.5 px for an anchored FMMM
  layout.

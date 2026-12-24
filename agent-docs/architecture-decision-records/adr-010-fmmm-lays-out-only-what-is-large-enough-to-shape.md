# ADR-010: FMMM lays out only what is large enough to shape

**Status:** accepted, 2026-12-23, and extended by
[ADR-012](adr-012-a-big-loop-is-laid-out-as-the-reference-is.md). It redraws
CFH's curl, which [ADR-007](adr-007-the-default-drawings-keep-their-knots.md)
kept

## Context

- FMMM puts a point every 20 units, so it folds a loop of 4 to 9 kb in a 200 kb
  window into a hook. Variants too small to draw were laid out too, and bent the
  reference into humps with nothing on screen to explain them.

## Decision

- On an anchored graph, a piece off the reference that reaches under 80 px
  across it at the fit is left out of what FMMM lays out, as is a skip that
  short. The stress placement hangs such pieces against a straight reference,
  and each is carried onto FMMM's curve, square to it, on the clearer side
  (`src/layout/twoScale.ts`).
- A piece stands at least a quarter as high as the reference it reaches over is
  long. The stress placement leaves one about as long as that reference lying on
  it, and `clearOfReference`, which lifts it under the stress engine, does not
  run here: C4A and C4B's 67 bp in place of 6.4 kb was drawn on GRCh38, as were
  half the pieces over 4 px wide on 177 hosted views.
- A piece that joins the reference backwards, or joins two contigs, stays with
  FMMM whatever its size.
- A reference read off a path that passes a segment twice is laid out whole, as
  before. C4's syng graph draws alike at every seed that way. Without its small
  pieces its tail fell inside its ring, or the ring crossed itself, at 3 of 5
  seeds.

## Options tried

- **Cut-offs of 20, 38, 45, 60, 80 and 110 px** on nine loci. 60 is the least
  that leaves the fly window's reference unbent. 80 also takes RHD from 3
  crossings to 1, and 110 gains little.
- **A 12 to 35 px spacer on each link of a piece with more than two feet**, for
  KIV-2's knot. 35 px took KIV-2 from 5 crossings to 1 and drew long grey arrows
  instead, and the drawing moved twice as far between seeds.

- **A fixed limit under which a force layout hides a site,** in place of 2π node
  thicknesses, about 38 px: 3 px (branch `force-shows-small-sites`) or 10 px
  (`force-limit-10px`). The fly window kept hooks at every limit from 3 to 38
  px. 10 px cleared many of the specks at MHC, and was to be taken up only if
  this decision was not.

- **At least 8 px of height for every piece**, however narrow: each variant a
  few px wide drew as a spike on the reference.

## Consequences

- Degrees the reference turns in all, and crossings, as medians over seeds:

| Locus        | Turning, before | after | Crossings, before | after |
| ------------ | --------------- | ----- | ----------------- | ----- |
| Fly, 200 kb  | 1216            | 18    | 15                | 0     |
| CFH          | 1580            | 362   | 1                 | 0     |
| MHC class II | 1307            | 343   | 9                 | 1     |
| _E. coli_    | 1073            | 241   | 7                 | 2     |
| KIV-2 (rGFA) | 2356            | 1030  | 5                 | 5     |
| RHD          | 212             | 125   | 2                 | 1     |

- A window with only small variants draws nearly straight.
- The layout of an anchored graph depends on the pane's width, which its cache
  key holds.
- KIV-2's rGFA cut and AMY1 keep their knots.
- CYP2D6's two large loops cross more often: 7 of 12 copies with node lengths
  nudged by up to 2% have a crossing, against 3 of 12 before. Over those copies
  the mean number of crossings went from 7.4 to 0.1 at MHC class II, 2.8 to 1.4
  at C4, 0.3 to 0.9 at CYP2D6 and 1.7 to 2.3 at KIV-2.
- It is slower on a large graph, by what the stress placement takes: 4,000 nodes
  in bubbles took 4 to 7 s against 1.5.

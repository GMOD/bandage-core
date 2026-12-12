# ADR-008: A long skip and a short allele are laid out as long as the reference they skip

**Status:** accepted, 2026-12-12

## Context

- [ADR-007](adr-007-the-default-drawings-keep-their-knots.md) lists what seed 1
  of the gallery's force examples draws wrong and leaves each without a fix. In
  two of them an arm of a bubble is laid out far shorter than the reference
  beside it, and the engine bends the reference to fit.
  - **C4 with 4 samples.** A deletion's route was half as long as the reference
    it skips, and the reference arched over its 32.7 kb deletion.
  - **CFH.** Two alleles of 2.5 kb and 8 kb replace 31 kb and 19 kb of reference
    at its right end. A short allele was padded to half of what it replaces, and
    only in a graph with walks. CFH is an rGFA without walks, so the two were
    laid out at their own length and the reference curled around them.
- Each variant below was rendered as in
  [ADR-006](adr-006-a-loop-over-other-ink-turns-about-its-foot.md): the same 15
  loci through `bandage-figure` at 1000 px, at 32 FMMM seeds, in the pipeline's
  order and shuffled.

## Decision

- **A skip's route** (`routeShareOfSkip` in `src/layout/deletionRoutes.ts`) is
  half as long as the reference it skips where that reference is under 9% of the
  reference's drawn length, and as long from 18%, eased between the two.
- **A short allele** (`paddedFeet` in `src/layout/replacementFeet.ts`) is padded
  to the whole length of the reference it replaces, where it was padded to half
  and only when under half.
- **Without walks** an allele is a group of nodes off the reference that exactly
  two links join to it. One link leaves the reference where the replaced stretch
  opens and the other rejoins it further along. The group's nodes together count
  as the allele's length.
- **A padded route** is laid out only where it is at least twice the engine's
  shortest node.

## Options tried

- **Every skip as long as what it skips.** C4, CFH and chr1 paths drew a level
  lens, and C4's 6.4 kb skip, 8% of its reference, flattened to a thin crescent
  in 5 of the 12 seeds read. Half as long, the skipped reference stays a ring on
  the skip's chord.
- **Routes 1.3 and 1.5 times as long.** The lens was wider and the reference no
  straighter.
- **A short allele's padding eased by its share, as a skip's is.** CFH's right
  end opened less.
- **The share taken of everything drawn**, as the spike did (branch
  `spike/short-alleles`, 1cbfe46a, at 6% and 18%). Sequence off the reference
  then shortens the routes: KIR's two 14.7 kb skips, 15% of its reference each,
  were 7% of what is drawn and stayed at half.
- **The share in px at the pane's fit.** Not built. A layout under the default
  spread is filed under one key at every pane size (`engineKey`), and with a px
  rule a host would lay the graph out again at each resize. An anchored graph's
  loops already turn clear of other ink in px at the fit (`standClear`, ADR-006),
  so a fresh layout at 100 px of height and at 800 differs there, and a host
  that resizes keeps the layout it first drew.
- **A padded route down to the engine's shortest node.** The engine draws its
  shortest nodes longer than asked. An arm of two such routes and a 13 bp allele
  came out 1.23 times the 1,262 bp of reference it replaces. With routes from
  twice the shortest node, the arm was shorter than the reference at each of the
  five lengths measured, 2 kb to 8 kb. Of the 15 loci the floor changes MHC
  class II alone.
- **Routing AMY1's strand-switching links as a skip's link is.** The knot moved
  and stayed, and the links drew as arcs the key calls skips.

## Consequences

- Against main, all 64 drawings change at 9 of the 15 loci, seed 1 included:
  - **CFH.** The curl is gone in all 64: the two alleles draw as lenses with
    dashed padding, and the reference under the 84.7 kb skip is a shallower arc.
    In about half, the right end rises some 30 degrees from the rest.
  - **C4.** A lens in all 64, the 6.4 kb skip a ring on it. Its label is dropped
    at 1 of the 12 seeds read.
  - **MHC class II.** The hump in the reference beside a short allele is a flat
    lens, and the reference runs level.
  - **KIR.** Its two 14.7 kb skips are laid out at 0.87 of their length, and the
    hump of reference over them is lower.
  - **chr1 paths.** Its 2.2 kb skip is 18% of the reference. The reference over
    it is a lower, wider hump.
  - **GAP571.** The 571 bp skip, 13% of its reference, is laid out at 0.72.
  - **KIV-2, yeast chr1 and E. coli rGFA** draw no better and no worse. KIV-2's
    22.2 kb skip is 9.8% of the reference and is laid out at 0.51, and its knot
    is as it was.
- AMY1, HBB, the chrY palindrome, RHD, E. coli pggb and the assembly graph draw
  as before, and so do the repo's six figures.
- The BandageJS gallery's screenshots of the 9 loci are out of date.
- A padded arm drawn with walks at their widest spans over three strokes, so it
  draws as an arch and no longer as a plain link under the nodes.
- Of ADR-007's list, KIV-2's knot, AMY1's ring and yeast's ring at its junction
  remain.

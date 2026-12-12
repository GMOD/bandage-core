# ADR-007: The default drawings keep their knots

**Status:** accepted, 2026-12-12. C4's arch and CFH's curl are answered by
[ADR-008](adr-008-a-long-skip-and-a-short-allele-are-laid-out-as-long-as-the-reference-they-skip.md),
which also tried the first two items under "Not tried".

## Context

- The round that produced
  [ADR-006](adr-006-a-loop-over-other-ink-turns-about-its-foot.md) set out to
  make the force examples look as a reader expects. It did not: seed 1 in the
  pipeline's order, which is what the BandageJS gallery and the figures in
  `img/` show, draws all 15 loci as it did before.
- The round started from graph-fmmm-layout's ADR-003, which names loops and
  deletion arcs laid across the reference as the defects readers see in anchored
  figures. At 32 FMMM seeds, in the pipeline's order and shuffled, that holds
  for other draws of MHC class II, E. coli, KIR and yeast, and ADR-006 answers
  it.
- What the default drawings show wrong is something else. Each of these is the
  same in all 64 drawings of its locus, so no seed or order avoids it:
  - **KIV-2**, the gallery's first example (`hprc_kiv2.gfa`, an rGFA cut of 181
    kb). One group of 10 segments off the reference, 105 kb in all, joins the
    reference at 9 places across about 31 kb of it. It draws as a knot over the
    reference under the two deletion arcs, with a 22.2 kb hairpin through an arc
    and its label. In the drawing its feet lie up to 69 px from their middle
    under a reach of 105 px. The repo's own KIV-2 figures, a base-level walk cut
    of the 35 kb repeat, draw it as three clean loops.
  - **AMY1.** Four links join reference segments 16 kb to 113 kb apart with a
    change of strand, beside a 94.2 kb deletion, and three tails of 41 kb to 57
    kb hang from one foot each. The reference closes into a small ring, and a
    link runs along the reference. Which link closes the ring was not
    established.
  - **CFH.** The reference curls into loops at its right end, past the 84.7 kb
    deletion. The graph's only reference-to-reference links are its four
    deletions (84.7 kb, 9.3 kb, 2.2 kb and 1.4 kb). The cause was not
    established.
  - **C4 with 4 samples.** The reference arches over its 32.7 kb deletion. A
    deletion's route is laid out half as long as the reference it skips
    (`layout/deletionRoutes.ts`), so the reference bows to fit.
  - **Yeast chr1.** The 5.6 kb loop rings its junction at seed 1 and four other
    seeds of 32. It crosses the reference at its own foot, half to each side.

## Decision

- This round changes no default drawing, and `standClear` is not widened to
  reach these.
- None of the five was given a fix to judge. They are recorded as the place the
  next round starts, at seed 1, before any work on loops.

## Options tried

- **Turning loops about their feet** (ADR-006) reaches none of them. KIV-2's
  group stands on nine feet, AMY1's ring and CFH's curl are in the reference
  itself, and yeast's ring has its foot inside it.
- **Feet up to half the reach apart**, to take in yeast's ring: 23 more of
  yeast's 32 drawings in the pipeline's order changed and the ring stayed.
- **Mirroring the lesser half of a loop across the reference**, the spike's
  first step, took yeast's ring off the reference and left a creased hook in 4
  of its 5 seeds.
- Inside FMMM, holding the reference, placing finer levels from the seeds and
  scaling the iterations were rejected earlier (graph-fmmm-layout's ADR-002 and
  ADR-003).

## Not tried

- A deletion route longer or shorter than half the reference it skips, for C4's
  arch.
- Drawing AMY1's strand-switching links as arcs, as a deletion's link is, so the
  layout does not pull the reference closed.
- Mirroring a ring that crosses the reference at its own foot and smoothing the
  crease.
- Anything for KIV-2's group or CFH's curl.

## Consequences

- The gallery's screenshots and the README's figures are as they were. The
  README's figures show none of the five.
- A flat reference through a repeat is what the stress engine draws
  (graph-fmmm-layout's ADR-001). Whether FMMM's knot over KIV-2 is the organic
  look to keep or a defect to fix is the owner's call, and it decides whether
  the list above is worked.
- The sweep that showed this renders each locus with `bandage-figure` and sets
  FMMM's `seed` option through a stand-in for `@jbrowse/graph-fmmm-layout` that
  also shuffles the node and link order. Drawings are compared file by file, and
  the pairs that differ are read side by side.

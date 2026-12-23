# ADR-012: A big loop is laid out as the reference is, at the seed that crosses least

**Status:** accepted, 2026-12-23. It extends
[ADR-010](adr-010-fmmm-lays-out-only-what-is-large-enough-to-shape.md)

## Context

- ADR-010 takes small variants off the reference before FMMM runs, but left them
  inside a big loop. C4's two 33 kb loops were 1,391 of the 1,400 nodes FMMM
  laid out, most of them 50 bp or less, and their outlines came out ragged.
- FMMM draws a graph one of a few ways by its seed, and every figure took the
  first.
- `orientToReference` mirrored a drawing so that most points off the reference
  lay below it. A few specks of many points outvoted KIV-2's 68 kb loop, and the
  drawing changed sides as a track panned.
- `standClear` turned a loop whose feet stood within a quarter of its reach. On
  KIV-2's 111 kb loop that is 150 px, and the turn left nine links strung across
  the drawing.

## Decision

- **Loops.** The longest way through a big piece (`src/layout/loopLines.ts`) is
  read as the reference of a contig of its own. What reaches under a tenth of
  its length is hung on its curve, as on the reference. The rest stays with
  FMMM.
- **Points.** FMMM puts a point every 4 px at the fit, where that is more than
  its own 20 units.
- **Seeds.** `src/layout/fewestCrossings.ts` draws up to eight seeds and keeps
  the one that crosses least, the first of equals. It stops at a drawing that
  crosses nowhere, and draws one seed only past 1,000 points.
- **Sides.** The mirror rule weighs a piece by its drawn length times its
  distance from the reference.
- **Feet.** `standClear` turns a loop only where its feet also stand within 15
  px of their middle.

## Options tried

- **Every loop piece under 80 px hung on its loop**, as on the reference. Arms
  of _E. coli_'s loops nearly as long as the loop lay beside it without joining
  it.
- **Every crossing counted**, those at the feet of loops among them. Many lines
  meet there, and the count chose by crossings too small to see: C4 crossed 0.7
  times on average, against 0.3 at the first seed.
- **A point every 6 or 10 px.** RHD crossed more, 2.7 and 3.3 times against 1.8.
- **`iterations: 'scaled'` and quality 4**, at up to 16 seeds on seven loci. No
  knot went.

## Consequences

- Crossings in the finished drawing, as means over 12 copies with the lengths
  off the reference nudged by up to 2%, and how often the drawing changed sides
  over eight pan steps of a twelfth of the window:

| Locus              | Crossings, before | after | Side changes, before | after |
| ------------------ | ----------------- | ----- | -------------------- | ----- |
| KIV-2 (rGFA)       | 2.0               | 0.5   | 3                    | 0     |
| _E. coli_          | 3.7               | 0.9   | 0                    | 0     |
| GSTM1              | 0.7               | 0     | 0                    | 0     |
| CYP2D6             | 0.3               | 0     |                      |       |
| C4                 | 0.2               | 0.3   |                      |       |
| RHD                | 1.6               | 1.7   |                      |       |
| AMY1 (rGFA)        | 1.0               | 1.0   | 1                    | 0     |
| MHC class II, rGFA | 0                 | 0     | 2                    | 0     |
| CFH                | 0                 | 0     | 2                    | 0     |

- C4, CYP2D6, GSTM1 and RHD, whose loops hold hundreds of variants, lay out in
  about half the time. A small graph takes up to eight times FMMM's share, which
  was 0.3 s in all at KIV-2.
- KIV-2's rGFA cut is still a knot, its 33 kb walk cut keeps a tangle at its
  right end, and AMY1 keeps its ring at every seed.
- A reference that passes a segment twice, and a graph with no reference, are
  drawn at one seed, as before.
- Seven loci draw the same to the byte under the stress engine, whose drawings
  the mirror rule also turns.

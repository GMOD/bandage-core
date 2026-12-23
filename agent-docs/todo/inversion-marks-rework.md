---
name: inversion-marks-rework
description:
  A rework of the inversion arrows, on branch inversion-rails-on-main, that puts
  each over the reference some haplotype reads backwards. Held back from release
  for one false arch; what it fixes, and the case to fix first.
---

# The inversion arrows' rework, held back

Branch `inversion-rails-on-main` (232d26c0) works out each stretch from the
graph (`src/turnedStretches.ts`) and checks it against the walks where they are
loaded.

- **Fix first:** fly chr3L:19,447,034-19,501,010 with walks loaded draws a skip
  arch over the inverted stretch 19,472,896-19,475,145, which all 21 haplotypes
  on its link read. `mergeAlike` joins stretches a base or more apart and keeps
  each skip's own end, so `liftTurns` takes `skip.end === lo` for false and
  draws the skip from the wrong side. Add it as a test.
- **What it fixes of what is released:** an arrow over all its link turns, twice
  too long at dog chr11:8.65-10.86 Mb; an inversion with a piece at its
  breakpoint losing its arrow zoomed in, as arabidopsis Chr1:19.58-19.64 Mb does
  at 400 kb; the arch at rice chr6:26.36-26.45 Mb over sequence no haplotype
  lacks.
- **What it costs:** 23 inversions at least half read backwards lose their arrow
  where no walks are loaded, since their files hold one end. The branch's
  `inversion-marks-limits.md` lists them.

Notes and scripts that compare two builds, against the walks and on random
graphs: `ada:~/claude-scratch/inversion-rework/`.

## Faults the release keeps, beside those above

- Dog chr18:11.54-11.63 Mb with walks loaded: the skip arch starts at 11.5405,
  where 15 of its 19 dogs lack 11.603-11.630 alone.
- A small false arch at arabidopsis Chr1:2.4631 Mb.
- Dog chr38:21.780-21.797 Mb, read backwards by 9 of 25, loses its arrow in a
  view of a quarter of the chromosome.
- A figure drawn with no fold step marks no swap: `graphTransform.ts` calls
  `foldedCut`, which marks them, only for a fold.
- A link back along the reference, as a circular rearrangement has, is drawn
  straight under the nodes and can't be told from the reference.
- Swaps are the least tested mark: one is known in the hosted files, at
  arabidopsis Chr1:20.27-21.03 Mb.

## What readers of the release's pictures tripped on, worst first

1. The "inversion" label at arabidopsis Chr1:19.6 Mb on the whole chromosome
   stands about 45 px left of its arrow, as near to "swapped" as to its own. One
   at dog chr38 drifts too.
2. Two neighbouring deletions, as near THO2 at arabidopsis Chr1:8.45 and 8.77
   Mb, draw as the key's swap does.
3. The key lists inversions above "Changes drawn larger than scale", though a
   small one is enlarged: 40 kb drawn about 440 kb wide.
4. The arrow near SKIP on fly chr3R has no label.
5. E. coli at 1 Mb with `--tier 1000`: the key says "under 50 kb" and a shape is
   labelled 114 kb.
6. Dark shapes and large grey arrowheads cover the band in E. coli at 1 Mb.
7. A pggb graph's key says "walks" where others say "haplotypes".
8. The swap label gives neither block's size.

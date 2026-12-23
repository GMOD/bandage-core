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
  too long at dog chr11:8.65-10.86 Mb; arches over the gap between nodes that
  abut, at CTRB1/CTRB2 and FLNA; an inversion with a piece at its breakpoint
  losing its arrow zoomed in, as arabidopsis Chr1:19.58-19.64 Mb does at 400 kb;
  the arch at rice chr6:26.36-26.45 Mb over sequence no haplotype lacks.
- **What it costs:** 23 inversions at least half read backwards lose their arrow
  where no walks are loaded, since their files hold one end. The branch's
  `inversion-marks-limits.md` lists them.

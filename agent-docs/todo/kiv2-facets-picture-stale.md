---
name: kiv2-facets-picture-stale
description:
  The committed img/figure_kiv2_facets.svg is not what the code draws; it is 438
  px high where 40.0.0 and 40.0.1 draw 536. Find what changed it, then redraw.
---

# The KIV-2 facets picture is out of date

`img/figure_kiv2_facets.svg`, last drawn on 2026-12-23 (ff7214d6), is 438 px
high. The same spec draws 536 px high on 40.0.0's code and on 40.0.1's, seen on
2026-12-24. The genes and threads pictures differed only in the version stamp;
the walks picture was not compared.

1. Look at the two side by side and find the commit between 39.0.0 and 40.0.0
   that changed it. If the taller one is worse, that is a fault to fix
2. Redraw all four with `node scripts/render-figures.mjs` after `pnpm build`. CI
   does not draw them, so nothing fails when they go stale

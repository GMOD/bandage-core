---
name: small-site-limit-in-a-force-layout
description:
  Two unmerged branches of 2026-12-22 give a force layout a fixed size under
  which a site is hidden, 3 px in one and 10 px in the other, where main's grows
  with the node's thickness. Neither says which was preferred.
---

# How small a site a force layout hides

main hides a site drawn under 2π node thicknesses, and never less than 3 px
(`smallSitePx`, `src/levelOfDetail.ts`), so thicker nodes hide more of the
graph. Every other layout hides one under 3 px.

- `force-shows-small-sites` (`237bc006`): 3 px, as the other layouts have. Its
  tests of the old rule are not updated
- `force-limit-10px` (`0576064a`): 10 px whatever the thickness, since a shorter
  loop is a speck on the reference. Its tests and `docs/drawing.md` are updated

10 px is the nearer to done, and keeps small sites folded away. It changes
existing force drawings, so draw some loci before and after first. Then land one
and delete both branches with this file.

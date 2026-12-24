---
name: p-lines-differing-only-in-range
description:
  Two P lines that differ only in a range their steps do not span
  (hg#1#ctg:1001-2000 and :5001-6000) draw as one walk row and one lift, since
  rows and lifts group by the name without its range; a test.fails in
  src/pathAnchoring.test.ts states it.
---

# Two P lines that differ only in an unspanned range draw as one walk

Take this up when someone has a file with such names: no real one is known here,
and the fix is wide.

- `src/pathAnchoring.test.ts` states it as a `test.fails`: `hg#1#ctg:1001-2000`
  and `hg#1#ctg:5001-6000` should be two walks, each with its row and its lift.
- `pathVisits` keeps them apart, as `recordWalk` reads them. Walk rows and the
  lift group by `pathOrigin(...).name`, the name without its range, so the two
  draw as one row, and lifting the second is reported as `walk-repeated`.
- The grouping is spread over about 120 calls of `pathOrigin` in 37 files, tests
  included, some in table readers that get no graph to ask, so the fix is not a
  single helper: carry the record name through to where rows and lifts are
  grouped.
- Reading ranges that count from 1, as `samtools faidx` names them, would hide
  this test's case but is ruled out: gfa-to-tabix's ADR 0014 rejects it, and
  `pathRange` in `@gmod/gfa` reads names by the same table. Such a range is part
  of the walk's name, and the walk starts at 0.

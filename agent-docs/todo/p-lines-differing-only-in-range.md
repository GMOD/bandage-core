---
name: p-lines-differing-only-in-range
description:
  Two P lines that differ only in a range their steps do not span
  (hg#1#ctg:1001-2000 and :5001-6000) draw as one walk row and one lift. Read
  ranges that count from 1 first, as samtools writes them; a test.fails in
  src/pathAnchoring.test.ts states the fault.
---

# Two P lines that differ only in an unspanned range draw as one walk

- `src/pathAnchoring.test.ts` states it as a `test.fails`: `hg#1#ctg:1001-2000`
  and `hg#1#ctg:5001-6000` should be two walks, each with its row and its lift.
- `pathVisits` keeps them apart, as `recordWalk` reads them. Walk rows and the
  lift group by `pathOrigin(...).name`, the name without its range, so the two
  draw as one row, and lifting the second is reported as `walk-repeated`.

## Do first: ranges that count from 1

The test's own ranges are not wrong, they count from 1: `1001-2000` names the
1000 bp its steps span. `pathRange` in `@gmod/gfa` takes a range only where end
less start is the path's bp, so it refuses every name `samtools faidx` writes,
and a graph built from such sequences also draws its reference from 0 and not
from its place on the chromosome. Read a range one bp short as counting from 1,
its start less 1; the path's length tells the two forms apart. `pathRange`
follows `read_path_name` in gfa-to-tabix (`src/gfa.rs`), so change the two
together.

This mends the test as written. Give it ranges that fit neither form if the rest
is still to be stated.

## Not now: ranges that fit neither form

The grouping is spread over 85 calls of `pathOrigin` in 27 files, some in table
readers that get no graph to ask, so the fix is not a single helper: carry the
record name through to where rows and lifts are grouped. A P line over
overlapping links is one such case, and
[its start](link-overlaps-not-trimmed.md) is mended more cheaply.

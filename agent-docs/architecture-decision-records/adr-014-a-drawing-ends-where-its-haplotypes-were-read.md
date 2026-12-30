# ADR-014: A drawing ends where its haplotypes were read

**Status:** accepted, 2026-12-29.

## Context

- A cut of a walk file follows a haplotype that turns out of the window. At RHD
  (chr1:25,255,001-25,345,000) nine haplotypes read 25,329,028-25,362,422
  backwards, so the reference was drawn 16.4 kb past where all 464 were read, at
  a width of nine. It read as a stretch nearly everyone lacks.
- A skip with one end outside the region was drawn between two feet inside it:
  86 kb in a 90 kb window of the MHC, from the window's first base. Where a cut
  leaves its other end unread, as at GSTM1 on chr1:109,680,001-109,700,000, it
  was not drawn at all, and 391 haplotypes left the reference unmarked.
- A fold to threads already ended such a skip as a line that never comes down.
  Unfolded drawings, and folds of graphs without walks, did not.

## Decision

- `cutAtRegion` (`src/regionEdge.ts`) ends every graph drawn as nodes. With
  walks, the edge is where the reference's own walk ends, which is what every
  haplotype was read over: `data.region` with `data.context` past each end.
  Without walks it is `data.region` with the `data.context` stated.
- Past the edge nothing is drawn but what leaves by it, in the marks the fold
  has: a skip that never comes down, the tip `continues outside the region`, and
  an inversion's rail that runs on past the drawing.
- Inside the edge no node's length, position or count changes. A node across the
  edge of a graph without walks is cut back to it, and `length` is the part
  inside.
- `clipToWindow`, which drew a stub as long as the fold's threshold of each node
  past the edge, is gone.

## Consequences

- A skip with both ends past the edge is a line from one end of the drawing to
  the other, open at both. With walks, the haplotypes that take it have no walk
  in the cut and are read off its departures, on a fold to threads too
  (`withSkipsOver`). They are counted on the line and in no other node's share.
- A walk that goes out and comes back is two records in the drawn graph. Walk
  rows are read off the graph before its `transform`, which is whole.
- The key gains up to two rows where a skip runs past the edge.

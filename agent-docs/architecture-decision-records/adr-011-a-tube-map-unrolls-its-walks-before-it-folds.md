# ADR-011: A tube map unrolls its walks before it folds

**Status:** accepted, 2026-12-23

## Context

- A tube map draws each node once, so a walk that reads a repeat twice, or a
  stretch backwards, turns back to it. C4 with five haplotypes drew 11,950 px
  wide with 48 turns.
- The fold ran on the same looping graph and could fold little of it: a
  reference that reads a segment twice has a gap in its coordinates, and the
  fold cuts there.

## Decision

- `transform: [{ type: 'unroll' }]` lines the walks up first
  (`src/tubeMap/unroll.ts`). The reference starts a line of nodes. Each further
  walk, those sharing most with it first, takes the heaviest chain by bp that it
  reads in the line's order and on its strands, and its other visits become
  nodes of their own.
- Such a node's `copyOf` says what it copies, where on the reference that lies,
  and whether it is reversed. Its box takes the original's colour and is
  captioned `copy`, `reversed`, or `moved` where no walk through it reads the
  sequence anywhere else.
- It is a step on the graph, in this package. The fold, the merge, the columns
  and the reference axis then see a graph with no repeat and needed no second
  notion of a node, and tubemap-core did not change.
- The fold cuts a detour where what it copies changes, for stretches at or over
  its threshold, so an inverted copy is not lost in the insertion beside it. An
  unrolled graph's chains merge here, by the same rule, and not in tubemap-core.
- It is stated, never a default. A loop is a stronger sign that something odd is
  there, and one box is no longer always one node of the graph.

## Consequences

- C4 with five haplotypes at a 3 kb fold: 11,950 by 780 px to 1,820 by 140, and
  no turn. With all 89: 45,400 by 7,240 px to 13,760 by 900.
- Which copy lines up with which is a choice of the alignment, and in a tandem
  array it is arbitrary. The drawing does not say so.
- The lines depend on the reference.
- A graph with reads is left as it is, since a read aligns to a node and not to
  one copy of it.
- Small variants still make tubes cross. Boxing them in their tubes' own lanes
  was prototyped and needs tubemap-core.
- A box of copies from several places states only the longest stretch it copies.
- A tandem repeat of over 400 copies is slow: 1,000 copies in 50 walks took 17
  s.

# ADR-013: A graph with a reference is drawn level

**Status:** accepted, 2026-12-29. Replaces the default that
[ADR-007](adr-007-the-default-drawings-keep-their-knots.md) kept.

## Context

- JBrowse's graph track states the `stress` engine, and panbandage and ggbandage
  stated none and took `fmmm`, so one region had a level reference in one tool
  and a bent one in the others. A reader wonders which is right.

## Decision

- `layout.engine` left unset is `stress` where the graph has a reference, and
  `fmmm` where it has none (`layoutEngineOf` in `src/pipeline.ts`).
- A reference that passes a segment twice keeps `fmmm` (`rereadsReference`). In
  the syng graphs of C4 and RHD the copies of a repeat share nodes, so the
  reference runs round a ring. `stress` presses that ring into one band where no
  copy can be told from another.
- The engine is the graph's to choose and not in `GRAPH_DEFAULTS`, as the
  default of `threads.reversed` is. The resolved spec names the one drawn.
- No fold is added. A fold changes what the nodes are, and ggbandage's figures
  read them: folded by default, the share of rare sequence at GSTM1 read 0% for
  9%, C4's copies lost their colours and KIV-2's block its letter. The default
  changes how a graph is drawn and never what is in it.

## Consequences

- Figures that state no engine change. `layout: { engine: 'fmmm' }` draws them
  as before.
- Tangled repeats cross more: over seven widths `stress` crossed strokes 22,681
  times at AMY1 against 1,845 (the JBrowse plugin's ADR-048), and ggbandage took
  148 s for it unfolded, against 48 s. Folded it took 8 s.
- `layout.quality` says nothing under `stress`, nor `layout.separation` on a
  graph of one part, and each is named as a fallback.

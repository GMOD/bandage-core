# ADR-009: A lit thread steps off a run it reads the other way

**Status:** accepted, 2026-12-16; an exception to
[ADR-004](adr-004-threads-stay-on-their-nodes.md)

## Context

- An inversion adds no node: a haplotype steps the reference's nodes the other
  way. Its thread lies along the band beside the others, and heads on the nodes
  it reads backwards were its only mark.
- Bows with a crossed hourglass, halos, highlighters, rows of heads and heads of
  two weights were drawn and dropped. Each added marks, and the pictures read as
  noise. The thread lifted off the others, with a few small heads, read best.
- Under FMMM the same step was tried round the outside of the loop. With the
  layout's own lengths kept, it drew 6 of the 16 inversions that a straight
  layout draws, and one or two of those could be read.

## Decision

- `threads.reversed: step` lifts the thread over the run where the layout holds
  the reference straight. Under FMMM, and on any other backward run that gets no
  step, the lane keeps the heads `heads` draws: every lit line shows its own
  direction.
- A step is as long as its run is drawn, however short. A least length of 40 px
  drew GSTT1's 2.2 kb inversion at four times its length.
- Heads are few and one size. Where two threads' heads would touch, the second
  stands further along its own lane, so a head never leaves its line.
- `heads` stays the default, so a host that does not ask for `step` draws as
  before.

## Consequences

- A drawing that does not state `step` is unchanged.
- A host showing FMMM with `step` draws an inversion as `heads` does.
- A step may cross an unlit link.

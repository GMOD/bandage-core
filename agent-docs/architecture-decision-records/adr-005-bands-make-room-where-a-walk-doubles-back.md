# ADR-005: Bands make room where a walk doubles back

**Status:** accepted, 2026-12-01

## Context

- A node's threads lie in a band centred on the node's line
  ([ADR-004](adr-004-threads-stay-on-their-nodes.md)). Round a loop narrower
  than the band, the threads on the loop's inside run past its middle and over
  the threads of its other side.
- On the C4 syng graph at 750 × 550 px with grch38, HG01978#2, HG02622#1,
  HG00438#2 and HG01952#1 lifted, seven threads go round the HERV-K loop, which
  is about 22 px across under a 47 px band. HG00438#2's thread crossed itself
  inside the loop, and HG01978#2's three drew as one stroke.
- In `walkThreads.test.ts`, the threads of a loop 6 units across and 24 long,
  drawn at 1 px a unit under an 11.5 px band, ran 89% of the way from the loop's
  outline to its middle.

## Decision

- Where a walk doubles back beside itself nearer than its bands are wide, each
  of the two stretches keeps half the room between them, and its band moves off
  its node, away from the other stretch, by what its threads on that side lack
  (`bandShifts` in `src/renderer/walkLanes.ts`).
- Two stretches count when they head against each other, lie side by side and
  not one after the other, and lie further apart along the walk than across the
  page. A stretch the walk steps a second time, as the arm of a palindrome, is
  one band and makes no room for itself.
- All the walks on a node move together, by the largest shift any of them asks
  for there, so the threads keep their order.
- `easeOffsets` scales a band's offsets by the turning radius over how far its
  threads reach on the inside of the turn, where the line turns tighter than
  that. It read half the whole band before, which would squeeze a band moved to
  the outside of a turn.

## Options tried

- **Shorter normals round a small loop.** A node's normal is square to the line
  from 12 px before it to 12 px after it along the walk, or a band either way
  where that is more. Round a loop shorter than that, every node gets much the
  same normal, and the threads draw as copies of the loop set to one side of it.
  Shrinking the reach until its two ends lay at least 0.7 of the way apart that
  the walk runs between them turned the normals with the loop, and threads on an
  8 px round loop went from 89% to 54% of the way to its middle. Six tests of
  `threadsFollowInk.test.ts` then failed, each a thread on the C4 graph folding
  back on its walk, along with "a thread runs the way its walk does, even round
  a hairpin's inside", so the change was dropped.

## Consequences

- On the C4 graph above, the seven threads go round the HERV-K loop apart, and
  none crosses itself. The test loop's threads run 37% of the way to its middle,
  the width of the innermost thread.
- A thread still lies no further from its node than the band is wide, as ADR-004
  has it, since a band moves at most half its width.
- A loop under about 10 px across draws its threads bunched over it, as before.
  Its normals do not turn with it, so there is no side to move a band to.
- `figureData` of the RHD syng graph at 1200 × 800 px with four walks lifted
  takes 1.2 to 1.3 s with and without the shifts.

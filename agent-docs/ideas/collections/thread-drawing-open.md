---
name: thread-drawing-open
description:
  Four open problems of thread drawing - threads crossing where a band splits
  (would reopen ADR-003), bunching round small loops, the innermost thread
  closing to a point, and rings of long nodes drawn as polygons.
---

# Thread drawing: open problems

Found by 2026-12-02 (18.2.0) and still open on 2026-12-14. None is being worked
on.

## Threads of different walks cross where a band splits

- Walks stack in lifted order on every node
  ([ADR-003](../../architecture-decision-records/adr-003-slot-order-stays-walk-order.md)),
  so where a band splits and a walk heads to the far side of another, their
  threads cross.
- Ordering each shared stretch from its own two ends put the forced swaps in the
  open band more often than at a junction (ADR-003's trial).
- Not tried: crossing minimisation over the whole lifted graph, as in metro-line
  layout, choosing every stretch's order together and placing each forced swap
  at a junction.
- ggbandage's `syng_copies` gallery figure (C4 syng graph, five walks lifted,
  19.0.0) shows it where the ring's bands meet the two tails: orange threads cut
  across green, purple and blue, with sharp hooks in several threads.

## Threads bunch round a loop under about 10 px across

- Round such a loop every node gets much the same normal, so there is no side to
  move a band to
  ([ADR-005](../../architecture-decision-records/adr-005-bands-make-room-where-a-walk-doubles-back.md)).
- Shortening the normals' reach round small loops turned them with the loop but
  made threads on the C4 syng graph fold back on their walks. ADR-005's options
  section has the numbers.

## The innermost thread round a narrow loop closes to a point

- In the same `syng_copies` figure, seven threads go round the 22 px HERV-K
  loop. The innermost, HG00438#2's green, does not follow the loop: its two
  limbs close to a point inside the purple thread, and on the way out it crosses
  the two purple threads that pass the loop by.

## Rings of a few long nodes draw as polygons

- A synthetic tandem repeat shows it at 18.2.0: 6 kb flanks either side of a 4
  kb unit cut into eight nodes with three 1 bp bubbles, walked once, twice, four
  and eight times, force layout at 900 × 500 px. The reference's two threads
  inside the ring run as straight segments between nodes and cross at the
  corners, where the outer bands round the ring smoothly.
- Not seen on the C4 syng graph, whose nodes are at most 63 bp, or in the
  `syng_rhd` gallery figure. The synthetic graphs came from a scratch script and
  are not in the repo.

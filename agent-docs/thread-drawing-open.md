# Thread drawing: open problems

Status on 2026-12-02, after 18.2.0. None of these is being worked on.

## Threads of different walks cross where a band splits

- Walks stack in lifted order on every node
  ([decision 2](../docs/adr/0002-slot-order-stays-walk-order.md)), so where a
  band splits and a walk heads to the far side of another, their threads cross.
- Ordering each shared stretch from its own two ends put the forced swaps in the
  open band more often than at a junction (decision 2's trial).
- Not tried: crossing minimisation over the whole lifted graph, as in metro-line
  layout, choosing every stretch's order together and placing each forced swap
  at a junction.

## Threads bunch round a loop under about 10 px across

- Round such a loop every node gets much the same normal, so there is no side to
  move a band to
  ([decision 4](../docs/adr/0004-bands-make-room-where-a-walk-doubles-back.md)).
- Shortening the normals' reach round small loops turned them with the loop but
  made threads on the C4 syng graph fold back on their walks. Decision 4's
  options section has the numbers.

## Rings of a few long nodes draw as polygons

- A synthetic tandem repeat shows it at 18.2.0: 6 kb flanks either side of a 4
  kb unit cut into eight nodes with three 1 bp bubbles, walked once, twice, four
  and eight times, force layout at 900 × 500 px. The reference's two threads
  inside the ring run as straight segments between nodes and cross at the
  corners, where the outer bands round the ring smoothly.
- Not seen on the C4 syng graph, whose nodes are at most 63 bp, or in the
  `syng_rhd` gallery figure. The synthetic graphs came from a scratch script and
  are not in the repo.

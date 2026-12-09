import { recordWalk } from './pathAnchoring'

import type { PathVisits } from './pathVisits'
import type { GraphPath } from './types'

// The visit each step of each record makes, as an index into the visits'
// columns, -1 where none is filed: what `PathVisits.replay` answers for the
// records' steps taken in order. A graph files a segment's visits in the order
// its records step it, so one cursor per segment reads them when `records` is
// every record in path order. A segment where a visit met that way is another
// walk's, or where there is none left, has them in some other order, and its
// steps are replayed instead, each walk's visits there searched for.
export function stepVisits(
  visits: PathVisits,
  records: readonly Pick<GraphPath, 'name' | 'nodeIds'>[],
  segmentOf: (id: string) => string | undefined,
) {
  const { offsets, path } = visits
  const slots = new Map<string, number>()
  const slotOf = (id: string) => {
    let slot = slots.get(id)
    if (slot === undefined) {
      const segment = segmentOf(id)
      slot = segment === undefined ? -1 : visits.slot(segment)
      slots.set(id, slot)
    }
    return slot
  }
  const walks = records.map(record =>
    visits.pathIndex(recordWalk(visits, record.name)),
  )
  const cursor = offsets.slice()
  const outOfOrder = new Uint8Array(visits.size)
  const steps = records.map(({ nodeIds }, r) => {
    const walk = walks[r]!
    const at = new Int32Array(nodeIds.length).fill(-1)
    if (walk >= 0) {
      for (let i = 0; i < nodeIds.length; i++) {
        const slot = slotOf(nodeIds[i]!)
        if (slot >= 0) {
          const next = cursor[slot]!++
          if (next < offsets[slot + 1]! && path[next] === walk) {
            at[i] = next
          } else {
            outOfOrder[slot] = 1
          }
        }
      }
    }
    return at
  })
  if (outOfOrder.includes(1)) {
    const next = visits.replay()
    records.forEach(({ nodeIds }, r) => {
      const walk = walks[r]!
      const at = steps[r]!
      for (let i = 0; i < nodeIds.length; i++) {
        const slot = slotOf(nodeIds[i]!)
        if (slot >= 0 && outOfOrder[slot]) {
          at[i] = next(slot, walk)
        }
      }
    })
  }
  return steps
}

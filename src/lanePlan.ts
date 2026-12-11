import { isBackbone } from './anchoredNodes'
import { maxOf } from './util/minMax'

import type { Graph } from './types'

// of the reference's bp: a walk away for less keeps its place in the band
const HELD_SHARE = 1 / 20

interface PlannedWalk {
  route: readonly (readonly string[])[]
}

type Slots = Map<string, Map<number, number>>

function sideBySide(lanes: Iterable<number>) {
  const sorted = [...lanes].sort((a, b) => a - b)
  return new Map(sorted.map((lane, k) => [lane, k - (sorted.length - 1) / 2]))
}

// how many lanes wide a node's slots reach
const slotsWide = (slots: ReadonlyMap<number, number>) =>
  2 * Math.max(0, maxOf([...slots.values()].map(Math.abs))) + 1

// The reference nodes a walk keeps a place on: those it visits, and each run
// of those it does not that is shorter than `held` bp, a gap between its
// records or before its start or after its end as much as a departure
function keptOn(
  order: readonly string[],
  visited: ReadonlySet<string>,
  bp: (id: string) => number,
  held: number,
) {
  const kept = new Set<string>()
  let run: string[] = []
  const close = () => {
    if (run.reduce((sum, id) => sum + bp(id), 0) < held) {
      for (const id of run) {
        kept.add(id)
      }
    }
    run = []
  }
  for (const id of order) {
    if (visited.has(id)) {
      close()
      kept.add(id)
    } else {
      run.push(id)
    }
  }
  close()
  return kept
}

// Each stretch of a walk off the reference, with the reference node whose
// place it carries: the one it leaves from, or at its start the one it joins
function armsOf(route: PlannedWalk['route'], at: ReadonlyMap<string, number>) {
  const arms: { ids: string[]; anchor: string | undefined }[] = []
  let from: string | undefined
  let arm: string[] = []
  for (const id of route.flat()) {
    if (at.has(id)) {
      if (arm.length > 0) {
        arms.push({ ids: arm, anchor: from ?? id })
      }
      from = id
      arm = []
    } else {
      arm.push(id)
    }
  }
  if (arm.length > 0) {
    arms.push({ ids: arm, anchor: from })
  }
  return arms
}

function armSlots(
  lanes: ReadonlyMap<number, number | undefined>,
): Map<number, number> {
  const anchored = [...lanes.values()]
  const apart = anchored.every(
    (slot, i) =>
      slot !== undefined &&
      anchored.every((other, j) => j === i || Math.abs(slot - other!) >= 1),
  )
  return apart
    ? new Map([...lanes].map(([lane, slot]) => [lane, slot!]))
    : sideBySide(lanes.keys())
}

// Each flat lane's slot on each node, in lanes from the band's middle, the
// walks side by side in lift order: a lane moves only where some walk is off
// the reference for long, and a short arm carries its walk's slot. `wide` is
// how many lanes a node's outline clears: its own, or a wider neighbour's on
// the reference, whose lanes ease onto it
export function lanePlan(graph: Graph, walks: readonly PlannedWalk[]) {
  const order = graph.nodes
    .filter(isBackbone)
    .sort((a, b) => a.stable.start - b.stable.start)
    .map(node => node.id)
  return order.length > 0 ? planAlong(graph, walks, order) : undefined
}

function planAlong(
  graph: Graph,
  walks: readonly PlannedWalk[],
  order: readonly string[],
) {
  const at = new Map(order.map((id, i) => [id, i]))
  const length = new Map(graph.nodes.map(node => [node.id, node.length]))
  const bp = (id: string) => length.get(id) ?? 0
  const held = order.reduce((sum, id) => sum + bp(id), 0) * HELD_SHARE
  const on = new Map<string, Set<number>>()
  walks.forEach((walk, lane) => {
    const visited = new Set(walk.route.flat().filter(id => at.has(id)))
    for (const id of keptOn(order, visited, bp, held)) {
      on.set(id, (on.get(id) ?? new Set()).add(lane))
    }
  })
  const slots: Slots = new Map(
    [...on].map(([id, lanes]) => [id, sideBySide(lanes)]),
  )
  const armLanes = new Map<string, Map<number, number | undefined>>()
  walks.forEach((walk, lane) => {
    for (const { ids, anchor } of armsOf(walk.route, at)) {
      const short = ids.reduce((sum, id) => sum + bp(id), 0) < held
      const slot = short && anchor ? slots.get(anchor)?.get(lane) : undefined
      for (const id of ids) {
        const lanes = armLanes.get(id) ?? new Map<number, number | undefined>()
        armLanes.set(id, lanes.set(lane, slot))
      }
    }
  })
  for (const [id, lanes] of armLanes) {
    slots.set(id, armSlots(lanes))
  }
  const wide = new Map(
    [...slots].map(([id, own]) => {
      const i = at.get(id)
      const beside =
        i === undefined
          ? []
          : [order[i - 1], order[i + 1]].flatMap(n => n ?? [])
      return [
        id,
        Math.max(
          slotsWide(own),
          maxOf(
            beside.map(n => {
              const theirs = slots.get(n)
              return theirs ? slotsWide(theirs) : 0
            }),
          ),
        ),
      ]
    }),
  )
  return { slots, wide }
}

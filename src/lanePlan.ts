import { isBackbone } from './anchoredNodes'

import type { Graph } from './types'

// of the reference's bp: a walk away for less keeps its place in the band
export const HELD_SHARE = 1 / 20

interface PlannedWalk {
  route: readonly (readonly string[])[]
}

interface Departure {
  skipped: string[]
  arm: string[]
  from: string
}

function departures(
  route: PlannedWalk['route'],
  at: ReadonlyMap<string, number>,
  order: readonly string[],
) {
  const found: Departure[] = []
  for (const piece of route) {
    let from: string | undefined
    let arm: string[] = []
    for (const id of piece) {
      const i = at.get(id)
      const last = from === undefined ? undefined : at.get(from)
      if (i === undefined) {
        arm.push(id)
      } else {
        if (from !== undefined && last !== undefined) {
          const lo = Math.min(last, i)
          const hi = Math.max(last, i)
          if (arm.length > 0 || hi - lo > 1) {
            found.push({ skipped: order.slice(lo + 1, hi), arm, from })
          }
        }
        from = id
        arm = []
      }
    }
  }
  return found
}

function sideBySide(lanes: Iterable<number>) {
  const sorted = [...lanes].sort((a, b) => a - b)
  return new Map(sorted.map((lane, k) => [lane, k - (sorted.length - 1) / 2]))
}

// Each flat lane's slot on each node, in lanes from the band's middle, the
// walks side by side in lift order: a lane moves only where some walk leaves
// the reference for long, and a short arm carries its walk's slot
export function lanePlan(graph: Graph, walks: readonly PlannedWalk[]) {
  const reference = graph.nodes
    .filter(isBackbone)
    .sort((a, b) => a.stable.start - b.stable.start)
  const order = reference.map(node => node.id)
  const at = new Map(order.map((id, i) => [id, i]))
  const length = new Map(graph.nodes.map(node => [node.id, node.length]))
  const bpOf = (ids: readonly string[]) =>
    ids.reduce((sum, id) => sum + (length.get(id) ?? 0), 0)
  const held = bpOf(order) * HELD_SHARE
  const on = new Map<string, Set<number>>()
  const anchored = new Map<string, Map<number, string>>()
  const add = (id: string, lane: number) => {
    const lanes = on.get(id) ?? new Set<number>()
    lanes.add(lane)
    on.set(id, lanes)
  }
  walks.forEach((walk, lane) => {
    for (const id of walk.route.flat()) {
      if (at.has(id)) {
        add(id, lane)
      }
    }
    for (const { skipped, arm, from } of departures(walk.route, at, order)) {
      if (Math.max(bpOf(skipped), bpOf(arm)) < held) {
        for (const id of skipped) {
          add(id, lane)
        }
        for (const id of arm) {
          const anchors = anchored.get(id) ?? new Map<number, string>()
          anchors.set(lane, skipped[0] ?? from)
          anchored.set(id, anchors)
        }
      }
    }
  })
  const slots = new Map<string, Map<number, number>>()
  for (const [id, lanes] of on) {
    slots.set(id, sideBySide(lanes))
  }
  walks.forEach((walk, lane) => {
    for (const id of walk.route.flat()) {
      if (!at.has(id) && !anchored.get(id)?.has(lane)) {
        add(id, lane)
      }
    }
  })
  for (const [id, lanes] of on) {
    if (!at.has(id)) {
      slots.set(id, sideBySide(lanes))
    }
  }
  for (const [id, anchors] of anchored) {
    const own = slots.get(id) ?? new Map<number, number>()
    for (const [lane, anchor] of anchors) {
      own.set(lane, slots.get(anchor)?.get(lane) ?? 0)
    }
    slots.set(id, own)
  }
  return reference.length > 0 ? slots : undefined
}

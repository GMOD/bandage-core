import { isBackbone } from '../anchoredNodes'
import { buildNeighbors } from '../referenceSpan'
import { maxOf, minOf } from '../util/minMax'
import { fitRoom } from './fitAssumptions'

import type { Graph, NodeSegment } from '../types'
import type { FitSize } from './fitAssumptions'

interface Point {
  x: number
  y: number
}

type Positions = Record<string, NodeSegment[]>

const TOUCHING_PX = 5
const SHORTEST_SEEN_PX = 14
const FEET_APART_SHARE_OF_REACH = 0.25
const FOOT_SHARE_OF_REACH = 0.25
const STRADDLES_FOOT_SHARE_OF_REACH = 0.3
const FEWEST_TOUCHES_SEEN = 3
const NEAR_IN_TOUCHING_WIDTHS = 3
const TOUCH_WEIGHT = 4
const TURNS = Array.from({ length: 23 }, (_, i) => {
  const k = Math.floor(i / 2) + 1
  return ((i % 2 === 0 ? k : -k) * Math.PI) / 12
})
const REFERENCE = -1

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

const nearestEnd = (line: readonly Point[], to: Point) =>
  distance(line[0]!, to) <= distance(line.at(-1)!, to) ? line[0]! : line.at(-1)!

const mean = (points: readonly Point[]) => ({
  x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
  y: points.reduce((sum, p) => sum + p.y, 0) / points.length,
})

function sampled(line: readonly Point[], step: number) {
  return line.flatMap((b, i) => {
    const a = line[i - 1] ?? b
    const steps = Math.max(1, Math.ceil(distance(a, b) / step))
    return Array.from({ length: i === 0 ? 1 : steps }, (_, k) => {
      const t = i === 0 ? 0 : (k + 1) / steps
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
    })
  })
}

const turned = (p: NodeSegment, about: Point, angle: number) => {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  return {
    ...p,
    x: about.x + (p.x - about.x) * cos - (p.y - about.y) * sin,
    y: about.y + (p.x - about.x) * sin + (p.y - about.y) * cos,
  }
}

class Ink {
  private cells = new Map<string, { p: Point; owner: number }[]>()

  constructor(private cell: number) {}

  private key(x: number, y: number) {
    return `${Math.floor(x / this.cell)},${Math.floor(y / this.cell)}`
  }

  add(owner: number, points: readonly Point[]) {
    for (const p of points) {
      const key = this.key(p.x, p.y)
      const cell = this.cells.get(key)
      if (cell) {
        cell.push({ p, owner })
      } else {
        this.cells.set(key, [{ p, owner }])
      }
    }
  }

  remove(owner: number) {
    for (const [key, cell] of this.cells) {
      if (cell.some(e => e.owner === owner)) {
        this.cells.set(
          key,
          cell.filter(e => e.owner !== owner),
        )
      }
    }
  }

  near(p: Point, owner: number, radius: number) {
    const reach = Math.ceil(radius / this.cell)
    const offsets = Array.from({ length: 2 * reach + 1 }, (_, i) => i - reach)
    return offsets.some(dx =>
      offsets.some(dy =>
        (
          this.cells.get(
            this.key(p.x + dx * this.cell, p.y + dy * this.cell),
          ) ?? []
        ).some(e => e.owner !== owner && distance(e.p, p) < radius),
      ),
    )
  }
}

function offReferenceGroups(graph: Graph, positions: Positions) {
  const off = new Set(
    graph.nodes.filter(n => !isBackbone(n) && positions[n.id]).map(n => n.id),
  )
  const neighbours = buildNeighbors(graph)
  const grouped = new Set<string>()
  return [...off].flatMap(start => {
    const members = grouped.has(start) ? [] : [start]
    const feet: Point[] = []
    grouped.add(start)
    for (const id of members) {
      for (const n of neighbours.get(id) ?? []) {
        const line = positions[n]
        if (off.has(n)) {
          if (!grouped.has(n)) {
            grouped.add(n)
            members.push(n)
          }
        } else if (line) {
          const own = positions[id]!
          feet.push(
            nearestEnd(line, nearestEnd(own, nearestEnd(line, own[0]!))),
          )
        }
      }
    }
    return members.length > 0 && feet.length > 0 ? [{ members, feet }] : []
  })
}

// Each loop or tail on a single foot that lies over other ink is turned about
// that foot, its shape kept, to where it touches least (ADR-006)
export function standClear(
  graph: Graph,
  positions: Positions,
  otherInk: readonly (readonly Point[])[],
  fit: FitSize,
) {
  const all = Object.values(positions).flat()
  const room = fitRoom(fit)
  const pxPerUnit = Math.min(
    room.width / (maxOf(all.map(p => p.x)) - minOf(all.map(p => p.x)) || 1),
    room.height / (maxOf(all.map(p => p.y)) - minOf(all.map(p => p.y)) || 1),
  )
  const clear = TOUCHING_PX / pxPerUnit
  const groups = offReferenceGroups(graph, positions).map((g, index) => {
    const about = mean(g.feet)
    const points = g.members.flatMap(id => sampled(positions[id]!, clear))
    return {
      ...g,
      index,
      about,
      reach: maxOf(points.map(p => distance(p, about))),
      spread: maxOf(g.feet.map(f => distance(f, about))),
      lean: distance(mean(points), about),
    }
  })
  const owner = new Map(
    groups.flatMap(g => g.members.map(id => [id, g.index] as const)),
  )
  const ink = new Ink(clear)
  const placed = { ...positions }
  for (const [id, line] of Object.entries(placed)) {
    ink.add(owner.get(id) ?? REFERENCE, sampled(line, clear / 2))
  }
  for (const line of otherInk) {
    ink.add(REFERENCE, sampled(line, clear / 2))
  }
  const standing = groups
    .filter(
      g =>
        g.reach * pxPerUnit >= SHORTEST_SEEN_PX &&
        g.spread <= FEET_APART_SHARE_OF_REACH * g.reach &&
        g.lean >= STRADDLES_FOOT_SHARE_OF_REACH * g.reach,
    )
    .sort((a, b) => b.reach - a.reach)
  for (const g of standing) {
    const foot = Math.max(2 * clear, FOOT_SHARE_OF_REACH * g.reach)
    const costOf = (at: NodeSegment[][]) => {
      const points = at
        .flatMap(line => sampled(line, clear / 2))
        .filter(p => distance(p, g.about) > foot)
      const touches = points.filter(p => ink.near(p, g.index, clear)).length
      return {
        at,
        touches,
        cost:
          TOUCH_WEIGHT * touches +
          points.filter(p =>
            ink.near(p, g.index, NEAR_IN_TOUCHING_WIDTHS * clear),
          ).length,
      }
    }
    const lines = g.members.map(id => placed[id]!)
    const now = costOf(lines)
    const best =
      now.touches < FEWEST_TOUCHES_SEEN
        ? now
        : TURNS.map(turn =>
            costOf(lines.map(line => line.map(p => turned(p, g.about, turn)))),
          ).reduce((a, b) => (b.cost < a.cost ? b : a))
    if (best.touches < now.touches && best.cost < now.cost) {
      ink.remove(g.index)
      g.members.forEach((id, i) => {
        const line = best.at[i]!
        placed[id] = line
        ink.add(g.index, sampled(line, clear / 2))
      })
    }
  }
  return placed
}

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
// and in px at the fit. Turning a loop pulls its links off feet that stand apart:
// feet 150 px apart under KIV-2's 111 kb loop passed the share, and nine links
// were left strung across the drawing
const FEET_APART_PX = 15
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
const APART = 0
const NEAR = 1
const TOUCHING = 2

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

// The points that stand at least `apart` from every one kept before them. A 47 kb
// insertion at KIR is thousands of nodes, most of whose bends stand under a px
// apart, and each was weighed at every turn
function thinned(points: readonly Point[], apart: number) {
  const cells = new Map<number, Map<number, Point[]>>()
  return points.filter(p => {
    const x = Math.floor(p.x / apart)
    const y = Math.floor(p.y / apart)
    const crowded = [-1, 0, 1].some(dx =>
      [-1, 0, 1].some(dy =>
        cells
          .get(x + dx)
          ?.get(y + dy)
          ?.some(q => distance(p, q) < apart),
      ),
    )
    if (!crowded) {
      const column = cells.get(x) ?? new Map<number, Point[]>()
      cells.set(x, column)
      column.set(y, [...(column.get(y) ?? []), p])
    }
    return !crowded
  })
}

const turned = <P extends Point>(p: P, about: Point, angle: number): P => {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  return {
    ...p,
    x: about.x + (p.x - about.x) * cos - (p.y - about.y) * sin,
    y: about.y + (p.x - about.x) * sin + (p.y - about.y) * cos,
  }
}

interface Mark {
  p: Point
  owner: number
}

class Ink {
  private columns = new Map<number, Map<number, Mark[]>>()
  private cellsOf = new Map<number, Set<Mark[]>>()

  constructor(private cell: number) {}

  private cellAt(cx: number, cy: number) {
    const column = this.columns.get(cx) ?? new Map<number, Mark[]>()
    const cell = column.get(cy) ?? []
    this.columns.set(cx, column)
    column.set(cy, cell)
    return cell
  }

  add(owner: number, points: readonly Point[]) {
    const cells = this.cellsOf.get(owner) ?? new Set<Mark[]>()
    this.cellsOf.set(owner, cells)
    for (const p of points) {
      const cell = this.cellAt(
        Math.floor(p.x / this.cell),
        Math.floor(p.y / this.cell),
      )
      cell.push({ p, owner })
      cells.add(cell)
    }
  }

  remove(owner: number) {
    for (const cell of this.cellsOf.get(owner) ?? []) {
      let kept = 0
      for (const mark of cell) {
        if (mark.owner !== owner) {
          cell[kept] = mark
          kept++
        }
      }
      cell.length = kept
    }
    this.cellsOf.delete(owner)
  }

  private leastSeen(
    p: Point,
    owner: number,
    rings: { from: number; to: number },
    enough: number,
  ) {
    const cx = Math.floor(p.x / this.cell)
    const cy = Math.floor(p.y / this.cell)
    let least = Infinity
    for (let dx = -rings.to; dx <= rings.to && least >= enough; dx++) {
      const column = this.columns.get(cx + dx)
      for (let dy = -rings.to; dy <= rings.to && least >= enough; dy++) {
        const cell =
          Math.max(Math.abs(dx), Math.abs(dy)) >= rings.from
            ? (column?.get(cy + dy) ?? [])
            : []
        for (let i = 0; i < cell.length && least >= enough; i++) {
          const mark = cell[i]!
          least =
            mark.owner === owner ? least : Math.min(least, distance(mark.p, p))
        }
      }
    }
    return least
  }

  closeness(p: Point, owner: number, touching: number, near: number) {
    const beside = Math.ceil(touching / this.cell)
    const close = this.leastSeen(p, owner, { from: 0, to: beside }, touching)
    const least =
      close < near
        ? close
        : this.leastSeen(
            p,
            owner,
            { from: beside + 1, to: Math.ceil(near / this.cell) },
            near,
          )
    return least < touching ? TOUCHING : least < near ? NEAR : APART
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
    // in one order however the file's links run, since which of two crowded
    // points `thinned` keeps can tip whether a loop is turned
    return members.length > 0 && feet.length > 0
      ? [{ members: members.toSorted(), feet }]
      : []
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
  const inkOf = (lines: readonly (readonly Point[])[]) =>
    thinned(
      lines.flatMap(line => sampled(line, clear / 2)),
      // no nearer than `sampled` puts the points of a line drawn in long strokes
      clear / 4,
    )
  const groups = offReferenceGroups(graph, positions).map((g, index) => {
    const about = mean(g.feet)
    const points = inkOf(g.members.map(id => positions[id]!))
    return {
      ...g,
      index,
      about,
      points,
      reach: maxOf(points.map(p => distance(p, about))),
      spread: maxOf(g.feet.map(f => distance(f, about))),
      lean: distance(mean(points), about),
    }
  })
  const grouped = new Set(groups.flatMap(g => g.members))
  const ink = new Ink(clear)
  const placed = { ...positions }
  for (const g of groups) {
    ink.add(g.index, g.points)
  }
  ink.add(
    REFERENCE,
    inkOf([
      ...Object.entries(placed).flatMap(([id, line]) =>
        grouped.has(id) ? [] : [line],
      ),
      ...otherInk,
    ]),
  )
  const standing = groups
    .filter(
      g =>
        g.reach * pxPerUnit >= SHORTEST_SEEN_PX &&
        g.spread <= FEET_APART_SHARE_OF_REACH * g.reach &&
        g.spread * pxPerUnit <= FEET_APART_PX &&
        g.lean >= STRADDLES_FOOT_SHARE_OF_REACH * g.reach,
    )
    .sort((a, b) => b.reach - a.reach)
  for (const g of standing) {
    const foot = Math.max(2 * clear, FOOT_SHARE_OF_REACH * g.reach)
    const away = g.points.filter(p => distance(p, g.about) > foot)
    const costOf = (turn: number, under: number) => {
      let touches = 0
      let cost = 0
      for (let i = 0; i < away.length && cost < under; i++) {
        const closeness = ink.closeness(
          turned(away[i]!, g.about, turn),
          g.index,
          clear,
          NEAR_IN_TOUCHING_WIDTHS * clear,
        )
        touches += closeness === TOUCHING ? 1 : 0
        cost +=
          closeness === TOUCHING ? TOUCH_WEIGHT + 1 : closeness === NEAR ? 1 : 0
      }
      return { turn, touches, cost }
    }
    const now = costOf(0, Infinity)
    const best =
      now.touches < FEWEST_TOUCHES_SEEN
        ? now
        : TURNS.reduce((least, turn) => {
            const turnedTo = costOf(turn, least.cost)
            return turnedTo.cost < least.cost ? turnedTo : least
          }, now)
    if (best.touches < now.touches) {
      const swung = <P extends Point>(p: P) => turned(p, g.about, best.turn)
      ink.remove(g.index)
      ink.add(g.index, g.points.map(swung))
      for (const id of g.members) {
        placed[id] = placed[id]!.map(swung)
      }
    }
  }
  return placed
}

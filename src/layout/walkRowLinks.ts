import { pairWalks, stepGap } from '@gmod/gfa-tabix/pairs'

import { addTo, pushTo } from '../util/groups'

import type { WalkRow, WalkVisit } from './walkRows'
import type { PairedWalk, WalkChain } from '@gmod/gfa-tabix/pairs'

// A ribbon between row `row` and the row below it: bar offsets a0..a1 on the
// upper row walk the same nodes as b0..b1 on the lower, `b0 > b1` where the
// lower row walks them backwards
export interface WalkRowLink {
  row: number
  a0: number
  a1: number
  b0: number
  b1: number
  // the two stretches lie on separate paths, and no ribbon joins them
  apart?: true
}

// A stretch of row `row`'s bar through block `block`, 0 for the block with
// the most bp over every row
export interface WalkRowBlock {
  row: number
  start: number
  bp: number
  block: number
}

interface Bar {
  visits: WalkVisit[]
  // each node's offsets along the bar, one per visit, ascending as the bar's
  // visits are
  offsets: Map<string, number[]>
  lengths: Map<string, number>
}

const needsRoutes = (row: WalkRow) => (row.unloadedBp ?? 0) > 0

/**
 * How many rows ribbons, shared blocks and the shared order leave out for
 * holding steps the cut did not load, whose nodes they cannot compare: a host
 * loads those rows' walks before relying on these
 */
export function rowsNeedingRoutes(rows: WalkRow[]) {
  return rows.filter(needsRoutes).length
}

const cutShort = (row: WalkRow) => !row.complete && !needsRoutes(row)

/**
 * How many rows ribbons, shared blocks and the shared order leave out for
 * holding a walk that does not cross the window from one side to the other
 */
export function rowsCutShort(rows: WalkRow[]) {
  return rows.filter(cutShort).length
}

/** Whether ribbons, shared blocks and the shared order leave a row out */
export const leftOutOfComparing = (row: WalkRow) =>
  !row.complete || needsRoutes(row)

// A row cut from one flank, without visits, or with steps not loaded has no
// bar to compare
export function barOf(row: WalkRow): Bar | undefined {
  if (!row.visits || leftOutOfComparing(row)) {
    return undefined
  }
  const offsets = new Map<string, number[]>()
  const lengths = new Map<string, number>()
  for (const { node, start, bp } of row.visits) {
    if (!lengths.has(node)) {
      lengths.set(node, bp)
    }
    pushTo(offsets, node, start)
  }
  return { visits: row.visits, offsets, lengths }
}

// How far apart two shared stretches may lie and still join, by default a
// 2000th of the longest bar
export function ribbonJoin(rows: WalkRow[]) {
  return rows.reduce((most, r) => Math.max(most, r.bp), -Infinity) / 2000
}

// A bar as the shared order compares it
interface ComparedBar {
  // the bp of the nodes every bar walks exactly once, which any two bars share
  commonBp: number
  // how often it walks each other node
  visits: Map<string, number>
  lengths: Map<string, number>
}

function comparedBars(bars: (Bar | undefined)[]) {
  const held = bars.flatMap(bar => (bar ? [bar] : []))
  const walkedOnceBy = new Map<string, number>()
  for (const { offsets } of held) {
    for (const [id, at] of offsets) {
      if (at.length === 1) {
        walkedOnceBy.set(id, (walkedOnceBy.get(id) ?? 0) + 1)
      }
    }
  }
  const compared = ({ offsets, lengths }: Bar) => {
    const visits = new Map<string, number>()
    let commonBp = 0
    for (const [id, at] of offsets) {
      if (walkedOnceBy.get(id) === held.length) {
        commonBp += lengths.get(id)!
      } else {
        visits.set(id, at.length)
      }
    }
    return { commonBp, visits, lengths }
  }
  return bars.map(bar => bar && compared(bar))
}

function sharedBp(a: ComparedBar, b: ComparedBar) {
  let bp = a.commonBp
  for (const [id, visits] of a.visits) {
    const other = b.visits.get(id)
    if (other) {
      bp += a.lengths.get(id)! * Math.min(visits, other)
    }
  }
  return bp
}

/**
 * The first row, then each row after the one it shares the most sequence
 * with, so neighbours share as much as they can. A row with no bar is passed
 * over when comparing.
 */
export function sharedRowOrder(rows: WalkRow[]) {
  const bars = comparedBars(rows.map(barOf))
  const order = rows.length > 0 ? [0] : []
  const rest = bars.map((_, i) => i).slice(1)
  while (rest.length > 0) {
    const last = bars[order.findLast(i => bars[i]) ?? 0]
    let best = 0
    let bestBp = -1
    rest.forEach((i, k) => {
      const bar = bars[i]
      const bp = last && bar ? sharedBp(last, bar) : 0
      if (bp > bestBp) {
        best = k
        bestBp = bp
      }
    })
    order.push(rest.splice(best, 1)[0]!)
  }
  return order
}

// A ribbon of a later chain that crosses one already kept is drawn from this
// many joins long, a hundredth of the longest bar: short crossings are noise
const CROSSING_JOINS = 20

// Rows of one graph pair in a few chains; walks sharing many nodes in no
// common order would pair in thousands
const MAX_CHAINS = 200

type Stretch = Omit<WalkRowLink, 'row'>

const pairedWalk = (
  visits: readonly WalkVisit[],
  idOf: (node: string) => number,
): PairedWalk => ({
  ids: Int32Array.from(visits, v => idOf(v.node)),
  strands: Int8Array.from(visits, v =>
    v.reversed === undefined ? 0 : v.reversed ? -1 : 1,
  ),
  starts: Float64Array.from(visits, v => v.start),
  ends: Float64Array.from(visits, v => v.start + v.bp),
})

function numbered() {
  const ids = new Map<string, number>()
  return (node: string) => {
    const id = ids.get(node) ?? ids.size
    ids.set(node, id)
    return id
  }
}

// A chain as ribbons, cut wherever either row runs over `join` bp that the
// chain does not pair
function chainStretches(
  upper: PairedWalk,
  lower: PairedWalk,
  { strand, first, second }: WalkChain,
  join: number,
) {
  const out: Stretch[] = []
  let from = 0
  first.forEach((i, k) => {
    const nextI = first[k + 1]
    const nextJ = second[k + 1]
    const j = second[k]!
    if (
      nextI === undefined ||
      nextJ === undefined ||
      stepGap(upper, i, nextI) > join ||
      stepGap(lower, j, nextJ) > join
    ) {
      const startJ = second[from]!
      out.push({
        a0: upper.starts[first[from]!]!,
        a1: upper.ends[i]!,
        b0: strand === 1 ? lower.starts[startJ]! : lower.ends[startJ]!,
        b1: strand === 1 ? lower.ends[j]! : lower.starts[j]!,
      })
      from = k + 1
    }
  })
  return out.filter(({ a0, a1 }) => a1 - a0 >= join)
}

const lowerSpan = ({ b0, b1 }: Stretch) => ({
  start: Math.min(b0, b1),
  end: Math.max(b0, b1),
})

const within = (x: Stretch, y: Stretch) =>
  x.a0 >= y.a0 &&
  x.a1 <= y.a1 &&
  lowerSpan(x).start >= lowerSpan(y).start &&
  lowerSpan(x).end <= lowerSpan(y).end

const crosses = (x: Stretch, y: Stretch) =>
  (x.a0 - y.a0) * (lowerSpan(x).start - lowerSpan(y).start) < 0

// What a chain's stretches span on both rows
function spanOf(stretches: readonly Stretch[]): Stretch | undefined {
  return stretches.length > 0
    ? stretches.reduce((span, s) => ({
        a0: Math.min(span.a0, s.a0),
        a1: Math.max(span.a1, s.a1),
        b0: Math.min(lowerSpan(span).start, lowerSpan(s).start),
        b1: Math.max(lowerSpan(span).end, lowerSpan(s).end),
      }))
    : undefined
}

function rowStretches(upper: PairedWalk, lower: PairedWalk, join: number) {
  const chains: { stretches: Stretch[]; turned?: Stretch }[] = []
  // a stretch in its own place inside an inversion crosses it by being there
  const clearOf = (stretch: Stretch) =>
    chains.every(
      ({ stretches, turned }) =>
        (turned !== undefined && within(stretch, turned)) ||
        !stretches.some(other => crosses(stretch, other)),
    )
  for (const chain of pairWalks(upper, lower, {
    minSharedBp: join,
    cut: 'chains',
    maxChains: MAX_CHAINS,
  })) {
    const stretches = chainStretches(upper, lower, chain, join).filter(
      stretch =>
        stretch.a1 - stretch.a0 >= CROSSING_JOINS * join || clearOf(stretch),
    )
    chains.push({
      stretches,
      turned: chain.strand === -1 ? spanOf(stretches) : undefined,
    })
  }
  return chains.flatMap(c => c.stretches).sort((x, y) => x.a0 - y.a0)
}

function pairedWalks(rows: WalkRow[]) {
  const idOf = numbered()
  return rows.map(row => {
    const bar = barOf(row)
    return bar && pairedWalk(bar.visits, idOf)
  })
}

const stretchesBetween = (
  upper: PairedWalk | undefined,
  lower: PairedWalk | undefined,
  join: number,
) => (upper && lower ? rowStretches(upper, lower, join) : [])

/**
 * The ribbons between each two neighbouring rows that both have bars. A repeat
 * one row has more copies of leaves its extra copies unjoined.
 */
export function walkRowLinks(
  rows: WalkRow[],
  join = ribbonJoin(rows),
): WalkRowLink[] {
  const walks = pairedWalks(rows)
  return walks.flatMap((upper, row) =>
    stretchesBetween(upper, walks[row + 1], join).map(s => ({ row, ...s })),
  )
}

/**
 * What the first row shares with each row below its neighbour, `row` being the
 * lower row of each and `a` along the first
 */
export function firstRowLinks(
  rows: WalkRow[],
  join = ribbonJoin(rows),
): WalkRowLink[] {
  const walks = pairedWalks(rows)
  return walks.flatMap((lower, row) =>
    row > 1
      ? stretchesBetween(walks[0], lower, join).map(s => ({ row, ...s }))
      : [],
  )
}

/**
 * Blocks of nodes off the reference's path that two or more rows walk: the
 * nodes one set of rows walks, joined where a row walks them within `join` bp
 * of each other. Blocks rank by bp over every visit, so a block has one rank
 * in every row, set by neither the rows' order nor the build order that
 * created its nodes. A block under 0.3% of the bp off the path is left out.
 * Returns each row's stretches of each block.
 */
export function walkRowBlocks(
  rows: WalkRow[],
  join = ribbonJoin(rows),
): WalkRowBlock[] {
  const bars = rows.map(barOf)
  const carriers = new Map<string, Set<string>>()
  bars.forEach((bar, i) => {
    for (const { node, onReference } of bar?.visits ?? []) {
      if (!onReference) {
        addTo(carriers, node, rows[i]!.name)
      }
    }
  })
  const setKey = new Map<string, string>()
  for (const [id, carried] of carriers) {
    if (carried.size > 1) {
      setKey.set(id, [...carried].sort().join('\n'))
    }
  }
  const parent = new Map([...setKey.keys()].map(id => [id, id]))
  const find = (id: string) => {
    while (parent.get(id) !== id) {
      parent.set(id, parent.get(parent.get(id)!)!)
      id = parent.get(id)!
    }
    return id
  }
  for (const bar of bars) {
    const last = new Map<string, { id: string; end: number }>()
    for (const { node: id, start, bp } of bar?.visits ?? []) {
      const key = setKey.get(id)
      if (key === undefined) {
        continue
      }
      const prev = last.get(key)
      if (prev && start - prev.end <= join) {
        parent.set(find(id), find(prev.id))
      }
      last.set(key, { id, end: start + bp })
    }
  }
  const total = new Map<string, number>()
  const least = new Map<string, string>()
  let offBp = 0
  for (const bar of bars) {
    for (const { node: id, onReference, bp } of bar?.visits ?? []) {
      if (onReference) {
        continue
      }
      offBp += bp
      if (setKey.has(id)) {
        const root = find(id)
        total.set(root, (total.get(root) ?? 0) + bp)
        const lowest = least.get(root)
        if (lowest === undefined || id < lowest) {
          least.set(root, id)
        }
      }
    }
  }
  const ranked = [...total.keys()]
    .filter(root => total.get(root)! >= offBp * 0.003)
    .sort(
      (a, b) =>
        total.get(b)! - total.get(a)! ||
        (least.get(a)! < least.get(b)! ? -1 : 1),
    )
  const rank = new Map(ranked.map((root, i) => [root, i]))
  const spans: { row: number; start: number; end: number; block: number }[] = []
  bars.forEach((bar, i) => {
    let last: (typeof spans)[number] | undefined
    for (const { node: id, start, bp } of bar?.visits ?? []) {
      const block = setKey.has(id) ? rank.get(find(id)) : undefined
      if (block === undefined) {
        continue
      }
      const end = start + bp
      if (last?.block === block && start - last.end <= join) {
        last.end = end
      } else {
        last = { row: i, start, end, block }
        spans.push(last)
      }
    }
  })
  return spans.map(({ row, start, end, block }) => ({
    row,
    start,
    bp: end - start,
    block,
  }))
}

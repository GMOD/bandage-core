import { addTo, pushTo } from '../util/groups'

import type { WalkRow, WalkVisit } from './walkRows'

// A ribbon between row `row` and the row below it: bar offsets a0..a1 on the
// upper row walk the same nodes as b0..b1 on the lower, `b0 > b1` where the
// lower row walks them backwards
export interface WalkRowLink {
  row: number
  a0: number
  a1: number
  b0: number
  b1: number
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
  // the strand each of those visits reads the node on, WalkVisit's `reversed`
  strands: Map<string, (boolean | undefined)[]>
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

// A row cut from one flank, without visits, or with steps not loaded has no
// bar to compare
export function barOf(row: WalkRow): Bar | undefined {
  if (!row.complete || !row.visits || needsRoutes(row)) {
    return undefined
  }
  const offsets = new Map<string, number[]>()
  const strands = new Map<string, (boolean | undefined)[]>()
  const lengths = new Map<string, number>()
  for (const { node, start, bp, reversed } of row.visits) {
    if (!lengths.has(node)) {
      lengths.set(node, bp)
    }
    pushTo(offsets, node, start)
    pushTo(strands, node, reversed)
  }
  return { visits: row.visits, offsets, strands, lengths }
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

interface Run {
  a0: number
  a1: number
  b0: number
  b1: number
  // 1 forward, -1 backward, 0 while it holds one node of unstated strand
  dir: number
  step: number
}

// Where a run's lower end lies for a visit before it to carry it on
const low = (run: Run) => (run.dir === 0 ? run.b0 : run.b1)

// Whether two rows read a node the same way, 1, or opposite ways, -1; 0 where
// either states no strand
function turnOf(upper: boolean | undefined, lower: boolean | undefined) {
  return upper === undefined || lower === undefined
    ? 0
    : upper === lower
      ? 1
      : -1
}

// Which way a lower-row visit at `b` that a run can reach carries it on, for
// a visit of `turn` turnOf: forward before backward where neither says
function direction(run: Run, b: number, turn: number, join: number) {
  return run.dir >= 0 && turn >= 0 && b >= run.b1 && b - run.b1 <= join ? 1 : -1
}

// The first of a node's ascending offsets that a run ending at `end` reaches
// back from, or with `end` undefined the first at or past `start`
function firstReached(
  offsets: number[],
  start: number,
  end: number | undefined,
  len: number,
  join: number,
) {
  let lo = 0
  let hi = offsets.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    const b = offsets[mid]!
    if (end === undefined ? b >= start : end - b - len <= join) {
      hi = mid
    } else {
      lo = mid + 1
    }
  }
  return lo
}

// The open runs each lower visit could carry on, as lists in the runs' order:
// `first[j]` is offset j's first entry, `next` each entry's successor and
// `owner` its run's index in `open`, -1 ending a list. A run's visits lie in
// one or two windows of the node's ascending offsets, those `turns` lets run
// its way.
function claimants(
  open: Run[],
  offsets: number[],
  turns: number[],
  len: number,
  join: number,
) {
  const first = offsets.map(() => -1)
  const next: number[] = []
  const owner: number[] = []
  const claim = (i: number, j: number) => {
    next.push(first[j]!)
    first[j] = owner.push(i) - 1
  }
  for (let i = open.length - 1; i >= 0; i--) {
    const run = open[i]!
    if (run.dir <= 0) {
      const end = low(run)
      for (
        let j = firstReached(offsets, 0, end, len, join);
        j < offsets.length && offsets[j]! + len <= end;
        j++
      ) {
        if (turns[j]! <= 0) {
          claim(i, j)
        }
      }
    }
    if (run.dir >= 0) {
      for (
        let j = firstReached(offsets, run.b1, undefined, len, join);
        j < offsets.length && offsets[j]! - run.b1 <= join;
        j++
      ) {
        if (turns[j]! >= 0) {
          claim(i, j)
        }
      }
    }
  }
  return { first, next, owner }
}

// Every stretch two rows share, each a run of nodes both walk in step, on the
// same strands or all on opposite ones, joined across unshared stretches of
// `join` bp or less in both. Each lower visit carries on the first open run it
// can that no visit of this step has.
export function sharedRuns(upper: Bar, lower: Bar, join: number) {
  const runs: Run[] = []
  let open: Run[] = []
  upper.visits.forEach(({ node, start: a, bp: len, reversed }, k) => {
    const offsets = lower.offsets.get(node)
    if (offsets && len !== 0) {
      open = open.filter(run => a - run.a1 <= join)
      const turns = lower.strands
        .get(node)!
        .map(strand => turnOf(reversed, strand))
      const { first, next, owner } = claimants(open, offsets, turns, len, join)
      offsets.forEach((b, j) => {
        const turn = turns[j]!
        let e = first[j]!
        while (e >= 0 && open[owner[e]!]!.step === k) {
          e = next[e]!
        }
        const run = e >= 0 ? open[owner[e]!] : undefined
        if (!run) {
          const fresh = {
            a0: a,
            a1: a + len,
            b0: turn < 0 ? b + len : b,
            b1: turn < 0 ? b : b + len,
            dir: turn,
            step: k,
          }
          runs.push(fresh)
          open.push(fresh)
        } else if (direction(run, b, turn, join) > 0) {
          run.a1 = a + len
          run.b1 = b + len
          run.dir = 1
          run.step = k
        } else {
          run.b0 = run.dir === 0 ? run.b1 : run.b0
          run.a1 = a + len
          run.b1 = b
          run.dir = -1
          run.step = k
        }
      })
    }
  })
  return runs
}

// The heaviest set of runs in one order down both bars. Where a repeat's
// copies pair several ways between two rows, this keeps the pairing that
// holds the rows in step, and a copy one row has more of is left unjoined.
function chained(runs: Run[], join: number) {
  const sorted = runs
    .filter(r => r.a1 - r.a0 >= join)
    .sort((x, y) => x.a0 - y.a0)
  const lo = (r: Run) => Math.min(r.b0, r.b1)
  const hi = (r: Run) => Math.max(r.b0, r.b1)
  const best: number[] = []
  const prev: number[] = []
  sorted.forEach((run, i) => {
    best[i] = run.a1 - run.a0
    prev[i] = -1
    for (let j = 0; j < i; j++) {
      const q = sorted[j]!
      const weight = best[j]! + run.a1 - run.a0
      if (
        q.a1 <= run.a0 + join &&
        hi(q) <= lo(run) + join &&
        weight > best[i]
      ) {
        best[i] = weight
        prev[i] = j
      }
    }
  })
  const out: Run[] = []
  let i =
    best.length === 0
      ? -1
      : best.reduce((top, weight, k) => (weight > best[top]! ? k : top), 0)
  while (i >= 0) {
    out.unshift(sorted[i]!)
    i = prev[i]!
  }
  return out
}

/** The ribbons between each two neighbouring rows that both have bars */
export function walkRowLinks(
  rows: WalkRow[],
  join = ribbonJoin(rows),
): WalkRowLink[] {
  const bars = rows.map(barOf)
  const links: WalkRowLink[] = []
  for (let i = 0; i + 1 < bars.length; i++) {
    const [upper, lower] = [bars[i], bars[i + 1]]
    if (upper && lower) {
      for (const { a0, a1, b0, b1 } of chained(
        sharedRuns(upper, lower, join),
        join,
      )) {
        links.push({ row: i, a0, a1, b0, b1 })
      }
    }
  }
  return links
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

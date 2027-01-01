import { departureTable } from '../gfa/departures'
import { loadGraph } from '../pipeline'
import { maxOf } from '../util/minMax'
import { sharedRowOrder, walkRowBlocks, walkRowLinks } from './walkRowLinks'
import { walkRowRuns, walkRowsOf } from './walkRowRuns'
import { walkRows } from './walkRows'

import type { GraphTables } from '../gfa/graphTables'
import type { WalkRow, WalkVisit } from './walkRows'

// R runs 1, 2, 3 at a kb each, and the window is node 2. A and B swap it for
// the same 1 kb expansion, 4 and 5; E walks that expansion inverted; C keeps
// the reference's node; P stops inside the window.
const text = [
  'H\tVN:Z:1.1',
  'S\t1\t*\tLN:i:1000',
  'S\t2\t*\tLN:i:1000',
  'S\t3\t*\tLN:i:1000',
  'S\t4\t*\tLN:i:500',
  'S\t5\t*\tLN:i:500',
  'W\tR\t0\tchr\t0\t3000\t>1>2>3',
  'W\tA\t1\ta\t0\t3000\t>1>4>5>3',
  'W\tB\t1\tb\t0\t3000\t>1>4>5>3',
  'W\tC\t1\tc\t0\t3000\t>1>2>3',
  'W\tE\t1\te\t0\t3000\t>1<5<4>3',
  'W\tP\t1\tp\t0\t1500\t>1>4',
].join('\n')

function rows(labels: string[]) {
  const cut = walkRows(
    loadGraph(text, 'g', { referencePath: 'R#0#chr' }),
    { start: 1000, end: 2000 },
    undefined,
    { visits: true },
  )!
  const all = [cut.reference, ...cut.rows]
  return labels.map(label => all.find(r => r.label === label)!)
}

test('neighbouring rows that walk the same nodes are joined by a ribbon', () => {
  expect(walkRowLinks(rows(['R#0', 'A#1', 'B#1', 'C#1']))).toEqual([
    { row: 1, a0: 0, a1: 1000, b0: 0, b1: 1000 },
  ])
})

test('a ribbon to a row walking the stretch backwards runs from b0 down to b1', () => {
  expect(walkRowLinks(rows(['A#1', 'E#1']))).toEqual([
    { row: 0, a0: 0, a1: 1000, b0: 1000, b1: 0 },
  ])
})

// Two walks over nodes 1 to 5, 1 kb each, as rows over the whole reference
function ribbonsBetween(reference: string, walk: string) {
  const cut = walkRows(
    loadGraph(
      [
        'H\tVN:Z:1.1',
        ...[1, 2, 3, 4, 5].map(n => `S\t${n}\t*\tLN:i:1000`),
        `W\tR\t0\tchr\t0\t${1000 * reference.match(/\d/g)!.length}\t${reference}`,
        `W\tA\t1\ta\t0\t${1000 * walk.match(/\d/g)!.length}\t${walk}`,
      ].join('\n'),
      'g',
      { referencePath: 'R#0#chr' },
    ),
    undefined,
    undefined,
    { visits: true },
  )!
  return walkRowLinks([cut.reference, ...cut.rows])
}

test('a one-node inversion splits the ribbon, its own part backwards', () => {
  expect(ribbonsBetween('>1>2>3', '>1<2>3')).toEqual([
    { row: 0, a0: 0, a1: 1000, b0: 0, b1: 1000 },
    { row: 0, a0: 1000, a1: 2000, b0: 2000, b1: 1000 },
    { row: 0, a0: 2000, a1: 3000, b0: 2000, b1: 3000 },
  ])
})

test('a one-node inversion splits the ribbon as one of two nodes does', () => {
  expect(ribbonsBetween('>1>2>3>4', '>1<3<2>4')).toEqual([
    { row: 0, a0: 0, a1: 1000, b0: 0, b1: 1000 },
    { row: 0, a0: 1000, a1: 3000, b0: 3000, b1: 1000 },
    { row: 0, a0: 3000, a1: 4000, b0: 3000, b1: 4000 },
  ])
})

test('a node both rows walk backwards joins the ribbon forwards', () => {
  expect(ribbonsBetween('>1<2>3', '>1<2>3')).toEqual([
    { row: 0, a0: 0, a1: 3000, b0: 0, b1: 3000 },
  ])
})

test('two nodes in the other order on the same strands are no inversion', () => {
  const links = ribbonsBetween('>1>2>3>4', '>1>3>2>4')
  expect(links.length).toBe(4)
  expect(links.every(({ b0, b1 }) => b0 < b1)).toBe(true)
})

test('a row cut from one flank has no ribbons and joins no block', () => {
  const cut = rows(['A#1', 'P#1', 'B#1'])
  expect(cut[1]!.complete).toBe(false)
  expect(walkRowLinks(cut)).toEqual([])
  expect(walkRowBlocks(cut).map(b => b.row)).toEqual([0, 2])
})

test('a short stretch in its own place inside an inversion keeps its ribbon', () => {
  const step = (node: string, start: number, bp: number, reversed = false) => ({
    node,
    start,
    bp,
    onReference: true,
    reversed,
  })
  const row = (visits: WalkVisit[]): WalkRow => ({
    ...rows(['R#0'])[0]!,
    bp: 100_500,
    visits,
  })
  const upper = row([
    step('1', 0, 10_000),
    step('2', 10_000, 40_000),
    step('3', 50_000, 500),
    step('4', 50_500, 40_000),
    step('5', 90_500, 10_000),
  ])
  const lower = row([
    step('1', 0, 10_000),
    step('4', 10_000, 40_000, true),
    step('3', 50_000, 500),
    step('2', 50_500, 40_000, true),
    step('5', 90_500, 10_000),
  ])
  expect(walkRowLinks([upper, lower])).toContainEqual({
    row: 0,
    a0: 50_000,
    a1: 50_500,
    b0: 50_000,
    b1: 50_500,
  })
})

test('the shared order puts each row after the one it shares the most with', () => {
  expect(sharedRowOrder(rows(['R#0', 'A#1', 'B#1', 'C#1']))).toEqual([
    0, 3, 1, 2,
  ])
})

// The shared order as each pair's shared bp over every node they walk gives
// it, which sharedRowOrder states without comparing the nodes every bar walks
// once
function pairwiseOrder(all: WalkRow[]) {
  const bars = all.map(row =>
    row.complete && !row.unloadedBp ? row.visits : undefined,
  )
  const sharedBp = (a: WalkVisit[], b: WalkVisit[]) => {
    const unmatched = new Map<string, number>()
    for (const { node } of b) {
      unmatched.set(node, (unmatched.get(node) ?? 0) + 1)
    }
    let bp = 0
    for (const visit of a) {
      const left = unmatched.get(visit.node) ?? 0
      if (left > 0) {
        bp += visit.bp
        unmatched.set(visit.node, left - 1)
      }
    }
    return bp
  }
  const order = all.length > 0 ? [0] : []
  const rest = all.map((_, i) => i).slice(1)
  while (rest.length > 0) {
    const last = bars[order.findLast(i => bars[i]) ?? 0]
    const shared = rest.map(i => {
      const bar = bars[i]
      return last && bar ? sharedBp(last, bar) : 0
    })
    order.push(rest.splice(shared.indexOf(maxOf(shared)), 1)[0]!)
  }
  return order
}

// A row walking `nodes`, each named by its bp and negative where walked
// backwards
function walking(nodes: number[], o: Partial<WalkRow> = {}): WalkRow {
  let bp = 0
  const visits = nodes.map(node => {
    const visit = {
      node: String(Math.abs(node)),
      start: bp,
      bp: Math.abs(node),
      onReference: false,
      reversed: node < 0,
    }
    bp += Math.abs(node)
    return visit
  })
  return {
    name: nodes.join('>'),
    label: nodes.join('>'),
    sample: 's',
    bp,
    offReferenceBp: bp,
    gapBp: 0,
    complete: true,
    runs: [],
    visits,
    ...o,
  }
}

test('the shared order of no rows is empty, and of one row that row', () => {
  expect(sharedRowOrder([])).toEqual([])
  expect(sharedRowOrder([walking([100, 200])])).toEqual([0])
})

test('the shared order is the one every pair of bars compared over all their nodes gives', () => {
  const cases = {
    'rows walking the same nodes keep their order': {
      rows: [walking([100, 200]), walking([100, 200]), walking([100, 200])],
      order: [0, 1, 2],
    },
    'a bar sharing only what every bar walks once goes before a row with no bar':
      {
        rows: [
          walking([100, 200]),
          walking([100, 200], { complete: false }),
          walking([100, 30, 200]),
        ],
        order: [0, 2, 1],
      },
    'a node walked more than once counts as often as both rows walk it': {
      rows: [
        walking([100, 50, 50, 50, 200]),
        walking([100, 50, 200]),
        walking([100, 50, 50, 200]),
        walking([100, 200]),
      ],
      order: [0, 2, 1, 3],
    },
    'a first row with no bar is followed by the next row, which the rest are compared with':
      {
        rows: [
          walking([100, 30, 200], { visits: undefined }),
          walking([100, 200]),
          walking([100, 30]),
          walking([100, 200], { unloadedBp: 40 }),
          walking([100, 200]),
        ],
        order: [0, 1, 4, 2, 3],
      },
    'rows sharing no node keep their order': {
      rows: [walking([100]), walking([200]), walking([300])],
      order: [0, 1, 2],
    },
  }
  for (const [name, { rows: all, order }] of Object.entries(cases)) {
    expect(sharedRowOrder(all), name).toEqual(order)
    expect(pairwiseOrder(all), name).toEqual(order)
  }
})

// walkRows.bench.ts's cut: a reference of `n` nodes and `h` haplotypes
// walking it, each taking a shared alt allele at one node in twenty half the
// time, and a private three-node insertion after one node in a hundred
function cohort(n: number, h: number): GraphTables {
  let seed = 7
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31
  const lengths: number[] = []
  for (let i = 0; i < n; i++) {
    lengths.push(50 + Math.floor(rand() * 100))
  }
  const alt = new Map<number, number>()
  for (let i = 0; i < n; i += 20) {
    alt.set(i, lengths.length)
    lengths.push(lengths[i]!)
  }
  const names = ['REF#0#chr']
  const steps = Array.from({ length: n }, (_, i) => i)
  const offsets = [0, n]
  for (let k = 0; k < h; k++) {
    names.push(`S${k}#1#c`)
    for (let i = 0; i < n; i++) {
      const a = alt.get(i)
      steps.push(a !== undefined && rand() < 0.5 ? a : i)
      if (rand() < 0.01) {
        for (let j = 0; j < 3; j++) {
          steps.push(lengths.push(40) - 1)
        }
      }
    }
    offsets.push(steps.length)
  }
  const count = lengths.length
  return {
    nodes: {
      names: lengths.map((_, i) => String(i)),
      lengths: Int32Array.from(lengths),
      refs: new Int32Array(count).fill(-1),
      starts: new Float64Array(count),
      ranks: new Int32Array(count),
      refNames: [],
    },
    links: {
      from: new Int32Array(0),
      to: new Int32Array(0),
      strands: new Uint8Array(0),
    },
    walks: {
      names,
      starts: new Float64Array(names.length),
      ends: new Float64Array(names.length),
      offsets: Int32Array.from(offsets),
      steps: Int32Array.from(steps),
      reversed: new Uint8Array(steps.length),
    },
    departures: departureTable(),
    revisited: 0,
  }
}

test("the shared order of a cohort's rows is the one every pair compared over all their nodes gives", () => {
  const cut = walkRowsOf(
    walkRowRuns(cohort(400, 16), undefined, { visits: true })!,
  )
  const all = [cut.reference, ...cut.rows]
  const order = sharedRowOrder(all)
  expect(order).toEqual(pairwiseOrder(all))
  expect(order).not.toEqual(all.map((_, i) => i))
})

test('a stretch off the reference that several rows walk is one block in each', () => {
  expect(walkRowBlocks(rows(['R#0', 'A#1', 'B#1', 'C#1', 'E#1']))).toEqual([
    { row: 1, start: 0, bp: 1000, block: 0 },
    { row: 2, start: 0, bp: 1000, block: 0 },
    { row: 4, start: 0, bp: 1000, block: 0 },
  ])
})

// A row of nodes 1 kb long, a node below zero walked backwards
const kb = (nodes: number[]): WalkRow => {
  const row = walking(nodes)
  return {
    ...row,
    bp: nodes.length * 1000,
    visits: row.visits!.map((visit, i) => ({
      ...visit,
      start: i * 1000,
      bp: 1000,
    })),
  }
}
const ribbons = (upper: WalkRow, lower: WalkRow) =>
  walkRowLinks([upper, lower]).map(
    ({ a0, a1, b0, b1 }) =>
      `${a0 / 1000}-${a1 / 1000}:${b0 / 1000}-${b1 / 1000}`,
  )

test('a row with more copies of a repeat is joined again after them', () => {
  expect(ribbons(kb([1, 2, 2, 2, 3]), kb([1, 2, 2, 3]))).toEqual([
    '0-3:0-3',
    '4-5:3-4',
  ])
  expect(ribbons(kb([1, 2, 2, 2, 3]), kb([1, 2, 3]))).toEqual([
    '0-2:0-2',
    '4-5:2-3',
  ])
})

test('a row walked backwards is joined on both sides of its own sequence', () => {
  expect(ribbons(kb([1, 2, 3]), kb([-3, 9, -2, 8, -1]))).toEqual([
    '0-1:5-4',
    '1-2:3-2',
    '2-3:1-0',
  ])
})

test('a stretch missing from one row splits the ribbon', () => {
  const lower = kb([1, 2, 3])
  const gapped = {
    ...lower,
    bp: 8000,
    visits: lower.visits!.map(visit =>
      visit.node === '3' ? { ...visit, start: 7000 } : visit,
    ),
  }
  expect(ribbons(kb([1, 2, 3]), gapped)).toEqual(['0-2:0-2', '2-3:7-8'])
})

test('node names that are not numbers pair as any other', () => {
  const named = (...names: string[]) => {
    const row = kb(names.map((_, i) => i + 1))
    return {
      ...row,
      visits: row.visits!.map((visit, i) => ({ ...visit, node: names[i]! })),
    }
  }
  expect(
    ribbons(named('utg1', '4294967301', 'c'), named('utg1', '5', 'c')),
  ).toEqual(['0-1:0-1', '2-3:2-3'])
})

test('a short moved piece is joined only where its ribbon crosses no other', () => {
  const long = Array.from({ length: 300 }, (_, i) => i + 1)
  const upper = kb(long)
  // node 1 moved to the far end crosses every ribbon, and 1 kb of 300 is under
  // a hundredth
  expect(ribbons(upper, kb([...long.slice(1), 1]))).toEqual(['1-300:0-299'])
  // moved whole, 10 kb is over it
  expect(ribbons(upper, kb([...long.slice(10), ...long.slice(0, 10)]))).toEqual(
    ['0-10:290-300', '10-300:0-290'],
  )
  // turned round in place, it crosses nothing
  expect(
    ribbons(upper, kb([...long.slice(0, 149), -150, ...long.slice(150)])),
  ).toEqual(['0-149:0-149', '149-150:150-149', '150-300:150-300'])
})

test('every ribbon starts and ends on a node both rows walk, the way it runs', () => {
  let seed = 11
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31
  const pick = (n: number) => Math.floor(rand() * n)
  const changed = (nodes: number[]) =>
    nodes.flatMap(node => {
      const r = rand()
      return r < 0.1 ? [] : r < 0.2 ? [node, node] : r < 0.3 ? [-node] : [node]
    })
  for (let t = 0; t < 200; t++) {
    const base = Array.from({ length: 2 + pick(20) }, () => 1 + pick(12))
    const [upper, lower] = [kb(changed(base)), kb(changed(base))]
    const at = (row: WalkRow, offset: number) =>
      row.visits!.find(({ start }) => start === offset)?.node
    for (const { a0, a1, b0, b1 } of walkRowLinks([upper, lower], 0)) {
      const turned = b0 > b1
      expect(at(upper, a0)).toBe(at(lower, turned ? b0 - 1000 : b0))
      expect(at(upper, a1 - 1000)).toBe(at(lower, turned ? b1 : b1 - 1000))
    }
  }
})

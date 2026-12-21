import { SMUDGE_NODES } from '../foldVariants'
import { collapsedNodesAt } from '../levelOfDetail'
import { maxOf, minOf } from '../util/minMax'
import { KEPT_ARCH } from './keptArches'
import {
  RING_UNDER_PX,
  deletionLike,
  keptPlan,
  keptPxPerBp,
  keptRingRoutes,
  keptRings,
  keptRule,
  keptSites,
  liveDrawn,
  turningSites,
} from './keptRings'

import type { Graph, NodeSegment } from '../types'

const node = (id: string, length: number, start: number, rank = 0) => ({
  id,
  name: id,
  length,
  depth: 1,
  stable: { refName: 'chr1', start, rank },
})

// 1 Mb of reference over 1000 layout units, 1 unit a px: an insertion of
// 60 kb at 400 kb, 60 px to scale but under a 20 px ring's 63 px round; one
// of 30 kb whose own nodes, two, are each under a px; and a 1 bp allele
// bypassing 100 kb from 700 to 800 kb, a deletion
const graph: Graph = {
  name: 'kept',
  nodes: [
    node('r0', 400_000, 0),
    node('r1', 300_000, 400_000),
    node('r2', 100_000, 700_000),
    node('r3', 200_000, 800_000),
    node('ins', 60_000, 0, 1),
    node('a', 20_000, 0, 2),
    node('b', 10_000, 20_000, 2),
    node('del', 1, 0, 3),
  ],
  edges: [
    { from: 'r0', to: 'r1' },
    { from: 'r1', to: 'r2' },
    { from: 'r2', to: 'r3' },
    { from: 'r0', to: 'ins' },
    { from: 'ins', to: 'r1' },
    { from: 'r1', to: 'a' },
    { from: 'a', to: 'b' },
    { from: 'b', to: 'r2' },
    { from: 'r1', to: 'del' },
    { from: 'del', to: 'r3' },
  ],
}
const line = (x0: number, x1: number, y = 0): NodeSegment[] => [
  { x: x0, y },
  { x: x1, y },
]
const positions = {
  r0: line(0, 400),
  r1: line(400, 700),
  r2: line(700, 800),
  r3: line(800, 1000),
  ins: line(395, 405, 20),
  a: line(698, 699, 3),
  b: line(699, 700, 3),
  del: line(740, 760, 30),
}

// what keptPlan decides for the fixture: the two insertions ringed by their
// size steps, the deletion arched
const plan = {
  rings: new Map([
    ['ins', 20],
    ['a', 12],
    ['b', 12],
  ]),
  arches: new Set(['del']),
}
const none = { rings: new Map<string, number>(), arches: new Set<string>() }

const box = (points: readonly NodeSegment[]) => ({
  w: maxOf(points.map(p => p.x)) - minOf(points.map(p => p.x)),
  h: maxOf(points.map(p => p.y)) - minOf(points.map(p => p.y)),
  top: minOf(points.map(p => p.y)),
  mid: (maxOf(points.map(p => p.x)) + minOf(points.map(p => p.x))) / 2,
})

test('a kept site is a deletion where its own bp are under half the reference between where it lands', () => {
  const sites = keptSites(graph, 'chr1').map(s => [
    s.nodes,
    s.lo,
    s.hi,
    deletionLike(s),
  ])
  expect(sites).toContainEqual([['ins'], 400_000, 400_000, false])
  expect(sites).toContainEqual([['a', 'b'], 700_000, 700_000, false])
  expect(sites).toContainEqual([['del'], 700_000, 800_000, true])
})

test('after layout each kept site is drawn as the key draws it: a ring of its size step hung from the middle of where it lands, or a deletion at the top of an arch', () => {
  const out = keptRings(graph, positions, new Set(), 1, plan)
  // 60 kb: a 20 px ring, its top on the reference at 400 kb
  const ins = box(out.ins!)
  expect(ins.w).toBeCloseTo(20, 0)
  expect(ins.h).toBeCloseTo(20, 0)
  expect(ins.mid).toBeCloseTo(400, 0)
  expect(ins.top).toBeCloseTo(0, 0)
  // 30 kb in two nodes: one 12 px ring through both, a's share first
  const ring = box([...out.a!, ...out.b!])
  expect(ring.w).toBeCloseTo(12, 0)
  expect(ring.mid).toBeCloseTo(700, 0)
  expect(out.a!.at(-1)).toEqual(out.b![0])
  // the deletion's node at the top of an arch over 750 kb
  expect(out.del).toEqual([
    { x: 750, y: -KEPT_ARCH.risePx },
    { x: 750, y: -KEPT_ARCH.risePx },
  ])
  // what keptArches arched already keeps its place
  expect(keptRings(graph, positions, new Set(['del']), 1, plan).del).toBe(
    positions.del,
  )
})

test("a ring's links run round the ring, never across it", () => {
  // a second allele's link entering b partway round a and b's ring
  const nested: Graph = {
    ...graph,
    edges: [...graph.edges, { from: 'r1', to: 'b' }],
  }
  const out = keptRings(nested, positions, new Set(), 1, plan)
  const routes = keptRingRoutes(nested, out, {}, plan.rings, 1)
  const k = nested.edges.length - 1
  // round the ring, its top on the reference at 700 kb, 6 px from its middle
  expect(routes[k]!.length).toBeGreaterThan(1)
  for (const p of routes[k]!) {
    expect(Math.hypot(p.x - 700, p.y - 6)).toBeCloseTo(6, 5)
  }
  // links meeting the ring at its top, and those joining its nodes end to
  // start, keep their course
  expect(Object.keys(routes)).toEqual([String(k)])
})

test('a kept site the plan leaves keeps its course', () => {
  const out = keptRings(graph, positions, new Set(), 1, none)
  expect(out.ins).toBe(positions.ins)
  expect(out.del).toBe(positions.del)
})

test('a kept site is a ring only where it draws under the smallest ring round, an arch only where it is a deletion by its bp and its own nodes draw under a tube, and a reread site only where it smudges', () => {
  const site = {
    ownBp: 60_000,
    spanBp: 0,
    spanPx: 0,
    nodes: 1,
    rereads: false,
    live: false,
  }
  expect(keptRule({ ...site, ownPx: RING_UNDER_PX - 1 })).toEqual({
    ringPx: 20,
  })
  expect(keptRule({ ...site, ownPx: RING_UNDER_PX + 1 })).toBeUndefined()
  // a deletion: a 13 bp allele over 70 kb, drawn at the layout's floor
  const deletion = { ...site, ownBp: 13, spanBp: 70_122, spanPx: 0.5 }
  expect(keptRule({ ...deletion, ownPx: 0.9 })).toBe('arch')
  expect(keptRule({ ...deletion, ownPx: 7 })).toBeUndefined()
  // one the drawing without a pick draws is neither, however small it draws:
  // s378532 at chr15:23.30 Mb, 14.5 kb over 136 kb at 10 Mb
  expect(keptRule({ ...deletion, ownPx: 0.9, live: true })).toBeUndefined()
  expect(
    keptRule({ ...site, ownPx: RING_UNDER_PX - 1, live: true }),
  ).toBeUndefined()
  // GOLGA8S at chr15:23.29 Mb, kept whole by the plain fold, is left as laid
  // out; 900 nodes in under 40 px at chr8:85.6 Mb are ringed
  expect(
    keptRule({ ...site, ownPx: 30, rereads: true, nodes: 41, spanPx: 50 }),
  ).toBeUndefined()
  expect(
    keptRule({ ...site, ownPx: 30, rereads: true, nodes: 3, spanPx: 2 }),
  ).toBeUndefined()
  expect(
    keptRule({
      ...site,
      ownPx: 30,
      rereads: true,
      nodes: SMUDGE_NODES + 1,
      spanPx: 39,
    }),
  ).toEqual({ ringPx: 20 })
})

test('a site the drawing without a pick draws is left as laid out, and one the plain fold keeps but the collapse would fold away is arched or ringed', () => {
  // 10 Mb in view across the assumed pane, about 0.11 px a kb, the fold at
  // 100 kb: two 1 bp alleles the plain fold keeps by the reference they
  // bypass, one over 500 kb, drawn about 55 px, over the collapse's 37.7,
  // and one over 100 kb, about 11 px, which the collapse would fold; and a
  // 120 kb insertion, also kept plainly, about 13 px
  const ref = Array.from({ length: 100 }, (_, i) =>
    node(`r${i}`, 100_000, i * 100_000),
  )
  const g: Graph = {
    name: 'live',
    nodes: [
      ...ref,
      node('wide', 1, 0, 1),
      node('narrow', 1, 0, 2),
      node('ins', 120_000, 0, 3),
    ],
    edges: [
      ...ref.slice(1).map((r, i) => ({ from: `r${i}`, to: r.id })),
      { from: 'r9', to: 'wide' },
      { from: 'wide', to: 'r15' },
      { from: 'r50', to: 'narrow' },
      { from: 'narrow', to: 'r52' },
      { from: 'r70', to: 'ins' },
      { from: 'ins', to: 'r71' },
    ],
    variantFold: {
      belowBp: 100_000,
      columnBp: 120_000,
      drawn: { start: 0, end: 10_000_000, viewBp: 10_000_000 },
    },
  }
  const collapsed = collapsedNodesAt(g, keptPxPerBp(g))
  const sites = keptSites(g, 'chr1')
  const site = (id: string) => sites.find(s => s.nodes.includes(id))!
  const noReread = new Set<string>()
  expect(liveDrawn(site('wide'), 100_000, noReread, collapsed)).toBe(true)
  expect(liveDrawn(site('narrow'), 100_000, noReread, collapsed)).toBe(false)
  expect(liveDrawn(site('ins'), 100_000, noReread, collapsed)).toBe(false)
  const planned = keptPlan(g)
  // drawn as live draws it: no arch, no ring, its node not left out
  expect(planned.arches.has('wide')).toBe(false)
  expect(planned.rings.has('wide')).toBe(false)
  // what live would collapse is an arch or a ring
  expect(planned.arches.has('narrow')).toBe(true)
  expect(planned.rings.get('ins')).toBe(20)
  // read at the reference's scale as drawn, under half the view's, the
  // collapse would fold the 500 kb deletion too, and it is an arch
  const drawn = keptPlan(g, undefined, undefined, keptPxPerBp(g) / 2)
  expect(drawn.arches.has('wide')).toBe(true)
  // read backwards, an inversion, the insertion and the narrow allele are
  // neither ringed nor arched
  const turned: Graph = {
    ...g,
    edges: g.edges.map(e =>
      e.to === 'ins' || e.to === 'narrow'
        ? { ...e, toStrand: '-' as const }
        : e.from === 'ins' || e.from === 'narrow'
          ? { ...e, fromStrand: '-' as const }
          : e,
    ),
  }
  const inverted = keptPlan(turned)
  expect(inverted.rings.has('ins')).toBe(false)
  expect(inverted.arches.has('narrow')).toBe(false)
})

test('a kept site with a link that turns strand, an inversion, is never ringed or arched', () => {
  // ins read backwards between r0 and r1
  const inverted: Graph = {
    ...graph,
    edges: graph.edges.map(e =>
      e.to === 'ins'
        ? { ...e, toStrand: '-' as const }
        : e.from === 'ins'
          ? { ...e, fromStrand: '-' as const }
          : e,
    ),
  }
  expect([...turningSites(inverted)]).toEqual(['ins'])
  expect(turningSites(graph).size).toBe(0)
})

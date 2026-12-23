import { SMUDGE_NODES } from '../foldVariants'
import { NODE_PX } from '../grammar/channels'
import { collapsedNodesAt } from '../levelOfDetail'
import { KEPT_ARCH, KEPT_CAPSULE } from './keptArches'
import {
  deletionLike,
  keptPlan,
  keptCapsules,
  keptPxPerBp,
  keptRule,
  keptSites,
  liveDrawn,
  turningSites,
} from './keptCapsules'

import type { Graph, NodeSegment } from '../types'

const node = (id: string, length: number, start: number, rank = 0) => ({
  id,
  name: id,
  length,
  depth: 1,
  stable: { refName: 'chr1', start, rank },
})

// 1 Mb of reference over 1000 layout units, 1 unit a px: an insertion of
// 60 kb at 400 kb; one of 30 kb in two nodes at 700 kb; and a 1 bp allele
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
const [{ lengthPx: SHORT }, { lengthPx: LONG }] = KEPT_CAPSULE.sizes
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

// the two insertions as capsules, one to scale and one at the least length,
// and the deletion arched
const plan = {
  capsules: new Map([
    ['ins', 20],
    ['a', SHORT],
    ['b', SHORT],
  ]),
  arches: new Set(['del']),
}
const none = { capsules: new Map<string, number>(), arches: new Set<string>() }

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

test('after layout each kept site is a level capsule hung under the middle of where it lands, or a deletion at the top of an arch', () => {
  const out = keptCapsules(graph, positions, new Set(), 1, plan)
  expect(out.ins).toEqual(line(390, 410, KEPT_CAPSULE.hangPx))
  // 30 kb in two nodes: one capsule through both, a's two thirds first
  expect(out.a![0]).toEqual({ x: 700 - SHORT / 2, y: KEPT_CAPSULE.hangPx })
  expect(out.a!.at(-1)).toEqual(out.b![0])
  expect(out.a!.at(-1)!.x).toBeCloseTo(700 + SHORT / 6)
  expect(out.b!.at(-1)!.x).toBeCloseTo(700 + SHORT / 2)
  // the deletion's node at the top of an arch over 750 kb
  expect(out.del).toEqual([
    { x: 750, y: -KEPT_ARCH.risePx },
    { x: 750, y: -KEPT_ARCH.risePx },
  ])
  // what keptArches arched already keeps its place
  expect(keptCapsules(graph, positions, new Set(['del']), 1, plan).del).toBe(
    positions.del,
  )
})

test('capsules that would run into one another are moved apart along one depth, no further than they need, and one with room stays where it belongs', () => {
  // insertions at 100, 110, 120 and 200 px
  const starts = [0, 100, 110, 120, 200]
  const ids = [1, 2, 3, 4].map(k => `i${k}`)
  const refs = starts.map((x, k) =>
    node(`r${k}`, ((starts[k + 1] ?? 1000) - x) * 1000, x * 1000),
  )
  const crowded: Graph = {
    name: 'crowded',
    nodes: [...refs, ...ids.map((id, k) => node(id, 500, 0, k + 1))],
    edges: ids.flatMap((id, k) => [
      { from: `r${k}`, to: `r${k + 1}` },
      { from: `r${k}`, to: id },
      { from: id, to: `r${k + 1}` },
    ]),
  }
  const at = {
    ...Object.fromEntries(
      starts.map((x, k) => [`r${k}`, line(x, starts[k + 1] ?? 1000)]),
    ),
    ...Object.fromEntries(ids.map(id => [id, line(0, 1)])),
  }
  const lengths = [SHORT, LONG, SHORT, SHORT]
  const out = keptCapsules(crowded, at, new Set(), 1, {
    capsules: new Map(ids.map((id, k) => [id, lengths[k]!])),
    arches: new Set(),
  })
  const centre = (id: string) => (out[id]![0]!.x + out[id]!.at(-1)!.x) / 2
  for (const id of ids) {
    expect(out[id]![0]!.y).toBe(KEPT_CAPSULE.hangPx)
  }
  // side by side about 110, the mean of where the three belong
  const apart = (SHORT + LONG) / 2 + NODE_PX + KEPT_CAPSULE.gapPx
  expect(centre('i1')).toBeCloseTo(110 - apart)
  expect(centre('i2')).toBeCloseTo(110)
  expect(centre('i3')).toBeCloseTo(110 + apart)
  expect(centre('i4')).toBeCloseTo(200)
})

test("a capsule's nodes run left to right as its links do, whichever is listed first, with alleles in place of one another over one stretch", () => {
  // r1 to p, then q or the longer s, then t and back to the reference, its
  // links back to the reference listed first
  const nested: Graph = {
    name: 'nested',
    nodes: [
      node('r1', 500_000, 0),
      node('r2', 500_000, 500_000),
      node('t', 1000, 0, 1),
      node('s', 2000, 0, 2),
      node('q', 500, 0, 3),
      node('p', 1000, 0, 4),
    ],
    edges: [
      { from: 't', to: 'r2' },
      { from: 's', to: 't' },
      // q to t, written from the other strand
      { from: 't', to: 'q', fromStrand: '-', toStrand: '-' },
      { from: 'p', to: 'q' },
      { from: 'p', to: 's' },
      { from: 'r1', to: 'p' },
    ],
  }
  const own = ['p', 'q', 's', 't']
  const hang = (g: Graph) =>
    keptCapsules(
      g,
      { ...positions, r1: line(0, 500), r2: line(500, 1000) },
      new Set(),
      1,
      { capsules: new Map(own.map(id => [id, 20])), arches: new Set() },
    )
  const y = KEPT_CAPSULE.hangPx
  const out = hang(nested)
  expect(own.map(id => out[id])).toEqual([
    line(490, 495, y),
    line(495, 505, y),
    line(495, 505, y),
    line(505, 510, y),
  ])
  // a link back from t to p makes a round, and every node is still placed
  const round = hang({
    ...nested,
    edges: [...nested.edges, { from: 't', to: 'p' }],
  })
  for (const id of own) {
    expect(round[id]![0]!.y).toBe(y)
    expect(round[id]!.at(-1)!.x).toBeLessThanOrEqual(510.001)
  }
})

test('a kept site the plan leaves keeps its course', () => {
  const out = keptCapsules(graph, positions, new Set(), 1, none)
  expect(out.ins).toBe(positions.ins)
  expect(out.del).toBe(positions.del)
})

test('a kept site is a capsule only where it draws short, to scale where that is longer than the least capsule, an arch only where it is a deletion by its bp and its own nodes draw under a tube, and a reread site only where it smudges', () => {
  const site = {
    wayBp: 60_000,
    scalePx: 2,
    toScalePx: 2,
    ownBp: 60_000,
    spanBp: 0,
    spanPx: 0,
    nodes: 1,
    rereads: false,
    turns: false,
    skips: true,
    live: false,
  }
  const { underPx } = KEPT_CAPSULE
  expect(keptRule({ ...site, ownPx: underPx - 1 })).toEqual({
    capsulePx: LONG,
  })
  // its size is the longest way through it, not the bp of every allele
  expect(keptRule({ ...site, wayBp: 49_999, ownPx: underPx - 1 })).toEqual({
    capsulePx: SHORT,
  })
  expect(keptRule({ ...site, ownPx: 25, scalePx: 25 })).toEqual({
    capsulePx: 25,
  })
  expect(keptRule({ ...site, ownPx: underPx + 1 })).toBeUndefined()
  // a deletion: a 13 bp allele over 70 kb, drawn at the layout's floor
  const deletion = { ...site, ownBp: 13, spanBp: 70_122, spanPx: 0.5 }
  expect(keptRule({ ...deletion, ownPx: 0.9 })).toBe('arch')
  expect(keptRule({ ...deletion, ownPx: 7 })).toBeUndefined()
  // one the drawing without a pick draws is neither, however small it draws:
  // s378532 at chr15:23.30 Mb, 14.5 kb over 136 kb at 10 Mb
  expect(keptRule({ ...deletion, ownPx: 0.9, live: true })).toBeUndefined()
  expect(keptRule({ ...site, ownPx: underPx - 1, live: true })).toBeUndefined()
  // GOLGA8S at chr15:23.29 Mb, kept whole by the plain fold, is left as laid
  // out; 900 nodes in under 40 px at chr8:85.6 Mb are a capsule, however many
  // px the layout's floor draws them along
  expect(
    keptRule({
      ...site,
      ownPx: 50,
      toScalePx: 50,
      rereads: true,
      nodes: 41,
      spanPx: 50,
    }),
  ).toBeUndefined()
  expect(
    keptRule({ ...site, ownPx: 30, rereads: true, nodes: 3, spanPx: 2 }),
  ).toBeUndefined()
  expect(
    keptRule({
      ...site,
      ownPx: underPx + 1,
      rereads: true,
      nodes: SMUDGE_NODES + 1,
      spanPx: 39,
    }),
  ).toEqual({ capsulePx: LONG })
})

test('a site of many nodes is a capsule until its bp take the px a site opens at, one with an inversion, a reread or a live one too, and one of few nodes keeps its inversion', () => {
  const site = {
    ownPx: 30,
    toScalePx: 9,
    wayBp: 516_000,
    scalePx: 9,
    ownBp: 516_000,
    spanBp: 50_000,
    spanPx: 1,
    nodes: 30,
    rereads: false,
    turns: false,
    skips: true,
    live: false,
  }
  const { underPx } = KEPT_CAPSULE
  const capsule = { capsulePx: LONG }
  // chr8:85.6 Mb, whose nodes the layout's floor draws past underPx
  expect(keptRule({ ...site, ownPx: 41 })).toEqual(capsule)
  // chr17:36.4 Mb, and 19.1 Mb, which a route rereads too
  expect(keptRule({ ...site, turns: true })).toEqual(capsule)
  expect(keptRule({ ...site, turns: true, rereads: true })).toEqual(capsule)
  expect(keptRule({ ...site, live: true })).toEqual(capsule)
  expect(keptRule({ ...site, spanBp: 2_000_000 })).toBe('arch')
  // once its bp take the px, it opens
  const open = { ...site, ownPx: underPx, toScalePx: underPx }
  expect(keptRule(open)).toBeUndefined()
  expect(keptRule({ ...open, turns: true })).toBeUndefined()
  // an inverted allele, and one in three pieces, read as they are laid out
  expect(keptRule({ ...site, nodes: 1, turns: true })).toBeUndefined()
  expect(keptRule({ ...site, nodes: 3, turns: true })).toBeUndefined()
})

test('a site the drawing without a pick draws is left as laid out, and one the plain fold keeps but the collapse would fold away is an arch or a capsule', () => {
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
  // drawn as live draws it: no arch, no capsule, its node not left out
  expect(planned.arches.has('wide')).toBe(false)
  expect(planned.capsules.has('wide')).toBe(false)
  // what live would collapse is an arch or a capsule, here of 120 kb
  expect(planned.arches.has('narrow')).toBe(true)
  expect(planned.capsules.get('ins')).toBe(LONG)
  // read at the reference's scale as drawn, under half the view's, the
  // collapse would fold the 500 kb deletion too, and it is an arch
  const drawn = keptPlan(g, undefined, undefined, keptPxPerBp(g) / 2)
  expect(drawn.arches.has('wide')).toBe(true)
  // read backwards, an inversion, the insertion and the narrow allele are
  // neither capsules nor arched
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
  expect(inverted.capsules.has('ins')).toBe(false)
  expect(inverted.arches.has('narrow')).toBe(false)
})

test('a kept site with a link that turns strand is an inversion', () => {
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

test('the pieces at one breakpoint of an inversion pass over nothing, and are no deletion', () => {
  // r1 read backwards, and left from its start through many small pieces for the
  // start of r2, as rice chr6:26.36-26.45 Mb is
  const pieces = Array.from({ length: 30 }, (_, i) => node(`p${i}`, 1, i, 1))
  const inverted: Graph = {
    ...graph,
    nodes: [...graph.nodes.filter(n => n.stable?.rank === 0), ...pieces],
    edges: [
      ...graph.edges.slice(0, 3),
      ...pieces.flatMap(({ id }) => [
        {
          from: 'r1',
          to: id,
          fromStrand: '-' as const,
          toStrand: '+' as const,
        },
        {
          from: id,
          to: 'r2',
          fromStrand: '+' as const,
          toStrand: '+' as const,
        },
      ]),
      ...pieces.slice(1).map(({ id }, i) => ({ from: `p${i}`, to: id })),
    ],
  }
  const [site] = keptSites(inverted, 'chr1')
  expect(site).toMatchObject({ lo: 400_000, hi: 700_000, skips: false })
  expect(deletionLike(site!)).toBe(false)
  const { arches, capsules } = keptPlan(inverted)
  expect(arches.size).toBe(0)
  expect(capsules.has('p0')).toBe(true)
  // where one of them leaves r0's end, some way through does pass over r1
  const passes = {
    ...inverted,
    edges: [...inverted.edges, { from: 'r0', to: 'p0' }],
  }
  expect(keptSites(passes, 'chr1')[0]!.skips).toBe(true)
  expect(keptPlan(passes).arches.has('p0')).toBe(true)
})

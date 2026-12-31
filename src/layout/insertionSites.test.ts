import { deletionDrawing, deletionEdges } from '../deletionEdges'
import { gfaGraph } from '../gfa/gfaTables'
import { drawnMarks } from '../graphKey'
import { layoutEngine } from '../layoutEngines'
import { foldedUnderBp, smallSitePx } from '../levelOfDetail'
import { anchorGraph } from '../pathAnchoring'
import { engineKey, forceLayout, leavesOutAsNow } from '../pipeline'
import { buildGeometry, drawnOf } from '../renderer/GeometryBuilder'
import { layoutGeometryInputs } from '../renderer/geometryInputs'
import { drawnSpec } from '../renderer/specFixtures.fixture'
import { findHoveredEdge } from '../util/hitDetection'
import { walkLift } from '../walkHighlight'
import { insertionSites, withoutSites } from './insertionSites'

import type { BuildOptions } from '../renderer/GeometryBuilder'
import type { Graph, GraphNode, LayoutResult } from '../types'
import type { Ruler } from './fitAssumptions'

const times = (n: number, way: string) => Array.from({ length: n }, () => way)

// A graph of `segments` by their bp, and haplotypes' ways through them, `-` before
// a segment read backwards. The first way is the reference's
function graphOf(
  segments: Record<string, number>,
  [reference, ...ways]: readonly string[],
  o: {
    walks?: boolean
    links?: readonly string[]
    // of haplotype `h0`, `h1` and on, one a way, and else as named here
    haplotypes?: readonly string[]
  } = {},
): Graph {
  const steps = (way: string) =>
    way.split(' ').map(step => ({
      id: step.replace('-', ''),
      back: step.startsWith('-'),
    }))
  const every = [reference!, ...ways]
  const links =
    o.links ??
    every.flatMap(way =>
      steps(way)
        .slice(1)
        .map((to, i) => {
          const from = steps(way)[i]!
          return `L\t${from.id}\t${from.back ? '-' : '+'}\t${to.id}\t${to.back ? '-' : '+'}\t0M`
        }),
    )
  const walk = (name: string, way: string, contig = 'chr') =>
    `W\t${name}\t1\t${contig}\t0\t*\t${steps(way)
      .map(({ id, back }) => (back ? '<' : '>') + id)
      .join('')}`
  return anchorGraph(
    gfaGraph(
      [
        ...Object.entries(segments).map(
          ([id, bp]) => `S\t${id}\t${'A'.repeat(bp)}`,
        ),
        ...new Set(links),
        walk('ref', reference!),
        ...(o.walks === false
          ? []
          : ways.map((way, i) =>
              walk(o.haplotypes?.[i] ?? `h${i}`, way, `chr${i}`),
            )),
      ].join('\n'),
    ),
    'ref',
  )
}

const byName = (a: string, b: string) => (a < b ? -1 : 1)

const named = (graph: Graph, belowBp: number) => {
  const names = new Map(graph.nodes.map(n => [n.id, n.name]))
  return insertionSites(graph, bp => bp < belowBp)
    .map(({ nodes, edges, stands, start, end, bp }) => ({
      nodes: nodes.map(id => names.get(id)!).toSorted(byName),
      links: edges
        .map(i => {
          const { from, to } = graph.edges[i]!
          return `${names.get(from)} ${names.get(to)}`
        })
        .toSorted(byName),
      stands: `${stands.side} of ${names.get(stands.node)}`,
      at: start === end ? start : [start, end],
      bp,
    }))
    .sort((a, b) => a.bp - b.bp)
}
const bpOf = (graph: Graph, belowBp: number) =>
  named(graph, belowBp).map(site => site.bp)

// chr24:23,891,851-23,891,932 of the dog's ASIP, less the variants that are like
// another here: 23 haplotypes put 1.5 kb in at the end of r3, one of them 23 bp
// less, and Basenji comes into it from the end of r1, with 66 bp more, through 2
// bp ten others have there and go on along the reference from
const ASIP = {
  r1: 500,
  r2: 40,
  r3: 41,
  r4: 1000,
  two: 2,
  head: 68,
  a: 31,
  more: 66,
  b: 50,
  most: 23,
  c: 1300,
}
const ASIP_WAYS = [
  'r1 r2 r3 r4',
  'r1 two a more b most c r4',
  'r1 r2 r3 head a b c r4',
  ...times(12, 'r1 r2 r3 head a b most c r4'),
  ...times(10, 'r1 two r2 r3 head a b most c r4'),
  'r1 r2 r3 r4',
]
const asip = () => graphOf(ASIP, ASIP_WAYS)

test('a variant of an insertion is left out where its bases and those it passes over are small', () => {
  expect(named(asip(), 89)).toEqual([
    {
      nodes: ['two'],
      links: ['r1 two', 'two r2'],
      stands: 'end of r1',
      at: 500,
      bp: 2,
    },
    { nodes: [], links: ['b c'], stands: 'end of b', at: 581, bp: 23 },
    {
      nodes: ['more'],
      links: ['a more', 'more b'],
      stands: 'end of a',
      at: 581,
      bp: 66,
    },
  ])
})

test('one of the size itself is drawn', () => {
  expect(bpOf(asip(), 66)).toEqual([2, 23])
  expect(bpOf(asip(), 23)).toEqual([2])
  expect(bpOf(asip(), 2)).toEqual([])
})

const R = { r1: 1000, r2: 1000 }

test('the line passed over counts with a variant of its own bases', () => {
  const graph = graphOf({ ...R, a: 800, v: 50, w: 45, c: 700 }, [
    'r1 r2',
    ...times(3, 'r1 a v c r2'),
    'r1 a w c r2',
  ])
  expect(bpOf(graph, 96)).toEqual([95])
  expect(bpOf(graph, 95)).toEqual([])
})

test('a variant beside a large one between the same two nodes is left out alone', () => {
  const graph = graphOf({ ...R, a: 800, v: 5, w: 6, big: 1000, c: 700 }, [
    'r1 r2',
    ...times(3, 'r1 a v c r2'),
    'r1 a w c r2',
    'r1 a big c r2',
  ])
  expect(named(graph, 89).map(site => site.nodes)).toEqual([['w']])
})

test('each of two variants between the same two nodes is one', () => {
  const graph = graphOf({ ...R, a: 800, v: 5, w: 6, x: 7, c: 700 }, [
    'r1 r2',
    ...times(3, 'r1 a v c r2'),
    'r1 a w c r2',
    'r1 a x c r2',
  ])
  expect(named(graph, 89).map(site => site.nodes)).toEqual([['w'], ['x']])
})

// the line, by what of an insertion is left out beside it
const lineBeside = (ways: readonly string[], more: Record<string, number>) =>
  named(graphOf({ ...R, a: 800, c: 700, ...more }, ['r1 r2', ...ways]), 89)
    .flatMap(site => site.nodes)
    .toSorted(byName)

test('the line is the whole way most haplotypes take, not the busiest link at each fork', () => {
  // seven of twelve go by p, but no way through it has more than three
  expect(
    lineBeside(
      [
        ...times(2, 'r1 a p s c r2'),
        ...times(2, 'r1 a p t c r2'),
        ...times(3, 'r1 a p w c r2'),
        ...times(5, 'r1 a q c r2'),
      ],
      { p: 10, s: 12, t: 13, w: 14, q: 30 },
    ),
  ).toEqual(['p', 's', 't', 'w'])
})

test('a haplotype counts once for a way, however many of its contigs or copies take it', () => {
  const graph = graphOf({ ...R, a: 800, v: 5, w: 6, c: 700 }, [
    'r1 r2',
    'r1 a v c r2 r1 a v c r2 r1 a v c r2',
    ...times(2, 'r1 a w c r2'),
  ])
  expect(named(graph, 89).map(site => site.nodes)).toEqual([['v']])
})

test('of two ways as many take it is the longer, and of two as long the first by name', () => {
  for (const ways of [
    ['r1 a v c r2', 'r1 a w c r2'],
    ['r1 a w c r2', 'r1 a v c r2'],
  ]) {
    expect(lineBeside(ways, { v: 5, w: 6 })).toEqual(['v'])
    expect(lineBeside(ways, { v: 6, w: 6 })).toEqual(['w'])
  }
})

test('the line runs from the foot most haplotypes have to the foot most have', () => {
  const graph = graphOf({ r1: 1000, r2: 50, r3: 1000, h: 5, a: 800, t: 5 }, [
    'r1 r2 r3',
    ...times(3, 'r1 a r2 r3'),
    'r1 h a r2 r3',
    'r1 a t r2 r3',
    'r1 r2 a r3',
  ])
  // h and t would each be a foot of their own way, and both are left whole
  expect(named(graph, 89)).toEqual([])
})

// Every node still drawn that lay on a way from the reference to the reference is
// on one yet, without what is left out
function expectFooted(graph: Graph, belowBp: number) {
  const reference = new Set(
    graph.nodes.filter(n => n.stable?.rank === 0).map(n => n.id),
  )
  const reached = (gone: ReadonlySet<number>, way: 'from' | 'to') => {
    const seen = new Set(reference)
    const queue = [...reference]
    for (const id of queue) {
      graph.edges.forEach((edge, i) => {
        const on = way === 'from' ? edge.to : edge.from
        if (edge[way] === id && !gone.has(i) && !seen.has(on)) {
          seen.add(on)
          queue.push(on)
        }
      })
    }
    return seen
  }
  const sites = insertionSites(graph, bp => bp < belowBp)
  const nodes = new Set(sites.flatMap(site => site.nodes))
  const gone = new Set(sites.flatMap(site => site.edges))
  graph.edges.forEach(({ from, to }, i) => {
    if (nodes.has(from) || nodes.has(to)) {
      gone.add(i)
    }
  })
  for (const way of ['from', 'to'] as const) {
    const [before, after] = [reached(new Set(), way), reached(gone, way)]
    const lost = graph.nodes.filter(
      n => before.has(n.id) && !nodes.has(n.id) && !after.has(n.id),
    )
    expect(lost.map(n => n.name)).toEqual([])
  }
  return sites
}

test('an insertion keeps the small node that is its only foot, as in dog chr37:3,284,500-3,286,000', () => {
  // four go on along the reference from x, and one goes on into 1.5 kb
  const segments = { ...R, x: 8, a: 800, v: 5, w: 6, c: 700 }
  for (const ways of [
    [...times(4, 'r1 x r2'), 'r1 x a v c r2', 'r1 x a w c r2'],
    [...times(4, 'r1 x r2'), 'r1 a v c x r2', 'r1 a w c x r2'],
  ]) {
    const sites = expectFooted(graphOf(segments, ['r1 r2', ...ways]), 89)
    expect(sites).toHaveLength(1)
  }
  expect(expectFooted(asip(), 89)).toHaveLength(3)
})

test('an insertion of small nodes that each touch the reference is not left out', () => {
  const small = Array.from({ length: 12 }, (_, i) => `x${i}`)
  const graph = graphOf(
    { ...R, ...Object.fromEntries(small.map(id => [id, 80])) },
    ['r1 r2', `r1 ${small.join(' ')} r2`, ...small.map(id => `r1 ${id} r2`)],
  )
  expect(insertionSites(graph, bp => bp < 89)).toEqual([])
})

test('a contig that starts or ends inside an insertion takes no way through it', () => {
  const graph = graphOf({ ...R, a: 800, v: 5, w: 6, c: 700 }, [
    'r1 r2',
    ...times(3, 'v c r2'),
    ...times(3, 'r1 a w'),
    ...times(2, 'r1 a v c r2'),
    'r1 a w c r2',
  ])
  expect(named(graph, 89).map(site => site.nodes)).toEqual([['w']])
})

test('and one it starts or ends in by a node nothing else goes on from is left whole', () => {
  const segments = { ...R, a: 800, tip: 20, v: 5, w: 6, c: 700 }
  const ways = ['r1 r2', ...times(3, 'r1 a v c r2'), 'r1 a w c r2']
  expect(bpOf(graphOf(segments, ways), 89)).toEqual([11])
  for (const more of ['r1 a tip', 'tip c r2']) {
    expect(named(graphOf(segments, [...ways, more]), 89)).toEqual([])
  }
  for (const all of [
    ['r1 r2', ...times(2, 'r1 a tip'), 'r1 a c r2'],
    ['r1 r2', 'r1 a tip', 'r1 a c r2'],
  ]) {
    expect(named(graphOf(segments, all), 89)).toEqual([])
  }
})

test('a haplotype that reads an insertion backwards is counted for the way it takes', () => {
  const graph = graphOf({ ...R, a: 800, v: 5, w: 6, c: 700 }, [
    'r1 r2',
    'r1 a w c r2',
    ...times(2, '-r2 -c -v -a -r1'),
  ])
  expect(named(graph, 89).map(site => site.nodes)).toEqual([['w']])
})

test('and is read by its links where its nodes join the reference at both ends each', () => {
  // r2 goes on into y, and x comes back to r1, so the ends alone would read the
  // three backwards ways forwards
  const graph = graphOf(
    { r1: 1000, r2: 50, r3: 1000, x: 500, v: 5, w: 6, y: 600 },
    [
      'r1 r2 r3',
      'r1 r2 y r3',
      'r1 x r1 r2 r3',
      'r1 x w y r2 r3',
      ...times(3, '-r3 -r2 -y -v -x -r1'),
    ],
  )
  expect(named(graph, 89).map(site => site.nodes)).toEqual([['w']])
})

test('a contig that starts where an insertion does has not come to it from the reference', () => {
  const graph = graphOf({ ...R, a: 800, v: 5, w: 6, c: 700 }, [
    'r1 r2',
    ...times(3, 'r1 a w c r2'),
    ...times(4, 'a v c r2'),
  ])
  expect(named(graph, 89).map(site => site.nodes)).toEqual([['v']])
})

test('where haplotypes take the same nodes in another order the line is the whole way most take', () => {
  const graph = graphOf({ ...R, a: 800, p: 10, q: 11, v: 5, w: 6, c: 700 }, [
    'r1 r2',
    ...times(2, 'r1 a q p v c r2'),
    ...times(3, 'r1 a p q w c r2'),
  ])
  // a>q passes over p, and p>v>c over q and w
  expect(named(graph, 89)).toMatchObject([
    { nodes: [], links: ['a q'], bp: 10 },
    { nodes: ['v'], bp: 22 },
  ])
})

test('a node some haplotype comes to twice parts no ways, and one all come to once does', () => {
  const graph = graphOf(
    { ...R, a: 800, v: 5, w: 6, b: 200, d: 300, p: 7, q: 8, c: 700 },
    [
      'r1 r2',
      ...times(2, 'r1 a v b d p c r2'),
      ...times(2, 'r1 a v b d q c r2'),
      ...times(3, 'r1 a w b d p c r2'),
      'r1 a v b a v b d p c r2',
    ],
  )
  // to d four go by v and three by w, though more take w's way than either whole
  expect(named(graph, 89).map(site => site.nodes)).toEqual([['w'], ['q']])
})

// d parts none: one comes to it twice and one never. Most go by p and s, though
// more go by q than p
test('nor does one that some haplotype comes to twice and as many not at all', () => {
  const graph = graphOf(
    {
      ...R,
      a: 800,
      v: 5,
      w: 6,
      p: 7,
      q: 8,
      d: 300,
      s: 9,
      t: 10,
      u: 11,
      c: 700,
    },
    [
      'r1 r2',
      'r1 a v d w d r2',
      'r1 a r2',
      ...times(3, 'r1 a p d s c r2'),
      ...times(2, 'r1 a q d t c r2'),
      ...times(2, 'r1 a q d u c r2'),
    ],
  )
  const gone = named(graph, 89).flatMap(site => site.nodes)
  expect(gone).toContain('q')
  expect(gone).not.toContain('p')
})

test('a variant of several nodes is left out with the links between them', () => {
  const graph = graphOf({ ...R, a: 800, v: 5, w: 6, c: 700 }, [
    'r1 r2',
    ...times(3, 'r1 a c r2'),
    'r1 a v w c r2',
  ])
  expect(named(graph, 89)).toMatchObject([
    { nodes: ['v', 'w'], links: ['a v', 'v w', 'w c'], bp: 11 },
  ])
})

test('a node that is also come to from the reference is no variant of the insertion alone', () => {
  const ways = ['r1 r2', ...times(3, 'r1 a c r2'), 'r1 a v c r2']
  const segments = { ...R, a: 800, v: 5, c: 700 }
  expect(bpOf(graphOf(segments, ways), 89)).toEqual([5])
  expect(bpOf(graphOf(segments, [...ways, 'r1 v c r2']), 89)).toEqual([])
  expect(bpOf(graphOf(segments, [...ways, 'r1 a v r2']), 89)).toEqual([])
})

test('an insertion most read more than once over is left whole', () => {
  const graph = graphOf({ ...R, a: 800, v: 5, w: 6, c: 700 }, [
    'r1 r2',
    ...times(3, 'r1 a v c a v c r2'),
    'r1 a w c r2',
  ])
  expect(named(graph, 89)).toEqual([])
})

test('its variants are where most come back to the reference from it', () => {
  for (const [way, at] of [
    ['r1 a v c r3', 1050],
    ['r1 a v c r2 r3', 1000],
  ] as const) {
    const graph = graphOf(
      { r1: 1000, r2: 50, r3: 1000, a: 800, v: 5, w: 6, c: 700 },
      ['r1 r2 r3', 'r1 a w c r3', 'r1 a v c r2 r3', ...times(3, way)],
    )
    expect(named(graph, 89)).toMatchObject([{ nodes: ['w'], at }])
  }
})

test('one some haplotype has in place of a longer stretch of the reference is left whole', () => {
  const segments = { r1: 1000, r2: 1500, r3: 1000, a: 800, v: 5, c: 700 }
  const ways = ['r1 r2 r3', ...times(3, 'r1 a c r3'), 'r1 a v c r3']
  expect(bpOf(graphOf(segments, ways), 89)).toEqual([5])
  expect(bpOf(graphOf({ ...segments, r2: 1501 }, ways), 89)).toEqual([])
  // whichever way the reference reads the nodes it leaves and comes back to
  const turned = ways.map(way =>
    way
      .split(' ')
      .map(id => (id.startsWith('r') ? id : `-${id}`))
      .join(' '),
  )
  expect(bpOf(graphOf(segments, turned), 89)).toEqual([5])
  expect(bpOf(graphOf({ ...segments, r2: 1501 }, turned), 89)).toEqual([])
  // but not one that goes back over the reference
  expect(
    bpOf(
      graphOf(segments, [
        'r1 r2 r3',
        ...times(3, 'r1 r2 a c r2 r3'),
        'r1 r2 a v c r2 r3',
      ]),
      89,
    ),
  ).toEqual([5])
})

test('an insertion some haplotype turns round in is left whole', () => {
  const graph = graphOf({ ...R, a: 800, v: 5, w: 6, c: 700 }, [
    'r1 r2',
    ...times(3, 'r1 a v c r2'),
    'r1 a w c r2',
    'r1 a -c r2',
  ])
  expect(named(graph, 89)).toEqual([])
})

test('so is one the drawing holds only part of, and one of no size of its own', () => {
  const ways = ['r1 r2', ...times(3, 'r1 a v c r2'), 'r1 a w c r2']
  const whole = graphOf({ ...R, a: 800, v: 5, w: 6, c: 700 }, ways)
  expect(bpOf(whole, 89)).toEqual([11])
  for (const more of [
    { placeholder: true as const },
    { landsPast: [9000] },
    { continuesPastRead: 'end' as const },
  ]) {
    const nodes = whole.nodes.map((n): GraphNode =>
      n.name === 'a' ? { ...n, ...more } : n,
    )
    expect(named({ ...whole, nodes }, 89)).toEqual([])
  }
  // 80 bp in all: a site of the reference, for its fold to leave out
  const small = graphOf({ ...R, a: 40, v: 5, w: 6, c: 35 }, ways)
  expect(named(small, 89)).toEqual([])
  // or 80 and the 10 bp of the reference it passes over
  const over = graphOf(
    { r1: 1000, r2: 10, r3: 1000, a: 40, v: 5, w: 6, c: 35 },
    ['r1 r2 r3', ...times(3, 'r1 a v c r3'), 'r1 a w c r3'],
  )
  expect(bpOf(over, 89)).toEqual([11])
})

test('without walks nothing says which way most take, and nothing is left out', () => {
  const links = ['r1 r2', 'r1 a', 'a p', 'p c', 'a c', 'c r2'].map(link => {
    const [from, to] = link.split(' ')
    return `L\t${from}\t+\t${to}\t+\t0M`
  })
  const segments = { ...R, a: 800, p: 60, c: 700 }
  for (const order of [links, links.toReversed()]) {
    const graph = graphOf(segments, ['r1 r2'], { walks: false, links: order })
    expect(insertionSites(graph, bp => bp < 89)).toEqual([])
  }
})

// a small variant of the reference tied to an insertion
const tied = (ways: readonly string[], segments: Record<string, number> = {}) =>
  named(
    graphOf(
      {
        r1: 1000,
        r2: 30,
        r3: 40,
        r4: 1000,
        x: 8,
        y: 9,
        a: 800,
        c: 700,
        ...segments,
      },
      ['r1 r2 r3 r4', ...times(5, 'r1 r2 r3 a c r4'), ...ways],
    ),
    89,
  ).map(({ nodes, at, bp, stands }) => ({ nodes, at, bp, stands }))

test('a small variant of the reference is left out where a haplotype goes on from it into an insertion', () => {
  const x = { nodes: ['x'], at: [1000, 1030], bp: 38 }
  expect(tied(['r1 x r3 r4', 'r1 x c r4'])).toEqual([
    { ...x, stands: 'end of r1' },
  ])
  // or comes to it from one, which it then goes back to the reference by
  expect(tied(['r1 x r3 r4', 'r1 r2 r3 a x r3 r4'])).toEqual([
    { ...x, stands: 'start of r3' },
  ])
})

test('but not where it is as large as one drawn, lies on a way through the insertion, or has no one place', () => {
  expect(tied(['r1 x r3 r4', 'r1 x c r4'], { x: 59 })).toEqual([])
  expect(tied(['r1 x r3 r4', 'r1 r2 r3 a x c r4'])).toEqual([])
  expect(tied(['r1 x r3 r4', 'r1 r2 x r3 r4', 'r1 x c r4'])).toEqual([])
  expect(tied(['r1 x r3 r4', 'r1 x r2 r3 r4', 'r1 x c r4'])).toEqual([])
})

test('one of several nodes is left out with the links between them', () => {
  const graph = graphOf({ r1: 1000, r2: 1000, x: 8, y: 9, a: 800, c: 700 }, [
    'r1 r2',
    ...times(5, 'r1 a c r2'),
    'r1 x y r2',
    'r1 x y c r2',
  ])
  expect(named(graph, 89)).toMatchObject([
    { nodes: ['x', 'y'], links: ['r1 x', 'x y', 'y r2'], bp: 17 },
  ])
})

test('the place of one that comes back to the reference before where it left it is that stretch', () => {
  const graph = graphOf({ r1: 1000, r2: 30, r3: 1000, x: 8, a: 800, c: 700 }, [
    'r1 r2 r3',
    ...times(5, 'r1 r2 a c r3'),
    'r1 r2 x r2 r3',
    'r1 r2 x c r3',
  ])
  expect(named(graph, 89)).toMatchObject([
    { nodes: ['x'], at: [1000, 1030], bp: 38 },
  ])
})

test('its place is read off the reference the way the reference reads its nodes', () => {
  const graph = graphOf({ r1: 1000, r2: 30, r3: 1000, x: 8, a: 800, c: 700 }, [
    'r1 -r2 r3',
    ...times(5, 'r1 -r2 a c r3'),
    'r1 x -r2 r3',
    'r1 x c r3',
  ])
  // whichever strand the node's own id is of
  const own = (id: string) => (id === 'r2-' ? 'r2+' : id)
  const flipped = {
    ...graph,
    nodes: graph.nodes.map(n => ({ ...n, id: own(n.id) })),
    edges: graph.edges.map(e => ({ ...e, from: own(e.from), to: own(e.to) })),
    paths: graph.paths!.map(p => ({ ...p, nodeIds: p.nodeIds.map(own) })),
  }
  for (const read of [graph, flipped]) {
    expect(named(read, 89)).toMatchObject([{ nodes: ['x'], at: 1000, bp: 8 }])
  }
})

const RULER = {
  start: 0,
  end: 1581,
  pxPerBp: 1,
  heightPx: 163,
  hides: { px: smallSitePx(14), pxPerBp: 1 },
}
const STRESS = { layout: { mode: 'force', engine: 'stress' } } as const
const fitOf = (ruler: object = {}) => ({
  width: 1388,
  height: 243,
  ruler: { ...RULER, ...ruler },
})
const laid = async (graph: Graph, ruler?: object) => {
  const { result } = await forceLayout(
    graph,
    STRESS,
    layoutEngine,
    fitOf(ruler),
  )
  const { origin, unit } = result.ruled!
  return {
    result,
    unit,
    line: (name: string) =>
      result.nodePositions[graph.nodes.find(n => n.name === name)!.id]!.map(
        p => ({ x: origin + p.x / unit, y: p.y / unit }),
      ),
  }
}

test('on a ruler an insertion laid out without them hangs straight down from its foot', async () => {
  const { line } = await laid(asip())
  const loop = ['head', 'a', 'b', 'most', 'c'].flatMap(line)
  const left = loop.reduce((m, p) => Math.min(m, p.x), Infinity)
  const right = loop.reduce((m, p) => Math.max(m, p.x), -Infinity)
  expect(loop[0]!.x).toBeCloseTo(581, 0)
  expect(loop.at(-1)!.x).toBeCloseTo(581, 0)
  expect(Math.abs((left + right) / 2 - 581)).toBeLessThan(1)
  expect(right - left).toBeGreaterThan(50)
})

test('a graph laid out without them keeps the units it has whole, and each is a point where it stands', async () => {
  const graph = asip()
  const { result, line, unit } = await laid(graph)
  expect(line('more')).toEqual([line('a').at(-1)])
  expect(line('two')).toEqual([line('r1').at(-1)])
  expect(result.leftOut!.map(({ bp }) => bp).toSorted((a, b) => a - b)).toEqual(
    [2, 23, 66],
  )
  expect(unit).toBe((await laid(graph, { hides: undefined })).unit)
})

test('a graph laid out without them is at the scale it has whole, or that of the cut its marks are drawn on', async () => {
  const graph = asip()
  const other = graphOf({ r1: 9000, r2: 9000, v: 500 }, ['r1 r2', 'r1 v r2'])
  const scaleOf = async (of: Graph, hides: Ruler['hides']) => {
    const scales: number[] = []
    const { result } = await forceLayout(
      of,
      STRESS,
      request => {
        scales.push(request.options.nodeLengthPerMegabase)
        return layoutEngine(request)
      },
      fitOf({ hides }),
    )
    expect(!!result.leftOut).toBe(!!hides)
    expect(scales).toHaveLength(1)
    return scales[0]!
  }
  const own = await scaleOf(graph, undefined)
  expect(await scaleOf(graph, RULER.hides)).toBe(own)
  // which counts no skip that runs off the view
  const large = twentySites()
  const past = { ...large, nodes: [...large.nodes, OFF_VIEW] }
  const scaleOfLarge = await scaleOf(large, undefined)
  for (const hides of [undefined, RULER.hides]) {
    expect(await scaleOf(past, hides)).toBe(scaleOfLarge)
  }
  const marked = { ...graph, walkEventsOn: other }
  const theirs = await scaleOf(marked, undefined)
  expect(theirs).not.toBe(own)
  expect(await scaleOf(marked, RULER.hides)).toBe(theirs)
})

// An insertion most take twenty variants of 30 bp in, and one twenty of 25
function twentySites() {
  const sites = Array.from({ length: 20 }, (_, i) => i)
  const way = (variant: string) =>
    ['r1', 'a', ...sites.flatMap(i => [`${variant}${i}`, `b${i}`])].join(' ')
  return graphOf(
    {
      r1: 1000,
      r2: 1495,
      r3: 60,
      r4: 1000,
      a: 500,
      ...Object.fromEntries(
        sites.flatMap(i => [
          [`b${i}`, 25],
          [`v${i}`, 25],
          [`w${i}`, 30],
          // drawn, so that each site stands on its own
          [`x${i}`, 100],
        ]),
      ),
    },
    [
      'r1 r2 r3 r4',
      ...times(3, `${way('w')} r4`),
      `${way('x')} r4`,
      `${way('v')} r3 r4`,
    ],
  )
}

// a skip over all of the view, which starts and ends past it
const OFF_VIEW: GraphNode = {
  id: 'off+',
  name: 'off',
  length: 0,
  depth: 1,
  continuesPastRead: 'both',
  replaces: { start: 0, end: 4081 },
}

test('the layout is handed none of their nodes or links', async () => {
  const graph = asip()
  const sites = insertionSites(graph, bp => bp < 89)
  const names = new Map(graph.nodes.map(n => [n.id, n.name]))
  const handed: Graph[] = []
  await withoutSites(graph, sites, [], lay => {
    handed.push(lay)
    return Promise.resolve({ result: { nodePositions: {} }, duration: 0 })
  })
  expect(handed).toHaveLength(1)
  const { nodes, edges } = handed[0]!
  expect(nodes.map(n => n.name).toSorted(byName)).toEqual(
    ['a', 'b', 'c', 'head', 'most', 'r1', 'r2', 'r3', 'r4'].toSorted(byName),
  )
  const links = edges.map(e => `${names.get(e.from)} ${names.get(e.to)}`)
  expect(links).toContain('b most')
  expect(links).not.toContain('b c')
  expect(links.join()).not.toMatch(/two|more/)
})

// Three take q, two of them past a small variant that is left out, and two
// neither: of the ways that are left whole most go by neither, which p is small
// beside and q is not
test('nothing more is left out of it for what it is made without', async () => {
  const graph = graphOf(
    { ...R, a: 600, s: 5, t: 6, b: 300, p: 80, q: 100, c: 600 },
    [
      'r1 r2',
      ...times(2, 'r1 a s b q c r2'),
      ...times(2, 'r1 a t b c r2'),
      'r1 a t b q c r2',
      'r1 a t b p c r2',
    ],
  )
  const { result, line } = await laid(graph, { end: 2000 })
  expect(result.leftOut!.map(site => site.bp)).toEqual([11])
  expect(line('p').length).toBeGreaterThan(1)
})

// One takes the 25 bp of each of twenty variants that the rest have 30 for, and
// comes back by a link of its own: 500 bp of its insertion are left out, which is
// longer than the 1,495 bp it replaces with them and shorter without
test('an insertion is no skip of the reference for want of what is left out of it', async () => {
  const graph = twentySites()
  const { result, unit } = await laid(graph, { end: 3555 })
  expect(result.leftOut).toHaveLength(20)
  expect(result.deletionRoutes ?? {}).toEqual({})
  expect(drawnMarks([drawnFrom(graph, result, 1 / unit)]).archSkip).toBe(false)
})

test('nothing is left out off a ruler that hides none, of a fold, a pick, or by another engine', async () => {
  const graph = asip()
  const other = {
    ...STRESS,
    layout: { ...STRESS.layout, engine: 'fmmm' },
  } as const
  const whole = await laid(graph, { hides: undefined })
  expect(whole.result.leftOut).toBeUndefined()
  expect(whole.line('more').length).toBeGreaterThan(2)
  const fmmm = await forceLayout(graph, other, layoutEngine, fitOf())
  expect(fmmm.result.leftOut).toBeUndefined()
  for (const fold of [
    { threadFold: { belowBp: 1, haplotypes: 25 } },
    { variantFold: { belowBp: 1, columnBp: 10 } },
  ]) {
    const { result } = await laid({ ...graph, ...fold } as Graph)
    expect(result.leftOut).toBeUndefined()
  }
})

test('the routes of skips stay with their own links', async () => {
  const segments = { ...ASIP, r4: 200, r5: 300, r6: 500 }
  const onward = (way: string) => way.replace('r4', 'r4 r5 r6')
  const graph = graphOf(segments, [
    ...ASIP_WAYS.map(onward),
    ...times(3, 'r1 r2 r3 r4 r6'),
  ])
  const { result, unit } = await laid(graph, { end: 1581 })
  const names = new Map(graph.nodes.map(n => [n.id, n.name]))
  const skip = graph.edges.findIndex(
    e => names.get(e.from) === 'r4' && names.get(e.to) === 'r6',
  )
  const route = result.deletionRoutes![skip]!
  expect(route[0]!.x / unit).toBeCloseTo(781, -1)
  expect(route.at(-1)!.x / unit).toBeCloseTo(1081, -1)
})

// 300 bp in place of 2 kb, beside the insertion
test('and so do the feet of one, past a skip that runs off the view', async () => {
  const onward = (way: string) => way.replace('r4', 'r4 r5 r6')
  const plain = graphOf({ ...ASIP, r5: 2000, r6: 500, q: 300 }, [
    ...ASIP_WAYS.map(onward),
    ...times(3, 'r1 r2 r3 r4 q r6'),
  ])
  const first = plain.nodes.find(n => n.name === 'r1')!
  const graph = {
    ...plain,
    nodes: [...plain.nodes, OFF_VIEW],
    edges: [{ from: first.id, to: OFF_VIEW.id }, ...plain.edges],
  }
  const dotted = (result: LayoutResult) =>
    Object.keys(result.deletionRoutes!)
      .map(Number)
      .filter(i => !result.courses?.includes(i))
  const alone = await laid(plain, { end: 4081 })
  const both = await laid(graph, { end: 4081 })
  const names = new Map(plain.nodes.map(n => [n.id, n.name]))
  expect(alone.result.leftOut).toHaveLength(3)
  expect(
    dotted(alone.result).map(i => {
      const { from, to } = plain.edges[i]!
      return `${names.get(from)} ${names.get(to)}`
    }),
  ).toEqual(['r4 q', 'q r6'])
  expect(dotted(both.result)).toEqual(dotted(alone.result).map(i => i + 1))
})

const optionsOf = (
  graph: Graph,
  result: LayoutResult,
  scale: number,
  highlight?: BuildOptions['highlight'],
): BuildOptions => ({
  ...layoutGeometryInputs(
    result,
    deletionDrawing(graph, deletionEdges(graph), true),
  ),
  graph,
  nodeById: new Map(graph.nodes.map(n => [n.id, n])),
  // as wide as the host's threads, by which it sizes what it hides
  spec: drawnSpec(graph, {
    ...STRESS,
    nodes: { encoding: { strokeWidth: { value: 14 } } },
  }),
  axis: { scaleX: scale, scaleY: scale },
  highlight,
})
const drawnFrom = (
  graph: Graph,
  result: LayoutResult,
  scale: number,
  highlight?: BuildOptions['highlight'],
) => buildGeometry(optionsOf(graph, result, scale, highlight))
const linksOf = (
  graph: Graph,
  { edgeCurveRuns }: ReturnType<typeof drawnFrom>,
) => {
  const name = new Map(graph.nodes.map(n => [n.id, n.name]))
  return new Map(
    [...edgeCurveRuns]
      .filter(([, run]) => run.count > 0)
      .map(([i, run]) => {
        const { from, to } = graph.edges[i]!
        return [`${name.get(from)} ${name.get(to)}`, run]
      }),
  )
}

test('the drawing leaves out their nodes and links, and counts each with the sites it folds', async () => {
  const graph = asip()
  const { result, unit } = await laid(graph)
  const batch = drawnFrom(graph, result, 1 / unit)
  const name = new Map(graph.nodes.map(n => [n.id, n.name]))
  const drawn = [...batch.nodeStrokeRuns.keys()].map(id => name.get(id))
  for (const id of ['head', 'a', 'b', 'most', 'c']) {
    expect(drawn).toContain(id)
  }
  expect(drawn).not.toContain('more')
  expect(drawn).not.toContain('two')
  // and are not found under a pointer
  const { nodes } = batch.collapsed!
  expect([...nodes].map(id => name.get(id)!).toSorted(byName)).toEqual([
    'more',
    'two',
  ])
  const links = linksOf(graph, batch)
  for (const gone of ['r1 two', 'two r2', 'a more', 'more b', 'b c']) {
    expect(links.has(gone)).toBe(false)
  }
  const { sites } = batch.collapsed!
  // by how many haplotypes take each
  expect(
    sites.map(({ bp, count }) => [bp, count]).sort((a, b) => a[0]! - b[0]!),
  ).toEqual([
    [2, 11],
    [23, 1],
    [66, 1],
  ])
  // where each stands, by which the key counts those in view
  const end = (id: string) =>
    result.nodePositions[graph.nodes.find(n => n.name === id)!.id]!.at(-1)!
  const skipped = sites.find(site => site.bp === 23)!
  expect([skipped.x, skipped.y]).toEqual([end('b').x, end('b').y])
})

test('one that is a link alone is of the haplotypes that take it, not their contigs', async () => {
  const graph = graphOf(
    { ...R, a: 800, v: 50, c: 700 },
    ['r1 r2', ...times(4, 'r1 a v c r2'), ...times(3, 'r1 a c r2')],
    { haplotypes: ['h0', 'h1', 'h2', 'h3', 'h4', 'h4', 'h5'] },
  )
  const { result, unit } = await laid(graph, { end: 2000 })
  const { sites } = drawnFrom(graph, result, 1 / unit).collapsed!
  expect(sites.map(({ bp, count }) => [bp, count])).toEqual([[50, 2]])
})

test('a way into an insertion past what is left out is a plain link, hung under the reference and no skip', async () => {
  const graph = asip()
  const { result, unit } = await laid(graph)
  const batch = drawnFrom(graph, result, 1 / unit)
  const run = linksOf(graph, batch).get('two a')!
  const strokes = batch.edgeCurves.slice(run.start, run.start + run.count)
  expect(strokes.length).toBeGreaterThan(0)
  for (const stroke of strokes) {
    expect(stroke.skip).toBeUndefined()
    expect(stroke.arch).toBeUndefined()
  }
  const { archSkip, shortSkip, plainLink } = drawnMarks([batch])
  expect({ archSkip, shortSkip, plainLink }).toEqual({
    archSkip: false,
    shortSkip: false,
    plainLink: true,
  })
  const curves = strokes.flatMap(stroke => stroke.curves)
  const lowest = curves.reduce((m, c) => Math.max(m, c.y1), 0)
  expect(curves[0]!.x0 / unit).toBeCloseTo(500, 0)
  expect(curves[0]!.y0).toBeCloseTo(0, 3)
  expect(lowest / unit).toBeGreaterThan(14)
})

test('a hit test curves it as the drawing does', async () => {
  const graph = asip()
  const { result, unit } = await laid(graph)
  const names = new Map(graph.nodes.map(n => [n.id, n.name]))
  const hung = graph.edges.findIndex(
    e => names.get(e.from) === 'two' && names.get(e.to) === 'a',
  )
  expect(result.courses).toEqual([hung])
  const options = optionsOf(graph, result, 1 / unit)
  const drawn = drawnOf(options, buildGeometry(options))
  expect(drawn.collapsed!.courses).toBe(result.courses)
  const [, middle] = result.deletionRoutes![hung]!.slice(7)
  expect(findHoveredEdge(drawn, middle!.x, middle!.y)).toBe(hung)
})

test('but one that is a foot of a skip is no plain link', async () => {
  const graph = asip()
  const sites = insertionSites(graph, bp => bp < 89)
  const names = new Map(graph.nodes.map(n => [n.id, n.name]))
  const linkOf = (from: string, to: string) =>
    graph.edges.findIndex(
      e => names.get(e.from) === from && names.get(e.to) === to,
    )
  const hung = linkOf('two', 'a')
  const kept = linkOf('c', 'r4')
  const foot = (edgeIndex: number) => ({
    edgeIndex,
    from: '',
    to: '',
    refName: 'ref',
    start: 0,
    end: 9,
    replacedBp: 9,
    drawn: 9,
    nodes: [],
    sameStretch: true,
  })
  const nodePositions = Object.fromEntries(
    graph.nodes.map((n, i) => [n.id, [{ x: i, y: 0 }]]),
  )
  const handed: number[] = []
  const without = (feet: number[]) =>
    withoutSites(graph, sites, feet.map(foot), (left, of) => {
      for (const { edgeIndex } of of) {
        handed.push(graph.edges.indexOf(left.edges[edgeIndex]!))
      }
      return Promise.resolve({ result: { nodePositions }, duration: 0 })
    })
  expect((await without([])).result.courses).toEqual([hung])
  expect(handed).toEqual([])
  expect((await without([hung, kept])).result.courses).toBeUndefined()
  expect(handed).toEqual([kept])
})

test('so is a way out of one', async () => {
  const graph = graphOf({ ...ASIP, r4: 40, r5: 1000 }, [
    'r1 r2 r3 r4 r5',
    ...times(12, 'r1 r2 r3 head a b most c r4 r5'),
    ...times(3, 'r1 r2 r3 r4 two r5'),
    'r1 r2 r3 head a b most two r5',
  ])
  const { result, unit } = await laid(graph, { end: 1621 })
  const names = new Map(graph.nodes.map(n => [n.id, n.name]))
  const out = graph.edges.findIndex(
    e => names.get(e.from) === 'most' && names.get(e.to) === 'two',
  )
  expect(result.deletionRoutes![out]).toBeDefined()
  const batch = drawnFrom(graph, result, 1 / unit)
  const run = linksOf(graph, batch).get('most two')!
  const curves = batch.edgeCurves
    .slice(run.start, run.start + run.count)
    .flatMap(stroke => stroke.curves)
  expect(curves.at(-1)!.x1 / unit).toBeCloseTo(621, 0)
  // from the end of `most`, not its start 23 bp before
  const most =
    result.nodePositions[graph.nodes.find(n => n.name === 'most')!.id]!
  expect([curves[0]!.x0, curves[0]!.y0]).toEqual([
    most.at(-1)!.x,
    most.at(-1)!.y,
  ])
  expect(drawnMarks([batch]).archSkip).toBe(false)
})

test('a link read backwards is hung from the same end', async () => {
  const forward = graphOf({ ...ASIP, r4: 40, r5: 1000 }, [
    'r1 r2 r3 r4 r5',
    ...times(12, 'r1 r2 r3 head a b most c r4 r5'),
    ...times(3, 'r1 r2 r3 r4 two r5'),
    'r1 r2 r3 head a b most two r5',
  ])
  const names = new Map(forward.nodes.map(n => [n.id, n.name]))
  const out = forward.edges.findIndex(
    e => names.get(e.from) === 'most' && names.get(e.to) === 'two',
  )
  const graph = {
    ...forward,
    edges: forward.edges.map((e, i) =>
      i === out
        ? {
            ...e,
            from: e.to,
            to: e.from,
            fromStrand: '-' as const,
            toStrand: '-' as const,
          }
        : e,
    ),
  }
  const { result } = await laid(graph, { end: 1621 })
  const { x, y } = result.nodePositions[forward.edges[out]!.from]!.at(-1)!
  expect(result.deletionRoutes![out]!.at(-1)).toEqual({ x, y })
})

test('and hangs no lower than the drawing does without it, however far off it comes in', async () => {
  const graph = graphOf({ ...ASIP, r2: 540 }, ASIP_WAYS)
  const { result } = await laid(graph, { end: 2081 })
  const lowest = (lines: NonNullable<LayoutResult['deletionRoutes']>[0][]) =>
    lines.flat().reduce((m, p) => Math.max(m, p.y), 0)
  const loops = lowest(Object.values(result.nodePositions))
  const routes = lowest(Object.values(result.deletionRoutes!))
  expect(routes).toBeLessThanOrEqual(loops)
  expect(routes).toBeGreaterThan(loops * 0.9)
})

test("a lifted walk's lane goes through one along the insertion, not across it from the reference", async () => {
  const graph = asip()
  const { result, unit } = await laid(graph)
  for (const i of [0, 1]) {
    const name = graph.paths!.find(p => p.name.startsWith(`h${i}#`))!.name
    const lift = walkLift(graph, drawnSpec(graph, { walks: [{ name }] }))
    const lanes = drawnFrom(graph, result, 1 / unit, lift).edgeCurves.filter(
      ({ walk }) => walk !== undefined,
    )
    expect(lanes.length).toBeGreaterThan(0)
    const longest = lanes
      .flatMap(({ curves }) => curves)
      .reduce((m, c) => Math.max(m, Math.hypot(c.x1 - c.x0, c.y1 - c.y0)), 0)
    expect(longest / unit).toBeLessThan(30)
  }
})

test('what is left out goes by the zoom itself, as the number in the key does, and not the step it is laid at', async () => {
  // 88 px: 84 bp at 1.05 px a bp, where the ruler's step is still 1
  const graph = graphOf({ ...R, a: 800, v: 60, w: 80, x: 85, c: 700 }, [
    'r1 r2',
    ...times(3, 'r1 a c r2'),
    'r1 a v c r2',
    'r1 a w c r2',
    'r1 a x c r2',
  ])
  for (const pxPerBp of [1.05, 1, 0.9]) {
    const { result, unit } = await laid(graph, {
      end: 2000,
      hides: { ...RULER.hides, pxPerBp },
    })
    const hidden = result.leftOut!.map(site => site.bp).sort((a, b) => a - b)
    const under = foldedUnderBp(
      drawnFrom(graph, result, pxPerBp / unit).collapsed!,
    )
    expect(under).toBe(Math.ceil(smallSitePx(14) / pxPerBp))
    expect(hidden).toEqual([60, 80, 85].filter(bp => bp < under))
  }
})

test('one no zoom draws as long as a loop takes is hidden while it is under three px, as one of the reference is', async () => {
  // some 15 px a bp at the deepest, where a loop takes 88 px
  const graph = graphOf({ ...R, a: 800, v: 5, c: 700 }, [
    'r1 r2',
    ...times(3, 'r1 a c r2'),
    'r1 a v c r2',
  ])
  for (const [pxPerBp, hidden] of [
    [1, []],
    [0.5, [5]],
  ] as const) {
    const { result } = await laid(graph, {
      end: 2000,
      hides: { ...RULER.hides, pxPerBp },
    })
    expect((result.leftOut ?? []).map(site => site.bp)).toEqual(hidden)
  }
})

test('while a zoom waits for its own layout the key holds what is hidden yet', async () => {
  const graph = asip()
  const { result, unit } = await laid(graph)
  const near = drawnFrom(graph, result, 4 / unit)
  expect(foldedUnderBp(near.collapsed!)).toBe(67)
})

test('a layout is another where another size leaves out others, and the same where it leaves out the same', async () => {
  const graph = asip()
  const at = (pxPerBp: number) => fitOf({ hides: { ...RULER.hides, pxPerBp } })
  const { result } = await laid(graph)
  const key = (pxPerBp: number) => engineKey(graph, STRESS, at(pxPerBp))
  expect(key(1.1)).toBe(key(1))
  expect(key(1.4)).not.toBe(key(1))
  expect(leavesOutAsNow(graph, STRESS, at(1.1), result)).toBe(true)
  expect(leavesOutAsNow(graph, STRESS, at(1.4), result)).toBe(false)
})

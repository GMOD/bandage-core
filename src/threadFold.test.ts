import { foldGraph } from '@jbrowse/graph-fold'

import { figureSvg } from './figure'
import { figureData } from './figureData'
import { foldedNodeLines, foldedNodeTitle } from './foldedHover'
import { gfaTables } from './gfa/gfaTables'
import { isDepthLinear } from './grammar/channels'
import { GRAPH_DEFAULTS } from './grammar/defaults'
import { resolveGraphSpec, walkSpecOf } from './grammar/resolve'
import { drawnMarks, graphKey, walkKeyEntry, walkScaleEnds } from './graphKey'
import {
  NO_HAPLOTYPES,
  formatShare,
  labelledHaplotypes,
  HAPLOTYPES_KEY,
  haplotypesKey,
} from './graphLabels'
import { nodeEndLabel, nodeLengthText, readEdgeSides } from './hoverText'
import { layoutModeByValue } from './layoutModes'
import {
  MIN_SHARE_LANE_PX,
  SHARE_LANE_PX,
  COUNT_LANE_LOG_PX,
  COUNT_LANE_PX,
  countLaneWidthPx,
  countLanes,
  linkPasses,
} from './nodeWidths'
import { loadGraph } from './pipeline'
import { RAMP_PIECE_DEG, REFERENCE_RAMP_MAX_HUE } from './referenceRampCss'
import { buildGeometry } from './renderer/GeometryBuilder'
import { abgrBlue, abgrGreen, abgrRed } from './renderer/colorBits'
import { graphPaint, nodeInk } from './renderer/graphPaint'
import { LANE_HEADS_AGAINST_KEY } from './renderer/laneHeads'
import { drawnSpec } from './renderer/specFixtures.fixture'
import {
  breaksInside,
  eventsAtNode,
  foldThreads,
  threadFoldInput,
  threadLayers,
  threadPicks,
  threadsOf,
  threadsThrough,
} from './threadFold'
import { threadLabel } from './threadKey'
import { maxOf, minOf } from './util/minMax'
import { encodedColor } from './walkEncoding'
import { facetLifts, walkLift } from './walkHighlight'
import { walkKey } from './walkKey'

import type { PathEnd } from './gfa/walkRuns'
import type { GraphSpec, WalkSpec } from './grammar/spec'
import type { Graph, NodeSegment } from './types'
import type { WalkLift } from './walkHighlight'

// The reference walks a s b c. h1 takes t for s, a 1 bp difference; h2 and h3
// take t too and skip b's 2 kb; h4 reads b reversed.
const GFA = `S\ta\t*\tLN:i:1000
S\ts\t*\tLN:i:1
S\tt\t*\tLN:i:1
S\tb\t*\tLN:i:2000
S\tc\t*\tLN:i:1000
L\ta\t+\ts\t+\t0M
L\ta\t+\tt\t+\t0M
L\ts\t+\tb\t+\t0M
L\tt\t+\tb\t+\t0M
L\tb\t+\tc\t+\t0M
L\ts\t+\tc\t+\t0M
L\tt\t+\tc\t+\t0M
L\ts\t+\tb\t-\t0M
L\tb\t-\tc\t+\t0M
W\tref\t0\tchr\t0\t4001\t>a>s>b>c
W\th1\t1\tchr\t0\t4001\t>a>t>b>c
W\th2\t1\tchr\t0\t2001\t>a>t>c
W\th3\t1\tchr\t0\t2001\t>a>t>c
W\th4\t1\tchr\t0\t4001\t>a>s<b>c`

const whole = loadGraph(GFA, 'toy', { referencePath: 'ref#0#chr' })

function inputOf(graph: Graph) {
  const input = threadFoldInput(graph)
  if (input.reason !== undefined) {
    throw new Error(input.reason)
  }
  return input
}

function folded(graph = whole, belowBp = 500) {
  const result = foldThreads(graph, belowBp)
  if (!result.folded) {
    throw new Error(result.reason)
  }
  return result
}

const SHARES: GraphSpec['labels'] = { haplotypes: { show: true } }

const BY_WALKS: GraphSpec = {
  nodes: {
    encoding: {
      strokeWidth: { field: 'depth', scale: { type: 'linear' } },
    },
  },
  links: {
    encoding: {
      strokeWidth: { field: 'depth', scale: { type: 'linear' } },
    },
  },
}

const depthAt = (thickness: number): GraphSpec => ({
  nodes: {
    encoding: {
      strokeWidth: {
        field: 'depth',
        scale: { type: 'sqrt', range: [0.3 * thickness, 3 * thickness] },
      },
    },
  },
})

const lifted = (graph: Graph, walks: WalkSpec[], spec?: GraphSpec) =>
  walkLift(graph, drawnSpec(graph, { ...spec, walks }))

const threadWalks = (graph: Graph, picks: string[]) =>
  threadLayers(
    graph,
    picks.map(walk => ({ walk })),
  ).map(walkSpecOf)

const threadLift = (graph: Graph, picks: string[]) => {
  const layers = threadLayers(
    graph,
    picks.map(walk => ({ walk })),
  )
  return walkLift(
    graph,
    drawnSpec(graph, { walks: layers.map(walkSpecOf) }),
    threadPicks(layers),
  )
}

const allWalks = (graph: Graph): WalkSpec[] =>
  graph.paths!.map(p => ({ name: p.name }))

test('the input is the reference first, a reversed step behind a dash', () => {
  const input = inputOf(whole)
  expect(input.tracks.map(t => t.name)).toEqual([
    'ref#0#chr',
    'h1#1#chr',
    'h2#1#chr',
    'h3#1#chr',
    'h4#1#chr',
  ])
  expect(input.tracks[0]).toMatchObject({ indexOfFirstBase: 0 })
  expect(input.tracks[4]!.sequence).toEqual(['a', 's', '-b', 'c'])
  expect(input.tracks[4]!.haplotype).toBe('h4#1')
  expect(input.refName).toBe('ref#0#chr')
})

test('the reference moves to the front from wherever the file lists it', () => {
  const last = GFA.split('\n')
  const ref = last.findIndex(line => line.startsWith('W\tref'))
  const moved = [...last.filter((_, i) => i !== ref), last[ref]!].join('\n')
  const input = inputOf(loadGraph(moved, 'toy', { referencePath: 'ref#0#chr' }))
  expect(input.tracks[0]!.name).toBe('ref#0#chr')
  expect(input.tracks).toHaveLength(5)
})

test('folded nodes are segments placed on the reference at their bp', () => {
  const { graph } = folded()
  expect(graph.anchoredBy).toBe('tags')
  expect(graph.referencePath).toBe('ref#0#chr')
  expect(
    graph.nodes.map(n => [n.id, n.length, n.stable?.start, n.stable?.rank]),
  ).toEqual([
    ['a+', 1000, 0, 0],
    ['s+', 1, 1000, 0],
    ['b+', 2000, 1001, 0],
    ['c+', 1000, 3001, 0],
  ])
  expect(graph.nodes.every(n => n.stable?.refName === 'ref#0#chr')).toBe(true)
  expect(graph.nodes[0]!.members).toEqual(['a', 't'])
})

test('a thread is the walks of one route, with their count and names, the ones that walk most first', () => {
  const { graph } = folded()
  expect(
    graph.paths!.map(p => [p.name, p.count, p.members, p.nodeIds.join(' ')]),
  ).toEqual([
    ['ref#0#chr', 1, ['ref#0#chr'], 'a+ s+ b+ c+'],
    ['h1#1#chr', 1, ['h1#1#chr'], 'a+ s+ b+ c+'],
    ['h4#1#chr', 1, ['h4#1#chr'], 'a+ s+ b+ c+'],
    ['h2#1#chr', 2, ['h2#1#chr', 'h3#1#chr'], 'a+ c+'],
  ])
  expect(graph.paths![3]!.variation).toBe(
    '2 haplotypes: 1 bp of smaller differences not drawn, in each',
  )
  expect(graph.threadFold).toEqual({
    belowBp: 500,
    haplotypes: 5,
    walks: 5,
    stepless: 0,
    departing: [],
    encoding: {
      strokeWidth: { field: 'haplotypes' },
      lightness: { field: 'reaching' },
    },
  })
  // h1's t for s, 1 bp, the one site merged, carried by 1 of 5 haplotypes
  expect(graph.hiddenSites).toEqual([
    { refName: 'ref#0#chr', start: 1000, end: 1001, common: false },
  ])
})

test('a haplotype that skips a few bp inside a node it walks counts on it, and so does one that starts inside it', () => {
  const small = loadGraph(
    `S\ta\t*\tLN:i:100
S\tb\t*\tLN:i:10
S\tc\t*\tLN:i:100
S\tx\t*\tLN:i:12
L\ta\t+\tb\t+\t0M
L\tb\t+\tc\t+\t0M
L\ta\t+\tx\t+\t0M
L\tx\t+\tc\t+\t0M
W\tref\t0\tchr\t0\t210\t>a>b>c
W\th1\t1\tchr\t0\t212\t>a>x>c
W\th2\t1\tchr\t100\t210\t>b>c`,
    'small',
    { referencePath: 'ref#0#chr' },
  )
  const { graph } = folded(small, 50)
  expect(graph.nodes.map(n => [n.name, n.depth, n.walkedBy])).toEqual([
    ['a', 2, ['ref', 'h1#1']],
    ['b~c', 3, ['ref', 'h1#1', 'h2#1']],
  ])
})

// h1 takes t for s, so its thread steps s and walks none of it
test('a node is as deep as the haplotypes that walk 1 bp of it or more', () => {
  const { graph } = folded()
  expect(graph.nodes.map(n => n.depth)).toEqual([5, 2, 3, 5])
  expect(threadsThrough(graph, 's+').map(t => t.name)).toContain('h1#1#chr')
  expect(foldedNodeLines(graph, graph.nodes[1]!)).toEqual([
    '2 haplotypes',
    '40% of the 5 haplotypes drawn',
    'h4#1, ref',
  ])
})

test('a node of the graph drawn unfolded hovers as a folded node does, the haplotypes whose walks step it in place of a node id, depth or rank', () => {
  const t = whole.nodes.find(n => n.name === 't')!
  expect(foldedNodeTitle(whole, t)).toBe('1 bp')
  expect(foldedNodeLines(whole, t)).toEqual([
    '3 haplotypes',
    '60% of the 5 haplotypes drawn',
    'h1#1, h2#1, h3#1',
  ])
})

test('a node drawn unfolded counts every haplotype that passes it: a walk stepping it, each walk a bundled route stands for, and a walk reaching it only through a departure', () => {
  const node = {
    id: 'n',
    name: 'n',
    length: 10,
    depth: 4,
    departureVisits: [
      { path: 'B#1#chr', sample: 'B', start: 0, strand: '+' as const },
    ],
  }
  const graph = {
    name: 'probe',
    nodes: [node],
    edges: [],
    paths: [
      { name: 'A#1#chr', nodeIds: ['n'] },
      { name: 'bundle', nodeIds: ['n'], members: ['C#1#chr', 'D#1#chr'] },
    ],
  } as unknown as Graph
  expect(foldedNodeLines(graph, node)).toEqual([
    '4 haplotypes',
    'all of the haplotypes drawn',
    'A#1, B#1, C#1, D#1',
  ])
})

// on main a link counted its threads while its nodes counted their walks, so
// by walks a thread of two drew its link one walk wide between nodes of five
test('by walks, a link counts the haplotypes of the threads through it on the scale its nodes do, so the widths at a node add up', () => {
  const { graph } = folded()
  const depthOf = (id: string) => graph.nodes.find(n => n.id === id)!.depth
  const into = (id: string) =>
    graph.edges
      .filter(e => e.to === id)
      .reduce((sum, e) => sum + linkPasses(e), 0)
  expect(into('c+')).toBe(depthOf('c+'))
  expect(
    linkPasses(graph.edges.find(e => e.from === 'a+' && e.to === 'c+')!),
  ).toBe(2)
  expect(
    walkScaleEnds(
      graph,
      drawnSpec(graph, BY_WALKS).nodes?.encoding?.strokeWidth ?? {},
    ).ends,
  ).toEqual(['1', '5 haplotypes'])
})

// chr20:29,987,920-30,037,920 read 104 walk records for 101 haplotypes, and
// depth and the width key counted records under the word walks
test('a haplotype in two pieces on two routes counts once on a node and a link both pieces take, and the width key counts haplotypes', () => {
  const pieces = loadGraph(
    `${GFA}
W\th5\t1\tchr\t0\t4001\t>a>s>b>c
W\th5\t1\tother\t0\t2001\t>a>s>c`,
    'pieces',
    { referencePath: 'ref#0#chr' },
  )
  const { graph } = folded(pieces)
  expect(graph.threadFold?.haplotypes).toBe(6)
  expect(graph.nodes.map(n => [n.name, n.depth])).toEqual([
    ['a', 6],
    ['s', 3],
    ['b', 4],
    ['c', 6],
  ])
  // h1's thread steps s and walks none of it, so the link counts ref, h4 and
  // h5 and not h1
  const sharedLink = graph.edges.find(e => e.from === 'a+' && e.to === 's+')!
  expect([linkPasses(sharedLink), sharedLink.pathIds?.length]).toEqual([3, 4])
  const sameRoute = folded(
    loadGraph(
      `${GFA}
W\th5\t1\tchr\t0\t2001\t>a>t>c
W\th5\t1\tother\t0\t2001\t>a>t>c`,
      'pieces',
      { referencePath: 'ref#0#chr' },
    ),
  ).graph
  const ends = [...sameRoute.nodes].sort(
    (x, y) => x.stable!.start - y.stable!.start,
  )
  const skip = sameRoute.edges.find(
    e => e.from === ends[0]!.id && e.to === ends.at(-1)!.id,
  )!
  expect([linkPasses(skip), skip.pathIds]).toEqual([3, ['h2#1#chr']])
  expect(
    walkScaleEnds(
      graph,
      drawnSpec(graph, BY_WALKS).nodes?.encoding?.strokeWidth ?? {},
    ).ends,
  ).toEqual(['1', '6 haplotypes'])
})

// chr4:100,317,555: one node was 141227952~141228227 in one read and
// 141227257~141228227 in another
test("a link's ends on a fold are places on the reference, past the read's edge where the node continues past it, and no node's name", () => {
  const { graph } = folded()
  const node = (id: string) => graph.nodes.find(n => n.id === id)!
  expect(['a+', 'b+', 'c+'].map(id => readEdgeSides(graph, node(id)))).toEqual([
    { start: true, end: false },
    { start: false, end: false },
    { start: false, end: true },
  ])
  expect([
    nodeEndLabel(graph, node('a+'), '+', 'from'),
    nodeEndLabel(graph, node('a+'), '-', 'from'),
    nodeEndLabel(graph, node('b+'), '+', 'to'),
    nodeEndLabel(graph, node('c+'), '+', 'from'),
  ]).toEqual([
    'ref chr:1,000',
    'ref chr, left of the view',
    'ref chr:1,002',
    'ref chr, right of the view',
  ])
  expect(nodeEndLabel(whole, whole.nodes[0]!, '+')).toBe('a+')
})

test("a folded node's hover states its length and span, how many haplotypes walk it, those opposite to the reference and who, by sample#haplotype", () => {
  const { graph } = folded()
  const node = (id: string) => graph.nodes.find(n => n.id === id)!
  expect(
    ['a+', 'b+', 'c+'].map(id => foldedNodeTitle(graph, node(id))),
  ).toEqual([
    'ref chr, up to 1,000; starts left of the view',
    '2,000 bp, ref chr:1,002-3,001',
    'ref chr, from 3,002; ends right of the view',
  ])
  expect(foldedNodeLines(graph, node('b+'))).toEqual([
    '3 haplotypes',
    '60% of the 5 haplotypes drawn',
    '1 haplotype runs through this opposite to ref: h4#1',
    '2 haplotypes run through this as ref does: h1#1, ref',
  ])
  expect(foldedNodeLines(graph, node('c+'))).toEqual([
    '5 haplotypes',
    'all of the haplotypes drawn',
    'h1#1, h2#1, h3#1, h4#1, ref',
  ])
  expect(
    nodeLengthText({
      length: 74532,
      lengthSpan: { least: 74532, most: 75207 },
    }),
  ).toBe('74.5–75.2 kb')
  expect(nodeLengthText({ length: 877 })).toBe('877 bp')
})

// what every link entering a node on its left side carries, and the node's
// depth; a pass that neither starts nor ends at a node enters it once
function leftSides(graph: Graph) {
  return graph.nodes
    .map(node => [
      node.id,
      graph.edges
        .filter(
          e =>
            (e.to === node.id && e.toStrand === '+') ||
            (e.from === node.id && e.fromStrand === '-'),
        )
        .reduce((sum, e) => sum + linkPasses(e), 0),
      node.depth,
    ])
    .filter(([, into]) => into !== 0)
}

test('a walk that takes a node twice counts its haplotype once on the node and once on each link it takes', () => {
  const repeat = loadGraph(
    `S\ta\t*\tLN:i:1000
S\tb\t*\tLN:i:2000
S\tc\t*\tLN:i:1000
L\ta\t+\tb\t+\t0M
L\tb\t+\tb\t+\t0M
L\tb\t+\tc\t+\t0M
W\tref\t0\tchr\t0\t4000\t>a>b>c
W\th1\t1\tchr\t0\t6000\t>a>b>b>c`,
    'repeat',
    { referencePath: 'ref#0#chr' },
  )
  expect(leftSides(folded(repeat).graph)).toEqual([
    ['b+', 3, 2],
    ['c+', 2, 2],
  ])
})

test('a walk the folded graph names afresh counts on its links as it does under its own name', () => {
  const t = gfaTables(GFA)
  const h2 = t.walks.names.indexOf('h2#1#chr')
  const renamed = loadGraph(
    {
      ...t,
      walks: {
        ...t.walks,
        names: t.walks.names.map((name, i) => (i === h2 ? 'h2.alt' : name)),
        starts: t.walks.starts.map((start, i) => (i === h2 ? 1000 : start)),
        ends: t.walks.ends.map((end, i) => (i === h2 ? end + 1000 : end)),
      },
    },
    'toy',
    { referencePath: 'ref#0#chr' },
  )
  const passesOf = (graph: Graph) =>
    graph.edges.map(
      e => `${e.from}${e.fromStrand} ${e.to}${e.toStrand} ${linkPasses(e)}`,
    )
  expect(passesOf(folded(renamed).graph)).toEqual(passesOf(folded().graph))
  // h1 steps s and walks none of it, so no link into b counts it
  expect(leftSides(folded().graph)).toEqual([
    ['s+', 2, 2],
    ['b+', 2, 3],
    ['c+', 5, 5],
  ])
})

test('a walk that reads two folded nodes reversed adds its passes to the links it shares with walks reading them forward', () => {
  const inverted = loadGraph(
    `S\ta\t*\tLN:i:1000
S\tb\t*\tLN:i:2000
S\tc\t*\tLN:i:2000
S\td\t*\tLN:i:1000
S\te\t*\tLN:i:600
L\ta\t+\tb\t+\t0M
L\tb\t+\tc\t+\t0M
L\tc\t+\td\t+\t0M
L\ta\t+\tc\t-\t0M
L\tb\t-\td\t+\t0M
L\tb\t+\te\t+\t0M
L\te\t+\td\t+\t0M
W\tref\t0\tchr\t0\t6000\t>a>b>c>d
W\th1\t1\tchr\t0\t6000\t>a<c<b>d
W\th2\t1\tchr\t0\t6000\t>a<c<b>d
W\th3\t1\tchr\t0\t4600\t>a>b>e>d`,
    'inverted',
    { referencePath: 'ref#0#chr' },
  )
  const { graph } = folded(inverted)
  const passesOf = (from: string, to: string) =>
    graph.edges
      .filter(
        e =>
          (e.from === from && e.to === to) || (e.from === to && e.to === from),
      )
      .map(linkPasses)
  expect(passesOf('b+', 'c+')).toEqual([3])
  expect(passesOf('a+', 'c+')).toEqual([2])
  expect(leftSides(graph).every(([, into, depth]) => into === depth)).toBe(true)
})

test('links come from consecutive steps, with the strands they read', () => {
  const { graph } = folded()
  expect(
    graph.edges.map(e => `${e.from}${e.fromStrand} ${e.to}${e.toStrand}`),
  ).toEqual(['a++ s++', 's++ b++', 'b++ c++', 'b++ s+-', 'b+- c++', 'a++ c++'])
  expect(graph.edges[5]!.pathIds).toEqual(['h2#1#chr'])
})

test('a thread lifted takes the links of its route, the reversed ones too', () => {
  const { graph } = folded()
  const lift = lifted(graph, [{ name: 'h4#1#chr' }])!
  expect([...lift.walks[0]!.edgeIndexes].sort((a, b) => a - b)).toEqual([
    0, 3, 4,
  ])
  expect(lift.walks[0]!.backwards.get('b+')).toEqual([true])
})

test('what the fold kept is data, with words for it, and not on the graph', () => {
  const { events } = folded()
  expect(events).toEqual([
    {
      kind: 'deletion',
      form: 'detour',
      refStart: 1000,
      refEnd: 3001,
      haplotypes: 2,
      label: 'skips 2 kb, 2 haplotypes',
      paths: ['h2#1#chr'],
      nodeIds: [],
      from: 'a+',
      to: 'c+',
      anchored: true,
    },
    {
      kind: 'inversion',
      form: 'inversion',
      refStart: 1001,
      refEnd: 3001,
      haplotypes: 1,
      label: 'inversion 2 kb, 1 haplotype',
      paths: ['h4#1#chr'],
      nodeIds: ['b+'],
      from: 's+',
      to: 'c+',
      anchored: true,
    },
  ])
})

test('a hover finds the threads through a node and the events drawn there', () => {
  const { graph, events } = folded()
  expect(threadsThrough(graph, 'b+').map(t => [t.label, t.count])).toEqual([
    ['ref#0#chr', 1],
    ['h1#1#chr', 1],
    ['h4#1#chr', 1],
  ])
  expect(threadsThrough(graph, 'c+')[3]).toEqual({
    name: 'h2#1#chr',
    label: '2 haplotypes',
    count: 2,
    variation: '2 haplotypes: 1 bp of smaller differences not drawn, in each',
    line: '2 haplotypes: 1 bp of smaller differences not drawn, in each',
  })
  expect(threadsThrough(graph, 'c+').map(t => t.line)).toEqual([
    'ref',
    'h1#1',
    'h4#1',
    '2 haplotypes: 1 bp of smaller differences not drawn, in each',
  ])
  expect(eventsAtNode(events, 'b+').map(e => e.kind)).toEqual(['inversion'])
})

test('a fold that cannot be made hands the graph back with the reason', () => {
  expect(foldThreads(whole, 0)).toEqual({
    folded: false,
    graph: whole,
    reason: 'nothing to fold',
  })
  const walkless = loadGraph(
    GFA.split('\n')
      .filter(line => !line.startsWith('W'))
      .join('\n'),
    'toy',
  )
  expect(foldThreads(walkless, 500)).toMatchObject({
    folded: false,
    graph: walkless,
    reason: 'the graph has no reference walk',
  })
  const looped = loadGraph(
    GFA.replace('>a>s>b>c\n', '>a>s>b>c>b\n') + '\nL\tc\t+\tb\t+\t0M',
    'toy',
    { referencePath: 'ref#0#chr' },
  )
  const refused = foldThreads(looped, 500)
  expect(refused.folded).toBe(false)
  expect(refused.graph).toBe(looped)
  expect(refused.folded ? undefined : refused.reason).toMatch(/reference/)
})

test('a picked walk lights the thread that holds it', () => {
  const { graph } = folded()
  const names = (walk: string) => threadsOf(graph, walk).map(t => t.name)
  expect(names('h3#1#chr')).toEqual(['h2#1#chr'])
  expect(names('h4#1#chr')).toEqual(['h4#1#chr'])
  expect(names('nobody#1#chr')).toEqual([])
  expect(
    threadLayers(graph, [
      { walk: 'h3#1#chr', color: { value: '#ff0000' } },
      { walk: 'h4#1#chr' },
      { walk: 'h2#1#chr' },
    ]),
  ).toEqual([
    {
      walk: 'h2#1#chr',
      color: { value: '#ff0000' },
      picked: ['h3#1#chr', 'h2#1#chr'],
    },
    { walk: 'h4#1#chr', picked: ['h4#1#chr'] },
  ])
  const layers = [{ walk: 'h3#1#chr' }]
  expect(threadLayers(whole, layers)).toEqual(layers)
})

test('the key names a thread by the picks it holds, its count in the hover', () => {
  const { graph } = folded()
  const lift = threadLift(graph, ['h3#1#chr', 'h4#1#chr'])!
  const [many, one] = lift.walks.map(walk =>
    walkKeyEntry(walk, walk.name, undefined),
  )
  expect(many).toMatchObject({
    strong: 'h3#1',
    hover: '2 haplotypes: 1 bp of smaller differences not drawn, in each',
    swatch: { kind: 'width', px: countLaneWidthPx(2) },
  })
  expect(one).toMatchObject({ strong: 'h4#1' })
  expect(threadLabel({ count: 1, pieces: 2 }, 'HG03654#1')).toBe(
    'HG03654#1, 2 pieces here',
  )
  expect(threadLabel({ count: 3 }, 'h2#1')).toBe('3 haplotypes')
  expect(
    threadLabel({ count: 70 }, 'h2#1', ['HG00128#1', 'HG00128#1', 'HG00140#2']),
  ).toBe('HG00128#1, HG00140#2')
})

test('a pick that shares a thread spans its own contig stretch', () => {
  const { graph } = folded(
    loadGraph(
      GFA.replace('W\th3\t1\tchr\t0\t2001', 'W\th3\t1\tctg3\t500\t2501'),
      'toy',
      { referencePath: 'ref#0#chr' },
    ),
  )
  const [own] = threadLift(graph, ['h3#1#ctg3'])!.walks
  expect(own).toMatchObject({
    count: 2,
    range: { contig: 'ctg3', start: 500, end: 2501 },
  })
  expect(walkKey(own!).scale).toBe('ctg3:0.5-2.5 kb (2 kb)')
  const [shared] = threadLift(graph, ['h2#1#chr', 'h3#1#ctg3'])!.walks
  expect(shared?.range).toBeUndefined()
  expect(walkKeyEntry(shared!, shared!.name, undefined).strong).toBe(
    'h2#1, h3#1',
  )
})

// "a thread is the haplotypes alike in every difference of 472 bp or more" was
// false at SV-mul-10k-100k chr19:7061813, where HG00097#1's 527 bp allele is
// runs of 453, 1, 1, 1, 2, 27 and 1 bp between short reference steps, each
// under 472 bp, so it rides the reference with the haplotypes that lack it
test('an inversion shorter than the fold folds away with the reference it inverts, and the key has no line for it', () => {
  const inverted = foldThreads(
    loadGraph(
      [
        'S\ta\t*\tLN:i:5000',
        'S\tm\t*\tLN:i:386',
        'S\tb\t*\tLN:i:5000',
        'L\ta\t+\tm\t+\t0M',
        'L\tm\t+\tb\t+\t0M',
        'L\ta\t+\tm\t-\t0M',
        'L\tm\t-\tb\t+\t0M',
        'W\tref\t0\tchr\t0\t10386\t>a>m>b',
        'W\th1\t1\tchr\t0\t10386\t>a<m>b',
        'W\th2\t1\tchr\t0\t10386\t>a<m>b',
      ].join('\n'),
      'inverted',
      { referencePath: 'ref#0#chr' },
    ),
    500,
  )
  const graph = inverted.folded ? inverted.graph : undefined
  expect(graph?.nodes.every(node => node.stable?.rank === 0)).toBe(true)
  const layout = layoutModeByValue('ordered').run(graph!, undefined)!
  expect(
    graphKey(graph!, layout, {
      marks: drawnMarks([]),
      referenceName: 'chr',
      spec: drawnSpec(graph!),
    })
      .flatMap(section => section.entries)
      .map(entry => entry.text),
  ).not.toContainEqual(expect.stringMatching(/not drawn|inverts/))
})

test('under the reference ramp an off-reference tube names the reference its sequence is not on, and without the ramp no row does', () => {
  const { graph } = folded(
    loadGraph(SKIPPING, 'skipping', { referencePath: 'ref#0#chr' }),
    1000,
  )
  const layout = layoutModeByValue('ordered').run(graph, undefined)!
  const spec = drawnSpec(graph, {
    data: { region: 'chr:0-100000' },
    nodes: { encoding: { color: { field: 'position' } } },
  })
  const batch = buildGeometry({
    graph,
    nodeById: new Map(graph.nodes.map(n => [n.id, n])),
    nodePositions: layout.nodePositions,
    spec,
    axis: { scaleX: 0.1, scaleY: 0.1 },
  })
  expect(
    graphKey(graph, layout, {
      marks: drawnMarks([batch]),
      spec,
      referenceName: 'chr',
    })
      .flatMap(section => section.entries)
      .filter(entry => entry.key === 'off')
      .map(entry => [entry.key, entry.text, entry.swatch?.kind]),
  ).toEqual([['off', "off chr's path", 'tube']])
  for (const compact of [false, true]) {
    expect(
      graphKey(graph, layout, {
        marks: drawnMarks([batch]),
        spec: drawnSpec(graph),
        referenceName: 'chr',
        compact,
      })
        .flatMap(section => section.entries)
        .filter(entry => entry.key === 'off'),
    ).toEqual([])
  }
})

test('a compact key names the lit threads by their counts alone and opens a second line on the haplotypes and what the fold does not draw', () => {
  const { graph } = folded()
  const layout = layoutModeByValue('ordered').run(graph, undefined)!
  const lift = threadLift(graph, ['h3#1#chr', 'h4#1#chr'])!
  const spec = drawnSpec(graph)
  const batch = buildGeometry({
    graph,
    nodeById: new Map(graph.nodes.map(n => [n.id, n])),
    nodePositions: layout.nodePositions,
    spec,
    highlight: lift,
    axis: { scaleX: 0.1, scaleY: 0.1 },
  })
  const key = (compact: boolean) =>
    graphKey(graph, layout, {
      lift,
      spec,
      marks: drawnMarks([batch]),
      referenceName: 'chr',
      haplotypesDrawn: 5,
      walkLabel: name => name.split('#')[0]!,
      compact,
    })
  const lines = key(true).map(({ id, newLine, entries }) => [
    id,
    !!newLine,
    entries.map(e => `${e.strong ?? ''}${e.text}`),
  ])
  expect(
    key(false).flatMap(s => s.entries.map(e => e.strong ?? e.text)),
  ).toEqual(expect.arrayContaining(['h3#1', haplotypesKey(5)]))
  expect(lines.slice(0, 2)).toEqual([
    [
      'walks',
      false,
      [
        '2 haplotypes',
        '1 haplotype',
        'other haplotypes',
        LANE_HEADS_AGAINST_KEY,
      ],
    ],
    ['haplotypes', true, ['hap.: of the 5 haplotypes drawn']],
  ])
  expect(
    key(true).flatMap(section => section.entries.map(e => e.text)),
  ).not.toContainEqual(expect.stringMatching(/not drawn/))
  expect(lines.filter(([, newLine]) => newLine)).toHaveLength(1)
})

test('a compact key keeps the piece count on a haplotype in pieces, so its pieces never read as more haplotypes', () => {
  const { graph } = folded(
    loadGraph(`${GFA}\nW\th4\t1\tother\t0\t1000\t>c`, 'toy', {
      referencePath: 'ref#0#chr',
    }),
  )
  const layout = layoutModeByValue('ordered').run(graph, undefined)!
  const lift = threadLift(graph, ['h4#1#chr', 'h4#1#other'])!
  expect(
    graphKey(graph, layout, {
      lift,
      spec: drawnSpec(graph),
      marks: drawnMarks([]),
      compact: true,
    })
      .flatMap(section => section.entries)
      .flatMap(entry => entry.strong ?? []),
  ).toEqual(['1 haplotype, 2 pieces here', '1 haplotype, 2 pieces here'])
})

test('legend.compact is off by default, and on lays the figure key in two lines', () => {
  const { graph } = folded()
  const layout = layoutModeByValue('ordered').run(graph, undefined)!
  const walks = threadWalks(graph, ['h3#1#chr', 'h4#1#chr'])
  const svg = (compact?: boolean) =>
    figureSvg(graph, layout, {
      spec: {
        layout: { engine: 'fmmm' },
        walks,
        labels: { haplotypes: { show: true }, reference: { value: 'chr' } },
        width: 2000,
        ...(compact === undefined ? {} : { legend: { compact } }),
      },
    })
  const withoutMetadata = (markup: string) =>
    markup.replace(/<metadata>.*?<\/metadata>/, '')
  const keyLines = (markup: string) => {
    const lines = new Map<string, string[]>()
    for (const [, y = '', inner = ''] of markup.matchAll(
      /<g transform="translate\([\d.]+ ([\d.]+)\)" font-family="[^"]+" font-size="11">((?:<g .*?<\/g>)?.*?)<\/g>/g,
    )) {
      lines.set(y, [...(lines.get(y) ?? []), inner.replaceAll(/<[^>]+>/g, '')])
    }
    return [...lines.values()]
  }
  expect(GRAPH_DEFAULTS.legend.compact).toBe(false)
  expect(withoutMetadata(svg(false))).toBe(withoutMetadata(svg()))
  expect(keyLines(svg(true))).toEqual([
    ['2 haplotypes', '1 haplotype', 'other haplotypes', LANE_HEADS_AGAINST_KEY],
    [
      'hap.: of the 5 haplotypes drawn',
      'skips part of chr',
      '1 variant under 500 bp hidden',
      '1 to 5 haplotypes',
    ],
  ])
})

test('legend.counts is on by default, and off keys no haplotype count, neither a lit thread nor a thickness, in the full key or the compact one', () => {
  const { graph } = folded()
  const layout = layoutModeByValue('ordered').run(graph, undefined)!
  const walks = threadWalks(graph, ['h3#1#chr', 'h4#1#chr'])
  const keyTexts = (legend: { compact: boolean; counts?: boolean }) =>
    [
      ...figureSvg(graph, layout, {
        spec: {
          walks,
          width: 2000,
          labels: { reference: { value: 'chr' } },
          legend,
        },
      }).matchAll(
        /<g transform="translate\([\d.]+ [\d.]+\)" font-family="[^"]+" font-size="11">(.*?)<\/g>/g,
      ),
    ].map(([, inner = '']) => inner.replaceAll(/<[^>]+>/g, ''))
  const counted = (text: string) => /\d+ haplotypes?\b|depth/.test(text)
  const foldLine = (text: string) => /\d variants? under .* hidden/.test(text)
  expect(GRAPH_DEFAULTS.legend.counts).toBe(true)
  for (const compact of [false, true]) {
    expect(keyTexts({ compact }).filter(counted).length).toBeGreaterThan(0)
    const uncounted = keyTexts({ compact, counts: false })
    expect(uncounted.filter(counted)).toEqual([])
    expect(keyTexts({ compact }).filter(foldLine).length).toBe(1)
    expect(uncounted.filter(foldLine)).toEqual([])
    expect(uncounted).toContain('other haplotypes')
    // the labels still count, so the key says what they count
    expect(uncounted).toContain(HAPLOTYPES_KEY)
    expect(uncounted.some(text => text.includes('not drawn'))).toBe(false)
  }
})

test('with legend.counts off, a lit thread whose colour states a legend title is keyed by it in its colour, once per colour and title however many threads share them, and the others fade ringed where paler than the default', () => {
  const { graph } = folded()
  const layout = layoutModeByValue('ordered').run(graph, undefined)!
  const [first, second, third] = threadWalks(graph, [
    'h1#1#chr',
    'h3#1#chr',
    'h4#1#chr',
  ])
  const lit = (
    walk: WalkSpec | undefined,
    value: string,
    title: string,
  ): WalkSpec => ({
    name: walk!.name,
    encoding: { color: { value, legend: { title } } },
  })
  const svg = (fadedTo?: number) =>
    figureSvg(graph, layout, {
      spec: {
        walks: [
          lit(first, '#3484b6', 'GRCh38'),
          lit(second, '#dd7d32', '33 kb inversion'),
          lit(third, '#dd7d32', '33 kb inversion'),
        ],
        width: 2000,
        legend: { compact: true, counts: false },
        ...(fadedTo === undefined
          ? {}
          : {
              nodes: {
                encoding: {
                  opacity: { field: 'lifted', scale: { range: [fadedTo, 1] } },
                },
              },
            }),
      },
    })
  const keys = (markup: string) =>
    [
      ...markup.matchAll(
        /<g transform="translate\([\d.]+ [\d.]+\)" font-family="[^"]+" font-size="11">(.*?)<\/g>/g,
      ),
    ].map(([, inner = '']) => ({
      text: inner.replaceAll(/<[^>]+>/g, ''),
      swatch: /<rect [^>]*>/.exec(inner)?.[0] ?? '',
    }))
  const titled = keys(svg()).filter(k =>
    ['GRCh38', '33 kb inversion'].includes(k.text),
  )
  expect(titled.map(k => k.text)).toEqual(['GRCh38', '33 kb inversion'])
  expect(titled[0]!.swatch).toContain('fill="#3484b6"')
  expect(titled[1]!.swatch).toContain('fill="#dd7d32"')
  const others = (markup: string) =>
    keys(markup).find(k => k.text === 'other haplotypes')!.swatch
  expect(others(svg())).not.toContain('stroke=')
  expect(others(svg(0.6))).not.toContain('stroke=')
  expect(others(svg(0.2))).toContain('stroke="#a0a0a0"')
})

test('with legend.counts off, a titled thread is keyed only where a lane of its one colour is drawn', () => {
  const { graph } = folded()
  const layout = layoutModeByValue('ordered').run(graph, undefined)!
  const [thread] = threadWalks(graph, ['h3#1#chr'])
  const titled = (color: WalkSpec['encoding']) =>
    drawnSpec(graph, {
      walks: [{ name: thread!.name, ...(color ? { encoding: color } : {}) }],
      legend: { counts: false },
    })
  const spec = titled({ color: { value: '#dd7d32', legend: { title: 'row' } } })
  const keyed = (keySpec: typeof spec, drawn: boolean) => {
    const lift = walkLift(graph, keySpec)!
    const batch = buildGeometry({
      graph,
      nodeById: new Map(graph.nodes.map(n => [n.id, n])),
      nodePositions: layout.nodePositions,
      spec: keySpec,
      axis: { scaleX: 0.1, scaleY: 0.1 },
      highlight: lift,
    })
    return graphKey(graph, layout, {
      marks: drawnMarks(drawn ? [batch] : []),
      spec: keySpec,
      lift,
      counts: false,
    })
      .flatMap(section => section.entries)
      .map(entry => entry.text)
  }
  expect(keyed(spec, true)).toContain('row')
  expect(keyed(spec, false)).not.toContain('row')
  expect(
    keyed(
      titled({
        color: { field: 'progress', legend: { title: 'row' } },
      }),
      true,
    ),
  ).not.toContain('row')
})

test('a haplotype in two walks says so on the thread that is one of them', () => {
  const pieces = `${GFA}\nW\th4\t1\tother\t0\t1000\t>c`
  const { graph } = folded(
    loadGraph(pieces, 'toy', { referencePath: 'ref#0#chr' }),
  )
  expect(graph.paths!.map(p => [p.name, p.pieces])).toEqual([
    ['ref#0#chr', undefined],
    ['h1#1#chr', undefined],
    ['h4#1#chr', 2],
    ['h2#1#chr', undefined],
    ['h4#1#other', 2],
  ])
})

test('count lanes widen by the log of the count and keep their places', () => {
  expect(countLanes([{}, {}])).toBeUndefined()
  const lanes = countLanes([{ count: 1 }, { count: 173 }, {}])!
  const one = COUNT_LANE_PX
  expect(lanes.widths[0]).toBe(one)
  expect(lanes.widths[1]).toBeCloseTo(one + COUNT_LANE_LOG_PX * Math.log(173))
  expect(lanes.widths[2]).toBe(one)
  expect(lanes.band).toBeCloseTo(3 * one + COUNT_LANE_LOG_PX * Math.log(173))
  expect(lanes.offsets[0]).toBeCloseTo(-lanes.band / 2 + one / 2)
  expect(lanes.offsets[2]).toBeCloseTo(lanes.band / 2 - one / 2)
})

function lanesOf(graph: Graph, contigThickness: number, spec?: GraphSpec) {
  let x = 0
  const nodePositions: Record<string, NodeSegment[]> = {}
  for (const node of graph.nodes) {
    nodePositions[node.id] = [
      { x, y: 0 },
      { x: x + node.length, y: 0 },
    ]
    x += node.length + 100
  }
  const batch = buildGeometry({
    axis: { scaleX: 1, scaleY: 1 },
    nodePositions,
    graph,
    nodeById: new Map(graph.nodes.map(n => [n.id, n])),
    spec: drawnSpec(graph, {
      ...spec,
      ...depthAt(contigThickness),
      sites: { small: { show: true } },
    }),
    highlight: lifted(graph, allWalks(graph), spec),
  })
  return {
    batch,
    lanes: (id: string) => {
      const run = batch.nodeStrokeRuns.get(id)!
      return batch.nodeStrokes
        .slice(run.start, run.start + run.count)
        .map(s => ({
          walk: s.walk,
          y: s.points[0]!.y,
          thickness: s.thickness,
        }))
    },
  }
}

test('a thread is as wide as its count on every node, and runs straight', () => {
  const { graph } = folded()
  const thin = lanesOf(graph, 5)
  const thick = lanesOf(graph, 40)
  const a = thin.lanes('a+')
  expect(a.map(l => l.thickness * 2)).toEqual(
    [1, 1, 1, 2].map(countLaneWidthPx),
  )
  expect(thin.lanes('c+')).toEqual(a)
  expect(thin.lanes('b+')).toEqual(a.filter(l => l.walk !== 3))
  expect(thick.lanes('a+')).toEqual(a)
  expect(thick.lanes('b+')).toEqual(thin.lanes('b+'))
  expect(thin.batch.countedLanes).toBe(true)
})

test("a thread width's rangeMin is the thin end of its range, the wide end as it was, and the lanes lie side by side at those widths; unset, a lane is as wide as its count says", () => {
  const { graph } = folded()
  const thin = (rangeMin?: number): GraphSpec => ({
    threads: {
      encoding: {
        strokeWidth: {
          field: 'count',
          scale: {
            type: 'linear',
            range: [0.5, 2],
            ...(rangeMin === undefined ? {} : { rangeMin }),
          },
        },
      },
    },
  })
  const unset = lanesOf(graph, 5, thin()).lanes('a+')
  expect(unset.every(l => l.thickness * 2 <= 2)).toBe(true)
  const floored = lanesOf(graph, 5, thin(6)).lanes('a+')
  expect(floored.every(l => l.thickness * 2 >= 6)).toBe(true)
  const across = floored.toSorted((a, b) => a.y - b.y)
  for (let i = 1; i < across.length; i++) {
    const a = across[i - 1]!
    const b = across[i]!
    expect(b.y - b.thickness).toBeGreaterThanOrEqual(a.y + a.thickness - 1e-9)
  }
  const byLog = (scale: object) =>
    lanesOf(graph, 5, {
      threads: { encoding: { strokeWidth: { scale } } },
    }).lanes('a+')
  const pxOf = (lanes: readonly { thickness: number }[]) =>
    lanes.map(l => l.thickness * 2)
  expect(minOf(pxOf(byLog({ rangeMin: 4 })))).toBe(4)
  expect(maxOf(pxOf(byLog({ rangeMin: 4 })))).toBeLessThanOrEqual(
    maxOf(pxOf(byLog({}))),
  )
})

test('lanes of walks with no count split their node as before', () => {
  const { batch, lanes } = lanesOf(whole, 80)
  expect(batch.countedLanes).toBeUndefined()
  const a = lanes('a+')
  const width = a[0]!.thickness * 2
  expect(width).toBeGreaterThan(countLaneWidthPx(2))
  expect(a.map(l => l.thickness * 2)).toEqual(a.map(() => width))
  a.forEach((lane, i) => {
    expect(lane.y).toBeCloseTo((i - 2) * width)
  })
  expect(lanes('s+')[0]!.thickness).not.toBe(a[0]!.thickness)
})

const withWalks = (...lines: string[]) =>
  loadGraph([GFA, ...lines].join('\n'), 'toy', { referencePath: 'ref#0#chr' })

test('a haplotype in two walks on one route counts once, on its thread and in each event', () => {
  const { graph, events } = folded(
    withWalks(
      'W\th5\t1\tchr\t0\t2001\t>a>t>c',
      'W\th5\t1\tother\t0\t2001\t>a>t>c',
    ),
  )
  const skipping = graph.paths!.find(p => p.name === 'h2#1#chr')!
  expect(skipping.count).toBe(3)
  expect(skipping.members).toEqual([
    'h2#1#chr',
    'h3#1#chr',
    'h5#1#chr',
    'h5#1#other',
  ])
  expect(skipping.variation).toBe(
    '3 haplotypes: 1 bp to 2 bp of smaller differences not drawn, in each',
  )
  expect(graph.threadFold).toMatchObject({ haplotypes: 6, walks: 7 })
  expect(events.map(e => [e.kind, e.haplotypes])).toEqual([
    ['deletion', 3],
    ['inversion', 1],
  ])
})

test('pieces of one contig are threads of their own names, starts and ends, each on the contig its record names', () => {
  const { graph, events } = folded(
    withWalks('W\th5\t1\tchr\t0\t1000\t>a', 'W\th5\t1\tchr\t3001\t4001\t>c'),
  )
  const pieces = graph.paths!.filter(p => p.members?.[0] === 'h5#1#chr')
  expect(pieces.map(p => [p.name, p.start, p.nodeIds, p.pieces])).toEqual([
    ['h5#1#chr piece 1', 0, ['a+'], 2],
    ['h5#1#chr piece 2', 3001, ['c+'], 2],
  ])
  expect(new Set(graph.paths!.map(p => p.name)).size).toBe(graph.paths!.length)
  expect(graph.threadFold).toMatchObject({ haplotypes: 6, walks: 7 })
  expect(
    events.filter(e => !e.anchored).map(e => [e.refStart, e.paths]),
  ).toEqual([
    [1000, ['h5#1#chr piece 1']],
    [3001, ['h5#1#chr piece 2']],
  ])
  const key = threadLift(graph, ['h5#1#chr'])!
  expect(key.walks.map(w => w.name)).toEqual([
    'h5#1#chr piece 1',
    'h5#1#chr piece 2',
  ])
  expect(
    walkKeyEntry(key.walks[0]!, key.walks[0]!.name, undefined).strong,
  ).toBe('h5#1, 2 pieces here')
  expect(key.walks.map(w => w.range)).toEqual([
    { contig: 'chr', start: 0, end: 1000 },
    { contig: 'chr', start: 3001, end: 4001 },
  ])
})

test('an event is carried by the threads of its tracks, whatever their walks are named', () => {
  const { graph, events } = folded(
    withWalks(
      'W\th5\t1\tchr\t0\t1000\t>a',
      'W\th5\t1\tchr\t5000\t7001\t>a>t>c',
    ),
  )
  const ends = events.find(e => !e.anchored)!
  expect(ends.paths).toEqual(['h5#1#chr piece 1'])
  expect(ends.haplotypes).toBe(1)
  const deletion = events.find(e => e.kind === 'deletion')!
  expect(deletion.paths).toEqual(['h2#1#chr'])
  expect(deletion.haplotypes).toBe(3)
  expect(threadsOf(graph, 'h5#1#chr').map(t => t.name)).toEqual([
    'h2#1#chr',
    'h5#1#chr piece 1',
  ])
  expect(
    threadLayers(graph, [{ walk: 'h5#1#chr' }, { walk: 'h3#1#chr' }]),
  ).toEqual([
    { walk: 'h2#1#chr', picked: ['h5#1#chr', 'h3#1#chr'] },
    { walk: 'h5#1#chr piece 1', picked: ['h5#1#chr'] },
  ])
})

test('the order the graph lists its walks in changes no thread', () => {
  const reversed = { ...whole, paths: [...whole.paths!].reverse() }
  const { graph, events } = folded(reversed)
  expect(graph.paths!.map(p => [p.name, p.count])).toEqual([
    ['ref#0#chr', 1],
    ['h4#1#chr', 1],
    ['h1#1#chr', 1],
    ['h3#1#chr', 2],
  ])
  expect(events.map(e => e.paths)).toEqual([['h3#1#chr'], ['h4#1#chr']])
})

test('a graph that does not say which way its walks read a node is not folded', () => {
  const unstranded = { ...whole, pathVisits: undefined }
  expect(foldThreads(unstranded, 500)).toEqual({
    folded: false,
    graph: unstranded,
    reason: 'the graph does not say which way its walks read each node',
  })
})

test('a walk with no steps here is left out of the threads and counted', () => {
  const stepless = {
    ...whole,
    paths: [...whole.paths!, { name: 'h9#1#chr', nodeIds: [] }],
  }
  const { graph } = folded(stepless)
  expect(graph.paths!.some(p => p.members?.includes('h9#1#chr'))).toBe(false)
  expect(graph.threadFold).toMatchObject({
    haplotypes: 5,
    walks: 5,
    stepless: 1,
  })
})

test('countLaneScale thins every count lane, its key swatch and its reach alike', () => {
  const { graph } = folded()
  const walks = threadWalks(graph, ['h3#1#chr', 'h4#1#chr'])
  const own = lifted(graph, walks)!
  const thin = lifted(graph, walks, {
    threads: {
      encoding: {
        strokeWidth: {
          scale: {
            range: [
              0.4 * COUNT_LANE_PX,
              0.4 * (COUNT_LANE_PX + COUNT_LANE_LOG_PX * Math.log(5)),
            ],
          },
        },
      },
    },
  })!
  expect(own.walks.map(walk => walk.laneScale)).toEqual([undefined, undefined])
  expect(countLanes(thin.walks)!.widths).toEqual(
    countLanes(own.walks)!.widths.map(width => 0.4 * width),
  )
  expect(countLanes(thin.walks)!.band).toBeCloseTo(
    0.4 * countLanes(own.walks)!.band,
  )
  expect(walkKeyEntry(thin.walks[0]!, '', undefined)).toMatchObject({
    swatch: { kind: 'width', px: 0.4 * countLaneWidthPx(2) },
  })
  const nodeById = new Map(graph.nodes.map(n => [n.id, n]))
  expect(
    nodeInk(
      graph,
      nodeById,
      drawnSpec(graph, { nodes: { encoding: { strokeWidth: { value: 1 } } } }),
      thin.walks,
    ).halfWidthPx('a+'),
  ).toBeCloseTo(countLanes(thin.walks)!.band / 2)
})

test("a node's label counts the haplotypes drawn that walk it, and a fold's counts are its events'", () => {
  expect(labelledHaplotypes(whole)).toBe(NO_HAPLOTYPES)
  const unfolded = labelledHaplotypes(whole, SHARES)
  expect(unfolded.of).toBe(5)
  expect(
    Object.fromEntries([...unfolded.nodes].map(([id, of]) => [id, of.size])),
  ).toEqual({
    's+': 2,
    't+': 3,
    'b+': 3,
  })
  const { graph, events } = folded()
  const { nodes, links, of } = labelledHaplotypes(graph, SHARES)
  const deletion = events.find(event => event.kind === 'deletion')!
  expect(of).toBe(graph.threadFold!.haplotypes)
  expect(nodes.get('b+')?.size).toBe(of - deletion.haplotypes)
  expect(nodes.has('a+')).toBe(false)
  expect(nodes.has('c+')).toBe(false)
  const skip = graph.edges.findIndex(
    edge => edge.from === deletion.from && edge.to === deletion.to,
  )
  expect(links.get(skip)).toBe(deletion.haplotypes)
  expect(haplotypesKey(of)).toBe(
    'hap.: how many of the 5 haplotypes drawn have it',
  )
})

test('a graph folded to threads counts them where the spec does not say, and one not folded does not', () => {
  const { graph } = folded()
  expect(labelledHaplotypes(graph)).toEqual(labelledHaplotypes(graph, SHARES))
  expect(labelledHaplotypes(graph, { haplotypes: { show: false } })).toBe(
    NO_HAPLOTYPES,
  )
  expect(resolveGraphSpec({}, graph).spec.labels?.haplotypes?.show).toBe(true)
  expect(resolveGraphSpec({}, whole).spec.labels?.haplotypes?.show).toBe(false)
})

test('a link counts the haplotypes that take it, each once', () => {
  const { links } = labelledHaplotypes(whole, SHARES)
  const named = Object.fromEntries(
    [...links].map(([i, haplotypes]) => {
      const { from, to } = whole.edges[i]!
      return [`${from}>${to}`, haplotypes]
    }),
  )
  expect(named).toMatchObject({
    'a+>s+': 2,
    'a+>t+': 3,
    's+>b+': 1,
    't+>c+': 2,
  })
  expect(labelledHaplotypes(whole).links.size).toBe(0)
})

test("a skip's length and haplotypes are written on its arc, and no other link's", () => {
  const { graph, events } = folded()
  const deletion = events.find(event => event.kind === 'deletion')!
  const layout = layoutModeByValue('ordered').run(graph, undefined)!
  const shown = (show: boolean) =>
    figureData(graph, layout, {
      spec: { width: 600, height: 300, labels: { haplotypes: { show } } },
    }).labels.text
  expect(shown(true)).toContain(`skips 2 kb, ${deletion.haplotypes} hap.`)
  expect(shown(true).filter(text => text.includes(' 1 hap.'))).toEqual([])
  expect(shown(false)).toContain('skips 2 kb')
})

const walked = (lengths: Record<string, number>, walks: string[]) =>
  [
    ...Object.entries(lengths).map(([n, bp]) => `S\t${n}\t*\tLN:i:${bp}`),
    ...new Set(
      walks.flatMap(walk =>
        walk.split(' ').flatMap((step, i, steps) => {
          const before = steps[i - 1]
          return before
            ? [
                `L\t${before.slice(1)}\t${before[0]}\t${step.slice(1)}\t${step[0]}\t0M`,
              ]
            : []
        }),
      ),
    ),
    ...walks.map((walk, i) => {
      const steps = walk.split(' ')
      const bp = steps.reduce((sum, step) => sum + lengths[step.slice(1)]!, 0)
      const line = steps
        .map(step => `${step.startsWith('+') ? '>' : '<'}${step.slice(1)}`)
        .join('')
      return `W\t${i ? `h${i}` : 'ref'}\t${i ? 1 : 0}\tc\t0\t${bp}\t${line}`
    }),
  ].join('\n')

test('a skip counts the haplotypes that take it and then read on backwards, as its event does', () => {
  const { graph, events } = folded(
    loadGraph(
      walked({ a: 30_000, b: 20_000, c: 20_000, d: 30_000 }, [
        '+a +b +c +d',
        '+a -c +d',
        '+a -c +d',
        '+a -c +d',
        '+a +c +d',
        '+a +b +c +d',
      ]),
      'inverted',
      { referencePath: 'ref#0#c' },
    ),
    1000,
  )
  const skip = events.find(({ label }) => label.startsWith('skips 20 kb'))!
  expect(skip.haplotypes).toBe(4)
  const link = graph.edges.findIndex(
    e =>
      e.from === skip.from && e.to === skip.to && e.fromStrand === e.toStrand,
  )
  expect(labelledHaplotypes(graph).links.get(link)).toBe(4)
})

test('a loop over nodes as many haplotypes walk, but not the same ones, has no count', () => {
  const graph = loadGraph(
    walked({ a: 30_000, x: 30_000, z: 30_000, b: 30_000 }, [
      '+a +b',
      '+a +x +z +b',
      '+a +x +b',
      '+a +z +b',
    ]),
    'loop',
    { referencePath: 'ref#0#c' },
  )
  const { text } = figureData(
    graph,
    layoutModeByValue('ordered').run(graph, undefined)!,
    { spec: { width: 900, labels: { haplotypes: { show: true } } } },
  ).labels
  expect(text).toContain('adds 30–60 kb')
})

test('no count is given where a walk has steps not loaded or a node stands for others', () => {
  const abridged = {
    ...whole,
    paths: whole.paths!.map((path, i) =>
      i === 1 ? { ...path, abridgedSteps: 3 } : path,
    ),
  }
  expect(labelledHaplotypes(abridged, SHARES)).toBe(NO_HAPLOTYPES)
  const held: Graph = {
    ...whole,
    nodes: whole.nodes.map(node =>
      node.id === 't+' ? { ...node, placeholder: true } : node,
    ),
  }
  expect(labelledHaplotypes(held, SHARES)).toBe(NO_HAPLOTYPES)
})

test('a share never reads 0% or 100%', () => {
  expect(formatShare(1, 464)).toBe('<1%')
  expect(formatShare(463, 464)).toBe('>99%')
  expect(formatShare(137, 464)).toBe('30%')
})

test("countLaneWidth 'share' draws each thread as wide as its share of the fold's haplotypes", () => {
  const { graph } = folded()
  const share: GraphSpec = {
    threads: {
      encoding: { strokeWidth: { field: 'count', scale: { type: 'linear' } } },
    },
  }
  const lift = lifted(graph, allWalks(graph), share)!
  const of = graph.threadFold!.haplotypes
  const widths = countLanes(lift.walks)!.widths
  const paint = graphPaint(drawnSpec(graph, share), graph)
  lift.walks.forEach((walk, i) => {
    expect(widths[i]).toBeCloseTo(paint.threadWidth(walk.count!))
  })
  const counts = lift.walks.map(walk => walk.count!)
  const widest = counts.indexOf(maxOf(counts))
  expect(countLanes(lift.walks)!.widths[widest]).toBeCloseTo(
    (SHARE_LANE_PX * counts[widest]!) / of,
  )
  const halved = lifted(graph, allWalks(graph), {
    threads: {
      encoding: {
        strokeWidth: {
          field: 'count',
          scale: {
            type: 'linear',
            range: [0.5 * MIN_SHARE_LANE_PX, 0.5 * SHARE_LANE_PX],
          },
        },
      },
    },
  })!
  expect(countLanes(halved.walks)!.band).toBeCloseTo(
    countLanes(lift.walks)!.band / 2,
  )
})

test("liftFade rides on the lift to the batch, the facet panels and the key's faded ink", () => {
  const { graph } = folded()
  const walks = threadWalks(graph, ['h3#1#chr'])
  const plain = lifted(graph, walks)!
  const fade: GraphSpec = {
    nodes: {
      encoding: { opacity: { field: 'lifted', scale: { range: [0.6, 1] } } },
    },
  }
  const strong = lifted(graph, walks, fade)!
  expect(plain.fadedAlpha).toBeUndefined()
  expect('fadedAlpha' in plain).toBe(false)
  expect(strong.fadedAlpha).toBe(0.6)
  expect(
    facetLifts(graph, strong, drawnSpec(graph, { ...fade, walks })).map(
      panel => panel.fadedAlpha,
    ),
  ).toEqual(strong.walks.map(() => 0.6))
})

test('a node under count lanes is hit as far as the lanes reach', () => {
  const { graph } = folded()
  const lift = lifted(graph, allWalks(graph))!
  const band = countLanes(lift.walks)!.band
  const nodeById = new Map(graph.nodes.map(n => [n.id, n]))
  const thin = drawnSpec(graph, depthAt(2))
  const ink = nodeInk(graph, nodeById, thin, lift.walks)
  expect(ink.halfWidthPx('a+')).toBeCloseTo(band / 2)
  expect(nodeInk(graph, nodeById, thin, 0).halfWidthPx('a+')).toBeLessThan(
    band / 2,
  )
  expect(
    nodeInk(
      graph,
      nodeById,
      drawnSpec(graph, depthAt(80)),
      lift.walks,
    ).halfWidthPx('a+'),
  ).toBeGreaterThan(band / 2)
})

test('the fold is gated on the revisits of the reference it folds against', () => {
  const looped =
    GFA.replace('>a>s>b>c\n', '>a>s>b>c>b\n') + '\nL\tc\t+\tb\t+\t0M'
  const onRef = loadGraph(looped, 'toy', { referencePath: 'ref#0#chr' })
  const onH1 = loadGraph(looped, 'toy', { referencePath: 'h1#1#chr' })
  expect(onRef.revisited).toBe(1)
  expect(onH1.revisited).toBe(0)
  expect(foldThreads(onRef, 500).folded).toBe(false)
  expect(foldThreads(onH1, 500).folded).toBe(true)
  const stated = foldThreads({ ...whole, revisited: 3 }, 500)
  expect(stated.folded ? undefined : stated.reason).toMatch(
    /passes 3 nodes of the graph/,
  )
  expect(
    foldThreads(
      { ...loadGraph(GFA, 'toy', { referencePath: 'h1#1#chr' }), revisited: 3 },
      500,
    ).folded,
  ).toBe(true)
})

// The fold names a branch by its site and bp, so a stretch the cut did not
// load folds as the loaded allele it stands for would; kept apart, HLA-II drew
// seven sites twice as hollow loops and lost its walk widths
const NOT_LOADED = `S\ta\t*\tLN:i:1000
S\tc\t*\tLN:i:1000
S\tx\t*\tLN:i:2950
S\th2#1#chr:1000-3950\t*\tLN:i:2950\tSN:Z:h2#1#chr\tSO:i:1000\tSR:i:1\tnl:i:1
S\tq\t*\tLN:i:20
S\th3#1#chr:1000-1100\t*\tLN:i:100\tSN:Z:h3#1#chr\tSO:i:1000\tSR:i:1\tnl:i:1
L\ta\t+\tc\t+\t0M
L\ta\t+\tx\t+\t0M
L\tx\t+\tc\t+\t0M
L\ta\t+\th2#1#chr:1000-3950\t+\t0M
L\th2#1#chr:1000-3950\t+\tc\t+\t0M
L\ta\t+\tq\t+\t0M
L\tq\t+\th3#1#chr:1000-1100\t+\t0M
L\th3#1#chr:1000-1100\t+\tc\t+\t0M
W\tref\t0\tchr\t0\t2000\t>a>c
W\th1\t1\tchr\t0\t4950\t>a>x>c
W\th2\t1\tchr\t0\t4950\t>a>h2#1#chr:1000-3950>c
W\th3\t1\tchr\t0\t2120\t>a>q>h3#1#chr:1000-1100>c`

test('a stretch not loaded folds as the loaded allele of its length at its site: one node two walks deep, nothing hollow, and thickness by walks', () => {
  const cut = loadGraph(NOT_LOADED, 'cut', { referencePath: 'ref#0#chr' })
  const { graph } = folded(cut, 500)
  expect(graph.nodes.filter(node => node.placeholder)).toEqual([])
  expect(
    graph.nodes
      .filter(node => node.stable?.rank !== 0)
      .map(node => [node.length, node.depth]),
  ).toEqual([[2950, 2]])
  expect(
    isDepthLinear(drawnSpec(graph, BY_WALKS).nodes?.encoding?.strokeWidth),
  ).toBe(true)
})

test('a stretch not loaded under the fold rides the reference with the rest of its run', () => {
  const cut = loadGraph(NOT_LOADED, 'cut', { referencePath: 'ref#0#chr' })
  const { graph } = folded(cut, 500)
  const reference = graph.nodes.filter(node => node.stable?.rank === 0)
  expect(reference.some(node => node.placeholder)).toBe(false)
  expect(reference.flatMap(node => node.members ?? [])).toContain(
    'h3#1#chr:1000-1100',
  )
})

// HLA-II: 927 and 935 bp in place of 3,852 bp of GRCh38 drew a node labelled
// 3.9 kb, the span of what the alleles replace
test('a node drawn for a clustered replacement spans its alleles own lengths, not what they replace', () => {
  const replaced = loadGraph(
    `S\ta\t*\tLN:i:1000
S\td\t*\tLN:i:3852
S\tc\t*\tLN:i:1000
S\tx\t*\tLN:i:927
S\ty\t*\tLN:i:935
L\ta\t+\td\t+\t0M
L\td\t+\tc\t+\t0M
L\ta\t+\tx\t+\t0M
L\tx\t+\tc\t+\t0M
L\ta\t+\ty\t+\t0M
L\ty\t+\tc\t+\t0M
W\tref\t0\tchr\t0\t5852\t>a>d>c
W\th1\t1\tchr\t0\t2927\t>a>x>c
W\th2\t1\tchr\t0\t2935\t>a>y>c`,
    'replaced',
    { referencePath: 'ref#0#chr' },
  )
  const { graph } = folded(replaced, 500)
  expect(
    graph.nodes
      .filter(node => node.stable?.rank !== 0)
      .map(node => node.lengthSpan),
  ).toEqual([{ least: 927, most: 935 }])
})

test('a node drawn for alleles of near lengths is labelled with their range', () => {
  const near = loadGraph(
    `S\ta\t*\tLN:i:1000
S\tc\t*\tLN:i:1000
S\tx\t*\tLN:i:2900
S\ty\t*\tLN:i:3000
L\ta\t+\tc\t+\t0M
L\ta\t+\tx\t+\t0M
L\tx\t+\tc\t+\t0M
L\ta\t+\ty\t+\t0M
L\ty\t+\tc\t+\t0M
W\tref\t0\tchr\t0\t2000\t>a>c
W\th1\t1\tchr\t0\t4900\t>a>x>c
W\th2\t1\tchr\t0\t5000\t>a>y>c`,
    'near',
    { referencePath: 'ref#0#chr' },
  )
  const { graph } = folded(near, 500)
  const clustered = graph.nodes.find(node => node.lengthSpan)
  expect(clustered?.lengthSpan).toEqual({ least: 2900, most: 3000 })
  const layout = layoutModeByValue('ordered').run(graph, undefined)!
  expect(
    figureData(graph, layout, { spec: { width: 600, height: 300 } }).labels
      .text,
  ).toContain('adds 2.9\u20133 kb, 2 hap.')
})

// R100k-01's folded reference node of 198,671 bp was painted the one green of
// its middle, where the unfolded chain under it runs through the ramp
const CHAIN_IDS = Array.from({ length: 20 }, (_, i) => `n${i}`)
const CHAIN = loadGraph(
  [
    ...CHAIN_IDS.map(id => `S\t${id}\t*\tLN:i:1000`),
    ...CHAIN_IDS.slice(1).map((id, i) => `L\t${CHAIN_IDS[i]}\t+\t${id}\t+\t0M`),
    `W\tref\t0\tchr\t0\t20000\t${CHAIN_IDS.map(id => `>${id}`).join('')}`,
    `W\th1\t1\tchr\t0\t20000\t${CHAIN_IDS.map(id => `>${id}`).join('')}`,
  ].join('\n'),
  'chain',
  { referencePath: 'ref#0#chr' },
)

const ON_RAMP: GraphSpec = {
  data: { region: 'chr:0-20000' },
  nodes: {
    encoding: { color: { field: 'position' }, strokeWidth: { value: 5 } },
  },
  links: { encoding: { strokeWidth: { value: 1.5 } } },
}

// a graph's nodes laid at 1 px per 100 bp, painted by reference position
// over 0-20 kb
function drawnOnRamp(graph: Graph, highlight?: WalkLift) {
  const nodePositions = Object.fromEntries(
    graph.nodes.map(node => [
      node.id,
      [
        { x: node.stable!.start / 100, y: 0 },
        { x: (node.stable!.start + node.length) / 100, y: 0 },
      ],
    ]),
  )
  return buildGeometry({
    nodePositions,
    graph,
    nodeById: new Map(graph.nodes.map(node => [node.id, node])),
    spec: drawnSpec(graph, ON_RAMP),
    axis: { scaleX: 1, scaleY: 1 },
    highlight,
  })
}

test('a fold of a chain of reference nodes takes the hue the chain has at each position', () => {
  const { graph: fold } = folded(CHAIN, 5000)
  expect(fold.nodes).toHaveLength(1)
  const huesAlong = (graph: Graph) => {
    const { nodeStrokes } = drawnOnRamp(graph)
    return (x: number) =>
      hueOf(
        nodeStrokes.find(
          ({ points }) => points[0]!.x <= x && x <= points.at(-1)!.x,
        )!.color,
      )
  }
  const unfolded = huesAlong(CHAIN)
  const onFold = huesAlong(fold)
  for (let x = 0.5; x < 200; x += 1) {
    expect(Math.abs(unfolded(x) - onFold(x))).toBeLessThanOrEqual(
      RAMP_PIECE_DEG + 1,
    )
    expect(Math.abs(onFold(x) - (x / 200) * 300)).toBeLessThanOrEqual(
      RAMP_PIECE_DEG / 2 + 1,
    )
  }
})

test('a lane coloured by reference position runs through its colours along a folded reference node', () => {
  const { graph: fold } = folded(CHAIN, 5000)
  const lift = lifted(
    fold,
    threadLayers(fold, [
      { walk: 'h1#1#chr', color: { field: 'reference', scheme: 'rainbow' } },
    ]).map(walkSpecOf),
    ON_RAMP,
  )!
  const [walk] = lift.walks
  const lane = drawnOnRamp(fold, lift).nodeStrokes.filter(s => s.walk === 0)
  expect(lane).toHaveLength(REFERENCE_RAMP_MAX_HUE / RAMP_PIECE_DEG)
  for (const { points, color } of lane) {
    const mid = (points[0]!.x + points.at(-1)!.x) / 2
    expect(color).toBe(encodedColor(walk!.encoding, mid / 200))
  }
})

function hueOf(abgr: number) {
  const r = abgrRed(abgr) / 255
  const g = abgrGreen(abgr) / 255
  const b = abgrBlue(abgr) / 255
  const most = Math.max(r, g, b)
  const span = most - Math.min(r, g, b)
  const sixths =
    span === 0
      ? 0
      : most === r
        ? ((g - b) / span + 6) % 6
        : most === g
          ? (b - r) / span + 2
          : (r - g) / span + 4
  return sixths * 60
}

// chr1:146,989,559: the hover listed 237 haplotypes opposite to GRCh38 over
// a node 224 walk
test('the haplotypes a hover lists opposite to the reference are among those that walk the node', () => {
  const { graph } = folded()
  const b = graph.nodes.find(n => n.id === 'b+')!
  const lines = foldedNodeLines(graph, {
    ...b,
    walkedBy: (b.walkedBy ?? []).filter(name => name !== 'h4#1'),
  })
  expect(lines).toEqual([
    '2 haplotypes',
    '40% of the 5 haplotypes drawn',
    'h1#1, ref',
  ])
  expect(lines.join('\n')).not.toContain('h4#1')
})

test('where every haplotype but the reference runs opposite to it, the reference is named on a line that says so', () => {
  const { graph } = folded()
  const b = graph.nodes.find(n => n.id === 'b+')!
  expect(
    foldedNodeLines(graph, {
      ...b,
      walkedBy: (b.walkedBy ?? []).filter(name => name !== 'h1#1'),
    }),
  ).toEqual([
    '2 haplotypes',
    '40% of the 5 haplotypes drawn',
    '1 haplotype runs through this opposite to ref: h4#1',
    '1 haplotype runs through this as ref does: ref',
  ])
})

// chr18:20,767,157: 23 carriers of 2,040 bp left after it and rejoined at
// 20,767,326, and the hover said "inserted after"
const SKIPPING = `S\ta\t*\tLN:i:1000
S\tb\t*\tLN:i:168
S\tc\t*\tLN:i:1000
S\td\t*\tLN:i:1000
S\tx\t*\tLN:i:2040
S\ty\t*\tLN:i:2045
L\ta\t+\tb\t+\t0M
L\tb\t+\tc\t+\t0M
L\tc\t+\td\t+\t0M
L\ta\t+\tx\t+\t0M
L\ta\t+\ty\t+\t0M
L\tx\t+\tc\t+\t0M
L\ty\t+\tb\t+\t0M
L\tb\t+\td\t+\t0M
W\tref\t0\tchr\t0\t3168\t>a>b>c>d
W\th1\t1\tchr\t0\t5040\t>a>x>c>d
W\th2\t1\tchr\t0\t5040\t>a>x>c>d
W\th3\t1\tchr\t0\t2168\t>a>b>d`

test('a node off the reference states where its carriers leave the reference and come back, though what they skip is under the threshold, and carriers that skip different reference are two nodes', () => {
  const { graph } = folded(
    loadGraph(SKIPPING, 'skipping', { referencePath: 'ref#0#chr' }),
    1000,
  )
  const insertion = graph.nodes.find(n => n.length === 2040)!
  expect(insertion.replaces).toEqual({ start: 1000, end: 1168 })
  expect(foldedNodeTitle(graph, insertion)).toBe(
    '2,040 bp, between ref chr:1,000 and 1,169',
  )
  const mixed = folded(
    loadGraph(
      `${SKIPPING}
W\th4\t1\tchr\t0\t5213\t>a>y>b>c>d`,
      'mixed',
      { referencePath: 'ref#0#chr' },
    ),
    1000,
  ).graph
  expect(
    mixed.nodes
      .filter(n => !n.stable?.refName)
      .map(n => [n.length, n.lengthSpan, n.replaces]),
  ).toEqual([
    [2040, undefined, { start: 1000, end: 1168 }],
    [2045, undefined, { start: 1000, end: 1000 }],
  ])
  expect(
    foldedNodeTitle(
      mixed,
      mixed.nodes.find(n => n.length === 2045)!,
    ),
  ).toBe('2,045 bp, between ref chr:1,000 and 1,001')
})

// chr18:20,767,325: the carriers rejoin past b, which they step after x and
// walk none of; their link was drawn into b, which says 3, and counted 26
test('a link counts the haplotypes that walk both its ends, and a branch links to where its carriers rejoin', () => {
  const { graph } = folded(
    loadGraph(SKIPPING, 'skipping', { referencePath: 'ref#0#chr' }),
    1000,
  )
  const byId = new Map(graph.nodes.map(n => [n.id, n]))
  for (const edge of graph.edges) {
    const both = (byId.get(edge.from)!.walkedBy ?? []).filter(name =>
      (byId.get(edge.to)!.walkedBy ?? []).includes(name),
    )
    expect(linkPasses(edge)).toBeLessThanOrEqual(both.length)
  }
  const insertion = graph.nodes.find(n => n.length === 2040)!
  const skipped = graph.nodes.find(n => n.length === 168)!
  expect(skipped.walkedBy).toEqual(['ref', 'h3#1'])
  expect(
    graph.edges.some(e => e.from === insertion.id && e.to === skipped.id),
  ).toBe(false)
  const rejoin = graph.edges.find(
    e =>
      e.from === insertion.id &&
      graph.nodes.find(n => n.id === e.to)?.stable?.start === 1168,
  )!
  expect(linkPasses(rejoin)).toBe(2)
  expect(graph.edges.every(e => linkPasses(e) > 0)).toBe(true)
})

test("a fold's shares count the haplotypes that walk a node, and those that walk both ends of a link", () => {
  const { graph } = folded(
    loadGraph(SKIPPING, 'skipping', { referencePath: 'ref#0#chr' }),
    1000,
  )
  const shares = labelledHaplotypes(graph, SHARES)
  const skipped = graph.nodes.find(n => n.length === 168)!
  expect(shares.of).toBe(4)
  expect(shares.nodes.get(skipped.id)?.size).toBe(2)
})

// the owner keys no small site at overview, so a fold's key has no line for
// the differences under its threshold
test("a thread fold's figure key has no line for what the fold does not draw", () => {
  const wide = loadGraph(
    `S\ta\t*\tLN:i:500000
S\tb\t*\tLN:i:600
S\tc\t*\tLN:i:500000
L\ta\t+\tb\t+\t0M
L\tb\t+\tc\t+\t0M
L\ta\t+\tc\t+\t0M
W\tref\t0\tchr\t0\t1000600\t>a>b>c
W\th1\t1\tchr\t0\t1000000\t>a>c`,
    'wide',
    { referencePath: 'ref#0#chr' },
  )
  const { graph } = folded(wide, 500)
  const layout = layoutModeByValue('ordered').run(graph, undefined)!
  const lines = figureData(graph, layout, {
    spec: { ...BY_WALKS, width: 1000 },
  }).meta.graphKey.text
  expect(lines.filter(line => line.includes('not drawn'))).toEqual([])
})

test('the key gives a link no haplotype walks both ends of no 0 haplotypes row', () => {
  const { graph } = folded()
  const thin = {
    ...graph,
    edges: graph.edges.map((edge, i) =>
      i === 0 ? { ...edge, passes: 0 } : edge,
    ),
  }
  const layout = layoutModeByValue('ordered').run(thin, undefined)!
  const spec = drawnSpec(thin, BY_WALKS)
  const batch = buildGeometry({
    graph: thin,
    nodeById: new Map(thin.nodes.map(n => [n.id, n])),
    nodePositions: layout.nodePositions,
    spec,
    axis: { scaleX: 0.1, scaleY: 0.1 },
  })
  const key = graphKey(thin, layout, {
    spec,
    marks: drawnMarks([batch]),
  })
  expect(
    key.flatMap(s => s.entries).filter(e => e.text.startsWith('0 ')),
  ).toEqual([])
})

// BALB_cJ#1 on the mouse minigraph graph at chr9:77-78.6 Mb is two walk
// records, 74278382 and 74279387 on its chr9, which `gfa-to-tabix from-gaf`
// split where its alignment skipped 1 kb: drawn as two threads, the haplotype
// looked to end and another to begin
test('records of one contig a gap under the fold threshold parts are one thread, and the gap counts as a smaller difference', () => {
  const { graph } = folded(
    withWalks('W\th5\t1\tchr\t0\t1000\t>a', 'W\th5\t1\tchr\t1300\t3301\t>b>c'),
  )
  const thread = graph.paths!.find(p => p.members?.includes('h5#1#chr'))!
  expect(thread.pieces).toBeUndefined()
  expect(thread.memberSpans!['h5#1#chr']).toEqual({ start: 0, end: 3301 })
  // h5 skips s, 1 bp, and 300 bp of its contig step no node
  expect(thread.variation).toBe(
    '2 haplotypes: 2 bp to 301 bp of smaller differences not drawn, in each',
  )
  expect(graph.paths!.some(p => p.name.includes('piece'))).toBe(false)
})

test('records of one contig stay pieces where the gap is over the fold threshold, where they overlap, and when nothing is folded', () => {
  const pieceNames = ([first, second]: [string, string]) =>
    folded(withWalks(first, second))
      .graph.paths!.filter(p => p.name.includes('piece'))
      .map(p => p.name)
      .sort()
  expect(
    pieceNames([
      'W\th5\t1\tchr\t0\t1000\t>a',
      'W\th5\t1\tchr\t1501\t3502\t>b>c',
    ]),
  ).toEqual(['h5#1#chr piece 1', 'h5#1#chr piece 2'])
  expect(
    pieceNames([
      'W\th5\t1\tchr\t0\t1000\t>a',
      'W\th5\t1\tchr\t999\t3000\t>b>c',
    ]),
  ).toEqual(['h5#1#chr piece 1', 'h5#1#chr piece 2'])
  const input = threadFoldInput(
    withWalks('W\th5\t1\tchr\t0\t1000\t>a', 'W\th5\t1\tchr\t1300\t3301\t>b>c'),
    0,
  )
  expect(input.tracks!.filter(t => t.haplotype === 'h5#1')).toHaveLength(2)
})

test('a record that steps no reference node joins no other', () => {
  const input = threadFoldInput(
    withWalks(
      'W\th5\t1\tchr\t0\t1000\t>a',
      'W\th5\t1\tchr\t1010\t1011\t>t',
      'W\th5\t1\tchr\t1100\t3101\t>b>c',
    ),
    500,
  )
  expect(
    input.tracks!.filter(t => t.haplotype === 'h5#1').map(t => t.sequence),
  ).toEqual([['a'], ['t'], ['b', 'c']])
})

test("the fold has a walk for each track foldThreads hands threadEvents, so a label counts each walk's haplotype", () => {
  const graph = withWalks(
    'W\th5\t1\tchr\t0\t1000\t>a',
    'W\th5\t1\tchr\t3001\t4001\t>c',
  )
  const input = threadFoldInput(graph, 500)
  if (input.reason !== undefined) {
    throw new Error(input.reason)
  }
  const fold = foldGraph(input.nodes, input.tracks, {
    threshold: 500,
    referenceRevisits: input.referenceRevisits,
    ends: input.ends,
  })
  if (!fold.folded) {
    throw new Error(fold.reason)
  }
  expect(fold.walks).toHaveLength(input.tracks.length)
  expect(folded(graph).walks.map(walk => walk.name)).toEqual(
    input.tracks.map(track => track.name),
  )
})

test('an event counts its carriers among the haplotypes with a walk across its site, where fewer than every haplotype do', () => {
  // h5 reads a alone, so it has no walk across the skip or the inversion
  const { graph, events } = folded(withWalks('W\th5\t1\tchr\t0\t1000\t>a'))
  expect(graph.threadFold?.haplotypes).toBe(6)
  expect(
    events.map(({ form, label, crossing }) => [form, label, crossing]),
  ).toEqual([
    ['walk-end', 'walk end at 1,001, 1 haplotype', undefined],
    // of the 5 haplotypes aside from the reference's, the 4 with a walk
    // across each site, as a VCF's AN counts them
    ['detour', 'skips 2 kb, 2 of 4 spanning haplotypes', 4],
    ['inversion', 'inversion 2 kb, 1 of 4 spanning haplotypes', 4],
  ])
  expect(events.filter(event => 'crossing' in event)).toHaveLength(2)
  expect(folded().events.filter(event => 'crossing' in event)).toEqual([])
})

test('each end of a walk that departs past the window for bp that the graph lacks, however few, is a break where it leaves the reference, whichever way it reads it, and none at the edge of the reference', () => {
  const read = loadGraph(
    `S\ta\t*\tLN:i:1000
S\tb\t*\tLN:i:2000
S\tc\t*\tLN:i:1000
L\ta\t+\tb\t+\t0M
L\tb\t+\tc\t+\t0M
W\tref\t0\tchr\t0\t4000\t>a>b>c
W\th1\t1\tchr\t0\t1000\t>a
W\th2\t1\tchr\t0\t3000\t<b<a
W\th3\t1\tchr\t0\t4000\t>a>b>c
W\th4\t1\tchr\t0\t3000\t>a>b`,
    'toy',
  )
  const reference = read.paths![0]!.name
  const edge: PathEnd = {
    kind: 'edge',
    pos: Number.NaN,
    reversed: false,
    ownBp: 0,
    missingBp: 0,
  }
  const past = (missingBp: number): PathEnd => ({
    kind: 'beyond',
    pos: 9000,
    reversed: false,
    ownBp: missingBp,
    missingBp,
  })
  const ends = [
    [edge, edge],
    [edge, past(700)],
    [past(800), edge],
    [edge, past(900)],
    [edge, past(99)],
  ].map(([before, after]) => ({
    refName: reference,
    before: before!,
    after: after!,
  }))
  const fold = foldThreads(
    {
      ...read,
      referencePath: reference,
      paths: read.paths!.map((path, i) => ({ ...path, ends: ends[i]! })),
    },
    100,
  )
  expect(fold.graph.threadFold?.breaks).toEqual([
    { haplotype: 'h1#1', at: 1000, missingBp: 700 },
    { haplotype: 'h2#1', at: 3000, missingBp: 800 },
    { haplotype: 'h4#1', at: 3000, missingBp: 99 },
  ])
})

test("a break within the fold's threshold of either edge of the reference is none", () => {
  const drawn = { start: 1000, end: 5000 }
  const at = (base: number) =>
    breaksInside(
      [{ end: { kind: 'beyond', missingBp: 700 }, at: base }],
      drawn,
      100,
    ).breaks?.length ?? 0
  expect([1099, 1100, 4900, 4901].map(at)).toEqual([0, 1, 1, 0])
})

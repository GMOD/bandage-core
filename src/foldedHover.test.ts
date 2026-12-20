import {
  foldedNodeLines,
  linkEventLines,
  linkShareText,
  nodeEventLines,
  nodeShareText,
} from './foldedHover'
import { mergedChains, transformedGraph } from './graphTransform'
import { loadGraph } from './pipeline'
import { foldThreads } from './threadFold'

import type { ThreadEvent } from './threadFold'
import type { Graph } from './types'

const TEXT = [
  'S\ta\t*\tLN:i:1000',
  'S\tb\t*\tLN:i:100',
  'S\tc\t*\tLN:i:1000',
  'S\td\t*\tLN:i:300',
  'L\ta\t+\tb\t+\t0M',
  'L\tb\t+\tc\t+\t0M',
  'L\ta\t+\tc\t+\t0M',
  'L\ta\t+\td\t+\t0M',
  'L\td\t+\tc\t+\t0M',
  'W\tref\t0\tchr\t0\t2100\t>a>b>c',
  'W\th1\t1\tchr\t0\t2000\t>a>c',
  'W\th2\t1\tchr\t0\t2100\t>a>b>c',
  'W\th3\t1\tchr\t0\t2300\t>a>d>c',
].join('\n')

const nodeNamed = (graph: Graph, name: string) =>
  graph.nodes.find(node => node.name === name)!

const linkFrom = (graph: Graph, from: string, to: string) =>
  graph.edges.find(
    edge =>
      edge.from === nodeNamed(graph, from).id &&
      edge.to === nodeNamed(graph, to).id,
  )!

test("a node's hover states its share of the haplotypes drawn under how many walk it, and a link's the share that take it", () => {
  const graph = loadGraph(TEXT, 'shares.gfa')
  expect(foldedNodeLines(graph, nodeNamed(graph, 'b')).slice(0, 2)).toEqual([
    '2 haplotypes',
    '50% of the 4 haplotypes drawn',
  ])
  expect(nodeShareText(graph, nodeNamed(graph, 'd'))).toBe(
    '25% of the 4 haplotypes drawn',
  )
  expect(foldedNodeLines(graph, nodeNamed(graph, 'a')).slice(0, 2)).toEqual([
    '4 haplotypes',
    'all of the haplotypes drawn',
  ])
  expect(
    [
      ['a', 'c'],
      ['a', 'b'],
      ['d', 'c'],
    ].map(([from, to]) => linkShareText(graph, linkFrom(graph, from!, to!))),
  ).toEqual([
    '25% of the 4 haplotypes drawn',
    '50% of the 4 haplotypes drawn',
    '25% of the 4 haplotypes drawn',
  ])
})

test("a route bundled for several walks counts each walk it stands for in a link's share", () => {
  const graph = loadGraph(TEXT, 'shares.gfa')
  const bundled = {
    ...graph,
    paths: graph.paths!.map(path =>
      path.name === 'h2#1#chr'
        ? { ...path, members: ['h2#1#chr', 'h4#1#chr'] }
        : path,
    ),
  }
  expect(linkShareText(bundled, linkFrom(bundled, 'a', 'b'))).toBe(
    '60% of the 5 haplotypes drawn',
  )
})

test('no share is stated where a walk has steps the cut did not load, since a haplotype may then walk a node no loaded step says it does', () => {
  const graph = loadGraph(TEXT, 'shares.gfa')
  const abridged = {
    ...graph,
    paths: graph.paths!.map(path =>
      path.name === 'h3#1#chr' ? { ...path, abridgedSteps: 4 } : path,
    ),
  }
  expect(foldedNodeLines(abridged, nodeNamed(abridged, 'b'))[1]).not.toMatch(
    /drawn$/,
  )
  expect(linkShareText(abridged, linkFrom(abridged, 'a', 'c'))).toBe(undefined)
})

// a fold under `belowBp` of the walks over ref#0#chr, with the segments and
// links given
function foldedToy(lines: readonly string[], belowBp: number) {
  const fold = foldThreads(
    loadGraph(lines.join('\n'), 'toy', { referencePath: 'ref#0#chr' }),
    belowBp,
  )
  if (!fold.folded) {
    throw new Error(fold.reason)
  }
  return fold.graph
}

// the lines of a GFA of segments of the `lengths` given and a walk per
// route, `ref` on ref#0#chr and each other on its sample's haplotype 1, a
// reversed step behind a dash, with a link per pair of steps the routes make
function toyLines(
  lengths: Readonly<Record<string, number>>,
  routes: Readonly<Record<string, string>>,
) {
  const links = new Set<string>()
  const walks: string[] = []
  for (const [sample, route] of Object.entries(routes)) {
    const steps = route.split(' ').map(step => ({
      name: step.replace(/^-/, ''),
      reversed: step.startsWith('-'),
    }))
    steps.forEach((step, k) => {
      const next = steps[k + 1]
      if (next) {
        const strand = (reversed: boolean) => (reversed ? '-' : '+')
        links.add(
          `L\t${step.name}\t${strand(step.reversed)}\t${next.name}\t${strand(next.reversed)}\t0M`,
        )
      }
    })
    const bp = steps.reduce((sum, step) => sum + lengths[step.name]!, 0)
    const path = steps
      .map(step => `${step.reversed ? '<' : '>'}${step.name}`)
      .join('')
    walks.push(
      `W\t${sample}\t${sample === 'ref' ? 0 : 1}\tchr\t0\t${bp}\t${path}`,
    )
  }
  return [
    ...Object.entries(lengths).map(
      ([name, length]) => `S\t${name}\t*\tLN:i:${length}`,
    ),
    ...links,
    ...walks,
  ]
}

const throughNode = (graph: Graph, path: string, node: string) =>
  graph
    .paths!.find(p => p.name === path)!
    .nodeIds.includes(nodeNamed(graph, node).id)

// h1 reads c, 100 bp, backwards between a and d: a run under 200 bp that the
// fold drops, so its thread steps from a to d and has no stop on b~c
test("a node's hover counts a haplotype that reads it only in a run the fold drops, which adds no stop to its thread", () => {
  const graph = foldedToy(
    [
      'S\ta\t*\tLN:i:1000',
      'S\tb\t*\tLN:i:1000',
      'S\tc\t*\tLN:i:100',
      'S\td\t*\tLN:i:1000',
      'L\ta\t+\tb\t+\t0M',
      'L\tb\t+\tc\t+\t0M',
      'L\tc\t+\td\t+\t0M',
      'L\ta\t+\tc\t-\t0M',
      'L\tc\t-\td\t+\t0M',
      'W\tref\t0\tchr\t0\t3100\t>a>b>c>d',
      'W\th1\t1\tchr\t0\t2100\t>a<c>d',
      'W\th2\t1\tchr\t0\t3100\t>a>b>c>d',
    ],
    200,
  )
  expect(foldedNodeLines(graph, nodeNamed(graph, 'b~c'))).toEqual([
    '3 haplotypes',
    'all of the haplotypes drawn',
    '1 haplotype runs through this opposite to ref: h1#1',
    '2 haplotypes run through this as ref does: h2#1, ref',
  ])
  expect(throughNode(graph, 'h1#1#chr', 'b~c')).toBe(false)
})

// z has no length: h1 reads it by stepping it, its 50 bp of x after z folded
// onto that step, and h2, which leaves the reference past a for 500 bp of y,
// does not. h1 takes the links into and out of z as its records do
test("a zero-length node's hover and its links count the haplotypes whose records step it", () => {
  const graph = foldedToy(
    [
      'S\ta\t*\tLN:i:1000',
      'S\tz\t*\tLN:i:0',
      'S\tb\t*\tLN:i:1000',
      'S\tx\t*\tLN:i:50',
      'S\ty\t*\tLN:i:500',
      'L\ta\t+\tz\t+\t0M',
      'L\tz\t+\tb\t+\t0M',
      'L\tz\t+\tx\t+\t0M',
      'L\tx\t+\tb\t+\t0M',
      'L\ta\t+\ty\t+\t0M',
      'L\ty\t+\tb\t+\t0M',
      'W\tref\t0\tchr\t0\t2000\t>a>z>b',
      'W\th1\t1\tchr\t0\t2050\t>a>z>x>b',
      'W\th2\t1\tchr\t0\t2500\t>a>y>b',
    ],
    200,
  )
  expect(foldedNodeLines(graph, nodeNamed(graph, 'z'))).toEqual([
    '2 haplotypes',
    '67% of the 3 haplotypes drawn',
    'h1#1, ref',
  ])
  expect(throughNode(graph, 'h1#1#chr', 'z')).toBe(true)
  expect([
    linkFrom(graph, 'a', 'z').passes,
    linkFrom(graph, 'z', 'b').passes,
  ]).toEqual([2, 2])
  expect(linkShareText(graph, linkFrom(graph, 'z', 'b'))).toBe(
    '67% of the 3 haplotypes drawn',
  )
})

// h1 deletes c, z and d, 80 bp, under 200, so the fold draws its thread
// through them; its records never step z. h2 has 500 bp of y in place of z,
// and h3 steps z between 500 bp of v and of w
test("a zero-length node's hover, depth and links leave out a haplotype whose thread the fold draws through it across a deletion", () => {
  const graph = foldedToy(
    toyLines(
      { a: 1000, c: 40, z: 0, d: 40, b: 1000, y: 500, v: 500, w: 500 },
      { ref: 'a c z d b', h1: 'a b', h2: 'a c y d b', h3: 'a v c z d w b' },
    ),
    200,
  )
  expect(throughNode(graph, 'h1#1#chr', 'z')).toBe(true)
  expect(foldedNodeLines(graph, nodeNamed(graph, 'z'))).toEqual([
    '2 haplotypes',
    '50% of the 4 haplotypes drawn',
    'h3#1, ref',
  ])
  expect(nodeNamed(graph, 'z').depth).toBe(2)
  expect([
    linkFrom(graph, 'c', 'z').passes,
    linkFrom(graph, 'z', 'd').passes,
  ]).toEqual([2, 2])
})

// h1 reads z and c backwards between a and d, a run under 200 bp that the
// fold drops, so its thread steps neither
test("a zero-length node's hover counts a haplotype that steps it reversed only in a run the fold drops, as running through it opposite to the reference", () => {
  const graph = foldedToy(
    toyLines(
      { a: 1000, b: 1000, c: 100, z: 0, d: 1000, y: 500 },
      { ref: 'a b c z d', h1: 'a -z -c d', h2: 'a b c y d', h3: 'a b c z d' },
    ),
    200,
  )
  expect(throughNode(graph, 'h1#1#chr', 'z')).toBe(false)
  expect(foldedNodeLines(graph, nodeNamed(graph, 'z'))).toEqual([
    '3 haplotypes',
    '75% of the 4 haplotypes drawn',
    '1 haplotype runs through this opposite to ref: h1#1',
    '2 haplotypes run through this as ref does: h3#1, ref',
  ])
})

// h1 and h2 start on c, step back to b and end on z, of no length: h1 reads b
// forward, h2 forward and then backwards, each in a run under 600 bp between
// two the fold keeps, which it drops, so neither thread stops on a~b. h2 reads
// each of b's bp as much one way as the other. h3 reads a~b backwards whole
test("a node's hover counts a haplotype that reads it forward, or as much forward as backwards, only in runs the fold drops as running through it as the reference does", () => {
  const graph = foldedToy(
    toyLines(
      { a: 2000, b: 500, c: 50, z: 0 },
      { ref: 'a b c z', h1: 'c b z', h2: 'c b -b z', h3: '-b -a' },
    ),
    600,
  )
  expect(throughNode(graph, 'h1#1#chr', 'a~b')).toBe(false)
  expect(throughNode(graph, 'h2#1#chr', 'a~b')).toBe(false)
  expect(foldedNodeLines(graph, nodeNamed(graph, 'a~b'))).toEqual([
    '4 haplotypes',
    'all of the haplotypes drawn',
    '1 haplotype runs through this opposite to ref: h3#1',
    '3 haplotypes run through this as ref does: h1#1, h2#1, ref',
  ])
})

// h1 reads only z, of no length, which folds into z~c with c's 100 bp: its
// thread steps z~c and reads none of it
test("a node's hover leaves out a haplotype that steps it only at a zero-length piece of it", () => {
  const graph = foldedToy(
    [
      'S\ta\t*\tLN:i:1000',
      'S\tz\t*\tLN:i:0',
      'S\tc\t*\tLN:i:100',
      'L\ta\t+\tz\t+\t0M',
      'L\tz\t+\tc\t+\t0M',
      'W\tref\t0\tchr\t0\t1100\t>a>z>c',
      'W\th1\t1\tchr\t0\t0\t>z',
      'W\th2\t1\tchr\t0\t1100\t>a>z>c',
    ],
    200,
  )
  expect(foldedNodeLines(graph, nodeNamed(graph, 'z~c'))).toEqual([
    '2 haplotypes',
    '67% of the 3 haplotypes drawn',
    'h2#1, ref',
  ])
  expect(throughNode(graph, 'h1#1#chr', 'z~c')).toBe(true)
})

test('a folded node and a deletion link hover with the label the tube maps print for their event', () => {
  const result = foldThreads(
    loadGraph(TEXT, 'shares.gfa', { referencePath: 'ref#0#chr' }),
    50,
  )
  if (!result.folded) {
    throw new Error(result.reason)
  }
  const { graph, events } = result
  const inserted = graph.nodes.find(node => node.id.startsWith('ins:'))!.id
  const linkAt = (from: string, to: string) =>
    graph.edges.findIndex(edge => edge.from === from && edge.to === to)
  expect(nodeEventLines(graph, events, inserted)).toEqual([
    '300 bp in place of 100 bp, 1 haplotype',
  ])
  expect(nodeEventLines(graph, events, 'b+')).toEqual([])
  expect(nodeEventLines(graph, undefined, inserted)).toEqual([])
  // the skip a deletion's threads take
  expect(linkEventLines(graph, events, linkAt('a+', 'c+'))).toEqual([
    'deletion 100 bp, 1 haplotype',
  ])
  // nor are the links into the replacement its event's, nor the deletion's
  // flanks
  expect(linkEventLines(graph, events, linkAt('a+', inserted))).toEqual([])
  expect(linkEventLines(graph, events, linkAt('a+', 'b+'))).toEqual([])
  expect(nodeEventLines(graph, events, 'a+')).toEqual([])
  expect(linkEventLines(graph, undefined, linkAt('a+', 'c+'))).toEqual([])
})

test('a link written against the way the threads take it hovers with their deletion', () => {
  const result = foldThreads(
    loadGraph(TEXT, 'shares.gfa', { referencePath: 'ref#0#chr' }),
    50,
  )
  if (!result.folded) {
    throw new Error(result.reason)
  }
  const graph = {
    ...result.graph,
    edges: result.graph.edges.map(edge =>
      edge.from === 'a+' && edge.to === 'c+'
        ? { ...edge, from: 'c+', to: 'a+' }
        : edge,
    ),
  }
  const skip = graph.edges.findIndex(edge => edge.from === 'c+')
  expect(linkEventLines(graph, result.events, skip)).toEqual([
    'deletion 100 bp, 1 haplotype',
  ])
})

// chr14:34,543,000-34,562,000 at 1 kb: three haplotypes read 408 then 376 to
// 108 backwards then 183, and the fold keeps a deletion either side of the
// turned stretch, from 408 to 108 and from 376 to 183, whose threads take no
// link between their breakpoints. A branch that continues past the window has
// one breakpoint in it, and a walk's end none.
test('an event the graph draws no node or link for hovers on the nodes at its breakpoints', () => {
  const result = foldThreads(
    loadGraph(TEXT, 'shares.gfa', { referencePath: 'ref#0#chr' }),
    50,
  )
  if (!result.folded) {
    throw new Error(result.reason)
  }
  const { graph, events } = result
  const deletion = events.find(event => event.kind === 'deletion')!
  const beside = {
    ...deletion,
    from: 'b+',
    label: 'deletion 2.4 kb, 3 haplotypes',
  }
  const departure = {
    ...deletion,
    anchored: false,
    to: undefined,
    label: 'deletion 86 kb, continues past the window, 2 haplotypes',
  }
  const walkEnd = {
    ...deletion,
    anchored: false,
    from: undefined,
    to: undefined,
    label: 'walk end at 1,441, 45 haplotypes',
  }
  const more = [...events, beside, departure, walkEnd]
  // b to c is a link, but not one between b+ and c+'s other side
  const turned = {
    ...graph,
    edges: graph.edges.filter(
      edge => !(edge.from === 'b+' && edge.to === 'c+'),
    ),
  }
  expect(nodeEventLines(turned, more, 'b+')).toEqual([
    'breakpoint of deletion 2.4 kb, 3 haplotypes',
  ])
  expect(nodeEventLines(turned, more, 'c+')).toEqual([
    'breakpoint of deletion 2.4 kb, 3 haplotypes',
  ])
  expect(nodeEventLines(turned, more, 'a+')).toEqual([
    'breakpoint of deletion 86 kb, continues past the window, 2 haplotypes',
  ])
  expect(
    turned.edges.flatMap((_, i) => linkEventLines(turned, more, i)),
  ).toEqual(['deletion 100 bp, 1 haplotype'])
  expect(
    turned.nodes.flatMap(node => nodeEventLines(turned, more, node.id)),
  ).not.toContain('walk end at 1,441, 45 haplotypes')
})

test("a spec's fold carries the fold's events on the graph it draws", () => {
  const folded = transformedGraph(
    loadGraph(TEXT, 'shares.gfa', { referencePath: 'ref#0#chr' }),
    { transform: [{ type: 'fold', threshold: 50 }] },
  )
  expect(
    folded.nodes.flatMap(node =>
      nodeEventLines(folded, folded.threadEvents, node.id),
    ),
  ).toEqual(['300 bp in place of 100 bp, 1 haplotype'])
  expect(
    folded.edges.flatMap((_, i) =>
      linkEventLines(folded, folded.threadEvents, i),
    ),
  ).toEqual(['deletion 100 bp, 1 haplotype'])
})

test("a merge of chains moves a graph's events to the node that holds theirs", () => {
  const read = loadGraph(
    [
      'S\tx\t*\tLN:i:100',
      'S\ty\t*\tLN:i:100',
      'S\tz\t*\tLN:i:100',
      'L\tx\t+\ty\t+\t0M',
      'L\ty\t+\tz\t+\t0M',
    ].join('\n'),
    'chain.gfa',
  )
  const event = {
    kind: 'insertion',
    form: 'detour',
    refStart: 100,
    refEnd: 200,
    haplotypes: 1,
    label: '100 bp in place of 100 bp, 1 haplotype',
    paths: [],
    nodeIds: ['y+'],
    from: 'x+',
    to: 'z+',
    anchored: true,
  } as const satisfies ThreadEvent
  const merged = mergedChains({ ...read, threadEvents: [event] })
  expect(merged.nodes).toHaveLength(1)
  expect(
    nodeEventLines(merged, merged.threadEvents, merged.nodes[0]!.id),
  ).toEqual([event.label])
})

import { expect, test, vi } from 'vitest'

import {
  edgeHoverText,
  nodeDepthText,
  nodeEndLabel,
  nodeHoverName,
  regionLabel,
  replacedStretchText,
  skipAt,
  turnedStretch,
} from './hoverText'
import { paddedFeet } from './layout/replacementFeet'
import { loadGraph } from './pipeline'

import type { DeletionEdge } from './deletionEdges'
import type { GraphEdge } from './types'

const edge: GraphEdge = {
  from: 's1+',
  to: 's2+',
  fromStrand: '+',
  toStrand: '-',
}

test('a span reads 1-based and inclusive, as a node location does', () => {
  expect(regionLabel({ refName: 'chr6', start: 1000, end: 2000 })).toBe(
    'chr6:1,001-2,000',
  )
})

// a German browser wrote chr6:1.001-2.000 beside a key reading 1,001-2,000
test('a span and a deletion group digits the same whatever the host locale', () => {
  const asked = vi
    .spyOn(Number.prototype, 'toLocaleString')
    .mockImplementation(() => {
      throw new Error('digits were grouped by the host locale')
    })
  try {
    expect(regionLabel({ refName: 'chr6', start: 1000, end: 2000 })).toBe(
      'chr6:1,001-2,000',
    )
    expect(
      edgeHoverText(edge, {
        ...edge,
        edgeIndex: 0,
        refName: 'chr6',
        start: 1000,
        end: 87000,
        bp: 86000,
        bypassed: [],
      }),
    ).toEqual({ deletion: { bp: '86,000 bp', where: 'chr6:1,001-87,000' } })
  } finally {
    asked.mockRestore()
  }
})

// the ids carry a strand, the names do not, so a caller passes the node's name
test('an edge names both ends with their strands', () => {
  expect(edgeHoverText(edge, undefined, id => id.slice(0, -1))).toEqual({
    ends: 's1+ → s2-',
  })
})

test('with no names to read, an edge names its ids', () => {
  expect(edgeHoverText(edge, undefined).ends).toBe('s1++ → s2+-')
})

test('a deletion says how much it skips and where', () => {
  const deletion = {
    refName: 'chr6',
    start: 1000,
    end: 87000,
    bp: 86000,
  } as DeletionEdge
  expect(edgeHoverText(edge, deletion)).toEqual({
    deletion: { bp: '86,000 bp', where: 'chr6:1,001-87,000' },
  })
})

// SV-rep-1k-10k: 2 bp of HG01109's own in place of 1,839 bp of GRCh38, its
// feet drawn in a skip's ink once routed, hovered as "Edge: r1+ → x+"; and
// with a second walk >r1>x>y>r3 through the same first link, which once read
// "replaced by 2 bp" though that walk takes 502 bp there
test.each<[string, string[]]>([
  ['alone', []],
  [
    'beside >r1>x>y>r3',
    [
      `S\ty\t${'A'.repeat(500)}`,
      'L\tx\t+\ty\t+\t0M',
      'L\ty\t+\tr3\t+\t0M',
      'W\tHG002\t1\tc\t0\t4502\t>r1>x>y>r3',
    ],
  ],
])(
  'a routed foot of a run in place of longer reference, %s, says what its run skips and nothing of what replaces it',
  (_, second) => {
    const graph = loadGraph(
      [
        `S\tr1\t${'A'.repeat(2000)}`,
        `S\tr2\t${'A'.repeat(1839)}`,
        `S\tr3\t${'A'.repeat(2000)}`,
        'S\tx\tAA',
        'L\tr1\t+\tr2\t+\t0M',
        'L\tr2\t+\tr3\t+\t0M',
        'L\tr1\t+\tx\t+\t0M',
        'L\tx\t+\tr3\t+\t0M',
        'W\tGRCh38\t0\tchr5\t0\t5839\t>r1>r2>r3',
        'W\tHG01109\t1\tc\t0\t4002\t>r1>x>r3',
        ...second,
      ].join('\n'),
      'replacement',
    )
    const said = {
      deletion: { bp: '1,839 bp', where: 'GRCh38#0#chr5:2,001-3,839' },
    }
    const feet = paddedFeet(graph)
    const id = (name: string) => graph.nodes.find(n => n.name === name)!.id
    expect(
      feet.some(
        ({ edgeIndex }) =>
          graph.edges[edgeIndex]!.from === id('r1') &&
          graph.edges[edgeIndex]!.to === id('x'),
      ),
    ).toBe(true)
    for (const foot of feet) {
      expect(edgeHoverText(graph.edges[foot.edgeIndex]!, foot)).toEqual(said)
    }
    const route = [{ x: 0, y: 0 }]
    for (const { edgeIndex } of feet) {
      const skip = skipAt(graph, edgeIndex, [], { [edgeIndex]: route })
      expect(edgeHoverText(graph.edges[edgeIndex]!, skip)).toEqual(said)
      expect(skipAt(graph, edgeIndex, [], {})).toBeUndefined()
    }
  },
)

// review 5: walks >r1>x>r3 and >r1>x>y>r4 share the foot r1→x but skip
// different stretches, so the hover gave the shorter as the link's
test('a foot shared by walks that skip different stretches says only that it skips reference, the others what their walk skips', () => {
  const graph = loadGraph(
    [
      `S\tr1\t${'A'.repeat(2000)}`,
      `S\tr2\t${'A'.repeat(1839)}`,
      `S\tr3\t${'A'.repeat(2000)}`,
      `S\tr4\t${'A'.repeat(2000)}`,
      'S\tx\tAA',
      `S\ty\t${'A'.repeat(500)}`,
      'L\tr1\t+\tr2\t+\t0M',
      'L\tr2\t+\tr3\t+\t0M',
      'L\tr3\t+\tr4\t+\t0M',
      'L\tr1\t+\tx\t+\t0M',
      'L\tx\t+\tr3\t+\t0M',
      'L\tx\t+\ty\t+\t0M',
      'L\ty\t+\tr4\t+\t0M',
      'W\tGRCh38\t0\tchr5\t0\t7839\t>r1>r2>r3>r4',
      'W\tHG01109\t1\tc\t0\t6002\t>r1>x>r3>r4',
      'W\tHG002\t1\tc\t0\t4502\t>r1>x>y>r4',
    ].join('\n'),
    'replacements',
  )
  const id = (name: string) => graph.nodes.find(n => n.name === name)!.id
  const said = (from: string, to: string) => {
    const foot = paddedFeet(graph).find(
      ({ edgeIndex }) =>
        graph.edges[edgeIndex]!.from === id(from) &&
        graph.edges[edgeIndex]!.to === id(to),
    )
    return foot && edgeHoverText(graph.edges[foot.edgeIndex]!, foot)
  }
  expect(said('r1', 'x')).toEqual({ deletion: {} })
  expect(said('x', 'r3')).toEqual({
    deletion: { bp: '1,839 bp', where: 'GRCh38#0#chr5:2,001-3,839' },
  })
  expect(said('y', 'r4')).toEqual({
    deletion: { bp: '3,839 bp', where: 'GRCh38#0#chr5:2,001-5,839' },
  })
})

test("a fold's own sequence goes unnamed in a hover, and every other node by its name", () => {
  const fold = {
    threadFold: {
      belowBp: 944,
      haplotypes: 2,
      walks: 2,
      stepless: 0,
      departing: [],
    },
  }
  const reference = {
    id: '8~9+',
    name: '8~9',
    length: 10,
    depth: 2,
    stable: { refName: 'chr1', start: 0, rank: 0 },
  }
  const branch = {
    id: 'open:9:right:8014:900+',
    name: 'open:9:right:8014:900',
    length: 8014,
    depth: 1,
  }
  expect(nodeHoverName(fold, branch)).toBeUndefined()
  expect(nodeHoverName(fold, reference)).toBe('8~9')
  expect(nodeHoverName({}, branch)).toBe('open:9:right:8014:900')
  expect(nodeHoverName(undefined, branch)).toBe('open:9:right:8014:900')
})

test("a link's end on a fold is where it meets the reference, or the length of a node a fold made, and never a node's name", () => {
  const reference = {
    id: '8~9+',
    name: '8~9',
    length: 10,
    depth: 2,
    stable: { refName: 'GRCh38#0#chr1', start: 100, rank: 0 },
  }
  const flank = {
    id: '1~7+',
    name: '1~7',
    length: 100,
    depth: 2,
    stable: { refName: 'GRCh38#0#chr1', start: 0, rank: 0 },
  }
  const branch = {
    id: 'open:9:right:8014:900+',
    name: 'open:9:right:8014:900',
    length: 8014,
    depth: 1,
  }
  const fold = {
    threadFold: {
      belowBp: 944,
      haplotypes: 2,
      walks: 2,
      stepless: 0,
      departing: [],
    },
    nodes: [flank, reference, branch],
  }
  const nodes = new Map([reference, branch].map(node => [node.id, node]))
  const link: GraphEdge = {
    from: '8~9+',
    fromStrand: '+',
    to: 'open:9:right:8014:900+',
    toStrand: '+',
  }
  expect(nodeEndLabel(fold, branch, '+')).toBe('8,014 bp')
  expect(nodeEndLabel(fold, reference, '-', 'to')).toBe(
    'GRCh38 chr1, right of the view',
  )
  expect(nodeEndLabel(fold, reference, '+', 'to')).toBe('GRCh38 chr1:101')
  const bare = {
    ...reference,
    stable: { ...reference.stable, refName: 'chr1' },
  }
  expect(nodeEndLabel(fold, bare, '+', 'to')).toBe('chr1:101')
  expect(
    edgeHoverText(link, undefined, undefined, (id, strand, side) =>
      nodeEndLabel(fold, nodes.get(id)!, strand, side),
    ),
  ).toEqual({ ends: 'GRCh38 chr1, right of the view → 8,014 bp' })
  expect(edgeHoverText(link, undefined, id => nodes.get(id)!.name)).toEqual({
    ends: '8~9+ → open:9:right:8014:900+',
  })
})

test('an allele is placed by the reference stretch it replaces, or the two reference bases it lies between', () => {
  expect(
    replacedStretchText('GRCh38 chr1', { start: 196892389, end: 196911638 }),
  ).toBe('in place of GRCh38 chr1:196,892,390-196,911,638')
  expect(
    replacedStretchText('GRCh38 chr1', { start: 196817006, end: 196817006 }),
  ).toBe('between GRCh38 chr1:196,817,006 and 196,817,007')
})

// A segment with no depth tag was hovered as "depth 1.0", a depth no file
// states, beside its rank, which is no reader's word for anything
test("a hover states a node's depth only where the file states depth, as the key rounds it", () => {
  const hovered = (gfa: string) => {
    const graph = loadGraph(gfa, 'depths')
    return graph.nodes.map(node => [node.name, nodeDepthText(graph, node)])
  }
  expect(hovered('S\ta\tACGT\nS\tb\tAC\nL\ta\t+\tb\t+\t0M')).toEqual([
    ['a', undefined],
    ['b', undefined],
  ])
  expect(hovered('S\ta\tACGT\tDP:f:2.46\nS\tb\tAC\tDP:f:1234.5')).toEqual([
    ['a', 'depth 2.5'],
    ['b', 'depth 1,235'],
  ])
})

test('a link that turns strand says how much of the reference its inversion turns and where, from either of its ends', () => {
  const segment = (name: string, start: number, length: number, sn = 'chr8') =>
    `S\t${name}\t*\tLN:i:${length}\tSN:Z:${sn}\tSO:i:${start}\tSR:i:0`
  const graph = loadGraph(
    [
      segment('a', 0, 2000),
      segment('b', 2000, 5000),
      segment('c', 7000, 2000),
      segment('z', 0, 2000, 'chr9'),
      'L\ta\t+\tb\t+\t0M',
      'L\tb\t+\tc\t+\t0M',
      'L\ta\t+\tb\t-\t0M',
      'L\tb\t-\tc\t+\t0M',
      'L\ta\t+\ta\t-\t0M',
      'L\ta\t+\tz\t-\t0M',
    ].join('\n'),
    'inversion',
  )
  const nodes = new Map(graph.nodes.map(node => [node.id, node]))
  const said = graph.edges.map(link =>
    edgeHoverText(
      link,
      undefined,
      undefined,
      undefined,
      turnedStretch(link, id => nodes.get(id)),
    ),
  )
  const inversion = { bp: '5,000 bp', where: 'chr8:2,001-7,000' }
  // along the reference, along it, in, out, a hairpin, another sequence
  expect(said.map(text => text.inversion)).toEqual([
    undefined,
    undefined,
    inversion,
    inversion,
    undefined,
    undefined,
  ])
  expect(said[4]!.ends).toBe('a++ → a+-')
})

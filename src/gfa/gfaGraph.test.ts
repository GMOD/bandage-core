import { mergeRuns } from '../layout/mergeRuns.ts'
import { pathLegend } from '../pathColors'
import { loadGraph } from '../pipeline'
import { gfaGraph } from './gfaTables'

import type { Graph } from '../types'

test('converts simple GFA to graph with strand-specific nodes', () => {
  const gfa = `S\t1\tACGT
S\t2\tGGCC
L\t1\t+\t2\t+\t0M`
  const graph = gfaGraph(gfa, 'test')

  expect(graph.name).toBe('test')
  expect(graph.nodes).toHaveLength(2)
  expect(graph.nodes.map(n => n.id).sort()).toEqual(['1+', '2+'])
  expect(graph.edges).toHaveLength(1)
  expect(graph.edges[0]!.from).toBe('1+')
  expect(graph.edges[0]!.to).toBe('2+')
})

test('creates minus-strand nodes when linked', () => {
  const gfa = `S\t1\tACGT
S\t2\tGGCC
L\t1\t+\t2\t-\t0M`
  const graph = gfaGraph(gfa)

  const ids = graph.nodes.map(n => n.id).sort()
  expect(ids).toEqual(['1+', '2-'])
})

// The inverted reading comes first, as it can in an HPRC cut, and a stranded
// layout would then join the backbone's links to its wrong ends
test('a backbone segment is drawn forward along the reference whichever way its first link reads it', () => {
  const gfa =
    'S\t1\t*\tLN:i:10\tSN:Z:chr1\tSO:i:0\tSR:i:0\n' +
    'S\t2\t*\tLN:i:10\tSN:Z:chr1\tSO:i:10\tSR:i:0\n' +
    'S\t3\t*\tLN:i:10\tSN:Z:chr1\tSO:i:20\tSR:i:0\n' +
    'S\t4\t*\tLN:i:5\tSN:Z:alt\tSO:i:0\tSR:i:1\n' +
    'L\t1\t+\t2\t-\t0M\n' +
    'L\t2\t-\t3\t+\t0M\n' +
    'L\t1\t+\t2\t+\t0M\n' +
    'L\t2\t+\t3\t+\t0M\n' +
    'L\t1\t+\t4\t-\t0M\n' +
    'L\t4\t-\t3\t+\t0M\n'
  const graph = gfaGraph(gfa)
  expect(graph.nodes.map(n => n.id)).toEqual(['1+', '2+', '3+', '4-'])
  expect(graph.edges.slice(0, 2)).toMatchObject([
    { from: '1+', to: '2+', fromStrand: '+', toStrand: '-' },
    { from: '2+', to: '3+', fromStrand: '-', toStrand: '+' },
  ])
})

test('extracts depth from dp tag', () => {
  const gfa = `S\t1\tACGT\tdp:i:42
S\t2\tGGCC
L\t1\t+\t2\t+\t0M`
  const graph = gfaGraph(gfa)
  const node1 = graph.nodes.find(n => n.id === '1+')
  expect(node1!.depth).toBe(42)
})

test('maps paths to edges', () => {
  const gfa = `S\t1\tACGT
S\t2\tGGCC
S\t3\tTTAA
L\t1\t+\t2\t+\t0M
L\t2\t+\t3\t+\t0M
P\tp1\t1+,2+,3+\t*`
  const graph = gfaGraph(gfa)

  expect(graph.paths).toHaveLength(1)
  expect(graph.paths![0]!.name).toBe('p1')
  expect(graph.paths![0]!.nodeIds).toEqual(['1+', '2+', '3+'])

  expect(graph.edges[0]!.pathIds).toEqual(['p1'])
  expect(graph.edges[1]!.pathIds).toEqual(['p1'])
})

test('handles graph with no paths', () => {
  const gfa = `S\t1\tACGT
S\t2\tGGCC
L\t1\t+\t2\t+\t0M`
  const graph = gfaGraph(gfa)
  expect(graph.paths).toBeUndefined()
})

test('preserves node length from sequence', () => {
  const gfa = 'S\tnode1\tACGTACGT'
  const graph = gfaGraph(gfa)
  expect(graph.nodes[0]!.length).toBe(8)
})

test('creates nodes from segment-only GFA (no links)', () => {
  const gfa = `S\tseq1\tACGT
S\tseq2\tGGCC`
  const graph = gfaGraph(gfa)
  expect(graph.nodes).toHaveLength(2)
  expect(graph.nodes.map(n => n.id).sort()).toEqual(['seq1+', 'seq2+'])
  expect(graph.edges).toHaveLength(0)
})

test('includes path-only nodes not referenced by links', () => {
  const gfa = `S\t1\tACGT
S\t2\tGGCC
S\t3\tTTAA
L\t1\t+\t2\t+\t0M
P\tp1\t1+,2+,3+\t*`
  const graph = gfaGraph(gfa)

  const ids = graph.nodes.map(n => n.id).sort()
  expect(ids).toContain('3+')
  expect(ids).toEqual(['1+', '2+', '3+'])
})

test('a path reading a segment in reverse lands on the same node', () => {
  const gfa = `S\t1\tACGT
S\t2\tGGCC
L\t1\t+\t2\t+\t0M
P\tp1\t1+,2+,1-\t*`
  const graph = gfaGraph(gfa)

  // `1-` is the same segment as `1+` read the other way, so it is one drawn
  // node the path revisits, not a second (edgeless) copy of it
  expect(graph.nodes.map(n => n.id).sort()).toEqual(['1+', '2+'])
  expect(graph.paths![0]!.nodeIds).toEqual(['1+', '2+', '1+'])
})

test('a graph whose paths all run reverse-strand keeps one node per segment', () => {
  // odgi sort -O emits exactly this: `++` links with paths walking them back to
  // front, which used to double every node and leave the copies edgeless
  const graph = gfaGraph(`S\t1\tACGT
S\t2\tGGCC
S\t3\tTTAA
L\t1\t+\t2\t+\t0M
L\t2\t+\t3\t+\t0M
P\tsampleA\t3-,2-,1-\t*`)
  expect(graph.nodes.map(n => n.id).sort()).toEqual(['1-', '2-', '3-'])
  const edgeless = new Set(graph.nodes.map(n => n.id))
  for (const e of graph.edges) {
    edgeless.delete(e.from)
    edgeless.delete(e.to)
  }
  expect([...edgeless]).toEqual([])
  // the path runs against the links' direction, and still marks both edges
  expect(graph.edges.map(e => e.pathIds)).toEqual([['sampleA'], ['sampleA']])
})

test('converts W-line walks to graph paths', () => {
  const gfa = `S\tA\tACGT
S\tB\tGGCC
S\tC\tTTAA
L\tA\t+\tB\t+\t0M
L\tB\t+\tC\t+\t0M
W\tsample1\t0\tchr1\t0\t1000\t>A>B>C`
  const graph = gfaGraph(gfa)

  expect(graph.paths).toHaveLength(1)
  expect(graph.paths![0]!.name).toBe('sample1#0#chr1')
  expect(graph.paths![0]!.nodeIds).toEqual(['A+', 'B+', 'C+'])
  expect(graph.paths![0]!.sample).toBe('sample1')
  expect(graph.paths![0]!.haplotype).toBe(0)
  expect(graph.paths![0]!.contig).toBe('chr1')
})

test('walks create strand-specific nodes', () => {
  const gfa = `S\tA\tACGT
S\tB\tGGCC
W\tsample1\t0\tchr1\t*\t*\t>A<B`
  const graph = gfaGraph(gfa)

  const ids = graph.nodes.map(n => n.id).sort()
  expect(ids).toEqual(['A+', 'B-'])
})

test('walks annotate edge pathIds', () => {
  const gfa = `S\tA\tACGT
S\tB\tGGCC
L\tA\t+\tB\t+\t0M
W\tw1\t0\tchr1\t*\t*\t>A>B
W\tw2\t1\tchr1\t*\t*\t>A>B`
  const graph = gfaGraph(gfa)

  const edge = graph.edges[0]!
  expect(edge.pathIds).toContain('w1#0#chr1')
  expect(edge.pathIds).toContain('w2#1#chr1')
})

test('a walk annotates the link it takes read either way, not another link between the same nodes, and no step pair without one', () => {
  const gfa = `S\tA\tACGT
S\tB\tGGCC
S\tC\tTT
L\tA\t+\tB\t+\t0M
L\tA\t+\tB\t-\t0M
W\tw1\t0\tchr1\t*\t*\t>A>B>C
W\tw2\t1\tchr1\t*\t*\t<B<A`
  const graph = gfaGraph(gfa)

  expect(graph.edges.map(e => e.pathIds)).toEqual([
    ['w1#0#chr1', 'w2#1#chr1'],
    undefined,
  ])
})

test('an inversion link beside a walked link carries no walk of it', () => {
  const graph = gfaGraph(`S\ta\tACGT
S\tb\tGG
S\tc\tTTT
L\ta\t+\tb\t+\t0M
L\ta\t+\tb\t-\t0M
L\tb\t+\tc\t+\t0M
L\tb\t-\tc\t+\t0M
W\tref\t0\tchr1\t0\t9\t>a>b>c`)
  expect(graph.edges.map(e => e.pathIds)).toEqual([
    ['ref#0#chr1'],
    undefined,
    ['ref#0#chr1'],
    undefined,
  ])
})

test('a self loop carries the walks that take it either way round, and not those that take another loop on the same node', () => {
  const graph = gfaGraph(`S\tA\tACGT
L\tA\t+\tA\t+\t0M
L\tA\t+\tA\t-\t0M
L\tA\t-\tA\t+\t0M
W\tw1\t0\tchr1\t*\t*\t>A>A
W\tw2\t1\tchr1\t*\t*\t<A<A
W\tw3\t2\tchr1\t*\t*\t>A<A`)
  expect(graph.edges.map(e => [e.fromStrand, e.toStrand, e.pathIds])).toEqual([
    ['+', '+', ['w1#0#chr1', 'w2#1#chr1']],
    ['+', '-', ['w3#2#chr1']],
    ['-', '+', undefined],
  ])
})

test('a P line takes a link the file writes from its other strand', () => {
  const graph = gfaGraph(`S\tA\tACGT
S\tB\tGGCC
L\tB\t-\tA\t-\t0M
L\tB\t+\tA\t-\t0M
P\tp1\tA+,B+\t*`)
  expect(graph.edges.map(e => e.pathIds)).toEqual([['p1'], undefined])
})

test('handles getSubgraph output format (star sequences with LN tags)', () => {
  // This is the format produced by GfaAdapter/GfaTabixAdapter getSubgraph:
  // segments have * sequences with LN:i: tags, links and P-line paths
  const gfaText = [
    'H\tVN:Z:1.1',
    'S\ts1\t*\tLN:i:100',
    'S\ts2\t*\tLN:i:100',
    'S\ts3\t*\tLN:i:100',
    'S\ts4\t*\tLN:i:101',
    'L\ts1\t+\ts2\t+\t*',
    'L\ts1\t+\ts3\t+\t*',
    'L\ts2\t+\ts4\t+\t*',
    'L\ts3\t+\ts4\t+\t*',
    'P\tref#1#chr1\ts1+,s2+,s4+\t*',
    'P\tsample1#1#chr1\ts1+,s3+,s4+\t*',
  ].join('\n')

  const graph = gfaGraph(gfaText, 'subgraph-test')
  for (const node of graph.nodes) {
    expect(node.length).toBeGreaterThan(0)
  }
  expect(graph.nodes.length).toBe(4)
  expect(graph.edges.length).toBe(4)
  expect(graph.paths).toHaveLength(2)
  expect(graph.name).toBe('subgraph-test')

  // Verify node lengths are preserved from LN tags
  const s1 = graph.nodes.find(n => n.name === 's1')
  expect(s1!.length).toBe(100)
  const s4 = graph.nodes.find(n => n.name === 's4')
  expect(s4!.length).toBe(101)

  // Verify edges have path annotations
  const s1ToS2 = graph.edges.find(e => e.from === 's1+' && e.to === 's2+')
  expect(s1ToS2!.pathIds).toContain('ref#1#chr1')
})

test('handles self-loop links', () => {
  const gfa = `S\t1\tACGT
L\t1\t+\t1\t+\t0M`
  const graph = gfaGraph(gfa)
  expect(graph.nodes.map(n => n.id)).toEqual(['1+'])
  expect(graph.edges).toHaveLength(1)
  expect(graph.edges[0]!.from).toBe('1+')
  expect(graph.edges[0]!.to).toBe('1+')
})

// RC, FC and KC are counts, so a depth is the count over the segment's length
test('reads RC/FC/KC as a count over the length when dp is absent', () => {
  const rc = gfaGraph('S\t1\tACGT\tRC:i:8')
  expect(rc.nodes[0]!.depth).toBe(2)
  const fc = gfaGraph('S\t1\tACGT\tFC:i:12')
  expect(fc.nodes[0]!.depth).toBe(3)
  const kc = gfaGraph('S\t1\tACGT\tKC:i:20')
  expect(kc.nodes[0]!.depth).toBe(5)
})

test('a long node at low coverage is not deeper than a short one at high coverage', () => {
  const graph = gfaGraph(
    'S\tlong\t*\tLN:i:100000\tRC:i:500000\nS\tshort\t*\tLN:i:1000\tRC:i:50000',
  )
  const depthOf = (name: string) =>
    graph.nodes.find(n => n.name === name)!.depth
  expect(depthOf('long')).toBe(5)
  expect(depthOf('short')).toBe(50)
})

test('DP is read in either case, and wins over a count', () => {
  const upper = gfaGraph('S\t1\tACGT\tDP:f:12.5')
  expect(upper.nodes[0]!.depth).toBe(12.5)
  const both = gfaGraph('S\t1\tACGT\tdp:i:42\tRC:i:8')
  expect(both.nodes[0]!.depth).toBe(42)
})

test('a count on a segment with no length falls back rather than dividing by zero', () => {
  const graph = gfaGraph('S\t1\t*\tRC:i:8')
  expect(graph.nodes[0]!.depth).toBe(1)
})

test('falls back to depth 1 for zero or missing depth tags', () => {
  const zero = gfaGraph('S\t1\tACGT\tdp:i:0')
  expect(zero.nodes[0]!.depth).toBe(1)
  const missing = gfaGraph('S\t1\tACGT')
  expect(missing.nodes[0]!.depth).toBe(1)
})

test('derives depth from path traversals when no depth tag is present', () => {
  // Pangenome-style bubble: two of the three samples take node 2, one takes
  // the alt node 3, and all three rejoin on node 4.
  const graph = gfaGraph(`S\t1\tACGT
S\t2\tGG
S\t3\tTT
S\t4\tCCCC
L\t1\t+\t2\t+\t0M
L\t1\t+\t3\t+\t0M
L\t2\t+\t4\t+\t0M
L\t3\t+\t4\t+\t0M
P\tsampleA\t1+,2+,4+\t*
P\tsampleB\t1+,2+,4+\t*
P\tsampleC\t1+,3+,4+\t*`)
  const depthOf = (id: string) => graph.nodes.find(n => n.id === id)!.depth
  expect(depthOf('1+')).toBe(3)
  expect(depthOf('2+')).toBe(2)
  expect(depthOf('3+')).toBe(1)
  expect(depthOf('4+')).toBe(3)
})

test('a dp tag still wins over path traversals', () => {
  const graph = gfaGraph(`S\t1\tACGT\tdp:i:42
P\tsampleA\t1+\t*
P\tsampleB\t1+\t*`)
  expect(graph.nodes[0]!.depth).toBe(42)
})

test('a graph says its depths are stated where a segment states one', () => {
  const stated = (tag: string) =>
    gfaGraph(`S\t1\tACGT${tag}
S\t2\tAC
P\tsampleA\t1+,2+\t*`).depthStated
  expect(
    ['\tdp:i:42', '\tDP:f:37.5', '\tRC:i:8', '\tdp:i:0', ''].map(stated),
  ).toEqual([true, true, true, undefined, undefined])
})

test('handles empty GFA text', () => {
  const graph = gfaGraph('')
  expect(graph.nodes).toHaveLength(0)
  expect(graph.edges).toHaveLength(0)
  expect(graph.paths).toBeUndefined()
})

test('mixed P-lines and W-lines both become paths', () => {
  const gfa = `S\tA\tACGT
S\tB\tGGCC
S\tC\tTTAA
L\tA\t+\tB\t+\t0M
L\tB\t+\tC\t+\t0M
P\tref\tA+,B+,C+\t*
W\tsample1\t0\tchr1\t0\t1000\t>A>B>C`
  const graph = gfaGraph(gfa)

  expect(graph.paths).toHaveLength(2)
  expect(graph.paths![0]!.name).toBe('ref')
  expect(graph.paths![1]!.name).toBe('sample1#0#chr1')
  expect(graph.paths![1]!.sample).toBe('sample1')
})

test('reads carriage off the SM tag, per haplotype', () => {
  const gfa = `S\t1\tACGT\tSN:Z:K12#1#chr\tSO:i:0\tSR:i:0\tSM:Z:K12.1,Sakai.1
S\t2\tGGCC\tSN:Z:K12#1#chr\tSO:i:4\tSR:i:0
L\t1\t+\t2\t+\t0M`
  const graph = gfaGraph(gfa)

  // the tabix route synthesizes S-lines with this tag; it is the only statement
  // of carriage a cut with no P/W lines can carry
  expect(graph.nodes.find(n => n.name === '1')!.samples).toEqual([
    'K12.1',
    'Sakai.1',
  ])
  // absent rather than empty, so a segment that says nothing is distinguishable
  // from one carried by nobody
  expect(graph.nodes.find(n => n.name === '2')!.samples).toBeUndefined()
})

test('reading a GFA does not anchor, so the tag survives it unread', () => {
  // gfaGraph only reads the file; anchoring against a chosen
  // reference path is anchorGraph's job and is covered in pathAnchoring.test.ts,
  // where the walk-derived carriage replaces this. Asserted here so a future
  // reader does not mistake this for the precedence rule.
  const gfa = `S\t1\tACGT\tSM:Z:Tagged.1
S\t2\tGGCC
L\t1\t+\t2\t+\t0M
P\tK12#1#chr\t1+,2+\t*`
  const graph = gfaGraph(gfa)
  expect(graph.nodes.find(n => n.name === '1')!.samples).toEqual(['Tagged.1'])
})

// One assembly walks one W record per contig, which is the ordinary
// Minigraph-Cactus shape. Naming a path for the assembly rather than for the
// record gave those two walks one identity: the edge map merged them, and the
// legend drew one haplotype twice in two colours.
test('two walks of one haplotype stay two paths', () => {
  const gfa = `S\ts1\tACGTACGTAC
S\ts2\tACGTACGTAC
S\ts3\tACGTACGTAC
S\ts4\tACGTACGTAC
L\ts1\t+\ts2\t+\t0M
L\ts3\t+\ts4\t+\t0M
W\tHG1\t1\tchrA\t0\t20\t>s1>s2
W\tHG1\t1\tchrB\t0\t20\t>s3>s4
W\tHG2\t1\tchrA\t0\t20\t>s1>s2`
  const graph = gfaGraph(gfa)

  expect(graph.paths!.map(p => p.name)).toEqual([
    'HG1#1#chrA',
    'HG1#1#chrB',
    'HG2#1#chrA',
  ])
  // and the names are the ones the coordinate walk uses, so the two lists
  // describe the same records
  expect(graph.anchorPaths!.map(p => p.name)).toEqual(
    graph.paths!.map(p => p.name),
  )
  // the legend widens only far enough to tell them apart, and no two entries
  // now share a label while carrying different colours
  const legend = pathLegend(graph.paths!)
  expect(legend.map(e => e.label)).toEqual([
    'HG1#1#chrA',
    'HG1#1#chrB',
    'HG2#1#chrA',
  ])
})

// A graph with one contig per haplotype is the case every shipped figure is, so
// widening the name must not widen its labels.
test('one contig per haplotype still labels by haplotype', () => {
  const gfa = `S\ts1\tACGTACGTAC
S\ts2\tACGTACGTAC
L\ts1\t+\ts2\t+\t0M
W\tHG1\t1\tchrM\t0\t20\t>s1>s2
W\tHG1\t2\tchrM\t0\t20\t>s1>s2`
  const graph = gfaGraph(gfa)

  expect(pathLegend(graph.paths!).map(e => e.label)).toEqual(['HG1#1', 'HG1#2'])
})

test('a segment declared twice is one node', () => {
  const graph = gfaGraph('S\t1\tACGT\nS\t1\tACGT\nS\t2\tAA')
  expect(graph.nodes.map(n => n.id)).toEqual(['1+', '2+'])
})

test('a path measures a segment declared twice by its first declaration', () => {
  const graph = gfaGraph(
    'S\t1\tAAAA\nS\t1\tAAAAAAAAAA\nS\t2\tCC\nP\tp\t1+,2+\t*',
  )
  expect(graph.nodes[0]!.length).toBe(4)
  expect(graph.anchorPaths![0]!.length).toBe(6)
  expect(graph.pathVisits!.get('2')![0]!.start).toBe(4)
})

test('an AF tag is the segment frequency, apart from its depth', () => {
  const graph = gfaGraph('S\t1\tACGT\tAF:f:0.25\nS\t2\tACGT')
  expect(graph.nodes.map(n => n.frequency)).toEqual([0.25, undefined])
  expect(graph.nodes[0]!.depth).toBe(1)
})

// graph-walks' anchored cut tags a segment of a component gfa-to-tabix moved
test('an mv tag marks the node a stub of a moved component', () => {
  const graph = gfaGraph(
    'S\ts1\t*\tLN:i:8\tSN:Z:chr1\tSO:i:0\tSR:i:0\n' +
      'S\ts3\t*\tLN:i:3\tSN:Z:b#1#c\tSO:i:100\tSR:i:1\tmv:i:1',
  )
  expect(graph.nodes.map(n => n.moved)).toEqual([undefined, true])
})

test('walks named for haplotypes that are not numbers stay apart, as from tables', () => {
  const graph = gfaGraph(
    [
      'S\t1\tACGT\tdp:f:3',
      'S\t2\tGG',
      'L\t1\t+\t2\t+\t0M',
      'W\tHG002\tmat\tchr1\t0\t6\t>1>2',
      'W\tHG002\tpat\tchr1\t0\t4\t>1',
    ].join('\n'),
    'named',
  )
  expect(graph.paths).toEqual([
    {
      name: 'HG002#mat#chr1',
      nodeIds: ['1+', '2+'],
      start: 0,
      end: 6,
      contig: 'chr1',
    },
    {
      name: 'HG002#pat#chr1',
      nodeIds: ['1+'],
      start: 0,
      end: 4,
      contig: 'chr1',
    },
  ])
  expect(graph.pathVisits?.get('2')?.map(visit => visit.path)).toEqual([
    'HG002#mat#chr1',
  ])
})

test('a path steps what its body names across a jump, and a path of no steps draws nothing', () => {
  const graph = gfaGraph(
    ['S\ta\tACGT', 'S\tb\tGG', 'P\tjumped\ta+;b+\t*', 'P\tempty\t*\t*'].join(
      '\n',
    ),
    'paths',
  )
  expect(graph.paths?.map(path => [path.name, path.nodeIds])).toEqual([
    ['jumped', ['a+', 'b+']],
  ])
  expect(graph.nodes.map(node => node.id)).toEqual(['a+', 'b+'])
})

test('a line cut short or malformed states nothing: an S line with no name, and a walk body that does not start with a step', () => {
  const graph = gfaGraph('S\nS\ta\tACGT\nW\ts\t0\tc\t0\t4\tx>a')
  expect(graph.nodes.map(node => node.id)).toEqual(['a+'])
  expect(graph.paths).toBeUndefined()
})

test('a link naming a segment no S line declares is left out', () => {
  const graph = gfaGraph(
    ['S\ta\tACGT', 'S\tb\tAC', 'L\ta\t+\tb\t+\t0M', 'L\tb\t+\tc\t+\t0M'].join(
      '\n',
    ),
  )
  expect(graph.edges.map(edge => [edge.from, edge.to])).toEqual([['a+', 'b+']])
  expect(mergeRuns(graph).runs).toEqual(new Map([['a+', ['a+', 'b+']]]))
})

test('with no tags each node reads as the first walk reads it, as the same file tagged with that walk reads, whichever reference is named', () => {
  const lines = (tagged: boolean) => {
    const at = (start: number) =>
      tagged ? `\tSN:Z:REF#0#chr1\tSO:i:${start}\tSR:i:0` : ''
    return [
      `S\ta\tACGT${at(0)}`,
      `S\tm1\tACGT${at(8)}`,
      `S\tm2\tACGT${at(4)}`,
      `S\tz\tACGT${at(12)}`,
      'S\tx\tAC',
      'L\ta\t+\tm2\t-\t0M',
      'L\tm2\t-\tm1\t-\t0M',
      'L\tm1\t-\tz\t+\t0M',
      'L\ta\t+\tm1\t+\t0M',
      'L\tm2\t+\tz\t+\t0M',
      'L\tm2\t-\tx\t-\t0M',
      'L\tx\t-\tz\t+\t0M',
      'W\tREF\t0\tchr1\t0\t16\t>a<m2<m1>z',
      'W\tHG1\t1\tchr1\t0\t16\t>a>m1>m2>z',
      'W\tHG2\t1\tchr1\t0\t14\t>a<m2<x>z',
    ].join('\n')
  }
  const ids = ['a+', 'm1-', 'm2-', 'z+', 'x-']
  const idsOf = (graph: Graph) => graph.nodes.map(node => node.id)
  expect(idsOf(gfaGraph(lines(true)))).toEqual(ids)
  expect(idsOf(gfaGraph(lines(false)))).toEqual(ids)
  for (const referencePath of [undefined, 'REF', 'HG1']) {
    expect(idsOf(loadGraph(lines(false), 'cut', { referencePath }))).toEqual(
      ids,
    )
  }
})

test("a node the first walk passes twice reads as its first pass does, and a second record of that walk's contig orients what the first does not reach", () => {
  const graph = gfaGraph(
    [
      ...['a', 'b', 'c'].map(name => `S\t${name}\tACGT`),
      'L\ta\t+\tb\t+\t0M',
      'L\tb\t+\ta\t-\t0M',
      'W\tREF\t0\tchr1\t0\t12\t<a>b>a',
      'W\tHG1\t1\tchr1\t0\t4\t>c',
      'W\tREF\t0\tchr1\t20\t24\t<c',
    ].join('\n'),
  )
  expect(graph.nodes.map(node => node.id)).toEqual(['a-', 'b+', 'c-'])
})

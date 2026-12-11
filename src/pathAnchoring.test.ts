import { readFileSync } from 'fs'

import { genePins } from './genes/genePins.ts'
import { gfaGraph } from './gfa/gfaTables'
import { resolveGraphSpec, resolvedSpecOf } from './grammar/resolve.ts'
import { trimToWindow } from './layout/trimToWindow.ts'
import { tubeMapTracks } from './layout/tubeMapLayout.ts'
import { walkRows } from './layout/walkRows'
import {
  anchorFromPaths,
  anchorGraph,
  chooseReferencePath,
  pathOrigin,
  pathRecord,
  stepStarts,
  stepsAlongContig,
  stretchSpan,
} from './pathAnchoring'
import { loadGraph } from './pipeline'
import { threadFoldInput } from './threadFold.ts'
import { minOf } from './util/minMax'
import { walkLift } from './walkHighlight.ts'

import type { Graph, GraphPath } from './types'

function fixture(file: string) {
  return gfaGraph(
    readFileSync(require.resolve(`../test_data/${file}`), 'utf8'),
    file,
  )
}

function nodeNamed(graph: Graph, name: string) {
  return graph.nodes.find(n => n.name === name)!
}

test('splits an odgi extract range suffix off the path name', () => {
  expect(pathOrigin('K12#1#chr:1004500-1004961')).toEqual({
    name: 'K12#1#chr',
    start: 1004500,
  })
})

// The MaizeGDB Pangenome Viewer's Zm00001eb332160 locus, checked against the
// founder assemblies: B97's slice is chr8:493996-495734.
test('adds a vg subrange to the GBZ fragment it counts from', () => {
  expect(pathOrigin('B97#0#chr8#145994[348002-349740]')).toEqual({
    name: 'B97#0#chr8',
    start: 493996,
  })
  expect(pathOrigin('B97#0#chr8#145994')).toEqual({
    name: 'B97#0#chr8',
    start: 145994,
  })
  expect(pathOrigin('B73#0#chr8[363449-365187]')).toEqual({
    name: 'B73#0#chr8',
    start: 363449,
  })
  expect(pathOrigin('HG002#1#5[100-200]')).toEqual({
    name: 'HG002#1#5',
    start: 100,
  })
})

test('reads a vg subpath that states only its start, and a range under a range', () => {
  expect(pathOrigin('grch38#1#chr6[1000]')).toEqual({
    name: 'grch38#1#chr6',
    start: 1000,
  })
  expect(pathOrigin('B97#0#chr8#145994[10-20]:3-8')).toEqual({
    name: 'B97#0#chr8',
    start: 146007,
  })
})

// gfa-to-tabix's read_path_name: the bp of a P line's steps decide whether
// odgi's suffix is a range
test.each([
  ['K12#1#chr:1004500-1004961', 461, 'K12#1#chr', 1004500],
  ['K12#1#chr:1004500-1004961', 400, 'K12#1#chr:1004500-1004961', 0],
  ['B97#0#chr8#145994[348002-349740]', 1738, 'B97#0#chr8', 493996],
  ['B97#0#chr8#145994', 50, 'B97#0#chr8', 145994],
  ['B73#0#chr8[363449-365187]', 1738, 'B73#0#chr8', 363449],
  ['B73#0#chr8[363449-365187]', 100, 'B73#0#chr8[363449-365187]', 0],
  ['plain', 30, 'plain', 0],
  ['sample#1#scaffold:alt', 10, 'sample#1#scaffold:alt', 0],
])('the P line %s over %d bp is path %s from %d', (line, bp, name, start) => {
  expect(pathRecord(line, bp)).toEqual({ name, start, end: start + bp })
})

// A stable name may contain colons of its own, so only a trailing digit range
// is a range; `chr:1-1000` as a whole sequence name would otherwise be halved.
test('a name with no range starts at zero', () => {
  expect(pathOrigin('GRCh38#0#chr6')).toEqual({
    name: 'GRCh38#0#chr6',
    start: 0,
  })
  expect(pathOrigin('sample#1#scaffold:alt')).toEqual({
    name: 'sample#1#scaffold:alt',
    start: 0,
  })
})

describe('pggb subgraph', () => {
  // The demo window, cut with `odgi extract -r K12#1#chr:1004500-1004900`. Its
  // reference path name carries the only coordinates in the file.
  const graph = () => anchorGraph(fixture('ecoli_pggb_subgraph.gfa'), 'K12')

  test('walking the reference path anchors the graph rGFA tags cannot', () => {
    const unanchored = fixture('ecoli_pggb_subgraph.gfa')
    expect(unanchored.anchoredBy).toBeUndefined()
    expect(unanchored.nodes.some(n => n.stable)).toBe(false)

    const anchored = graph()
    expect(anchored.anchoredBy).toBe('paths')
    expect(anchored.referencePath).toBe('K12#1#chr')
    expect(anchored.nodes.every(n => n.stable)).toBe(true)
  })

  // The same walk scripts/gfa_nodes_to_bed.py does for the BED lane above the
  // graph in the pangenome/local_subgraph figure, so the node strip and the
  // graph state the same coordinate for the same segment.
  test('reference nodes land end to end from the path origin', () => {
    const backbone = graph()
      .nodes.filter(n => n.stable?.rank === 0)
      .sort((a, b) => a.stable!.start - b.stable!.start)

    expect(backbone[0]!.stable!.start).toBe(1004500)
    const last = backbone.at(-1)!
    expect(last.stable!.start + last.length).toBe(1004961)
    for (let i = 1; i < backbone.length; i++) {
      const prev = backbone[i - 1]!
      expect(backbone[i]!.stable!.start).toBe(prev.stable!.start + prev.length)
    }
  })

  // Carriage, which is the thing rGFA cannot state at any rank. Node 28 is the
  // 12 bp segment at chr:1,004,667 where CFT073 rejoins, so all five strains
  // walk it; its 1 bp neighbours are the per-strain SNP alleles.
  test('a node names every assembly that traverses it', () => {
    expect(nodeNamed(graph(), '28').samples).toEqual([
      'CFT073',
      'IAI39',
      'K12',
      'NCTC86',
      'Sakai',
    ])
  })

  test('carriage and depth agree', () => {
    for (const node of graph().nodes) {
      expect(node.samples!.length).toBeLessThanOrEqual(node.depth)
    }
  })

  // An allele the reference never visits still has exact coordinates — on the
  // assembly that carries it. That is what makes contributingAssemblies, and so
  // the launch menu, work on a graph with no SN tags.
  test('an off-reference node is placed on its own carrier', () => {
    const offReference = graph().nodes.filter(n => n.stable!.rank > 0)
    expect(offReference.length).toBeGreaterThan(0)
    for (const node of offReference) {
      expect(node.samples).toContain(node.stable!.refName.split('#')[0])
      expect(node.stable!.refName).not.toBe('K12#1#chr')
    }
  })

  test('choosing another path moves the backbone onto it', () => {
    const onSakai = anchorFromPaths(fixture('ecoli_pggb_subgraph.gfa'), 'Sakai')
    expect(onSakai.referencePath).toBe('Sakai#1#chr')
    const backbone = onSakai.nodes.filter(n => n.stable?.rank === 0)
    expect(minOf(backbone.map(n => n.stable!.start))).toBe(1133973)
  })

  // Re-anchoring reads the recorded walk, so it must not depend on having been
  // run against a different path first.
  test('re-anchoring is not order dependent', () => {
    const direct = anchorFromPaths(fixture('ecoli_pggb_subgraph.gfa'), 'CFT073')
    const viaK12 = anchorFromPaths(graph(), 'CFT073')
    expect(viaK12.nodes.map(n => n.stable)).toEqual(
      direct.nodes.map(n => n.stable),
    )
  })
})

test('rGFA keeps its own tags', () => {
  const rgfa = fixture('ecoli_rgfa_slice.gfa')
  expect(rgfa.anchoredBy).toBe('tags')
  expect(anchorGraph(rgfa, 'Sakai')).toBe(rgfa)
})

test('a tagged graph names the walk its SN tags name as the reference path', () => {
  const gfa = [
    'S\t1\t*\tLN:i:10\tSN:Z:GRCh38#0#chr1\tSO:i:100\tSR:i:0',
    'S\t2\t*\tLN:i:5',
    'S\t3\t*\tLN:i:10\tSN:Z:GRCh38#0#chr1\tSO:i:110\tSR:i:0',
    'L\t1\t+\t3\t+\t0M',
    'L\t1\t+\t2\t+\t0M',
    'L\t2\t+\t3\t+\t0M',
    'W\tGRCh38\t0\tchr1\t100\t120\t>1>3',
    'W\tHG1\t1\tctg\t0\t25\t>1>2>3',
  ].join('\n')
  const graph = anchorGraph(gfaGraph(gfa), undefined)
  expect(graph.anchoredBy).toBe('tags')
  expect(graph.referencePath).toBe('GRCh38#0#chr1')
  expect(nodeNamed(graph, '3').stable).toMatchObject({ start: 110, rank: 0 })
})

// A GFA with neither tags nor paths has no backbone to find, and saying so is
// what leaves the layout dropdown honest instead of drawing an invented axis.
test('a GFA with neither tags nor paths stays unanchored', () => {
  const graph = gfaGraph('S\t1\tACGT\nS\t2\tGGCC\nL\t1\t+\t2\t+\t0M\n')
  expect(anchorGraph(graph, undefined).nodes.some(n => n.stable)).toBe(false)
})

describe('reference path choice', () => {
  const paths = [
    { name: 'K12#1#chr', sample: 'K12', start: 0, length: 100 },
    { name: 'Sakai#1#chr', sample: 'Sakai', start: 0, length: 100 },
  ]

  test('matches an assembly name against the PanSN sample', () => {
    expect(chooseReferencePath(paths, 'Sakai')!.name).toBe('Sakai#1#chr')
  })

  test('matches a full path name', () => {
    expect(chooseReferencePath(paths, 'Sakai#1#chr')!.name).toBe('Sakai#1#chr')
  })

  // Falling back beats leaving the graph unanchored: a name that matches
  // nothing is a stale session or a mistyped slot, not a reason to drop to
  // force-directed.
  test('an unmatched or absent preference takes the first path', () => {
    expect(chooseReferencePath(paths, 'IAI39')!.name).toBe('K12#1#chr')
    expect(chooseReferencePath(paths, undefined)!.name).toBe('K12#1#chr')
  })
})

// A path may reach the same segment twice, and pggb's collapsed rRNA operons
// make that the normal case rather than a corner one. First visit wins: a node
// draws as one tube at one x, and spanning both copies would claim reference
// the segment does not occupy.
test('a repeated segment takes its first visit', () => {
  const gfa =
    'S\ta\tACGTACGTAC\n' +
    'S\tr\tTTTTT\n' +
    'S\tb\tGGGGGGGGGG\n' +
    'L\ta\t+\tr\t+\t0M\n' +
    'L\tr\t+\tb\t+\t0M\n' +
    'L\tb\t+\tr\t+\t0M\n' +
    'P\tK12#1#chr\ta+,r+,b+,r+\t*\n'
  const graph = anchorGraph(gfaGraph(gfa), 'K12')

  expect(nodeNamed(graph, 'r').stable!.start).toBe(10)
  // the second copy is still visible as depth, which is a multiple of the path
  // count where a repeat is collapsed
  expect(nodeNamed(graph, 'r').depth).toBe(2)
  expect(nodeNamed(graph, 'b').stable!.start).toBe(15)
})

// An allele takes the coordinates of the path first in name order that carries
// it, as gfa-to-tabix places it, so a file listing Sakai before IAI39 still
// places a segment both carry on IAI39.
test('an allele sits on the path first in name order', () => {
  const gfa =
    'S\ta\tACGTA\n' +
    'S\tx\tGG\n' +
    'S\tb\tTTTT\n' +
    'L\ta\t+\tx\t+\t0M\n' +
    'L\tx\t+\tb\t+\t0M\n' +
    'L\ta\t+\tb\t+\t0M\n' +
    'P\tK12#1#chr\ta+,b+\t*\n' +
    'P\tSakai#1#chr:100-111\ta+,x+,b+\t*\n' +
    'P\tIAI39#1#chr:200-211\ta+,x+,b+\t*\n'
  const graph = anchorGraph(gfaGraph(gfa), 'K12')

  expect(nodeNamed(graph, 'x').stable).toMatchObject({
    refName: 'IAI39#1#chr',
    start: 205,
    rank: 1,
  })
})

// A path may read a segment in either orientation, and the interval has to come
// from the path's own offset accumulation rather than from segment order.
// IAI39 is the strain this matters for in the E. coli graph: 350 of its ~1,074
// untangled segments are inverted, where every other strain has 4 or 5.
test('a reverse traversal accumulates forward along the path', () => {
  const gfa =
    'S\t1\tACGTA\n' +
    'S\t2\tGG\n' +
    'S\t3\tTTTT\n' +
    'L\t1\t+\t2\t+\t0M\n' +
    'L\t2\t+\t3\t+\t0M\n' +
    'P\tK12#1#chr:100-111\t3-,2-,1-\t*\n'
  const graph = anchorGraph(gfaGraph(gfa), 'K12')

  expect(nodeNamed(graph, '3').stable).toMatchObject({
    start: 100,
    strand: '-',
  })
  expect(nodeNamed(graph, '2').stable).toMatchObject({
    start: 104,
    strand: '-',
  })
  expect(nodeNamed(graph, '1').stable).toMatchObject({
    start: 106,
    strand: '-',
  })
})

// W records state their start as a field rather than in the name, and name the
// sample and haplotype in fields of their own.
test('walks anchor the same way paths do', () => {
  const gfa =
    'S\t1\tACGTA\n' +
    'S\t2\tGG\n' +
    'L\t1\t+\t2\t+\t0M\n' +
    'W\tK12\t1\tchr\t100\t107\t>1>2\n'
  const graph = anchorGraph(gfaGraph(gfa), 'K12')

  expect(nodeNamed(graph, '1').stable).toMatchObject({
    refName: 'K12#1#chr',
    start: 100,
    rank: 0,
  })
  expect(nodeNamed(graph, '2').stable!.start).toBe(105)
})

test('walk-derived carriage replaces an SM tag', () => {
  // Both statements present. The walk is authoritative -- it is the graph
  // itself saying who visits the segment -- so a file-loaded graph must not
  // keep a tag that some producer wrote earlier. The tabix route has no walk,
  // which is the case the tag exists for (gfaGraph.test.ts).
  const graph = gfaGraph(`S\t1\tACGT\tSM:Z:Stale.9
S\t2\tGGCC
L\t1\t+\t2\t+\t0M
P\tK12#1#chr\t1+,2+\t*
P\tSakai#1#chr\t1+\t*`)
  expect(graph.nodes.find(n => n.name === '1')!.samples).toEqual(['Stale.9'])

  const anchored = anchorGraph(graph, 'K12')
  expect(anchored.nodes.find(n => n.name === '1')!.samples).toEqual([
    'K12',
    'Sakai',
  ])
})

test("a graph anchored on a path other than its first counts that path's own nodes passed more than once", () => {
  const gfa = (header: string) =>
    [
      header,
      'S\t1\t*\tLN:i:4',
      'S\t2\t*\tLN:i:4',
      'S\t3\t*\tLN:i:4',
      'L\t1\t+\t2\t+\t0M',
      'L\t2\t+\t3\t+\t0M',
      'L\t2\t+\t2\t+\t0M',
      'W\tA\t0\tchr1\t0\t12\t>1>2>3',
      'W\tB\t0\tchr1\t0\t16\t>1>2>2>3',
    ].join('\n')
  const whole = gfa('H\tVN:Z:1.1')
  expect(loadGraph(whole, 'g').revisited).toBe(0)
  const onB = loadGraph(whole, 'g', { referencePath: 'B' })
  expect(onB).toMatchObject({ referencePath: 'B#0#chr1', revisited: 1 })
  expect(anchorFromPaths(onB, 'B')).toMatchObject({ revisited: 1 })
  expect(anchorFromPaths(onB, 'A')).toMatchObject({
    referencePath: 'A#0#chr1',
    revisited: 0,
  })
  const text = gfaGraph(`${whole}\nP\tC\t1+,3+\t*`, 'g')
  expect(anchorGraph(text, 'B').revisited).toBe(1)
  // a cut states no count for any path
  expect(
    loadGraph(gfa('H\tVN:Z:1.1\trv:Z:*'), 'g', { referencePath: 'B' })
      .revisited,
  ).toBeNaN()
  expect(walkRows(onB)?.reference).toMatchObject({
    name: 'B#0#chr1',
    revisited: 1,
  })
})

test("a graph anchored by tags on a walk that is not its first counts the first's own once anchored on it", () => {
  const tagged = loadGraph(
    [
      'S\t1\t*\tLN:i:4\tSN:Z:B#0#chr1\tSO:i:0\tSR:i:0',
      'S\t2\t*\tLN:i:4\tSN:Z:B#0#chr1\tSO:i:4\tSR:i:0',
      'S\t3\t*\tLN:i:4\tSN:Z:B#0#chr1\tSO:i:12\tSR:i:0',
      'L\t1\t+\t2\t+\t0M',
      'L\t2\t+\t3\t+\t0M',
      'L\t2\t+\t2\t+\t0M',
      'W\tA\t0\tchr1\t0\t12\t>1>2>3',
      'W\tB\t0\tchr1\t0\t16\t>1>2>2>3',
    ].join('\n'),
    'g',
  )
  expect(tagged).toMatchObject({ anchoredBy: 'tags', revisited: 1 })
  expect(anchorFromPaths(tagged, 'A')).toMatchObject({
    referencePath: 'A#0#chr1',
    revisited: 0,
  })
})

// hap reads b reversed; each name is filed as pathRecord reads it over the
// 1000 bp of its steps
function inversion(reference: string, haplotype: string) {
  return loadGraph(
    [
      'S\ta\t*\tLN:i:100',
      'S\tb\t*\tLN:i:200',
      'S\tc\t*\tLN:i:700',
      'L\ta\t+\tb\t+\t0M',
      'L\tb\t+\tc\t+\t0M',
      'L\ta\t+\tb\t-\t0M',
      'L\tb\t-\tc\t+\t0M',
      `P\t${reference}\ta+,b+,c+\t*`,
      `P\t${haplotype}\ta+,b-,c+\t*`,
    ].join('\n'),
    'inversion',
  )
}

describe.each([
  ['a 0-based span', 'grch38#1#chr6:1000-2000', 'hg002#1#ctg:0-1000'],
  ['a 1-based closed span', 'grch38#1#chr6:1001-2000', 'hg002#1#ctg:1-1000'],
  ['a start alone', 'grch38#1#chr6[1000]', 'hg002#1#ctg[0]'],
])('P lines named with %s', (_, reference, haplotype) => {
  const graph = inversion(reference, haplotype)

  test('a tube map track reads the inverted step reversed', () => {
    expect(tubeMapTracks(graph).map(track => track.sequence)).toEqual([
      ['a+', 'b+', 'c+'],
      ['a+', '-b+', 'c+'],
    ])
  })

  test('a walk row counts the inverted bp', () => {
    expect(walkRows(graph)?.rows.map(row => row.reversedBp)).toEqual([200])
  })

  test('a lift names the reference and takes the walk its own links', () => {
    const spec = { walks: [{ name: reference }, { name: haplotype }] }
    const lift = walkLift(graph, resolvedSpecOf(spec, graph))
    const walks = lift?.walks ?? []
    expect(walks.map(walk => walk.reference)).toEqual([true, false])
    expect(walks.map(walk => [...walk.edgeIndexes])).toEqual([
      [0, 1],
      [2, 3],
    ])
    expect(walks[1]?.backwards.get('b+')).toEqual([true])
  })

  test('a fold to threads finds the reference', () => {
    expect(threadFoldInput(graph)).not.toHaveProperty('reason')
  })

  test('a trimmed window keeps each step its strand', () => {
    const trimmed = trimToWindow(graph, {
      start: graph.nodes[1]!.stable!.start,
      end: graph.nodes[1]!.stable!.start + 200,
    })
    expect(tubeMapTracks(trimmed).map(track => track.sequence)).toEqual([
      ['b+'],
      ['-b+'],
    ])
  })

  test('a gene is held by its own nodes as far as the reference walks it', () => {
    const { refName, start } = graph.nodes[0]!.stable!
    const gene = {
      name: 'G',
      refName,
      start,
      end: start + 300,
      strand: 1,
      exons: [{ start, end: start + 300 }],
    }
    const positions = {
      'b+': [
        { x: 0, y: 0 },
        { x: 200, y: 0 },
      ],
    }
    expect(genePins(graph, [gene], positions)[0]?.anchored).toBeCloseTo(2 / 3)
  })
})

describe('a record that reads its contig from its end', () => {
  const lengths = new Map([
    ['a+', 100],
    ['b+', 200],
    ['c+', 700],
  ])
  const lengthOf = (id: string) => lengths.get(id) ?? 0
  const stored: GraphPath = {
    name: 'h#1#ctg',
    nodeIds: ['a+', 'b+', 'c+'],
    start: 5000,
    end: 6000,
  }
  const record: GraphPath = { ...stored, readsFromEnd: true }

  test('its steps start where they lie, the first at its end', () => {
    expect(stepStarts(record, lengthOf, 5000)).toEqual([5900, 5700, 5000])
    expect(stepsAlongContig(record, lengthOf, 5000)).toEqual([
      { id: 'c+', start: 5000 },
      { id: 'b+', start: 5700 },
      { id: 'a+', start: 5900 },
    ])
  })

  test('a stretch of its steps spans the contig they lie on', () => {
    expect(stretchSpan({}, record, lengthOf, 0, 1)).toEqual({
      start: 5700,
      end: 6000,
    })
    expect(stretchSpan({}, stored, lengthOf, 0, 1)).toEqual({
      start: 5000,
      end: 5300,
    })
  })
})

// Not yet so: every reader that groups records by pathOrigin(...).name files
// both under hg#1#ctg, the name less any range
test.fails('two P lines that differ only in a range their steps do not span are two walks, each with its row and its lift', () => {
  const twoRecords = loadGraph(
    [
      'S\ta\t*\tLN:i:100',
      'S\tb\t*\tLN:i:200',
      'S\tc\t*\tLN:i:700',
      'S\td\t*\tLN:i:300',
      'S\te\t*\tLN:i:700',
      'L\ta\t+\tb\t+\t0M',
      'L\tb\t+\tc\t+\t0M',
      'L\tc\t+\td\t+\t0M',
      'L\td\t+\te\t+\t0M',
      'P\tgrch38#1#chr6:1001-3000\ta+,b+,c+,d+,e+\t*',
      'P\thg#1#ctg:1001-2000\ta+,b+,c+\t*',
      'P\thg#1#ctg:5001-6000\td+,e+\t*',
    ].join('\n'),
    'two records',
  )
  const names = ['hg#1#ctg:1001-2000', 'hg#1#ctg:5001-6000']
  expect(names.map(name => twoRecords.pathVisits?.pathIndex(name))).toEqual([
    1, 2,
  ])
  expect(walkRows(twoRecords)?.rows.map(row => row.name)).toEqual(names)
  expect(
    resolveGraphSpec(
      { walks: names.map(name => ({ name })) },
      twoRecords,
    ).fallbacks.map(fallback => fallback.code),
  ).not.toContain('walk-repeated')
})

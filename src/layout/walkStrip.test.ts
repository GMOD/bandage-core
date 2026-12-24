import { serializeEl } from '../el'
import { transformedGraph } from '../graphTransform'
import { loadGraph } from '../pipeline'
import { coalesceRuns } from './walkRowDraw'
import { longestBar } from './walkRowLayout'
import { walkRows } from './walkRows'
import {
  LABELLED_ROW_PX,
  heldNodes,
  nodeHolders,
  segmentAt,
  stripGeneGaps,
  stripMarks,
  stripRowAt,
  walkMarksTree,
  walkStripFrame,
} from './walkStrip'

// Five 10 bp reference nodes on chr1 from 1000; HG1 passes `c` twice, a
// collapsed repeat; HG2 walks the reference backwards; HG3 comes in two pieces
const GFA = [
  'H\tVN:Z:1.1',
  ...['a', 'b', 'c', 'd', 'e'].map(id => `S\t${id}\tAAAAAAAAAA`),
  'S\tx\tCCCCC',
  'W\tGRCh38\t0\tchr1\t1000\t1050\t>a>b>c>d>e',
  'W\tHG1\t1\tctg1\t500\t555\t>a>x>c>c>d>e',
  'W\tHG2\t2\tctg2\t100\t150\t<e<d<c<b<a',
  'W\tHG3\t1\tctg3\t0\t20\t>a>b',
  'W\tHG3\t1\tctg3\t30\t50\t>d>e',
].join('\n')

const region = { start: 1012, end: 1038 }

function setup() {
  const graph = loadGraph(GFA, 'test')
  const bars = walkRows(graph, region)!
  const node = (name: string) => graph.nodes.find(n => n.name === name)!
  const row = (name: string) => bars.rows.find(r => r.name === name)!
  return { graph, bars, node, row }
}

test('a node marks every pass each walk makes through it, on its own bar', () => {
  const { graph, bars, node } = setup()
  const marks = stripMarks(graph, [bars.reference, ...bars.rows], [node('c')])
  expect(marks).toEqual(
    expect.arrayContaining([
      { row: 'GRCh38#0#chr1', start: 10, bp: 10 },
      { row: 'HG1#1#ctg1', start: 5, bp: 10 },
      { row: 'HG1#1#ctg1', start: 15, bp: 10 },
      { row: 'HG2#2#ctg2', start: 10, bp: 10 },
    ]),
  )
  expect(marks.filter(m => m.row === 'HG1#1#ctg1')).toHaveLength(2)
})

test('a node off the bar leaves no mark', () => {
  const { graph, bars, node } = setup()
  expect(stripMarks(graph, bars.rows, [node('a')])).toEqual([])
})

// Ten 1 kb reference nodes. HG1 has a 90 bp insertion after each and one of
// 3 kb; HG2 and HG3 walk the reference, so a fold under 100 bp gives them one
// thread
const each = [...Array(10).keys()]
const straight = each.map(i => `>r${i}`).join('')
const FOLDED = [
  'H\tVN:Z:1.1',
  ...each.flatMap(i => [
    `S\tr${i}\t${'A'.repeat(1000)}`,
    `S\ti${i}\t${'A'.repeat(90)}`,
  ]),
  `S\tsv\t${'A'.repeat(3000)}`,
  `W\tGRCh38\t0\tchr6\t0\t10000\t${straight}`,
  `W\tHG1\t1\tc1\t0\t13900\t${each.map(i => `${i === 5 ? '>sv' : ''}>r${i}>i${i}`).join('')}`,
  `W\tHG2\t1\tc2\t0\t10000\t${straight}`,
  `W\tHG3\t1\tc3\t0\t10000\t${straight}`,
].join('\n')

function folded() {
  const read = loadGraph(FOLDED, 'folded', { referencePath: 'GRCh38#0#chr6' })
  const drawn = transformedGraph(read, {
    transform: [{ type: 'fold', threshold: 100 }],
  })
  const bars = walkRows(read)!
  return {
    read,
    drawn,
    holders: nodeHolders(read, drawn),
    rows: [bars.reference, ...bars.rows],
  }
}

test('a node a fold drew marks the stretch of every row it stands for, a haplotype on a shared thread included', () => {
  const { read, drawn, holders, rows } = folded()
  expect(drawn.threadFold).toBeDefined()
  const idOf = (name: string) => read.nodes.find(n => n.name === name)!.id
  const holder = holders.get(idOf('r7'))!
  expect(holder).not.toBe(idOf('r7'))
  const nodes = heldNodes(read, holders).get(holder)!
  expect(nodes.map(n => n.name)).toEqual(
    expect.arrayContaining(['r5', 'r6', 'r7', 'r8', 'r9']),
  )
  const marks = stripMarks(read, rows, nodes)
  expect(marks.map(m => m.row)).toEqual(rows.map(r => r.name))
  expect(marks.filter(m => /^HG[23]/.test(m.row))).toEqual([
    { row: 'HG2#1#c2', start: 5000, bp: 5000 },
    { row: 'HG3#1#c3', start: 5000, bp: 5000 },
  ])
})

test('a point on any row over a fold finds the node that draws it', () => {
  const { read, drawn, holders, rows } = folded()
  const drawnIds = new Set(drawn.nodes.map(n => n.id))
  for (const row of rows) {
    const id = holders.get(segmentAt(read, row, row.bp - 500, 0.1)!)
    expect(id).toBe(holders.get(read.nodes.find(n => n.name === 'r9')!.id))
    expect(drawnIds).toContain(id)
  }
})

test('a graph drawn as read has each node drawn by itself', () => {
  const { graph } = setup()
  expect([...nodeHolders(graph, graph)]).toEqual(
    graph.nodes.map(n => [n.id, n.id]),
  )
})

test('the node under a point on a bar, forward, stored back to front and past a gap', () => {
  const { graph, node, row } = setup()
  const id = (name: string) => node(name).id
  expect(segmentAt(graph, row('HG1#1#ctg1'), 2, 10)).toBe(id('x'))
  expect(segmentAt(graph, row('HG1#1#ctg1'), 7, 10)).toBe(id('c'))
  expect(segmentAt(graph, row('HG2#2#ctg2'), 2, 10)).toBe(id('d'))
  expect(segmentAt(graph, row('HG3#1#ctg3'), 25, 10)).toBe(id('d'))
  expect(segmentAt(graph, row('HG3#1#ctg3'), 15, 10)).toBeUndefined()
})

// odgi leaves each fragment's range on its P record's name
test('the node under a point on a reference cut in suffixed fragments', () => {
  const graph = loadGraph(
    [
      ...['a', 'b', 'c', 'd', 'e'].map(id => `S\t${id}\tAAAAAAAAAA`),
      'P\tGRCh38#0#chr1:1000-1020\ta+,b+\t*',
      'P\tGRCh38#0#chr1:1030-1050\td+,e+\t*',
      'P\tHG1#1#ctg1:500-550\ta+,b+,c+,d+,e+\t*',
    ].join('\n'),
    'test',
  )
  const { reference } = walkRows(graph)!
  const d = graph.nodes.find(n => n.name === 'd')!
  expect(segmentAt(graph, reference, 35, 10)).toBe(d.id)
})

test('the node under a point on a tag-anchored reference past its first piece', () => {
  const nodes = ['a', 'b', 'c', 'd'].map((id, i) => ({
    id,
    name: id,
    length: 100,
    depth: 1,
    stable: {
      refName: 'REF#1#chr',
      start: i < 2 ? i * 100 : i * 100 + 100,
      rank: 0,
    },
  }))
  const graph = {
    name: 'tagged',
    nodes,
    edges: [],
    paths: [
      { name: 'REF#1#chr:0-200', nodeIds: ['a', 'b'], start: 0, end: 200 },
      {
        name: 'REF#1#chr:300-500',
        nodeIds: ['c', 'd'],
        start: 300,
        end: 500,
      },
      { name: 'S#1#chr', nodeIds: ['a', 'b', 'c', 'd'], start: 0, end: 400 },
    ],
  }
  const { reference } = walkRows(graph)!
  expect(segmentAt(graph, reference, 350, 1)).toBe('c')
  expect(segmentAt(graph, reference, 450, 1)).toBe('d')
})

test('the node under a point past the first suffixed piece of a walk', () => {
  const graph = loadGraph(
    [
      ...['a', 'b', 'c', 'd'].map(id => `S\t${id}\tAAAAAAAAAA`),
      'P\tGRCh38#0#chr1:1000-1040\ta+,b+,c+,d+\t*',
      'P\tHG1#1#ctg1:500-520\ta+,b+\t*',
      'P\tHG1#1#ctg1:520-540\tc+,d+\t*',
    ].join('\n'),
    'test',
  )
  const [row] = walkRows(graph)!.rows
  const d = graph.nodes.find(n => n.name === 'd')!
  expect(segmentAt(graph, row!, 35, 10)).toBe(d.id)
})

test('at a coarse scale the longest node within a pixel wins', () => {
  const { graph, node, row } = setup()
  expect(segmentAt(graph, row('HG1#1#ctg1'), 4, 0.1)).toBe(node('c').id)
})

test('sub-pixel runs merge into the colour most of their bp carry', () => {
  const runs = [
    { start: 0, bp: 3, onReference: true, referenceStart: 0 },
    { start: 3, bp: 1, onReference: false },
    { start: 4, bp: 2, onReference: true, referenceStart: 4 },
    { start: 6, bp: 100, onReference: false },
    { start: 106, bp: 20, onReference: false, gap: true as const },
  ]
  expect(coalesceRuns(runs, 0.1)).toEqual([
    { start: 0, bp: 6, onReference: true, referenceStart: 0 },
    runs[3],
    runs[4],
  ])
  expect(coalesceRuns(runs, 10)).toEqual(runs)
})

test('runs of no bp off the path, one loaded and one not, merge into one off it', () => {
  const runs = [
    { start: 0, bp: 0, onReference: false },
    { start: 0, bp: 0, onReference: false, unloaded: true as const },
  ]
  expect(coalesceRuns(runs, 1, true)).toEqual([
    { start: 0, bp: 0, onReference: false },
  ])
})

test('the strip fits every row, shrinking them and dropping labels as they crowd', () => {
  const { bars } = setup()
  const roomy = walkStripFrame(bars, {
    width: 800,
    maxHeight: 400,
    labelPx: 90,
  })
  expect(roomy.rowPx).toBe(20)
  expect(roomy.labelled).toBe(true)
  const tight = walkStripFrame(bars, { width: 800, maxHeight: 40, labelPx: 90 })
  expect(tight.rowPx).toBeLessThan(LABELLED_ROW_PX)
  expect(tight.labelled).toBe(false)
  expect(tight.readouts).toBe(false)
  expect(tight.height).toBeLessThanOrEqual(40)
})

test('a point on the strip finds its row and bar offset, and ticks draw there', () => {
  const { graph, bars, node } = setup()
  const frame = walkStripFrame(bars, {
    width: 800,
    maxHeight: 400,
    labelPx: 90,
  })
  const i = 1 + bars.rows.findIndex(r => r.name === 'HG1#1#ctg1')
  const x = (bars.origin + 7) * frame.scaleX + frame.translateX
  const y = i * frame.rowPx + frame.translateY
  const offset: unknown = expect.closeTo(7, 5)
  expect(stripRowAt(bars, frame, x, y)).toMatchObject({ index: i, offset })
  const svg = serializeEl(
    walkMarksTree(
      bars,
      frame,
      stripMarks(graph, [bars.reference, ...bars.rows], [node('c')]),
    ),
  )
  expect(svg.match(/<rect /g)).toHaveLength(2 * 4)
})

test('a crowded strip says its genes are left out, even with no rows untracked', () => {
  const { bars } = setup()
  const roomy = walkStripFrame(bars, { width: 800, maxHeight: 400 })
  const tight = walkStripFrame(bars, { width: 800, maxHeight: 40 })
  const genes = new Map([
    [bars.reference.name, [{ name: 'G', start: 0, end: 5, exons: [] }]],
  ])
  const gaps = { untracked: 2, unread: 0 }
  expect(roomy.boxesGenes).toBe(true)
  expect(tight.boxesGenes).toBe(false)
  expect(stripGeneGaps(roomy, genes, gaps)).toBe(gaps)
  expect(stripGeneGaps(roomy, new Map(), gaps)).toBeUndefined()
  expect(stripGeneGaps(tight, genes, undefined)).toEqual({
    untracked: 0,
    unread: 0,
    crowded: true,
  })
})

// a haplotype with no step in the window has no bp, only its hairline
test('a point along a stepless row finds it, and the bars reach as far as it', () => {
  const { bars } = setup()
  const stepless = {
    name: 'HG4#1#ctg4',
    label: 'HG4#1',
    sample: 'HG4',
    haplotype: 1,
    bp: 0,
    offReferenceBp: 0,
    gapBp: 60,
    complete: true,
    stepless: true as const,
    runs: [
      {
        start: 0,
        bp: 60,
        onReference: false,
        gap: true as const,
        cause: 'departure' as const,
      },
    ],
  }
  const withStepless = { ...bars, rows: [...bars.rows, stepless] }
  expect(longestBar(withStepless)).toBe(60)
  const frame = walkStripFrame(withStepless, {
    width: 800,
    maxHeight: 400,
    labelPx: 90,
  })
  const i = withStepless.rows.length
  const x = (bars.origin + 40) * frame.scaleX + frame.translateX
  const y = i * frame.rowPx + frame.translateY
  const offset: unknown = expect.closeTo(40, 5)
  expect(stripRowAt(withStepless, frame, x, y)).toMatchObject({
    index: i,
    offset,
  })
})

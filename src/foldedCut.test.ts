import { foldVariants } from './foldVariants'
import { THREAD_FOLD_MIN_BP, foldedCut } from './foldedCut'
import { resolveGraphSpec, walkSpecOf } from './grammar/resolve'
import { layoutModeByValue } from './layoutModes'
import { placedHiddenSites } from './levelOfDetail'
import { loadGraph } from './pipeline'
import { PLAIN_SITE, STEPPED_SITE } from './siteEncoding'
import { threadLayers, threadPicks } from './threadFold'
import { walkLift } from './walkHighlight'

import type { Graph } from './types'
import type { WalkLayer } from './walkEncoding'

// the walks `layers` lift, as the pane lifts them on its resolved spec
function liftOf(graph: Graph, layers: readonly WalkLayer[]) {
  const { spec } = resolveGraphSpec({ walks: layers.map(walkSpecOf) }, graph)
  return walkLift(graph, spec, threadPicks(layers))
}

// The reference walks a s b c. HG1 takes t for s, a 1 bp difference; HG2 and
// HG3 skip b's 2 kb, one through s and one through t.
const SEGMENTS = `S\ta\t*\tLN:i:1000\tSN:Z:chr1\tSO:i:0\tSR:i:0
S\ts\t*\tLN:i:1\tSN:Z:chr1\tSO:i:1000\tSR:i:0
S\tt\t*\tLN:i:1\tSN:Z:HG1#1#chr1\tSO:i:1000\tSR:i:1
S\tb\t*\tLN:i:2000\tSN:Z:chr1\tSO:i:1001\tSR:i:0
S\tc\t*\tLN:i:1000\tSN:Z:chr1\tSO:i:3001\tSR:i:0
L\ta\t+\ts\t+\t0M
L\ta\t+\tt\t+\t0M
L\ts\t+\tb\t+\t0M
L\tt\t+\tb\t+\t0M
L\tb\t+\tc\t+\t0M
L\ts\t+\tc\t+\t0M
L\tt\t+\tc\t+\t0M`

const WALKS = `W\tGRCh38\t0\tchr1\t0\t4001\t>a>s>b>c
W\tHG1\t1\tchr1\t0\t4001\t>a>t>b>c
W\tHG2\t1\tchr1\t0\t2001\t>a>t>c
W\tHG3\t2\tchr1\t0\t2001\t>a>t>c`

const walked = (walks = WALKS) =>
  loadGraph(`${SEGMENTS}\n${walks}`, 'toy', { referencePath: 'GRCh38#0#chr1' })

test('a graph with walks folds to threads, each with its count, at the view’s fold', () => {
  const graph = walked()
  const cut = foldedCut(graph, 500)
  expect(cut.foldedBelowBp).toBe(500)
  expect(cut.foldRefusal).toBeUndefined()
  expect(cut.graph.nodes.map(n => [n.name, n.length, n.stable?.start])).toEqual(
    [
      ['a', 1000, 0],
      ['s~b', 2001, 1000],
      ['c', 1000, 3001],
    ],
  )
  expect(cut.graph.nodes.every(n => n.stable?.refName === 'chr1')).toBe(true)
  expect(
    cut.graph.paths!.map(p => [p.name, p.count, p.nodeIds.join(' ')]),
  ).toEqual([
    ['GRCh38#0#chr1', 1, 'a+ s~b+ c+'],
    ['HG1#1#chr1', 1, 'a+ s~b+ c+'],
    ['HG2#1#chr1', 2, 'a+ c+'],
  ])
  expect(cut.graph.threadFold).toEqual({
    belowBp: 500,
    haplotypes: 4,
    walks: 4,
    stepless: 0,
    departing: [],
    encoding: PLAIN_SITE,
  })
  expect(cut.graph.hiddenSites).toEqual([
    { refName: 'chr1', start: 1000, end: 1001, common: false },
  ])
  expect(cut.unfoldedGraph).toBe(graph)
  expect(
    cut.threadEvents!.map(e => [e.kind, e.haplotypes, e.from, e.to]),
  ).toEqual([['deletion', 2, 'a+', 'c+']])
})

test('a fold to threads is not clipped to the window, as a graph with walks never was', () => {
  const cut = foldedCut(walked(), 500, { region: { start: 1500, end: 2500 } })
  expect(cut.graph.nodes.map(n => n.length)).toEqual([1000, 2001, 1000])
})

test('under the size walks fold from, and on a layout that draws each walk, the graph comes back whole', () => {
  const graph = walked()
  expect(foldedCut(graph, THREAD_FOLD_MIN_BP - 1)).toEqual({
    graph,
    foldedBelowBp: undefined,
    foldRefusal: undefined,
    threadEvents: undefined,
    unfoldedGraph: undefined,
  })
  expect(foldedCut(graph, 500, { threads: false }).graph).toBe(graph)
  expect(foldedCut(graph, 0).graph).toBe(graph)
})

test('a cut graph-fold refuses is drawn whole, with the reason for the legend', () => {
  const graph = walked(
    WALKS.replace('>a>s>b>c\n', '>a>s>b>c>b\n') + '\nL\tc\t+\tb\t+\t0M',
  )
  const cut = foldedCut(graph, 500)
  expect(cut.graph).toBe(graph)
  expect(cut.foldedBelowBp).toBeUndefined()
  expect(cut.threadEvents).toBeUndefined()
  expect(cut.foldRefusal).toMatch(/reference/)
  expect(cut.unfoldedGraph).toBeUndefined()
})

test('a walk with no steps here is left out of the threads and counted, and walks with none at all are not folded', () => {
  const graph = walked()
  const stub = {
    ...graph,
    paths: graph.paths!.map((path, i) =>
      i === 3 ? { ...path, nodeIds: [] } : path,
    ),
  }
  const cut = foldedCut(stub, 500)
  expect(cut.graph.threadFold).toMatchObject({ walks: 3, stepless: 1 })
  expect(cut.graph.paths!.flatMap(p => p.members)).not.toContain('HG3#2#chr1')
  const none = {
    ...graph,
    paths: graph.paths!.map(p => ({ ...p, nodeIds: [] })),
  }
  expect(foldedCut(none, 500)).toMatchObject({
    graph: none,
    foldRefusal: undefined,
  })
})

// The hosted HPRC fold10000 tier refolded over chr1 at 1.35 Mb: the tier
// kept one way back from an allele, so it ends with no link. A cut that may
// lose an allele's far end keeps it as leaving the window; an anchored tier's
// cut says in its header that it holds its bubbles whole, so there a short
// one folds and a long one stays.
const DANGLING = `S\ta\t*\tLN:i:1000\tSN:Z:chr1\tSO:i:0\tSR:i:0
S\tb\t*\tLN:i:1000\tSN:Z:chr1\tSO:i:1000\tSR:i:0
S\tc\t*\tLN:i:1000\tSN:Z:chr1\tSO:i:2000\tSR:i:0
S\tx\t*\tLN:i:300\tSN:Z:HG1#1#chr1\tSO:i:5000\tSR:i:1
S\ty\t*\tLN:i:800\tSN:Z:HG2#1#chr1\tSO:i:7000\tSR:i:1
L\ta\t+\tb\t+\t0M
L\tb\t+\tc\t+\t0M
L\ta\t+\tx\t+\t0M
L\tb\t+\ty\t+\t0M`

const WHOLE = 'H\tVN:Z:1.0\twb:i:1'

const offReferenceNames = (cut: ReturnType<typeof foldedCut>) =>
  cut.graph.nodes
    .filter(n => n.stable?.rank !== 0)
    .map(n => n.name)
    .sort()

// how many pieces a graph falls into, linked or not
function pieces({ nodes, edges }: Graph) {
  const parent = new Map(nodes.map(n => [n.id, n.id]))
  const root = (id: string): string =>
    parent.get(id) === id ? id : root(parent.get(id)!)
  for (const edge of edges) {
    parent.set(root(edge.from), root(edge.to))
  }
  return new Set(nodes.map(n => root(n.id))).size
}

test('an allele with a link-less end folds by its length when the cut says its bubbles are whole', () => {
  const region = { start: 0, end: 3000 }
  const hopped = loadGraph(DANGLING, 'toy')
  const whole = loadGraph(`${WHOLE}\n${DANGLING}`, 'toy')
  expect(hopped.wholeBubbles).toBeUndefined()
  expect(whole.wholeBubbles).toBe(true)
  expect(offReferenceNames(foldedCut(hopped, 500, { region }))).toEqual([
    'x',
    'y',
  ])
  expect(offReferenceNames(foldedCut(whole, 500, { region }))).toEqual(['y'])
})

// The demo's fine tier at chr1:2.7-3.0 Mb, folded under 2,671 bp: HG00128's
// s650015, 221 bp of a component gfa-to-tabix moved to its own coordinates,
// comes tagged `mv:i:1` with no link at its start, which in the whole graph
// joins the rest of that component. Here m, 300 bp, is such a stub and x, as
// short, is not
const MOVED = `${WHOLE}
S\ta\t*\tLN:i:1000\tSN:Z:chr1\tSO:i:0\tSR:i:0
S\tb\t*\tLN:i:1000\tSN:Z:chr1\tSO:i:1000\tSR:i:0
S\tc\t*\tLN:i:1000\tSN:Z:chr1\tSO:i:2000\tSR:i:0
S\tm\t*\tLN:i:300\tSN:Z:HG1#1#chr1\tSO:i:5000\tSR:i:1\tmv:i:1
S\tx\t*\tLN:i:300\tSN:Z:HG2#1#chr1\tSO:i:7000\tSR:i:1
L\ta\t+\tb\t+\t0M
L\tb\t+\tc\t+\t0M
L\ta\t+\tm\t+\t0M
L\tb\t+\tx\t+\t0M`

test('a stub of a moved component with a link-less end is kept however short, though the cut says its bubbles are whole', () => {
  const graph = loadGraph(MOVED, 'toy')
  expect(graph.wholeBubbles).toBe(true)
  expect(graph.nodes.find(n => n.name === 'm')!.moved).toBe(true)
  expect(
    offReferenceNames(
      foldedCut(graph, 500, { region: { start: 0, end: 3000 } }),
    ),
  ).toEqual(['m'])
})

// The hosted tier at chr1:1-30 Mb, folded under 156,757 bp: seven alleles
// reached the reference only through s670871 to s670874, which skips 15,935
// bp of one haplotype. Here x, 800 bp, hangs off p, which reaches q, and so
// the reference, only by a 200 bp skip of HG1; z, 300 bp with a link-less
// end, folds
const SKIPPED = `${WHOLE}
S\ta\t*\tLN:i:1000\tSN:Z:chr1\tSO:i:0\tSR:i:0
S\tb\t*\tLN:i:1000\tSN:Z:chr1\tSO:i:1000\tSR:i:0
S\tc\t*\tLN:i:1000\tSN:Z:chr1\tSO:i:2000\tSR:i:0
S\tp\t*\tLN:i:100\tSN:Z:HG1#1#chr1\tSO:i:0\tSR:i:1
S\tq\t*\tLN:i:100\tSN:Z:HG1#1#chr1\tSO:i:300\tSR:i:1
S\tx\t*\tLN:i:800\tSN:Z:HG2#1#chr1\tSO:i:0\tSR:i:1
S\tz\t*\tLN:i:300\tSN:Z:HG3#1#chr1\tSO:i:0\tSR:i:1
L\ta\t+\tb\t+\t0M
L\tb\t+\tc\t+\t0M
L\tb\t+\tq\t+\t0M
L\tq\t+\tc\t+\t0M
L\tp\t+\tq\t+\t0M
L\tx\t+\tp\t+\t0M
L\ta\t+\tz\t+\t0M`

test('a kept allele joined to the reference only through a small skip stays joined when the cut says its bubbles are whole', () => {
  const cut = foldedCut(loadGraph(SKIPPED, 'toy'), 500, {
    region: { start: 0, end: 3000 },
  })
  expect(offReferenceNames(cut)).toEqual(['p', 'q', 'x'])
  expect(pieces(cut.graph)).toBe(1)
  expect(
    cut.graph.edges.filter(e => e.foldBridge).map(e => `${e.from}>${e.to}`),
  ).toEqual(['p+>q+'])
})

// The hosted tier at chr4:45.5-50.5 Mb, folded under 27,027 bp: both ends of
// a 32,562 bp allele of HG03453 led only into a 161 bp run of HG01975, whose
// way back ran through the allele, while s208850, linked into the allele's
// last segment, reached the reference. Here x1 to x3, 900 bp, end into r1 and
// r2, which lead nowhere else and fold, and y joins x3 to b
const LOOPED = `${WHOLE}
S\ta\t*\tLN:i:1000\tSN:Z:chr1\tSO:i:0\tSR:i:0
S\tb\t*\tLN:i:1000\tSN:Z:chr1\tSO:i:1000\tSR:i:0
S\tc\t*\tLN:i:1000\tSN:Z:chr1\tSO:i:2000\tSR:i:0
S\tr1\t*\tLN:i:50\tSN:Z:HG1#1#chr1\tSO:i:0\tSR:i:1
S\tr2\t*\tLN:i:50\tSN:Z:HG1#1#chr1\tSO:i:50\tSR:i:1
S\tx1\t*\tLN:i:300\tSN:Z:HG2#1#chr1\tSO:i:0\tSR:i:2
S\tx2\t*\tLN:i:300\tSN:Z:HG2#1#chr1\tSO:i:300\tSR:i:2
S\tx3\t*\tLN:i:300\tSN:Z:HG2#1#chr1\tSO:i:600\tSR:i:2
S\ty\t*\tLN:i:100\tSN:Z:HG3#1#chr1\tSO:i:0\tSR:i:1
L\ta\t+\tb\t+\t0M
L\tb\t+\tc\t+\t0M
L\tr1\t+\tr2\t+\t0M
L\tr1\t+\tx1\t+\t0M
L\tx1\t+\tx2\t+\t0M
L\tx2\t+\tx3\t+\t0M
L\tx3\t+\tr2\t+\t0M
L\tb\t+\ty\t+\t0M
L\ty\t+\tx3\t+\t0M`

test('a kept allele whose ends lead only into a run looping back into it stays joined to the reference', () => {
  const cut = foldedCut(loadGraph(LOOPED, 'toy'), 500, {
    region: { start: 0, end: 3000 },
  })
  expect(offReferenceNames(cut)).toEqual(['x1', 'x3', 'y'])
  expect(pieces(cut.graph)).toBe(1)
})

// Two such alleles, each one's run looping into the other's middle. y reaches
// x's middle from the reference and z reaches w's, so each is an allele's way
// back
const CROSSED = `${WHOLE}
S\ta\t*\tLN:i:1000\tSN:Z:chr1\tSO:i:0\tSR:i:0
S\tb\t*\tLN:i:1000\tSN:Z:chr1\tSO:i:1000\tSR:i:0
S\tc\t*\tLN:i:1000\tSN:Z:chr1\tSO:i:2000\tSR:i:0
S\tx1\t*\tLN:i:1000\tSN:Z:HG2#1#chr1\tSO:i:0\tSR:i:1
S\tx2\t*\tLN:i:100\tSN:Z:HG2#1#chr1\tSO:i:1000\tSR:i:1
S\tx3\t*\tLN:i:1000\tSN:Z:HG2#1#chr1\tSO:i:1100\tSR:i:1
S\tw1\t*\tLN:i:1000\tSN:Z:HG4#1#chr1\tSO:i:0\tSR:i:1
S\tw2\t*\tLN:i:100\tSN:Z:HG4#1#chr1\tSO:i:1000\tSR:i:1
S\tw3\t*\tLN:i:1000\tSN:Z:HG4#1#chr1\tSO:i:1100\tSR:i:1
S\tr1\t*\tLN:i:50\tSN:Z:HG1#1#chr1\tSO:i:0\tSR:i:1
S\tr2\t*\tLN:i:50\tSN:Z:HG1#1#chr1\tSO:i:50\tSR:i:1
S\tq1\t*\tLN:i:50\tSN:Z:HG5#1#chr1\tSO:i:0\tSR:i:1
S\tq2\t*\tLN:i:50\tSN:Z:HG5#1#chr1\tSO:i:50\tSR:i:1
S\ty\t*\tLN:i:100\tSN:Z:HG3#1#chr1\tSO:i:0\tSR:i:1
S\tz\t*\tLN:i:100\tSN:Z:HG6#1#chr1\tSO:i:0\tSR:i:1
L\ta\t+\tb\t+\t0M
L\tb\t+\tc\t+\t0M
L\tx1\t+\tx2\t+\t0M
L\tx2\t+\tx3\t+\t0M
L\tw1\t+\tw2\t+\t0M
L\tw2\t+\tw3\t+\t0M
L\tr1\t+\tr2\t+\t0M
L\tr1\t+\tx1\t+\t0M
L\tx3\t+\tr2\t+\t0M
L\tr2\t+\tw2\t+\t0M
L\tq1\t+\tq2\t+\t0M
L\tq1\t+\tw1\t+\t0M
L\tw3\t+\tq2\t+\t0M
L\tq2\t+\tx2\t+\t0M
L\tb\t+\ty\t+\t0M
L\ty\t+\tx2\t+\t0M
L\tb\t+\tz\t+\t0M
L\tz\t+\tw2\t+\t0M`

test('two kept alleles whose ends lead only into runs looping into each other stay joined to the reference', () => {
  const cut = foldedCut(loadGraph(CROSSED, 'toy'), 500, {
    region: { start: 0, end: 3000 },
  })
  expect(offReferenceNames(cut)).toContain('y')
  expect(offReferenceNames(cut)).toContain('z')
  expect(pieces(cut.graph)).toBe(1)
})

// The hosted tier at chr19:51,466,188-54,766,188, folded under 17,838 bp:
// alleles of 5 and 9 bp leave s555562 inside the window and land on
// s555594, 17 bp at 54,771,570, which the cut holds for them alone. The
// fold folds them as a 14,743 bp deletion, and s555594 drew beside the
// window, apart from it. Here x, 5 bp, leaves b for f past the window's end
const FLANKED = `${WHOLE}
S\ta\t*\tLN:i:1000\tSN:Z:chr1\tSO:i:0\tSR:i:0
S\tb\t*\tLN:i:1000\tSN:Z:chr1\tSO:i:1000\tSR:i:0
S\tc\t*\tLN:i:1000\tSN:Z:chr1\tSO:i:2000\tSR:i:0
S\tf\t*\tLN:i:17\tSN:Z:chr1\tSO:i:3500\tSR:i:0
S\tx\t*\tLN:i:5\tSN:Z:HG1#1#chr1\tSO:i:0\tSR:i:1
L\ta\t+\tb\t+\t0M
L\tb\t+\tc\t+\t0M
L\tb\t+\tx\t+\t0M
L\tx\t+\tf\t+\t0M`

test('a reference segment outside the window that only a folded allele reached is not drawn', () => {
  const graph = loadGraph(FLANKED, 'toy')
  const region = { start: 0, end: 2500 }
  const cut = foldedCut(graph, 2000, { region })
  expect(cut.graph.nodes.map(n => n.name)).toEqual(['a'])
  expect(pieces(cut.graph)).toBe(1)
  // kept, x is too small to draw in place of the 1.5 kb it leaves out: the skip
  // it stands for, which runs past the window
  const kept = foldedCut(graph, 1000, { region }).graph
  expect(kept.nodes.map(n => n.name)).toEqual(['a', 'c', 'skip:2000-3500'])
  expect(kept.nodes[2]!.replaces).toEqual({ start: 2000, end: 3500 })
})

test('a graph without walks folds its small alleles, and is as it was where nothing lies past its region', () => {
  const plain = loadGraph(SEGMENTS, 'toy')
  const region = { start: 0, end: 4001 }
  const cut = foldedCut(plain, 500, { region })
  expect(cut).toEqual({
    graph: {
      ...foldVariants(plain, 500, { cut: true }),
      variantFold: { belowBp: 500 },
      hiddenSites: [],
    },
    foldedBelowBp: 500,
    foldRefusal: undefined,
    threadEvents: undefined,
    unfoldedGraph: undefined,
  })
})

// The hosted tier at chr1:1-30 Mb folds hundreds of alleles under 162,162 bp
// where the drawing collapses none, and the key said nothing of them. A site
// is counted as the drawing's collapse counts one: x, folded; y1, y2 and z,
// one allele and another inside it, folded whole; the 100 bp skip from a to
// c, dropped. big is kept, so w inside it hides no site of its own, and q
// lands past the region
const HIDING = `${WHOLE}
S\ta\t*\tLN:i:1000\tSN:Z:chr1\tSO:i:0\tSR:i:0
S\tb\t*\tLN:i:100\tSN:Z:chr1\tSO:i:1000\tSR:i:0
S\tc\t*\tLN:i:900\tSN:Z:chr1\tSO:i:1100\tSR:i:0
S\td\t*\tLN:i:1000\tSN:Z:chr1\tSO:i:2000\tSR:i:0
S\te\t*\tLN:i:1000\tSN:Z:chr1\tSO:i:3000\tSR:i:0
S\tx\t*\tLN:i:100\tSN:Z:HG1#1#chr1\tSO:i:0\tSR:i:1
S\ty1\t*\tLN:i:100\tSN:Z:HG2#1#chr1\tSO:i:0\tSR:i:1
S\ty2\t*\tLN:i:50\tSN:Z:HG2#1#chr1\tSO:i:100\tSR:i:1
S\tz\t*\tLN:i:30\tSN:Z:HG3#1#chr1\tSO:i:0\tSR:i:2
S\tbig\t*\tLN:i:800\tSN:Z:HG4#1#chr1\tSO:i:0\tSR:i:1
S\tw\t*\tLN:i:20\tSN:Z:HG5#1#chr1\tSO:i:0\tSR:i:2
S\tq\t*\tLN:i:10\tSN:Z:HG6#1#chr1\tSO:i:0\tSR:i:1
L\ta\t+\tb\t+\t0M
L\tb\t+\tc\t+\t0M
L\tc\t+\td\t+\t0M
L\td\t+\te\t+\t0M
L\ta\t+\tx\t+\t0M
L\tx\t+\tc\t+\t0M
L\ta\t+\tc\t+\t0M
L\tc\t+\ty1\t+\t0M
L\ty1\t+\ty2\t+\t0M
L\ty2\t+\td\t+\t0M
L\ty1\t+\tz\t+\t0M
L\tz\t+\ty2\t+\t0M
L\td\t+\tbig\t+\t0M
L\tbig\t+\te\t+\t0M
L\tbig\t+\tw\t+\t0M
L\tw\t+\tbig\t-\t0M
L\te\t+\tq\t+\t0M`

test('a graph without walks keeps where each site its fold hid lies, over the whole cut, each set of off-reference segments folded whole and each dropped skip once, and the drawing places those on the reference it draws', () => {
  const graph = loadGraph(HIDING, 'toy')
  const cut = foldedCut(graph, 500, { region: { start: 0, end: 3000 } })
  const whole = foldedCut(graph, 500).graph
  expect(offReferenceNames(cut)).toEqual(['big'])
  expect(cut.graph.variantFold).toEqual({ belowBp: 500 })
  const sites = (g: Graph) =>
    g.hiddenSites!.toSorted((a, b) => a.start - b.start || a.end - b.end)
  // x and the skip from a to c, y1, y2 and z, and q
  const hidden = [
    { refName: 'chr1', start: 1000, end: 1100 },
    { refName: 'chr1', start: 1000, end: 1100 },
    { refName: 'chr1', start: 2000, end: 2000 },
    { refName: 'chr1', start: 4000, end: 4000 },
  ]
  expect(sites(cut.graph)).toEqual(hidden)
  expect(sites(whole)).toEqual(hidden)
  // q lands at 4,000 bp, on e past the region, which the clip draws only to
  // 3,500 bp
  const placed = (g: Graph) =>
    placedHiddenSites(
      g,
      layoutModeByValue('ordered').run(g, undefined)!.nodePositions,
    ).length
  expect([placed(cut.graph), placed(whole)]).toEqual([3, 4])
})

test('picking a haplotype lights the thread that holds it, once however many of its walks are picked', () => {
  const { graph } = foldedCut(walked(), 500)
  const layers = threadLayers(graph, [
    { walk: 'HG3#2#chr1' },
    { walk: 'HG2#1#chr1' },
    { walk: 'HG1#1#chr1' },
  ])
  expect(layers).toEqual([
    { walk: 'HG2#1#chr1', picked: ['HG3#2#chr1', 'HG2#1#chr1'] },
    { walk: 'HG1#1#chr1', picked: ['HG1#1#chr1'] },
  ])
  const lift = liftOf(graph, layers)!
  expect(
    lift.walks.map(w => [w.name, w.count, [...w.nodeIds].join(' ')]),
  ).toEqual([
    ['HG2#1#chr1', 2, 'a+ c+'],
    ['HG1#1#chr1', 1, 'a+ s~b+ c+'],
  ])
  expect(lift.walks[0]!.members).toEqual(['HG2#1#chr1', 'HG3#2#chr1'])
  expect(lift.walks[0]!.variation).toBe(
    '2 haplotypes: 1 bp of smaller differences not drawn, in each',
  )
})

test('a pick on a graph that was not folded is lifted as it was', () => {
  const graph = walked()
  const layers = [{ walk: 'HG3#2#chr1' }]
  expect(threadLayers(graph, layers)).toEqual(layers)
  expect(liftOf(graph, layers)!.walks[0]!.count).toBeUndefined()
})

test('a haplotype in two pieces counts once, and picking it lights each thread a piece took', () => {
  const { graph, threadEvents } = foldedCut(
    walked(
      `${WALKS}\nW\tHG4\t1\tchr1\t0\t1000\t>a\nW\tHG4\t1\tchr1\t5000\t7001\t>a>t>c`,
    ),
    500,
  )
  expect(graph.threadFold).toMatchObject({ haplotypes: 5, walks: 6 })
  const skipping = graph.paths!.find(p => p.name === 'HG2#1#chr1')!
  expect(skipping.count).toBe(3)
  expect(threadEvents!.find(e => e.kind === 'deletion')!.haplotypes).toBe(3)
  expect(
    threadLayers(graph, [{ walk: 'HG4#1#chr1' }]).map(l => l.walk),
  ).toEqual(['HG2#1#chr1', 'HG4#1#chr1 piece 1'])
})

// HG4, HG5 and HG6 add 600, 700 and 1,600 bp between a and s
const INSERTIONS = `${SEGMENTS}
S\tx\t*\tLN:i:600
S\ty\t*\tLN:i:700
S\tz\t*\tLN:i:1600
L\ta\t+\tx\t+\t0M
L\ta\t+\ty\t+\t0M
L\ta\t+\tz\t+\t0M
L\tx\t+\ts\t+\t0M
L\ty\t+\ts\t+\t0M
L\tz\t+\ts\t+\t0M
${WALKS}
W\tHG4\t1\tchr1\t0\t4601\t>a>x>s>b>c
W\tHG5\t1\tchr1\t0\t4701\t>a>y>s>b>c
W\tHG6\t1\tchr1\t0\t5601\t>a>z>s>b>c`

test('a site is one band by default, at its longest length and holding each, a node per run of similar lengths open, and a site handed back as open is open', () => {
  const graph = loadGraph(INSERTIONS, 'sites', {
    referencePath: 'GRCh38#0#chr1',
  })
  const offReference = (cut: ReturnType<typeof foldedCut>) =>
    cut.graph.nodes
      .filter(node => node.stable?.refName !== 'chr1')
      .map(node => [node.length, node.alleleLengths?.map(l => l.length)])
  const band = foldedCut(graph, 500)
  expect(band.graph.threadFold?.sites).toBeUndefined()
  expect(offReference(band)).toEqual([[1600, [600, 700, 1600]]])
  expect(offReference(foldedCut(graph, 500, { sites: 'open' }))).toEqual([
    [600, undefined],
    [1600, undefined],
  ])
  expect(
    foldedCut(graph, 500, { encoding: STEPPED_SITE }).graph.threadFold
      ?.encoding,
  ).toEqual({ ...STEPPED_SITE, lightness: PLAIN_SITE.lightness })
  const site = band.graph.nodes.find(node => node.alleleLengths)!.site!
  expect(offReference(foldedCut(graph, 500, { sites: [site] }))).toEqual([
    [600, undefined],
    [1600, undefined],
  ])
})

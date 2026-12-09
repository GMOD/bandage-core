import { figureData, laidOutGraph } from './figureData'
import { figureScene } from './figureScene'
import { autoFoldBp, transformedGraph } from './graphTransform'
import { loadGraph } from './pipeline'
import { drawnSpec } from './renderer/specFixtures.fixture'
import { foldThreads } from './threadFold'
import { foldTubeMap } from './tubeMap/fold'
import { walkLift } from './walkHighlight'

import type { GraphSpec } from './grammar/spec'
import type { Graph } from './types'

// The reference walks a s b c. h1 takes t for s, a 1 bp difference; h2 and h3
// take t too and skip b's 2 kb; h4 reads b reversed.
const SITES = `S\ta\t*\tLN:i:1000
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

// x2 and x3 a chain between x1, where alt leaves, and x4, where it rejoins;
// rev reads the reference reversed
const CHAIN = `S\tx1\tAAAA
S\tx2\tCC
S\tx3\tGGG
S\ty\tTT
S\tx4\tAAAA
L\tx1\t+\tx2\t+\t0M
L\tx2\t+\tx3\t+\t0M
L\tx3\t+\tx4\t+\t0M
L\tx1\t+\ty\t+\t0M
L\ty\t+\tx4\t+\t0M
W\tref\t0\tchr\t0\t13\t>x1>x2>x3>x4
W\talt\t1\tchr\t0\t10\t>x1>y>x4
W\trev\t1\tchr\t0\t13\t<x4<x3<x2<x1`

const sites = loadGraph(SITES, 'sites', { referencePath: 'ref#0#chr' })
const chain = loadGraph(CHAIN, 'chain', { referencePath: 'ref#0#chr' })

const run = (graph: Graph, transform: GraphSpec['transform'], spec = {}) =>
  transformedGraph(graph, { ...spec, transform })

const lifted = (graph: Graph, name: string) =>
  walkLift(graph, drawnSpec(graph, { walks: [{ name }] }))?.walks[0]

test('a spec with no transform draws the graph it was given', () => {
  expect(transformedGraph(sites, {})).toBe(sites)
  expect(run(sites, [])).toBe(sites)
})

test('a fold step folds the walks to threads under its threshold, each thread counting the haplotypes on it', () => {
  const folded = run(sites, [{ type: 'fold', threshold: 500 }])
  expect(folded.threadFold?.belowBp).toBe(500)
  expect(folded.nodes.length).toBeLessThan(sites.nodes.length)
  expect(folded.paths?.map(path => path.count)).toEqual(
    foldThreads(sites, 500).graph.paths?.map(path => path.count),
  )
  expect(folded.paths?.some(path => (path.count ?? 0) > 1)).toBe(true)
})

test("a fold to 'auto' takes FOLD_PX of the figure's px in bp, over its region or else its reference", () => {
  const spec: GraphSpec = { width: 80, data: { region: 'chr:0-4000' } }
  expect(autoFoldBp(sites, spec)).toBe(500)
  expect(autoFoldBp(sites, { width: 80 })).toBe(500)
  expect(
    run(sites, [{ type: 'fold', threshold: 'auto' }], spec).threadFold?.belowBp,
  ).toBe(500)
  expect(
    run(sites, [{ type: 'fold', threshold: 'auto' }], { width: 4000 })
      .threadFold,
  ).toBeUndefined()
})

test("a fold's sites step drawn open keeps a node for each allele the collapsed fold draws as one", () => {
  const collapsed = run(sites, [{ type: 'fold', threshold: 500 }])
  const open = run(sites, [{ type: 'fold', threshold: 500, sites: 'open' }])
  expect(collapsed.threadFold?.sites).toBeUndefined()
  expect(open.threadFold?.sites).toBe('open')
})

test("under a tube map's modes the fold step is the tube map's fold of short variants", () => {
  const folded = run(sites, [{ type: 'fold', threshold: 500 }], {
    layout: { mode: 'tubemap' },
  })
  expect(folded.threadFold).toBeUndefined()
  expect(folded.nodes.map(node => node.id)).toEqual(
    foldTubeMap(sites, 500)!.graph.nodes.map(node => node.id),
  )
  expect(folded.nodes.map(node => node.id)).not.toEqual(
    sites.nodes.map(node => node.id),
  )
})

test('a merge step draws each chain with no branch between as one node, its length the chain’s, which every walk steps once a pass', () => {
  const merged = run(chain, [{ type: 'merge' }])
  expect(merged.nodes.map(node => [node.name, node.length])).toEqual([
    ['x1', 4],
    ['x2', 5],
    ['y', 2],
    ['x4', 4],
  ])
  expect(merged.edges.map(edge => `${edge.from} ${edge.to}`)).toEqual([
    'x1+ x2+',
    'x2+ x4+',
    'x1+ y+',
    'y+ x4+',
  ])
  expect(merged.edges[0]!.pathIds?.toSorted()).toEqual([
    'ref#0#chr',
    'rev#1#chr',
  ])
  expect(merged.paths?.map(path => path.nodeIds)).toEqual([
    ['x1+', 'x2+', 'x4+'],
    ['x1+', 'y+', 'x4+'],
    ['x4+', 'x2+', 'x1+'],
  ])
  const ref = lifted(merged, 'ref#0#chr')!
  expect([...ref.nodeIds]).toEqual(['x1+', 'x2+', 'x4+'])
  expect(ref.edgeIndexes.size).toBe(2)
  expect(lifted(merged, 'rev#1#chr')!.backwards.get('x2+')).toEqual([true])
})

// The reference walks a b from chr1:1000; h comes in over x, off the reference
const ENDS = [
  'S\tx\t*\tLN:i:100',
  'S\ta\t*\tLN:i:50',
  'S\tb\t*\tLN:i:50',
  'L\tx\t+\ta\t+\t0M',
  'L\ta\t+\tb\t+\t0M',
  'W\tref\t0\tchr1\t1000\t1100\t>a>b',
  'W\th\t1\tctg\t0\t200\t>x>a>b',
]

test('a merged chain stops where a walk starts or ends and where the reference does, so each walk keeps its length', () => {
  const merged = run(loadGraph(ENDS.join('\n'), 'ends'), [{ type: 'merge' }])
  expect(
    merged.nodes.map(node => [node.id, node.length, node.stable?.rank]),
  ).toEqual([
    ['x+', 100, 1],
    ['a+', 100, 0],
  ])
  expect(merged.nodes[1]?.stable?.start).toBe(1000)
  expect(merged.paths?.map(path => path.nodeIds)).toEqual([
    ['a+'],
    ['x+', 'a+'],
  ])
  const within = loadGraph(
    [...ENDS, 'W\tk\t1\tctg2\t0\t50\t>b'].join('\n'),
    'within',
  )
  expect(run(within, [{ type: 'merge' }])).toBe(within)
})

test('a merge step leaves a graph with no chain as it was', () => {
  expect(run(sites, [{ type: 'merge' }])).toBe(sites)
})

test('an unstrand step reads every walk forward on each node, and a link that differed by strand alone joins the one it matched', () => {
  expect(lifted(sites, 'h4#1#chr')!.backwards.get('b+')).toEqual([true])
  const plain = run(sites, [{ type: 'unstrand' }])
  const h4 = lifted(plain, 'h4#1#chr')!
  expect(h4.backwards.get('b+')).toEqual([false])
  expect(h4.edgeIndexes.size).toBe(3)
  expect(plain.edges.length).toBe(sites.edges.length - 2)
  expect(
    plain.edges.every(edge => edge.fromStrand === '+' && edge.toStrand === '+'),
  ).toBe(true)
  const sb = plain.edges.find(edge => edge.from === 's+' && edge.to === 'b+')
  expect(sb?.pathIds?.toSorted()).toEqual(['h4#1#chr', 'ref#0#chr'])
})

test('an unstrand step turns round a walk that reads most of its bp reversed', () => {
  const plain = run(chain, [{ type: 'unstrand' }])
  expect(plain.paths?.find(path => path.name === 'rev#1#chr')?.nodeIds).toEqual(
    ['x1+', 'x2+', 'x3+', 'x4+'],
  )
  const rev = lifted(plain, 'rev#1#chr')!
  expect(rev.edgeIndexes.size).toBe(3)
  expect([...rev.backwards.values()].flat()).toEqual([
    false,
    false,
    false,
    false,
  ])
})

test('the steps run in order, fold, merge then unstrand, and a figure laid out from a spec runs them', async () => {
  const all = run(sites, [
    { type: 'fold', threshold: 500 },
    { type: 'merge' },
    { type: 'unstrand' },
  ])
  expect(all.threadFold?.belowBp).toBe(500)
  const nodes = async (transform: GraphSpec['transform']) => {
    const { graph, layout } = await laidOutGraph(CHAIN, 'chain', {
      data: { reference: 'ref#0#chr' },
      layout: { mode: 'auto' },
      transform,
    })
    return new Set(figureData(graph, layout).nodes.node).size
  }
  expect(await nodes([])).toBe(5)
  expect(await nodes([{ type: 'merge' }])).toBe(4)
})

test('a figure folded to threads lifts the thread a walk it names rides, as a host lifts its picks', async () => {
  const spec: GraphSpec = {
    data: { reference: 'ref#0#chr' },
    layout: { mode: 'auto' },
    transform: [{ type: 'fold', threshold: 500 }],
    walks: [{ name: 'h3#1#chr' }],
  }
  const { graph, layout } = await laidOutGraph(SITES, 'sites', spec)
  const scene = figureScene(graph, layout, { spec })
  expect(scene.fallbacks.map(f => f.code)).not.toContain('walk-unmatched')
  expect(scene.lift?.walks.map(w => [w.count, w.picked])).toEqual([
    [2, ['h3#1#chr']],
  ])
})

test("a fold that folds nothing leaves the graph its reason, which figureData names among the resolver's fallbacks", async () => {
  const unfolded = run({ ...sites, referencePath: 'nobody#0#chr' }, [
    { type: 'fold', threshold: 500 },
  ])
  expect(unfolded.threadFold).toBeUndefined()
  expect(unfolded.foldRefusal).toBe('the graph has no reference walk')
  const spec: GraphSpec = {
    layout: { mode: 'force', engine: 'stress' },
    transform: [{ type: 'fold', threshold: 500 }],
    walks: [{ name: 'nobody' }],
  }
  const { layout } = await laidOutGraph(SITES, 'sites', {
    layout: spec.layout,
  })
  expect(figureData(unfolded, layout, { spec }).fallbacks).toEqual([
    {
      path: 'walks[0].name',
      code: 'walk-unmatched',
      level: 'unhonoured',
      stated: 'nobody',
      drew: null,
      reason: 'names no walk in the graph: not lifted',
    },
    {
      path: 'transform[0]',
      code: 'fold-nothing',
      level: 'unhonoured',
      stated: { type: 'fold', threshold: 500 },
      drew: null,
      reason:
        'folds nothing: the graph has no reference walk, so the walks draw unfolded',
    },
    expect.objectContaining({
      path: 'nodes.encoding.color',
      code: 'color-default',
      level: 'default',
      stated: null,
    }),
  ])
})

test('a fold stated under the 50 bp walks fold to threads from, or to 0, folds nothing and says why, where auto under it draws whole with no word, as a host zoomed in past its fold does', async () => {
  const under = run(sites, [{ type: 'fold', threshold: 49 }])
  expect(under.threadFold).toBeUndefined()
  expect(under.foldRefusal).toBe(
    'walks fold to threads from 50 bp, and its threshold is 49 bp',
  )
  expect(run(sites, [{ type: 'fold', threshold: 50 }]).threadFold).toBeDefined()
  expect(autoFoldBp(sites, {})).toBeLessThan(50)
  expect(run(sites, [{ type: 'fold', threshold: 'auto' }])).toBe(sites)
  expect(run(sites, [{ type: 'fold', threshold: 0 }])).toEqual({
    ...sites,
    foldRefusal: 'nothing is under a threshold of 0 bp',
  })
  const spec: GraphSpec = {
    layout: { mode: 'auto' },
    transform: [{ type: 'fold', threshold: 49 }],
  }
  const { graph, layout } = await laidOutGraph(SITES, 'sites', spec)
  expect(figureData(graph, layout, { spec }).fallbacks).toContainEqual({
    path: 'transform[0]',
    code: 'fold-nothing',
    level: 'unhonoured',
    stated: { type: 'fold', threshold: 49 },
    drew: null,
    reason:
      'folds nothing: walks fold to threads from 50 bp, and its threshold is 49 bp, so the walks draw unfolded',
  })
})

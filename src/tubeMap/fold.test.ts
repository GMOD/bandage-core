import fs from 'fs'
import path from 'path'

import { pathSteps, tubeMapLayout } from '../layout/tubeMapLayout'
import { loadGraph } from '../pipeline'
import { bundleRoutes } from './bundle'
import { deviationMarks } from './deviations'
import { lengthCaption, tubeMapPicture } from './draw'
import {
  TUBE_MAP_COLUMN_PX,
  autoTubeMapFold,
  foldTubeMap,
  specTubeMapFold,
} from './fold'

import type { Graph } from '../types'

// The reference `ref` is b0 x b1 y b2 z b3; `lengths` overrides the 100 bp
// default, and each extra path is a list of steps
function gfa(
  paths: Record<string, string>,
  extra: Record<string, number> = {},
) {
  const lengths: Record<string, number> = {
    b0: 100,
    x: 1,
    b1: 100,
    y: 100,
    b2: 100,
    z: 1,
    b3: 100,
    ...extra,
  }
  const lines = ['H\tVN:Z:1.0']
  for (const [id, len] of Object.entries(lengths)) {
    lines.push(`S\t${id}\t*\tLN:i:${len}`)
  }
  const all = { ref: 'b0+,x+,b1+,y+,b2+,z+,b3+', ...paths }
  for (const [name, steps] of Object.entries(all)) {
    const ids = steps.split(',')
    for (let i = 1; i < ids.length; i++) {
      const [a, b] = [ids[i - 1]!, ids[i]!]
      lines.push(
        `L\t${a.slice(0, -1)}\t${a.at(-1)}\t${b.slice(0, -1)}\t${b.at(-1)}\t0M`,
      )
    }
    lines.push(`P\t${name}\t${steps}\t*`)
  }
  return loadGraph(`${lines.join('\n')}\n`, 'test', { referencePath: 'ref' })
}

function walkBp(graph: Graph, name: string) {
  const lengthOf = new Map(graph.nodes.map(n => [n.id, n.length]))
  const p = graph.paths!.find(q => q.name === name)!
  return p.nodeIds.reduce((sum, id) => sum + lengthOf.get(id)!, 0)
}

function conserved(graph: Graph, sigma: number) {
  const folded = foldTubeMap(graph, sigma)!
  for (const p of graph.paths!) {
    const delta = folded.deviations
      .get(p.name)!
      .reduce((sum, d) => sum + d.bp - (d.end - d.start), 0)
    expect(walkBp(folded.graph, p.name) + delta).toBe(walkBp(graph, p.name))
  }
  return folded
}

const names = (graph: Graph, walk: string) =>
  graph.paths!.find(p => p.name === walk)!.nodeIds

test('SNPs fold into one node of the whole reference, each at its bp', () => {
  const graph = gfa({ alt: 'b0+,xa+,b1+,y+,b2+,za+,b3+' }, { xa: 1, za: 1 })
  const folded = conserved(graph, 50)
  expect(folded.graph.nodes.map(n => n.id)).toEqual(['0-502+'])
  expect(folded.deviations.get('alt')).toEqual([
    { start: 100, end: 101, bp: 1 },
    { start: 401, end: 402, bp: 1 },
  ])
  expect(folded.deviations.get('ref')).toEqual([])
  expect(folded.foldedInto.get('xa+')).toBe('0-502+')
})

test('a folded walk states no pass for its steps', () => {
  const graph = gfa({ alt: 'b0+,xa+,b1+,y+,b2+,za+,b3+' }, { xa: 1, za: 1 })
  const folded = foldTubeMap(
    {
      ...graph,
      paths: graph.paths!.map(stated => ({
        ...stated,
        refStarts: new Float64Array(stated.nodeIds.length),
      })),
    },
    50,
  )!
  expect(folded.graph.paths!.map(walk => walk.refStarts)).toEqual([
    undefined,
    undefined,
  ])
})

test('a deletion of sigma or more keeps its reference allele, which the deleting walk bypasses', () => {
  const folded = conserved(gfa({ del: 'b0+,x+,b1+,b2+,z+,b3+' }), 50)
  expect(names(folded.graph, 'ref')).toEqual(['0-201+', '201-301+', '301-502+'])
  expect(names(folded.graph, 'del')).toEqual(['0-201+', '301-502+'])
  expect(folded.cuts.get(201)).toBe('variant')
})

test('an insertion of sigma or more is one node for the walks that carry the same sequence', () => {
  const graph = gfa(
    {
      ins1: 'b0+,x+,b1+,big+,y+,b2+,z+,b3+',
      ins2: 'b0+,x+,b1+,big+,y+,b2+,z+,b3+',
    },
    { big: 300 },
  )
  const folded = conserved(graph, 50)
  const route = folded.graph.nodes.find(n => n.stable?.rank === 1)!
  expect(route.length).toBe(300)
  expect(route.depth).toBe(2)
  expect(names(folded.graph, 'ins1')).toEqual(['0-201+', route.id, '201-502+'])
  expect(folded.members.get(route.id)).toEqual(['big+'])
})

// Insertions after b1, each `p`, its walk's middle steps, then `q`
function insertions(
  middles: Record<string, string>,
  extra: Record<string, number>,
) {
  return gfa(
    Object.fromEntries(
      Object.entries(middles).map(([walk, middle]) => [
        walk,
        `b0+,x+,b1+,p+,${middle ? `${middle},` : ''}q+,y+,b2+,z+,b3+`,
      ]),
    ),
    { p: 100, q: 100, ...extra },
  )
}

const routesOf = (graph: Graph) => graph.nodes.filter(n => n.stable?.rank === 1)

test('insertions at one site that differ only by 1 bp variants are one box every carrier runs through', () => {
  const graph = insertions({ c1: 's1+', c2: 's2+', c3: '' }, { s1: 1, s2: 1 })
  const folded = foldTubeMap(graph, 50)!
  const [route, ...others] = routesOf(folded.graph)
  expect(others).toEqual([])
  expect(route!.depth).toBe(3)
  for (const walk of ['c1', 'c2', 'c3']) {
    expect(names(folded.graph, walk)).toEqual(['0-201+', route!.id, '201-502+'])
  }
  expect(folded.members.get(route!.id)).toEqual(['p+', 's1+', 'q+', 's2+'])
  expect(route!.length).toBe(201)
  expect(route!.lengthSpan).toEqual({ least: 200, most: 201 })
})

test('unrelated insertions at one site are a box each', () => {
  const graph = gfa(
    {
      c1: 'b0+,x+,b1+,p+,q+,y+,b2+,z+,b3+',
      c2: 'b0+,x+,b1+,u+,y+,b2+,z+,b3+',
    },
    { p: 100, q: 100, u: 200 },
  )
  const routes = routesOf(conserved(graph, 50).graph)
  expect(routes.map(r => r.length)).toEqual([200, 200])
  expect(routes.map(r => r.lengthSpan)).toEqual([undefined, undefined])
})

test('insertions at one site that differ by a stretch of the threshold or more are a box each', () => {
  const folded = foldTubeMap(
    insertions({ c1: 's1+', c2: 'v50+' }, { s1: 1, v50: 50 }),
    50,
  )!
  expect(routesOf(folded.graph).map(r => r.length)).toEqual([201, 250])
  const under = foldTubeMap(
    insertions({ c1: 's1+', c2: 'v49+' }, { s1: 1, v49: 49 }),
    50,
  )!
  expect(routesOf(under.graph).map(r => r.lengthSpan)).toEqual([
    { least: 201, most: 249 },
  ])
})

test('carriers of one box whose small differences add up to the threshold or more are captioned with their range', () => {
  const folded = foldTubeMap(
    gfa(
      {
        c1: 'b0+,x+,b1+,p+,q+,y+,b2+,z+,b3+',
        c2: 'b0+,x+,b1+,p+,v30+,q+,w30+,y+,b2+,z+,b3+',
      },
      { p: 100, q: 100, v30: 30, w30: 30 },
    ),
    50,
  )!
  const [route, ...others] = routesOf(folded.graph)
  expect(others).toEqual([])
  expect(route!.lengthSpan).toEqual({ least: 200, most: 260 })
  const caption = tubeMapPicture(
    tubeMapLayout(folded.graph)!.tubeMap!,
  ).nodes.find(n => n.name === route!.id)!.offReference!
  expect(
    lengthCaption(
      caption.bp,
      { width: 200, height: 14 },
      text => text.length,
      caption.least,
    ),
  ).toBe('200\u2013260 bp')
})

test('a detour read on the other strand is not the same detour', () => {
  const folded = foldTubeMap(
    insertions({ c1: 's1+', c2: 's1-' }, { s1: 1 }),
    50,
  )!
  expect(routesOf(folded.graph)).toHaveLength(1)
  const flipped = foldTubeMap(
    gfa(
      {
        c1: 'b0+,x+,b1+,p+,q+,y+,b2+,z+,b3+',
        c2: 'b0+,x+,b1+,q-,p-,y+,b2+,z+,b3+',
      },
      { p: 100, q: 100 },
    ),
    50,
  )!
  expect(routesOf(flipped.graph)).toHaveLength(2)
})

test('an inversion of sigma or more is its reference node read backwards', () => {
  const folded = conserved(gfa({ inv: 'b0+,x+,b1+,y-,b2+,z+,b3+' }), 50)
  const inv = folded.graph.paths!.find(p => p.name === 'inv')!
  expect(inv.nodeIds).toEqual(['0-201+', '201-301+', '301-502+'])
  const visits = folded.graph.pathVisits!.get('201-301')!
  expect(visits.map(v => [v.path, v.strand])).toEqual([
    ['ref', '+'],
    ['inv', '-'],
  ])
})

test('a smaller inversion folds, marked as one', () => {
  const folded = conserved(gfa({ inv: 'b0+,x-,b1+,y+,b2+,z+,b3+' }), 50)
  expect(folded.graph.nodes).toHaveLength(1)
  expect(folded.deviations.get('inv')).toEqual([
    { start: 100, end: 101, bp: 1, inverted: true },
  ])
})

const strandedSteps = (graph: Graph, walk: string) =>
  pathSteps(graph)[graph.paths!.findIndex(p => p.name === walk)]!.map(
    s => `${s.node.name}${s.strand}`,
  )

test('a walk stored in reverse folds as the same walk stored forward, read backwards', () => {
  const extra = { xa: 1, za: 1, ins: 80 }
  const folded = conserved(
    gfa(
      {
        fwd: 'b0+,xa+,b1+,ins+,b2+,za+,b3+',
        rev: 'b3-,za-,b2-,ins-,b1-,xa-,b0-',
      },
      extra,
    ),
    50,
  )
  const forward = strandedSteps(folded.graph, 'fwd')
  expect(forward).toEqual(['0-201+', 'r0+', '301-502+'])
  expect(strandedSteps(folded.graph, 'rev')).toEqual(
    forward.toReversed().map(s => s.replace('+', '-')),
  )
  expect(folded.graph.nodes).toHaveLength(4)
  expect(folded.deviations.get('rev')).toEqual(folded.deviations.get('fwd'))
  // each link of the two walks is one link
  expect(folded.graph.edges.filter(e => e.pathIds!.includes('fwd'))).toEqual(
    folded.graph.edges.filter(e => e.pathIds!.includes('rev')),
  )
})

test('a small inversion of a walk stored in reverse is marked, not the rest of it', () => {
  const folded = conserved(gfa({ rev: 'b3-,z-,b2-,y-,b1-,x+,b0-' }), 50)
  expect(strandedSteps(folded.graph, 'rev')).toEqual(['0-502-'])
  expect(folded.deviations.get('rev')).toEqual([
    { start: 100, end: 101, bp: 1, inverted: true },
  ])
})

test('an inversion of sigma or more with variants inside it is one node read backwards', () => {
  const inside = conserved(
    gfa({ inv: 'b0+,x+,b2-,ya-,b1-,z+,b3+' }, { ya: 99 }),
    150,
  )
  expect(strandedSteps(inside.graph, 'inv')).toEqual([
    '0-101+',
    '101-401-',
    '401-502+',
  ])
  expect(inside.deviations.get('inv')).toEqual([
    { start: 201, end: 301, bp: 99 },
  ])
})

test('an insertion of sigma or more inside an inversion is its node read backwards', () => {
  const folded = conserved(
    gfa(
      {
        fwd: 'b0+,x+,b1+,y+,ins+,b2+,z+,b3+',
        inv: 'b0+,x+,b2-,ins-,y-,b1-,z+,b3+',
      },
      { ins: 80 },
    ),
    50,
  )
  expect(strandedSteps(folded.graph, 'inv')).toEqual([
    '0-101+',
    '301-401-',
    'r0-',
    '101-301-',
    '401-502+',
  ])
  expect(strandedSteps(folded.graph, 'fwd')).toContain('r0+')
})

test('a small inversion with a variant inside it folds as one inversion', () => {
  const folded = conserved(
    gfa({ inv: 'b0+,x+,b2-,ya-,b1-,z+,b3+' }, { ya: 90 }),
    1000,
  )
  expect(strandedSteps(folded.graph, 'inv')).toEqual(['0-502+'])
  expect(folded.deviations.get('inv')).toEqual([
    { start: 101, end: 401, bp: 290, inverted: true },
  ])
  expect(folded.foldedInto.get('ya+')).toBe('0-502+')
})

test('a walk that stops short cuts the reference where it stops', () => {
  const folded = conserved(gfa({ short: 'b0+,x+,b1+' }), 50)
  expect(folded.cuts.get(201)).toBe('walk-end')
  expect(names(folded.graph, 'short')).toEqual(['0-201+'])
})

test("a small deletion across another walk's cut is cut too, so no walk skips a merged node", () => {
  const graph = gfa(
    {
      ins: 'b0+,x+,big+,b1+,y+,b2+,z+,b3+',
      del: 'b0+,y+,b2+,z+,b3+',
    },
    { b1: 10, big: 300 },
  )
  const folded = conserved(graph, 50)
  expect(folded.cuts.get(101)).toBe('variant')
  expect(folded.cuts.get(100)).toBe('overlap')
  expect(folded.cuts.get(111)).toBe('overlap')
  expect(names(folded.graph, 'del')).toEqual(['0-100+', '111-412+'])
})

test("a small variant over an allele another walk's cuts end is its own node, not a skip", () => {
  const replaced = conserved(
    gfa(
      {
        small: 'b0+,x+,b1+,ya+,b2+,z+,b3+',
        big: 'b0+,x+,b1+,ins+,b2+,z+,b3+',
      },
      { y: 30, ya: 30, ins: 1000 },
    ),
    50,
  )
  expect(replaced.deviations.get('small')).toEqual([])
  expect(names(replaced.graph, 'small')).toHaveLength(3)
  const deleted = conserved(
    gfa(
      { del: 'b0+,x+,b1+,b2+,z+,b3+', big: 'b0+,x+,b1+,ins+,b2+,z+,b3+' },
      { y: 30, ins: 1000 },
    ),
    50,
  )
  expect(deleted.deviations.get('del')).toEqual([])
  expect(names(deleted.graph, 'del')).toHaveLength(2)
})

test('a walk off the reference has its node at a finite position', () => {
  const folded = foldTubeMap(gfa({ off: 'q+,r+' }, { q: 500, r: 500 }), 50)!
  expect(folded.graph.nodes.every(n => Number.isFinite(n.stable!.start))).toBe(
    true,
  )
})

test('lengths survive folding on a real cut, at every sigma', () => {
  const text = fs.readFileSync(
    path.join(__dirname, '../../test_data/cactus/cactus_240_280.gfa'),
    'utf8',
  )
  const graph = loadGraph(text, 'cactus', { referencePath: 'ref' })
  for (const sigma of [1, 2, 5, 50, 1000]) {
    const folded = conserved(graph, sigma)
    expect(tubeMapLayout(folded.graph)?.tubeMap).toBeDefined()
  }
})

test("a folded variant marks its walk's tube at its bp through the box", () => {
  const graph = gfa({ alt: 'b0+,xa+,b1+,y+,b2+,za+,b3+' }, { xa: 1, za: 1 })
  const folded = foldTubeMap(graph, 50)!
  const drawing = tubeMapLayout(folded.graph)!.tubeMap!
  const { layout } = drawing
  const box = layout.nodes[layout.nodeMap.get('0-502+')!]!
  const alt = layout.tracks.find(t => t.name === 'alt')!
  const at = (bp: number) => box.x + (bp / 502) * box.pixelWidth
  const marks = deviationMarks(drawing, folded.deviations)
  expect(marks).toHaveLength(2)
  for (const [i, bp] of [100, 401].entries()) {
    expect(marks[i]!.x0).toBeCloseTo(at(bp))
    expect(marks[i]!.x1).toBeCloseTo(at(bp + 1))
    expect(marks[i]!.y).toBe(alt.path.find(s => s.node !== null)!.y)
    expect(marks[i]!.height).toBe(alt.width)
  }
})

test('a bundled tube marks the variants of every walk it stands for, once each', () => {
  const graph = gfa(
    {
      a: 'b0+,xa+,b1+,y+,b2+,z+,b3+',
      c: 'b0+,x+,b1+,y+,b2+,za+,b3+',
      d: 'b0+,xa+,b1+,y+,b2+,z+,b3+',
    },
    { xa: 1, za: 1 },
  )
  const folded = foldTubeMap(graph, 50)!
  const bundled = bundleRoutes(folded.graph)
  expect(bundled.paths!.find(p => p.name === 'a')!.members).toEqual([
    'a',
    'c',
    'd',
  ])
  const drawing = tubeMapLayout(bundled)!.tubeMap!
  const tube = drawing.layout.tracks.find(t => t.name === 'a')!
  const marks = deviationMarks(drawing, folded.deviations)
  expect(marks).toHaveLength(2)
  expect(
    marks.every(m => m.y === tube.path.find(s => s.node !== null)!.y),
  ).toBe(true)
})

test('auto folds a tube map no further than its width needs: none where every column fits, else the smallest threshold whose columns do', () => {
  const text = fs.readFileSync(
    path.join(__dirname, '../../test_data/hprc_hbb.gfa'),
    'utf8',
  )
  const graph = loadGraph(text, 'hbb')
  // the walks vary at far fewer sites than the cut is chopped at
  const columns = foldTubeMap(graph, 1)!.graph.nodes.length
  expect(columns).toBeLessThan(graph.nodes.length / 2)
  const roomy = columns * TUBE_MAP_COLUMN_PX
  expect(autoTubeMapFold(graph, roomy)).toBeUndefined()
  const folded = autoTubeMapFold(graph, roomy - 1)!
  expect(folded.threshold).toBe(3)
  expect(folded.graph.nodes.length * TUBE_MAP_COLUMN_PX).toBeLessThan(roomy)
  // too narrow for any, the largest threshold
  expect(autoTubeMapFold(graph, 1)!.threshold).toBe(1000)
})

test("a spec's auto fold under a tube map folds by the figure's width, and a number folds at it", () => {
  const text = fs.readFileSync(
    path.join(__dirname, '../../test_data/hprc_hbb.gfa'),
    'utf8',
  )
  const graph = loadGraph(text, 'hbb')
  const spec = (threshold: number | 'auto', width: number) => ({
    layout: { mode: 'tubemap' as const },
    transform: [{ type: 'fold' as const, threshold }],
    width,
  })
  const wide = foldTubeMap(graph, 1)!.graph.nodes.length * TUBE_MAP_COLUMN_PX
  expect(specTubeMapFold(graph, spec('auto', wide))).toBeUndefined()
  expect(specTubeMapFold(graph, spec('auto', 800))?.threshold).toBe(3)
  expect(specTubeMapFold(graph, spec(50, wide))?.threshold).toBe(50)
  expect(specTubeMapFold(graph, spec(0, 800))).toBeUndefined()
  expect(
    specTubeMapFold(graph, { ...spec('auto', 800), layout: { mode: 'force' } }),
  ).toBeUndefined()
})

test('a fold has each walk where it is on its own contig', () => {
  const graph = loadGraph(
    [
      'H\tVN:Z:1.1',
      ...['a', 'c', 'd', 'x'].map(id => `S\t${id}\t*\tLN:i:4000`),
      'S\tb\t*\tLN:i:10',
      'L\ta\t+\tb\t+\t0M',
      'L\tb\t+\tc\t+\t0M',
      'L\ta\t+\tc\t+\t0M',
      'L\tc\t+\tx\t+\t0M',
      'L\tx\t+\td\t+\t0M',
      'L\tc\t+\td\t+\t0M',
      'W\tREF\t0\tchr1\t50000\t62010\t>a>b>c>d',
      'W\tS1\t1\tctg\t900000\t916010\t>a>b>c>x>d',
      'W\tS2\t1\tctg\t700000\t716010\t<d<x<c<b<a',
    ].join('\n'),
    'g',
    { referencePath: 'REF#0#chr1' },
  )
  const startsAt = (g: typeof graph, node: string) =>
    Object.fromEntries(
      (g.pathVisits?.get(node) ?? []).map(visit => [visit.path, visit.start]),
    )
  const fold = foldTubeMap(graph, 1000)!
  const cut = startsAt(graph, 'x')
  expect(cut).toEqual({ 'S1#1#ctg': 908_010, 'S2#1#ctg': 704_000 })
  const box = (id: string) =>
    fold.graph.nodes.find(
      n =>
        n.id === fold.foldedInto.get(graph.nodes.find(m => m.name === id)!.id),
    )!.name
  expect(startsAt(fold.graph, box('x'))).toEqual(cut)
  expect(startsAt(fold.graph, box('d'))).toEqual(startsAt(graph, 'd'))
})

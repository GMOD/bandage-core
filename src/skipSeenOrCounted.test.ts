import { hostedTables } from '../test_data/hosted/hostedTables'
import { deletionDrawing, deletionEdges } from './deletionEdges'
import { figureScene } from './figureScene'
import { gfaGraph } from './gfa/gfaTables'
import { layoutEngine } from './layoutEngines'
import { SMALL_SITE_PX, SMALL_SITE_TUBES, foldedUnderBp } from './levelOfDetail'
import { anchorGraph } from './pathAnchoring'
import { fitTransform, forceLayout, loadGraph } from './pipeline'
import { EDGE_DEFAULT_COLOR, buildGeometry } from './renderer/GeometryBuilder'
import { layoutGeometryInputs } from './renderer/geometryInputs'
import { drawnSpec } from './renderer/specFixtures.fixture'
import { axisScaleOf } from './viewport'

import type { DeletionEdge } from './deletionEdges'
import type { GraphSpec } from './grammar/spec'
import type { SmallSites } from './levelOfDetail'
import type { RenderBatch } from './renderer/types'
import type { NodeSegment } from './types'

const byWalks: GraphSpec = {
  nodes: {
    encoding: { strokeWidth: { field: 'depth', scale: { type: 'linear' } } },
  },
  links: {
    encoding: { strokeWidth: { field: 'depth', scale: { type: 'linear' } } },
  },
}

const BY_WALKS_TO_6_PX: GraphSpec['links'] = {
  encoding: {
    strokeWidth: { field: 'depth', scale: { type: 'linear', range: [1, 6] } },
  },
}

const bases = (bp: number) => 'A'.repeat(bp)
const FLANK = 40_000
const MODES: SmallSites[] = ['hidden', 'nodes']

// 8 haplotypes beside the reference, `carriers` of them skipping r2, whose
// middle the layout lays `bow` units off the line between its ends
function site(bp: number, carriers: number, bow: number) {
  const graph = anchorGraph(
    gfaGraph(
      [
        `S\tr1\t${bases(FLANK)}`,
        `S\tr2\t${bases(bp)}`,
        `S\tr3\t${bases(FLANK)}`,
        'L\tr1\t+\tr2\t+\t0M',
        'L\tr2\t+\tr3\t+\t0M',
        'L\tr1\t+\tr3\t+\t0M',
        `W\tref\t0\tchr\t0\t${2 * FLANK + bp}\t>r1>r2>r3`,
        ...Array.from(
          { length: 8 },
          (_, i) =>
            `W\th${i}\t1\tchr\t0\t*\t${i < carriers ? '>r1>r3' : '>r1>r2>r3'}`,
        ),
      ].join('\n'),
    ),
    'ref',
  )
  const positions: Record<string, NodeSegment[]> = {
    'r1+': [
      { x: 0, y: 0 },
      { x: FLANK, y: 0 },
    ],
    'r2+': [
      { x: FLANK, y: 0 },
      { x: FLANK + bp / 2, y: bow },
      { x: FLANK + bp, y: 0 },
    ],
    'r3+': [
      { x: FLANK + bp, y: 0 },
      { x: 2 * FLANK + bp, y: 0 },
    ],
  }
  return { graph, positions }
}

// each skip of a drawing as the drawing accounts for it: drawn as its arch
// over the nodes, or folded as too small, under the fold's threshold
function accountOf(batch: RenderBatch, skips: DeletionEdge[]) {
  const fold = batch.collapsed
  const folded = new Set([
    ...(fold?.shortSkips.keys() ?? []),
    ...(fold?.sites ?? []).flatMap(s => (s.nodes.length === 0 ? s.edges : [])),
  ])
  const under = fold
    ? foldedUnderBp({
        sites: fold.sites,
        pxPerBp: fold.pxPerBp,
        smallPx: fold.smallPx,
        shortSkips: fold.shortSkips,
        ...(fold.belowBp === undefined ? {} : { belowBp: fold.belowBp }),
      })
    : 0
  return skips.map(d => {
    const run = batch.edgeCurveRuns.get(d.edgeIndex)
    const stroke = run ? batch.edgeCurves[run.start] : undefined
    return {
      at: `${d.refName}:${d.start}`,
      bp: d.bp,
      arched: stroke?.skip === true && stroke.arch === true,
      counted: folded.has(d.edgeIndex),
      under,
    }
  })
}

// the hosted HPRC walks' cut of chr2:90,391,794-90,397,920 with eight
// haplotypes, as graph-walks reads it
function hostedWindow() {
  const { refName, tables } = hostedTables('sv-mul-1k-10k')
  return loadGraph(tables, refName, { referencePath: 'GRCh38' })
}

describe('every skip is drawn as its arch over the nodes or folded as too small, never neither and never both', () => {
  test.each([0, 1.5, 2.5])(
    'a 475 bp skip whose skipped node bows %d px off its chord, at every span from 2 to 19 px, every share of walks and either small-sites mode',
    bowPx => {
      for (const smallSites of MODES) {
        for (const carriers of [1, 3, 5, 7]) {
          for (const px of [2, 2.9, 3.1, 4, 4.9, 5.1, 6, 8, 12, 17, 19]) {
            const scale = px / 475
            const { graph, positions } = site(475, carriers, bowPx / scale)
            const drawing = deletionDrawing(graph, deletionEdges(graph), true)
            const batch = buildGeometry({
              ...layoutGeometryInputs({ nodePositions: positions }, drawing),
              graph,
              nodeById: new Map(graph.nodes.map(n => [n.id, n])),
              spec: drawnSpec(graph, {
                ...byWalks,
                sites: { small: { show: smallSites === 'nodes' } },
              }),
              axis: { scaleX: scale, scaleY: scale },
            })
            const [skip] = accountOf(batch, drawing.shown)
            expect({
              smallSites,
              carriers,
              px,
              counted: skip!.counted,
            }).toEqual({ smallSites, carriers, px, counted: !skip!.arched })
            expect(skip!.arched || skip!.under > 475).toBe(true)
          }
        }
      }
    },
  )

  test("on the hosted HPRC walks at chr2:90,391,794-90,397,920, laid by FMMM, its nodes thin enough that the fold's limit is SMALL_SITE_PX, fitted to 1090 x 329 px and zoomed in twice and four times, in either small-sites mode, with links one width or by walks, where each counted short skip keeps its plain link under the nodes", async () => {
    const graph = hostedWindow()
    const pane = { width: 1090, height: 329 }
    const { result: layout } = await forceLayout(
      graph,
      { layout: { engine: 'fmmm' } },
      layoutEngine,
      pane,
    )
    // a skip reads as an arch from three times its stroke (archless), so as
    // thick as its walks some draw as plain links at each zoom, and as thin as a
    // link is by default fewer do, or none
    const shortSkips = { oneWidth: 0, byWalks: 0 }
    for (const [smallSites, drawnLinks] of MODES.flatMap(mode =>
      [undefined, BY_WALKS_TO_6_PX].map(l => [mode, l] as const),
    )) {
      const scene = figureScene(graph, layout, {
        spec: {
          ...(drawnLinks && { links: drawnLinks }),
          nodes: {
            encoding: {
              strokeWidth: { value: SMALL_SITE_PX / SMALL_SITE_TUBES },
            },
          },
          sites: { small: { show: smallSites === 'nodes' } },
        },
      })
      const fit = fitTransform(scene.bounds, pane.width, pane.height, false)!
      expect(scene.drawnDeletions.shown).toHaveLength(32)
      for (const zoom of [1, 2, 4]) {
        const batch = scene.geometry(
          undefined,
          axisScaleOf(zoom * fit.scale, false),
        )
        const skips = accountOf(batch, scene.drawnDeletions.shown)
        expect(skips.filter(s => s.arched === s.counted)).toEqual([])
        expect(skips.filter(s => s.counted && s.bp >= s.under)).toEqual([])
        const short = batch.collapsed?.shortSkips.size ?? 0
        expect(short).toBeGreaterThan(drawnLinks ? 0 : -1)
        shortSkips[drawnLinks ? 'byWalks' : 'oneWidth'] += short
        expect(
          Array.from(batch.collapsed?.shortSkips.keys() ?? []).filter(edge => {
            const run = batch.edgeCurveRuns.get(edge)
            const stroke = run ? batch.edgeCurves[run.start] : undefined
            return !stroke || stroke.skip === true || stroke.along === true
          }),
        ).toEqual([])
      }
    }
    expect(shortSkips.oneWidth).toBeLessThan(shortSkips.byWalks)
  }, 120_000)
})

test.each([40, 60])(
  'with walks a skip spanning %d px is one unbroken stroke in link ink, as thick as a link of its walks, with its head in link ink',
  px => {
    const scale = px / 475
    const { graph, positions } = site(475, 3, 0)
    const drawing = deletionDrawing(graph, deletionEdges(graph), true)
    const batch = buildGeometry({
      ...layoutGeometryInputs({ nodePositions: positions }, drawing),
      graph,
      nodeById: new Map(graph.nodes.map(n => [n.id, n])),
      spec: drawnSpec(graph, byWalks),
      axis: { scaleX: scale, scaleY: scale },
    })
    const [skip] = drawing.shown
    const run = batch.edgeCurveRuns.get(skip!.edgeIndex)!
    const strokes = batch.edgeCurves.slice(run.start, run.start + run.count)
    expect(strokes).toHaveLength(1)
    expect(strokes[0]).toMatchObject({
      skip: true,
      arch: true,
      color: EDGE_DEFAULT_COLOR,
    })
    const link = batch.edgeCurveRuns.get(
      graph.edges.findIndex(e => e.from === 'r1+' && e.to === 'r2+'),
    )!
    expect(strokes[0]!.thickness).toBeLessThan(
      batch.edgeCurves[link.start]!.thickness,
    )
    const heads = batch.arrowRuns.get(skip!.edgeIndex)
    for (
      let i = heads?.start ?? 0;
      i < (heads ? heads.start + heads.count : 0);
      i++
    ) {
      expect(batch.arrows[i]!.color).toBe(EDGE_DEFAULT_COLOR)
    }
  },
)

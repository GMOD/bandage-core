import { bubbleHalos } from './bubbles/bubbleHalos'
import { bubblesFromGraph } from './bubbles/bubblesFromGraph'
import { deletionDrawing, deletionEdges } from './deletionEdges'
import { facetCells, facetSettingOf } from './facetGrid'
import { parseRegion } from './gbzCut'
import { fallbackOf } from './grammar/fallbacks.ts'
import { graphSpecOf } from './grammar/read'
import {
  resolveGraphSpec,
  walkLayerOf,
  walkNamesMatched,
  walkSpecOf,
} from './grammar/resolve'
import { FACET_BY } from './grammar/spec'
import { FIT_PADDING } from './layout/fitAssumptions'
import { walkRowGuides, wholeRowShifts } from './layout/walkRowAlign'
import { walkRowsExtent } from './layout/walkRowLayout'
import { firstRowLinks } from './layout/walkRowLinks'
import { partLinks } from './layout/walkRowPaint'
import { countLanes } from './nodeWidths'
import { walkNamed } from './pathAnchoring.ts'
import { pathLegend, walkLabelsOf } from './pathColors'
import { drawingBounds, fitTransform } from './pipeline'
import { readAgainstReference } from './readAgainstReference'
import { referenceNameOf } from './reference'
import {
  buildGeometry,
  pathPaletteOf,
  straightLayout,
} from './renderer/GeometryBuilder'
import { layoutGeometryInputs } from './renderer/geometryInputs'
import { graphPaint } from './renderer/graphPaint'
import { threadLayers, threadPicks } from './threadFold'
import { weakMemo } from './util/weakMemo'
import { facetLifts, walkLift } from './walkHighlight'
import { walkKey } from './walkKey'

import type { FigureOptions } from './figure'
import type { GraphSpec, ResolvedGraphSpec } from './grammar/spec'
import type { ReadoutFit } from './layout/walkRowLayout'
import type { Bounds } from './pipeline'
import type { RenderBatch } from './renderer/types'
import type { Graph, LayoutResult } from './types'
import type { AxisScale } from './util/geometry'
import type { WalkLayer } from './walkEncoding.ts'
import type { LiftedWalk, WalkLift } from './walkHighlight'

export type FigureSceneOptions = Pick<
  FigureOptions,
  'spec' | 'walkRows' | 'walkRowPitch' | 'view' | 'genes'
>

// The window a spec's data was cut for, which the anchored layouts and the
// position ramp span
export const figureRegion = (spec: { data?: { region?: string } }) =>
  spec.data?.region ? parseRegion(spec.data.region) : undefined

export function shownGenes<G extends { name: string }>(
  genes: readonly G[] | undefined,
  spec: Pick<ResolvedGraphSpec, 'genes'>,
) {
  const names = spec.genes?.data?.names
  return spec.genes?.show === false || !genes
    ? []
    : names
      ? genes.filter(gene => names.includes(gene.name))
      : [...genes]
}

// What only the figure can say a stated key went without: its layout's axis,
// a host's view and walk rows, the passes a lifted walk makes and the genes
// it was handed
function figureFallbacks(
  stated: GraphSpec,
  graph: Graph,
  layout: LayoutResult,
  o: FigureSceneOptions,
  lift: WalkLift | undefined,
) {
  const facetField = stated.facet?.field
  const genes = o.genes?.map(gene => gene.name)
  const colorField = stated.genes?.encoding?.color?.field
  const autoFold = (stated.transform ?? []).findIndex(
    step => step.type === 'fold' && step.threshold === 'auto',
  )
  return [
    ...(autoFold >= 0 && !o.view && graph.autoFoldShortfall !== undefined
      ? [
          fallbackOf(
            stated,
            `transform[${autoFold}]`,
            'fold-nothing',
            `folds nothing: ${graph.autoFoldShortfall}, with no host's zoom to set it`,
          ),
        ]
      : []),
    ...(stated.genes?.data?.names !== undefined && genes === undefined
      ? [
          fallbackOf(
            stated,
            'genes.data.names',
            'needs-genes',
            'picks among the genes a figure is handed beside its spec, and it was handed none',
          ),
        ]
      : []),
    ...(colorField !== undefined &&
    colorField !== 'gene' &&
    genes !== undefined &&
    !o.genes?.some(gene => gene.fields?.[colorField] !== undefined)
      ? [
          fallbackOf(
            stated,
            'genes.encoding.color.field',
            'column-unheld',
            `names ${colorField}, which no gene read has, so every gene draws as one with no value`,
          ),
        ]
      : []),
    ...(stated.frame === 'view' && !o.view
      ? [
          fallbackOf(
            stated,
            'frame',
            'needs-view',
            "frames a host's pane, which a figure draws at the view transform the host passes beside the spec as `view`: fitted to the cut",
            'cut',
          ),
        ]
      : []),
    ...(facetField !== undefined &&
    !o.walkRows &&
    !FACET_BY.some(field => field === facetField)
      ? [
          fallbackOf(
            stated,
            'facet.field',
            'needs-walk-rows',
            "is a sample table column, which sections a host's walk rows: a figure that draws nodes splits by walk or sample, so one drawing",
          ),
        ]
      : []),
    ...(stated.axis?.show === true && !layout.referenceAxis
      ? [
          fallbackOf(
            stated,
            'axis.show',
            'needs-reference-axis',
            'draws a scale bar where x is reference bp, which it is not in this layout',
            false,
          ),
        ]
      : []),
    ...(stated.walks ?? []).flatMap((walk, i) => {
      const found = lift?.walks.find(
        lifted => lifted.name === walk.name,
      )?.walkPasses
      const made = found?.passes.length
      return (walk.passes ?? []).flatMap((pass, j) =>
        made !== undefined && 'pass' in pass && pass.pass >= made
          ? [
              fallbackOf(
                stated,
                `walks[${i}].passes[${j}]`,
                'pass-unmatched',
                `is past the ${made} passes the walk makes, numbered from 0`,
              ),
            ]
          : found?.stated && found.passes[j]?.steps === 0
            ? [
                fallbackOf(
                  stated,
                  `walks[${i}].passes[${j}]`,
                  'pass-unmatched',
                  'takes no step of the walk',
                ),
              ]
            : [],
      )
    }),
    ...(stated.genes?.data?.names ?? []).flatMap((name, i) =>
      genes === undefined || genes.includes(name)
        ? []
        : [
            fallbackOf(
              stated,
              `genes.data.names[${i}]`,
              'gene-unmatched',
              "names no gene read on the graph's reference: none drawn for it",
            ),
          ],
    ),
  ]
}

function readsBackwards(graph: Graph, lift: WalkLift | undefined) {
  const against = readAgainstReference(graph)
  return !!lift?.walks.some(walk =>
    Array.from(walk.backwards).some(([id, turns]) =>
      turns.includes(!against.has(id)),
    ),
  )
}

// threads.reversed 'step' under FMMM, which bends the reference, so no run
// read backwards gets a step
function stepUnderFmmm(
  stated: GraphSpec,
  spec: ResolvedGraphSpec,
  graph: Graph,
  lift: WalkLift | undefined,
) {
  return spec.threads?.reversed === 'step' &&
    !straightLayout(spec, graph) &&
    readsBackwards(graph, lift)
    ? [
        fallbackOf(
          stated,
          'threads.reversed',
          'step-undrawn',
          'draws no step under FMMM, which bends the reference: lanes read backwards keep their heads',
          'heads',
        ),
      ]
    : []
}

/**
 * threads.reversed 'step' where a run read backwards got no step in a layout
 * that holds the reference straight: the drawn batches still carry its lane's
 * heads. Named once, beside any fallback the scene already took for the key
 */
export function stepUndrawn(
  spec: ResolvedGraphSpec,
  batches: readonly RenderBatch[],
  fallbacks: readonly { path: string }[],
) {
  return spec.threads?.reversed === 'step' &&
    !fallbacks.some(({ path }) => path === 'threads.reversed') &&
    batches.some(batch =>
      batch.arrows.some(
        head => head.walk !== undefined && head.against === true && !head.step,
      ),
    )
    ? [
        fallbackOf(
          spec,
          'threads.reversed',
          'step-undrawn',
          'draws no step over a run read backwards that has no clear side, is drawn too short or lies on a contig the other way round: its lane keeps its heads',
          'heads',
        ),
      ]
    : []
}

const LEAST_PANE_PX = 160
const NO_LIFT = {}

// What figureSvg and figureData both draw from: the spec as resolved on the
// graph, the fit's bounds, the lifted walks and their facet panels, and the
// geometry of one panel
export function figureScene(
  graph: Graph,
  layout: LayoutResult,
  o: FigureSceneOptions,
  rowsFit?: ReadoutFit,
) {
  const given = graphSpecOf(o.spec ?? {})
  const heldNames = (graph.paths ?? []).flatMap(path => [
    path.name,
    ...(path.members ?? []),
  ])
  const named = given.walks?.map(walk => ({
    ...walk,
    name: walkNamed(heldNames, walk.name).walk ?? walk.name,
  }))
  const threads = graph.threadFold
    ? threadLayers(graph, (named ?? []).map(walkLayerOf))
    : undefined
  const statedWalk = (layer: WalkLayer) =>
    named?.find(walk => walk.name === (layer.picked?.[0] ?? layer.walk))
  const threaded = threads
    ? {
        ...given,
        walks: threads.map(layer => ({
          ...(statedWalk(layer) ?? walkSpecOf(layer)),
          name: layer.walk,
        })),
      }
    : given
  const stated = threaded.walks
    ? {
        ...threaded,
        walks: walkNamesMatched(threaded.walks, graph).walks,
      }
    : threaded
  const resolved = resolveGraphSpec(stated, graph)
  const { spec } = resolved
  const region = figureRegion(spec)
  const rows = o.walkRows
  const rowLinks = rows && partLinks(rows, spec.rows)
  const allRows = rows && [rows.reference, ...rows.rows]
  const rowShifts =
    allRows && rowLinks && spec.rows?.align === 'shared'
      ? wholeRowShifts(
          walkRowGuides(allRows, rowLinks, firstRowLinks(allRows)),
          allRows,
        )
      : undefined
  const bounds = drawingBounds(layout, {
    region: spec.frame === 'drawing' ? undefined : region,
    extent:
      rows && layout.extent
        ? walkRowsExtent(rows, o.walkRowPitch, rowsFit, rowShifts)
        : undefined,
  })
  const nodeById = new Map(graph.nodes.map(node => [node.id, node]))
  const paint = graphPaint(spec, graph)
  const drawnDeletions = deletionDrawing(
    graph,
    layout.tubeMap ? [] : deletionEdges(graph),
    spec.deletions?.show,
  )
  const walkNames = (spec.walks ?? []).map(w => w.name)
  const lift = layout.tubeMap
    ? undefined
    : walkLift(graph, spec, threads && threadPicks(threads))
  const fallbacks = [
    ...resolved.fallbacks,
    ...figureFallbacks(stated, graph, layout, o, lift),
    ...stepUnderFmmm(stated, spec, graph, lift),
  ]
  const facet = facetSettingOf(spec.facet)
  const panels =
    facet.field && lift && lift.walks.length > 1
      ? facetLifts(graph, lift, stated)
      : undefined
  const facets =
    facet.field && panels
      ? {
          panels,
          place: facetCells(
            panels.map(p => p.walks[0]!.name),
            facet.field,
            facet.sort,
          ),
        }
      : undefined
  const drawPaths = spec.paths?.show === true && !rows && !layout.tubeMap
  const geometrySpec =
    drawPaths === (spec.paths?.show === true)
      ? spec
      : { ...spec, paths: { ...spec.paths, show: false } }
  const legend = graph.paths?.length ? pathLegend(graph.paths) : []
  const labels = walkLabelsOf(legend)
  const palette = drawPaths ? pathPaletteOf(graph) : undefined
  // each path paths.show stripes, as the key names it, and its stripes' ink
  const stripedPaths = palette
    ? legend.map(({ name, label }, i) => ({
        name,
        label,
        ink:
          palette.pathColorByIndex[palette.pathIndexByName.get(name) ?? i] ?? 0,
      }))
    : []
  const halos =
    spec.bubbles?.show && !layout.tubeMap && !rows
      ? bubbleHalos(graph, bubblesFromGraph(graph), layout.nodePositions)
      : []
  // how far a band of lanes as wide as their counts reaches past the pads a
  // node's own width fits in
  const laneReach = Math.max(
    0,
    (countLanes(lift?.walks ?? [])?.band ?? 0) - FIT_PADDING,
  )
  const referenceName = referenceNameOf(graph, region, spec.labels?.reference)
  const reference = lift?.referenceDomain && {
    ...lift.referenceDomain,
    name: referenceName,
  }
  // a figure sizes its pane by the ink it then draws, at the one scale
  const lastBuilt = weakMemo<object, RenderBatch>()
  return {
    spec,
    region,
    paint,
    bounds,
    rowLinks,
    rowShifts,
    nodeById,
    drawnDeletions,
    walkNames,
    lift,
    drawPaths,
    stripedPaths,
    halos,
    laneReach,
    // the px a pane `width` wide is tall to hold the drawing at its fit and
    // no more, `past` of them for ink past its nodes, from LEAST_PANE_PX to
    // the `room` there is
    fittedHeight: (width: number, room: number, past = 0) => {
      const usable = width - 2 * FIT_PADDING
      const drawn =
        layout.pixelRows || !(bounds.w > 0)
          ? bounds.h
          : (bounds.h * usable) / bounds.w
      // a level reference has no height, and a pane all pads fits nothing
      const held = Math.max(1, drawn) + 2 * (FIT_PADDING + laneReach) + past
      return Math.max(LEAST_PANE_PX, Math.min(room, Math.ceil(held)))
    },
    fallbacks,
    facet,
    facets,
    labelOf: (name: string) => labels.get(name) ?? name,
    referenceName,
    walkReference: reference,
    keyText: (walk: LiftedWalk) => {
      const key = walkKey(walk, reference, 'print')
      return { note: key.gaps, scale: key.scale }
    },
    // `viewportBounds` where only what lies in them is to be drawn
    geometry: (
      highlight: WalkLift | undefined,
      axis: AxisScale,
      viewportBounds?: Bounds,
    ) =>
      lastBuilt(
        highlight ?? NO_LIFT,
        [axis.scaleX, axis.scaleY, viewportBounds],
        () =>
          buildGeometry({
            ...layoutGeometryInputs(layout, drawnDeletions, {
              drawsRows: !!rows,
            }),
            graph,
            nodeById,
            spec: geometrySpec,
            highlight,
            axis,
            viewportBounds,
          }),
      ),
  }
}

interface FigureBounds {
  minX: number
  minY: number
  w: number
  h: number
}

const centringOffset = (pane: number, least: number, extent: number) =>
  Number.isFinite(least) && Number.isFinite(extent)
    ? pane / 2 - least - extent / 2
    : 0

const centredUnscaled = (
  bounds: FigureBounds,
  width: number,
  height: number,
) => ({
  scale: 1,
  translateX: centringOffset(width, bounds.minX, bounds.w),
  translateY: centringOffset(height, bounds.minY, bounds.h),
})

export function figureFit(
  bounds: FigureBounds,
  width: number,
  height: number,
  pixelRows: boolean,
  padding?: Parameters<typeof fitTransform>[4],
) {
  return (
    fitTransform(bounds, width, height, pixelRows, padding) ??
    centredUnscaled(bounds, width, height)
  )
}

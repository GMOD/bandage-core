import { el, elOf } from '../el'
import { walkLaneWidthPx } from '../nodeWidths'
import { abgrHex, hexAbgr, mixAbgr, packAbgr } from '../renderer/colorBits'
import { LINE_CASING_PX } from '../renderer/walkLanes'
import { distanceToSegment, polylinePx, svgPath } from '../util/geometry'
import { groupBy, pushAll } from '../util/groups'
import { maxOf, minOf } from '../util/minMax'
import { partitionPoint } from '../util/partitionPoint'

import type { El } from '../el'
import type { RenderBatch } from '../renderer/types'
import type { NodeSegment } from '../types'
import type { AxisScale } from '../util/geometry'
import type { GeneColors } from './geneColor'
import type { GeneModel, GenePin } from './genePins'

// Each exon outlined in the gene track's CDS colour: a rounded box round the
// stretch of node that carries it, clear of the node's ink, so the node keeps
// its colour inside and an exon on a faded node reads as well as one on a
// lane. One drawing for every host: the plugin renders it as React, panbandage
// as DOM, a figure as markup.

/**
 * The gold of the exon outlines
 *
 * @category Genes and variants
 */
export const EXON_COLOR = '#daa520'
export const EXON_INK = hexAbgr(EXON_COLOR)
const EXON_GAP_PX = 1
/**
 * The px width of an exon outline's line
 *
 * @category Genes and variants
 */
export const EXON_LINE_PX = 2
// how far an outline reaches past its node's ink
export const EXON_RIM_PX = EXON_GAP_PX + EXON_LINE_PX

interface ExonBox {
  d: string
  hole: string
  inner: number
  // the line `hole` is the path of, in layout units
  line: NodeSegment[]
}

// One run of exon as it is coloured: outlined as one box, or filled node by
// node, so that the fill is as wide as the ink under it
interface ExonRun extends ExonBox {
  px: number
  // the run at its narrowest node's width, then each node wider than that
  fills: ExonBox[]
}

export interface ExonStretch {
  key: string
  // the stretch's path, in whatever units the tree is drawn in
  d: string
  // where the outline ends flat, the path of what it leaves open inside, short
  // of `d` by a line's width at each end
  hole?: string
  // the width the outline clears, in px: the node's ink and a gap round it
  inner: number
  gene: GeneModel
  onReference: boolean
  nodeId: string
  // the stretches the path draws, in layout units, which the key reads
  stretches: NodeSegment[][]
  // each run of `d` on its own, where the outline ends flat
  runs?: ExonRun[]
}

interface ExonLift {
  nodeIds: ReadonlySet<string>
  walks: readonly unknown[]
  wide?: ReadonlyMap<string, number>
}

// The width of ink an outline clears on a node: the node's, or the lifted
// lanes on it where wider, as many as the lift plans to ease across it
export const exonInkPx =
  (halfWidthPx: (nodeId: string) => number, lift?: ExonLift) =>
  (nodeId: string) => {
    const own = halfWidthPx(nodeId) * 2
    const lanes = lift?.wide?.get(nodeId) ?? lift?.walks.length ?? 0
    return lift?.nodeIds.has(nodeId)
      ? Math.max(own, lanes * walkLaneWidthPx(own, lift.walks.length))
      : own
  }

// The px width each exon outline clears on a node: its ink, the lifted lanes
// on it where wider, and a gap round them
export function exonInnerPx(
  halfWidthPx: (nodeId: string) => number,
  lift?: ExonLift,
) {
  const inkPx = exonInkPx(halfWidthPx, lift)
  return (nodeId: string) => inkPx(nodeId) + 2 * EXON_GAP_PX
}

const gapPx = (
  a: NodeSegment,
  b: NodeSegment,
  { scaleX, scaleY }: Pick<AxisScale, 'scaleX' | 'scaleY'>,
) => Math.hypot((b.x - a.x) * scaleX, (b.y - a.y) * scaleY)

// Exons closer on screen than this are outlined as one: their outlines' lines
// would touch, or leave less than a line's width between them
const JOIN_PX = 3 * EXON_LINE_PX
// A run shorter on screen than this shows too little of the node inside its
// outline to read as a box, and is opened to it about its middle, so every
// exon reads as the same hollow box, the shortest as one of this width inside
const MIN_HOLE_PX = 3

// the unit step from one point of a line in screen px to another
function heading(a: NodeSegment, b: NodeSegment) {
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
  return { x: (b.x - a.x) / length, y: (b.y - a.y) / length }
}

// how far past a flat end the ink before it may stand, in px
const OVERRUN_PX = 0.5

// Whether a stroke `px` wide each way of a line, both in screen px, stands past
// the line's flat end at one of its corners: the pieces either side of it end
// square to themselves, and one turned from the way the line ends reaches ahead
// by that turn's share of `px`, all of it where the corner's round join does
function overrunsEnd(
  line: readonly NodeSegment[],
  corner: number,
  px: number,
  ahead: { x: number; y: number },
) {
  const p = line[corner]!
  const end = line.at(-1)!
  const back = heading(line[corner - 1]!, p)
  const on = heading(p, line[corner + 1]!)
  const sideways = (d: { x: number; y: number }) =>
    Math.abs(d.x * ahead.y - d.y * ahead.x)
  const turn =
    back.x * on.x + back.y * on.y <= 0
      ? 1
      : Math.max(sideways(back), sideways(on))
  const short = (end.x - p.x) * ahead.x + (end.y - p.y) * ahead.y
  return px * turn - short > OVERRUN_PX
}

// A line in screen px without the corners within `px` of its end that a stroke
// twice that wide would stand past it at, the nearest to the end first, as each
// one dropped turns the way the line ends
function endedFlat(given: readonly NodeSegment[], px: number) {
  const line = [...given]
  let corner: number
  do {
    const end = line.at(-1)!
    const before = line.findLast(p => p.x !== end.x || p.y !== end.y)
    corner = 0
    if (before) {
      const ahead = heading(before, end)
      let along = 0
      for (let i = line.length - 2; i > 0 && corner === 0; i--) {
        along += Math.hypot(
          line[i + 1]!.x - line[i]!.x,
          line[i + 1]!.y - line[i]!.y,
        )
        if (along >= px) {
          break
        }
        corner = overrunsEnd(line, i, px, ahead) ? i : 0
      }
    }
    if (corner > 0) {
      line.splice(corner, 1)
    }
  } while (corner > 0)
  return line
}

// A stretch whose ends a stroke `px` wide each way on screen leaves flat. It
// follows a bend, and is straight only where the bend turns tighter than the
// stroke is wide
function squared(
  stretch: NodeSegment[],
  px: number,
  { scaleX, scaleY }: Pick<AxisScale, 'scaleX' | 'scaleY'>,
) {
  const at = new Map<NodeSegment, NodeSegment>()
  const onScreen = stretch.map(point => {
    const drawn = { x: point.x * scaleX, y: point.y * scaleY }
    at.set(drawn, point)
    return drawn
  })
  return endedFlat(endedFlat(onScreen, px).reverse(), px)
    .reverse()
    .map(drawn => at.get(drawn)!)
}

// A stretch run on `px` further on screen past each end, the way it is going
// there, or along x where it has no length. Its own ends, on the same line, are
// left out: under a px from each other, written to a path's precision, they
// would state a direction of their own, which the stroke would turn to and fan
function runOn(
  stretch: NodeSegment[],
  px: number,
  { scaleX, scaleY }: Pick<AxisScale, 'scaleX' | 'scaleY'>,
) {
  const past = (end: NodeSegment, line: NodeSegment[], otherwise: number) => {
    const from = line.find(p => p.x !== end.x || p.y !== end.y)
    const dx = from ? end.x - from.x : otherwise
    const dy = from ? end.y - from.y : 0
    const t = px / Math.hypot(dx * scaleX, dy * scaleY)
    return { x: end.x + dx * t, y: end.y + dy * t }
  }
  return [
    past(stretch[0]!, stretch, -1),
    ...stretch.slice(1, -1),
    past(stretch.at(-1)!, stretch.toReversed(), 1),
  ]
}

// A stretch shorter on screen than MIN_HOLE_PX run on past each end to it
function opened(
  stretch: NodeSegment[],
  scale: Pick<AxisScale, 'scaleX' | 'scaleY'>,
) {
  const px = polylinePx(stretch, scale.scaleX, scale.scaleY)
  return px < MIN_HOLE_PX
    ? runOn(stretch, (MIN_HOLE_PX - px) / 2, scale)
    : stretch
}

const stretchKey = (gene: GeneModel, nodeId: string) =>
  `${gene.name}-${gene.refName}-${gene.start}-${nodeId}`

const pathThrough = (lines: readonly NodeSegment[][]) =>
  lines.map(svgPath).join('')

interface Joined {
  line: NodeSegment[]
  nodeIds: string[]
  // the line node by node, each from the end of the one before
  parts: NodeSegment[][]
}

// Exon stretches as drawn at `scale`, in the order the gene reads them:
// neighbours under JOIN_PX apart on screen are joined into one line, on one
// node or on from one into the next, a stretch whose node is laid the other way
// turned round to run on
function joinedAtScale(
  stretches: readonly Joined[],
  scale: Pick<AxisScale, 'scaleX' | 'scaleY'>,
) {
  const joined: Joined[] = []
  for (const { line, nodeIds, parts } of stretches) {
    const last = joined.at(-1)
    const [first, end] = [line[0]!, line.at(-1)!]
    // onto the end of the last or before its start, each the way the stretch
    // lies and turned round; the first of two as near is taken
    const gaps = last && [
      gapPx(last.line.at(-1)!, first, scale),
      gapPx(end, last.line[0]!, scale),
      gapPx(last.line.at(-1)!, end, scale),
      gapPx(first, last.line[0]!, scale),
    ]
    const least = minOf(gaps ?? [])
    if (last && gaps && least < JOIN_PX) {
      const way = gaps.indexOf(least)
      const run = way < 2 ? line : line.toReversed()
      if (way % 2 === 0) {
        last.parts.push([last.line.at(-1)!, ...run])
        pushAll(last.line, run)
      } else {
        last.parts.push([...run, last.line[0]!])
        last.line = [...run, ...last.line]
      }
      pushAll(last.nodeIds, nodeIds)
    } else {
      joined.push({ line: [...line], nodeIds: [...nodeIds], parts: [...parts] })
    }
  }
  return joined
}

// A joined line's parts with neighbours of one width run together, so that no
// seam shows between them
function evenWidths(
  parts: readonly NodeSegment[][],
  widths: readonly number[],
) {
  const out: { line: NodeSegment[]; width: number }[] = []
  parts.forEach((line, i) => {
    const width = widths[i]!
    const last = out.at(-1)
    if (last?.width === width && last.line.at(-1) === line[0]) {
      last.line = [...last.line, ...line.slice(1)]
    } else if (last?.width === width && last.line[0] === line.at(-1)) {
      last.line = [...line, ...last.line.slice(1)]
    } else {
      out.push({ line, width })
    }
  })
  return out
}

// A node's exon stretches as drawn at `scale`, as joinedAtScale joins them
export const stretchesAtScale = (
  stretches: readonly NodeSegment[][],
  scale: Pick<AxisScale, 'scaleX' | 'scaleY'>,
) =>
  joinedAtScale(
    stretches.map(line => ({ line, nodeIds: [], parts: [] })),
    scale,
  ).map(({ line }) => line)

// The stretches of the genes whose outlines can be told apart: all, where most
// genes have an end of an outline to themselves, one no other outline runs on
// from. Genes packed closer than their outlines are wide join into one gold
// line, which marks none of them, so elsewhere each such run of genes goes where
// most of its own have none
function toldApart(
  stretches: readonly ExonStretch[],
  { scaleX, scaleY }: Pick<AxisScale, 'scaleX' | 'scaleY'>,
  linePx: number,
) {
  const runs = stretches.flatMap(({ gene, runs: own }) =>
    (own ?? []).map(({ line }) => {
      const points = line.map(p => ({ x: p.x * scaleX, y: p.y * scaleY }))
      const xs = points.map(p => p.x)
      return { gene, points, from: minOf(xs), to: maxOf(xs) }
    }),
  )
  runs.sort((a, b) => a.from - b.from)
  const furthest: number[] = []
  for (const { to } of runs) {
    furthest.push(Math.max(furthest.at(-1) ?? -Infinity, to))
  }
  const near = linePx / 2
  // the outline a point lies in, if any, but for `own`, the one it was measured
  // from: `near` past its end, a point is in it or out by rounding alone
  const outlinedAt = (p: NodeSegment, own: (typeof runs)[number]) => {
    for (
      let i = partitionPoint(runs.length, k => runs[k]!.from <= p.x + near) - 1;
      i >= 0 && furthest[i]! >= p.x - near;
      i--
    ) {
      const run = runs[i]!
      const { gene, points, to } = run
      if (
        run !== own &&
        to >= p.x - near &&
        points.some(
          (q, k) =>
            k > 0 &&
            distanceToSegment(
              p.x,
              p.y,
              points[k - 1]!.x,
              points[k - 1]!.y,
              q.x,
              q.y,
            ) < near,
        )
      ) {
        return gene
      }
    }
    return undefined
  }
  // the two outlines' lines touch under two lines' width past the end
  const runsOn = (own: (typeof runs)[number], line = own.points) => {
    const end = line.at(-1)!
    const from = line.findLast(p => p.x !== end.x || p.y !== end.y) ?? end
    const { x, y } = heading(from, end)
    for (const k of [1, 2, 3, 4]) {
      const gene = outlinedAt(
        { x: end.x + x * k * near, y: end.y + y * k * near },
        own,
      )
      if (gene) {
        return gene
      }
    }
    return undefined
  }
  // each gene's run of genes, by any one of them
  const runOf = new Map<GeneModel, GeneModel>()
  const rootOf = (gene: GeneModel) => {
    let root = gene
    for (let up = runOf.get(root); up; up = runOf.get(root)) {
      root = up
    }
    return root
  }
  const apart = new Set<GeneModel>()
  for (const run of runs) {
    const { gene, points } = run
    for (const next of [runsOn(run), runsOn(run, points.toReversed())]) {
      if (next === undefined) {
        apart.add(gene)
      } else if (rootOf(next) !== rootOf(gene)) {
        runOf.set(rootOf(next), rootOf(gene))
      }
    }
  }
  const genes = new Set(runs.map(run => run.gene))
  if (apart.size * 2 >= genes.size) {
    return stretches
  }
  const counts = new Map<GeneModel, { genes: number; apart: number }>()
  for (const gene of genes) {
    const root = rootOf(gene)
    const count = counts.get(root) ?? { genes: 0, apart: 0 }
    count.genes += 1
    count.apart += apart.has(gene) ? 1 : 0
    counts.set(root, count)
  }
  return stretches.filter(({ gene }) => {
    const count = counts.get(rootOf(gene))
    return !count || count.apart * 2 >= count.genes
  })
}

/**
 * The stretches of node under exons
 *
 * At a `scale`, layout units to px, an outline ends where its exons do: a box
 * across the node, its ends flat, opened about its middle to MIN_HOLE_PX where
 * the exons are shorter on screen, so every box is hollow. Exons whose outlines
 * would touch are outlined as one, and so is an exon that runs on over several
 * nodes, under the first of them and as wide as the widest needs. With no scale each exon is outlined on
 * its own with round ends, which reach past it by half the outline's width.
 *
 * At a scale where most of the genes have no end of an outline to themselves,
 * the runs of them packed that close are not outlined (toldApart), as on a
 * bacterial genome zoomed out: outlined, 351 genes of E. coli ran into one gold
 * line along the whole of it. Where none is outlined the key names no exon.
 *
 * @category Genes and variants
 */
export function exonStretches(
  pins: GenePin[],
  halfWidthPx: (nodeId: string) => number,
  lift?: ExonLift,
  pathOf: (d: string) => string = d => d,
  folded?: ReadonlySet<string>,
  scale?: Pick<AxisScale, 'scaleX' | 'scaleY'>,
  linePx = EXON_LINE_PX,
): ExonStretch[] {
  const innerPx = exonInnerPx(halfWidthPx, lift)
  const outlined = pins.flatMap(({ gene, onReference, exonsByNode }) => {
    const shown = exonsByNode.filter(({ nodeId }) => !folded?.has(nodeId))
    if (!scale) {
      return shown.map(({ nodeId, d, stretches }) => ({
        key: stretchKey(gene, nodeId),
        d: pathOf(d),
        inner: innerPx(nodeId),
        gene,
        onReference,
        nodeId,
        stretches,
      }))
    }
    const joined = joinedAtScale(
      shown.flatMap(({ nodeId, stretches }) =>
        stretches.map(line => ({ line, nodeIds: [nodeId], parts: [line] })),
      ),
      scale,
    )
    return Array.from(
      groupBy(joined, ({ nodeIds }) => nodeIds[0]!),
      ([nodeId, runs]) => {
        const lines = runs.map(({ line }) => line)
        const inner = maxOf(runs.flatMap(({ nodeIds }) => nodeIds.map(innerPx)))
        const ended = lines.map(line =>
          opened(squared(line, inner / 2 + linePx, scale), scale),
        )
        const boxAlong = (line: NodeSegment[], width: number): ExonBox => ({
          d: pathOf(svgPath(runOn(line, linePx, scale))),
          hole: pathOf(svgPath(line)),
          inner: width,
          line,
        })
        return {
          key: stretchKey(gene, nodeId),
          d: pathOf(pathThrough(ended.map(line => runOn(line, linePx, scale)))),
          hole: pathOf(pathThrough(ended)),
          inner,
          gene,
          onReference,
          nodeId,
          stretches: lines,
          runs: runs.map(({ line, nodeIds, parts }, i) => {
            const widths = nodeIds.map(innerPx)
            const px = polylinePx(line, scale.scaleX, scale.scaleY)
            const least = px < MIN_HOLE_PX ? maxOf(widths) : minOf(widths)
            return {
              ...boxAlong(ended[i]!, maxOf(widths)),
              px,
              fills: [
                boxAlong(ended[i]!, least),
                ...evenWidths(parts, widths)
                  .filter(({ width }) => width > least)
                  .map(part => boxAlong(part.line, part.width)),
              ],
            }
          }),
        }
      },
    )
  })
  return scale ? [...toldApart(outlined, scale, linePx)] : outlined
}

/**
 * A path the exon outlines are cut along, in the units their stretches are
 * drawn in, `width` px wide
 *
 * @category Genes and variants
 */
export interface ExonCut {
  d: string
  width: number
}

// the points a link's curve is followed by, a cubic's
const CUT_STEPS = 8
// how far past its casing a line's cut reaches, so where two lines' casings
// touch no hairline of the outline shows between their cuts' soft edges
const CUT_SEAM_PX = 0.5

// a lifted walk's line under threads.mark 'line', as the renderer cases it
const lined = (s: { walk?: number; mark: string; faded?: true }) =>
  s.walk !== undefined && s.mark === 'lane' && s.faded !== true

// the box round `points` grown by `px` on screen each way, in layout units
function boxOf(
  points: readonly NodeSegment[],
  px: number,
  { scaleX, scaleY }: Pick<AxisScale, 'scaleX' | 'scaleY'>,
) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of points) {
    minX = Math.min(minX, p.x)
    minY = Math.min(minY, p.y)
    maxX = Math.max(maxX, p.x)
    maxY = Math.max(maxY, p.y)
  }
  return {
    minX: minX - px / scaleX,
    maxX: maxX + px / scaleX,
    minY: minY - px / scaleY,
    maxY: maxY + px / scaleY,
  }
}

/**
 * Under threads.mark 'line', each lifted walk's line and its casing where it
 * passes an exon outline, for exonOutlineTree to cut the outlines along, so
 * the line runs on unbroken over the boxes as if they lay under it
 *
 * `scale` takes layout units to px; a line passing within its own width and
 * an outline's of an outlined stretch is cut. `pathOf` maps a path in layout
 * units as exonStretches' does.
 *
 * @category Genes and variants
 */
export function exonCuts(
  batch:
    | Pick<RenderBatch, 'casedLines' | 'nodeStrokes' | 'edgeCurves'>
    | undefined,
  outlines: readonly Pick<ExonStretch, 'stretches' | 'inner'>[],
  scale: Pick<AxisScale, 'scaleX' | 'scaleY'>,
  pathOf: (d: string) => string = d => d,
  linePx = EXON_LINE_PX,
): ExonCut[] {
  if (batch?.casedLines !== true || outlines.length === 0) {
    return []
  }
  // each outline's box in layout units, as far as a line's casing reaching
  // into it could lie from the stretch
  const boxes = outlines.flatMap(({ stretches, inner }) =>
    stretches.map(stretch =>
      boxOf(
        stretch,
        inner / 2 + linePx + 2 * (LINE_CASING_PX + CUT_SEAM_PX),
        scale,
      ),
    ),
  )
  const cuts: ExonCut[] = []
  const cut = (points: NodeSegment[], halfWidth: number) => {
    const reach = halfWidth + LINE_CASING_PX + CUT_SEAM_PX
    const box = boxOf(points, reach, scale)
    if (
      points.length > 0 &&
      boxes.some(
        b =>
          b.minX <= box.maxX &&
          box.minX <= b.maxX &&
          b.minY <= box.maxY &&
          box.minY <= b.maxY,
      )
    ) {
      cuts.push({ d: pathOf(svgPath(points)), width: 2 * reach })
    }
  }
  for (const s of batch.nodeStrokes) {
    if (lined(s)) {
      cut(s.points, s.thickness)
    }
  }
  for (const e of batch.edgeCurves) {
    if (lined(e) && e.curves.length > 0) {
      const points = [{ x: e.curves[0]!.x0, y: e.curves[0]!.y0 }]
      for (const c of e.curves) {
        for (let k = 1; k <= CUT_STEPS; k++) {
          const t = k / CUT_STEPS
          const u = 1 - t
          const a = u * u * u
          const b = 3 * u * u * t
          const d = 3 * u * t * t
          const f = t * t * t
          points.push({
            x: a * c.x0 + b * c.cx0 + d * c.cx1 + f * c.x1,
            y: a * c.y0 + b * c.cy0 + d * c.cy1 + f * c.y1,
          })
        }
      }
      cut(points, e.thickness)
    }
  }
  return cuts
}

/**
 * The exon outlines' look a spec states: `genes.encoding.strokeWidth`, the
 * line's px, and `genes.encoding.opacity`
 *
 * @category Genes and variants
 */
export function exonOutlineStyle(genes?: {
  encoding?: { strokeWidth?: { value?: number }; opacity?: { value?: number } }
}) {
  return {
    linePx: genes?.encoding?.strokeWidth?.value ?? EXON_LINE_PX,
    opacity: genes?.encoding?.opacity?.value ?? 1,
  }
}

/**
 * The pins whose exons a drawing outlines under `genes.copies`
 *
 * Every pin under `all`; under `reference` each copy off the reference keeps
 * its name and hover but no exons, so an insertion's loop is not outlined
 *
 * @category Genes and variants
 */
export function outlinedCopies<P extends Pick<GenePin, 'onReference'>>(
  pins: P[],
  copies: 'all' | 'reference' = 'all',
): P[] {
  return copies === 'reference'
    ? pins.map(pin =>
        pin.onReference ? pin : { ...pin, exons: '', exonsByNode: [] },
      )
    : pins
}

const BLACK = packAbgr(0, 0, 0, 255)

export const geneRim = (ink: number) => mixAbgr(ink, BLACK, 0.3)

/**
 * The outlines round `exonStretches` as an element tree, gold unless `colors`
 * gives each gene's
 *
 * The outlines over a `width` by `height` px drawing, as a mask cut from a wash
 * of the exon colour. `transform` takes paths in layout units to px, and their
 * strokes keep their px widths under it. `linePx` is the outline's line, as
 * `exonStretches` was given it, and `opacity` the wash's. Each of `cuts`,
 * exonCuts', is cut from the outlines, so a walk's line and its casing lie
 * over them unbroken. Under `colors` each gene's stretches are outlined in its
 * colour, or filled with it inside a darker line, the shorter exon over the
 * longer where two genes' overlap.
 *
 * @category Genes and variants
 */
export function exonOutlineTree(
  stretches: readonly (Pick<ExonStretch, 'key' | 'd' | 'hole' | 'inner'> &
    Partial<Pick<ExonStretch, 'gene' | 'onReference' | 'runs'>>)[],
  o: {
    id: string
    width: number
    height: number
    transform?: string
    linePx?: number
    opacity?: number
    cuts?: readonly ExonCut[]
    colors?: Pick<GeneColors, 'fills' | 'inkOf'>
  },
): El | undefined {
  if (stretches.length === 0) {
    return undefined
  }
  type Stretch = (typeof stretches)[number]
  type Box = Pick<Stretch, 'd' | 'hole' | 'inner'>
  const { colors, linePx = EXON_LINE_PX } = o
  const wash = { width: o.width, height: o.height }
  const opacity = o.opacity === 1 ? undefined : o.opacity
  const stroke = (d: string, color: string, width: number, cap: string) =>
    el('path', {
      d,
      fill: 'none',
      stroke: color,
      'stroke-width': width,
      'stroke-linecap': cap,
      'stroke-linejoin': 'round',
      'vector-effect': o.transform ? 'non-scaling-stroke' : undefined,
    })
  const capOf = ({ hole }: Box) => (hole === undefined ? 'round' : 'butt')
  const rim = (s: Box, color: string) =>
    stroke(s.d, color, s.inner + 2 * linePx, capOf(s))
  const inside = (s: Box, color: string) => {
    const d = s.hole ?? s.d
    return d ? [stroke(d, color, s.inner, capOf(s))] : []
  }
  const cuts = (o.cuts ?? []).map(c => stroke(c.d, '#000', c.width, 'round'))
  const masked = (id: string, mask: El[], drawn: El, whole = false) => [
    el(
      'mask',
      { id, maskUnits: 'userSpaceOnUse', x: 0, y: 0, ...wash },
      whole && el('rect', { ...wash, fill: '#fff' }),
      elOf('g', { transform: o.transform }, [...mask, ...cuts]),
    ),
    { ...drawn, attrs: { ...drawn.attrs, mask: `url(#${id})` } },
  ]
  // opaque, and written as hex: Inkscape draws no stroke given as rgba()
  const inkOf = ({ gene }: Stretch) => (gene && colors?.inkOf(gene)) ?? EXON_INK
  // each run of exon in its gene's colour, the longest under the rest
  const runs = stretches
    .flatMap(s =>
      (s.runs ?? [{ ...s, px: 0, fills: [s] }]).map(run => ({
        ...run,
        ink: inkOf(s),
        filled: !!s.gene && !!colors?.fills(s.gene, s.onReference ?? true),
      })),
    )
    .sort((a, b) => b.px - a.px)
  const filled = runs.filter(run => run.filled)
  const hollow = runs.filter(run => !run.filled)
  const layer = (paths: El[]) =>
    el('g', { opacity }, elOf('g', { transform: o.transform }, paths))
  return elOf('g', {}, [
    ...(filled.length > 0
      ? masked(
          `${o.id}-fill`,
          [],
          layer(
            filled.flatMap(({ fills, ink }) => [
              ...fills.map(box => rim(box, abgrHex(geneRim(ink)))),
              ...fills.flatMap(box => inside(box, abgrHex(ink))),
            ]),
          ),
          true,
        )
      : []),
    ...(hollow.length > 0
      ? masked(
          o.id,
          colors
            ? hollow.flatMap(s => [rim(s, '#fff'), ...inside(s, '#000')])
            : [
                ...stretches.map(s => rim(s, '#fff')),
                ...stretches.flatMap(s => inside(s, '#000')),
              ],
          colors
            ? layer(hollow.map(s => rim(s, abgrHex(s.ink))))
            : el('rect', {
                ...wash,
                fill: EXON_COLOR,
                'fill-opacity': opacity,
              }),
        )
      : []),
  ])
}

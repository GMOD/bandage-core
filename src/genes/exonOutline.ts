import { el, elOf } from '../el'
import { walkLaneWidthPx } from '../nodeWidths'
import { polylinePx, svgPath } from '../util/geometry'

import type { El } from '../el'
import type { NodeSegment } from '../types'
import type { AxisScale } from '../util/geometry'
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
const EXON_GAP_PX = 1
/**
 * The px width of an exon outline's line
 *
 * @category Genes and variants
 */
export const EXON_LINE_PX = 2
// how far an outline reaches past its node's ink
export const EXON_RIM_PX = EXON_GAP_PX + EXON_LINE_PX

export interface ExonStretch {
  key: string
  // the stretch's path, in whatever units the tree is drawn in
  d: string
  // where the outline ends flat, the path of what it leaves open inside, short
  // of `d` by a line's width at each end, and empty under ticks alone
  hole?: string
  // the width the outline clears, in px: the node's ink and a gap round it
  inner: number
  gene: GeneModel
  nodeId: string
  // the stretches the path draws, in layout units, which the key reads
  stretches: NodeSegment[][]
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
// outline to read as a box, and is drawn as a solid tick across the node
const MIN_HOLE_PX = EXON_LINE_PX

// A stretch without its corners within `px` on screen of either end, where a
// stroke twice that wide would fan out round them across its flat end. One
// shorter than 2 * px is its chord, so its two ends are parallel
function squared(
  stretch: NodeSegment[],
  px: number,
  scale: Pick<AxisScale, 'scaleX' | 'scaleY'>,
) {
  const total = polylinePx(stretch, scale.scaleX, scale.scaleY)
  let along = 0
  return stretch.filter((point, i) => {
    along += i > 0 ? gapPx(stretch[i - 1]!, point, scale) : 0
    return (
      i === 0 ||
      i === stretch.length - 1 ||
      (along >= px && total - along >= px)
    )
  })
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

// A node's exon stretches as drawn at `scale`: neighbours under JOIN_PX apart
// on screen are joined, end to start, into one
export function stretchesAtScale(
  stretches: readonly NodeSegment[][],
  scale: Pick<AxisScale, 'scaleX' | 'scaleY'>,
) {
  const joined: NodeSegment[][] = []
  for (const stretch of stretches) {
    const last = joined.at(-1)
    const after = last && gapPx(last.at(-1)!, stretch[0]!, scale)
    const before = last && gapPx(stretch.at(-1)!, last[0]!, scale)
    if (last && Math.min(after!, before!) < JOIN_PX) {
      joined[joined.length - 1] =
        after! <= before! ? [...last, ...stretch] : [...stretch, ...last]
    } else {
      joined.push(stretch)
    }
  }
  return joined
}

/**
 * The stretches of node under exons
 *
 * At a `scale`, layout units to px, an outline ends where its exons do: a box
 * across the node, its ends flat, or a solid tick where the exons are too short
 * on screen to show the node inside one. Exons whose outlines would touch are
 * outlined as one (stretchesAtScale). With no scale each exon is outlined on
 * its own with round ends, which reach past it by half the outline's width.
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
  return pins.flatMap(({ gene, exonsByNode }) =>
    exonsByNode.flatMap(({ nodeId, d, stretches }) => {
      if (folded?.has(nodeId)) {
        return []
      }
      const drawn = scale ? stretchesAtScale(stretches, scale) : stretches
      const inner = innerPx(nodeId)
      const ended = scale
        ? drawn.map(line => squared(line, inner / 2 + linePx, scale))
        : drawn
      const path = (lines: NodeSegment[][]) =>
        pathOf(lines.map(svgPath).join(''))
      return [
        {
          key: `${gene.name}-${gene.refName}-${gene.start}-${nodeId}`,
          d: scale
            ? path(ended.map(line => runOn(line, linePx, scale)))
            : pathOf(d),
          ...(scale
            ? {
                hole: path(
                  ended.filter(
                    line =>
                      polylinePx(line, scale.scaleX, scale.scaleY) >=
                      Math.max(MIN_HOLE_PX, linePx),
                  ),
                ),
              }
            : {}),
          inner,
          gene,
          nodeId,
          stretches: drawn,
        },
      ]
    }),
  )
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

/**
 * The gold outlines round `exonStretches` as an element tree
 *
 * The outlines over a `width` by `height` px drawing, as a mask cut from a wash
 * of the exon colour. `transform` takes paths in layout units to px, and their
 * strokes keep their px widths under it. `linePx` is the outline's line, as
 * `exonStretches` was given it, and `opacity` the wash's.
 *
 * @category Genes and variants
 */
export function exonOutlineTree(
  stretches: readonly Pick<ExonStretch, 'key' | 'd' | 'hole' | 'inner'>[],
  o: {
    id: string
    width: number
    height: number
    transform?: string
    linePx?: number
    opacity?: number
  },
): El | undefined {
  if (stretches.length === 0) {
    return undefined
  }
  const stroke = (
    { hole }: (typeof stretches)[number],
    d: string,
    color: string,
    width: number,
  ) =>
    el('path', {
      d,
      fill: 'none',
      stroke: color,
      'stroke-width': width,
      'stroke-linecap': hole === undefined ? 'round' : 'butt',
      'stroke-linejoin': 'round',
      'vector-effect': o.transform ? 'non-scaling-stroke' : undefined,
    })
  return el(
    'g',
    {},
    el(
      'mask',
      {
        id: o.id,
        maskUnits: 'userSpaceOnUse',
        x: 0,
        y: 0,
        width: o.width,
        height: o.height,
      },
      elOf(
        'g',
        { transform: o.transform },
        stretches
          .map(s =>
            stroke(s, s.d, '#fff', s.inner + 2 * (o.linePx ?? EXON_LINE_PX)),
          )
          .concat(
            stretches.flatMap(s => {
              const d = s.hole ?? s.d
              return d ? [stroke(s, d, '#000', s.inner)] : []
            }),
          ),
      ),
    ),
    el('rect', {
      width: o.width,
      height: o.height,
      fill: EXON_COLOR,
      'fill-opacity':
        o.opacity === undefined || o.opacity === 1 ? undefined : o.opacity,
      mask: `url(#${o.id})`,
    }),
  )
}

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

// A stretch lengthened on screen to `px`, half each end along its chord, or
// along x where it has none
function lengthenedTo(
  stretch: NodeSegment[],
  px: number,
  { scaleX, scaleY }: Pick<AxisScale, 'scaleX' | 'scaleY'>,
) {
  const short = px - polylinePx(stretch, scaleX, scaleY)
  if (short <= 0) {
    return stretch
  }
  const first = stretch[0]!
  const last = stretch.at(-1)!
  const flat = first.x === last.x && first.y === last.y
  const dx = flat ? 1 : last.x - first.x
  const dy = flat ? 0 : last.y - first.y
  const t = short / 2 / Math.hypot(dx * scaleX, dy * scaleY)
  return [
    { x: first.x - dx * t, y: first.y - dy * t },
    ...stretch,
    { x: last.x + dx * t, y: last.y + dy * t },
  ]
}

// A node's exon stretches as an outline `outerPx` wide draws them at `scale`:
// neighbours closer on screen than that width are joined, end to start, into
// one, and a stretch still shorter than it is lengthened to it, since round
// caps on a shorter one would draw a ring round the node, and a row of them a
// chain, while a capsule twice as long as it is wide reads as one mark
export function stretchesAtScale(
  stretches: readonly NodeSegment[][],
  outerPx: number,
  scale: Pick<AxisScale, 'scaleX' | 'scaleY'>,
) {
  const joined: NodeSegment[][] = []
  for (const stretch of stretches) {
    const last = joined.at(-1)
    const after = last && gapPx(last.at(-1)!, stretch[0]!, scale)
    const before = last && gapPx(stretch.at(-1)!, last[0]!, scale)
    if (last && Math.min(after!, before!) < outerPx) {
      joined[joined.length - 1] =
        after! <= before! ? [...last, ...stretch] : [...stretch, ...last]
    } else {
      joined.push(stretch)
    }
  }
  return joined.map(stretch => lengthenedTo(stretch, outerPx, scale))
}

/**
 * The stretches of node under exons
 *
 * At a `scale`, layout units to px, a node's exons closer on screen than the
 * outline is wide are outlined as one, and one still shorter than that is
 * lengthened to it, a capsule rather than a ring (stretchesAtScale). With none, each exon is outlined as the pins
 * lay it out.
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
): ExonStretch[] {
  const innerPx = exonInnerPx(halfWidthPx, lift)
  return pins.flatMap(({ gene, exonsByNode }) =>
    exonsByNode.flatMap(({ nodeId, d, stretches }) => {
      const inner = innerPx(nodeId)
      const drawn = scale
        ? stretchesAtScale(stretches, inner + 2 * EXON_LINE_PX, scale)
        : stretches
      return folded?.has(nodeId) || (scale && drawn.length === 0)
        ? []
        : [
            {
              key: `${gene.name}-${gene.refName}-${gene.start}-${nodeId}`,
              d: pathOf(scale ? drawn.map(svgPath).join('') : d),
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
 * The gold outlines round `exonStretches` as an element tree
 *
 * The outlines over a `width` by `height` px drawing, as a mask cut from a wash
 * of the exon colour. `transform` takes paths in layout units to px, and their
 * strokes keep their px widths under it.
 *
 * @category Genes and variants
 */
export function exonOutlineTree(
  stretches: readonly Pick<ExonStretch, 'key' | 'd' | 'inner'>[],
  o: { id: string; width: number; height: number; transform?: string },
): El | undefined {
  if (stretches.length === 0) {
    return undefined
  }
  const stroke = (
    s: (typeof stretches)[number],
    color: string,
    width: number,
  ) =>
    el('path', {
      d: s.d,
      fill: 'none',
      stroke: color,
      'stroke-width': width,
      'stroke-linecap': 'round',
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
          .map(s => stroke(s, '#fff', s.inner + 2 * EXON_LINE_PX))
          .concat(stretches.map(s => stroke(s, '#000', s.inner))),
      ),
    ),
    el('rect', {
      width: o.width,
      height: o.height,
      fill: EXON_COLOR,
      mask: `url(#${o.id})`,
    }),
  )
}

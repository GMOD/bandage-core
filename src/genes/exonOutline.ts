import { el, elOf } from '../el'
import { walkLaneWidthPx } from '../nodeWidths'

import type { El } from '../el'
import type { GenePin } from './genePins'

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

/**
 * The px width each exon outline clears on a node: its ink, the lifted lanes
 * on it where wider, and a gap round them
 *
 * @category Genes and variants
 */
export function exonInnerPx(
  halfWidthPx: (nodeId: string) => number,
  lift?: ExonLift,
) {
  const inkPx = exonInkPx(halfWidthPx, lift)
  return (nodeId: string) => inkPx(nodeId) + 2 * EXON_GAP_PX
}

/**
 * The stretches of node under exons
 *
 * @category Genes and variants
 */
export function exonStretches(
  pins: GenePin[],
  halfWidthPx: (nodeId: string) => number,
  lift?: ExonLift,
  pathOf: (d: string) => string = d => d,
  folded?: ReadonlySet<string>,
): ExonStretch[] {
  const innerPx = exonInnerPx(halfWidthPx, lift)
  return pins.flatMap(pin =>
    pin.exonsByNode.flatMap(({ nodeId, d }) =>
      folded?.has(nodeId)
        ? []
        : [
            {
              key: `${pin.gene.name}-${pin.gene.refName}-${pin.gene.start}-${nodeId}`,
              d: pathOf(d),
              inner: innerPx(nodeId),
            },
          ],
    ),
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
  stretches: ExonStretch[],
  o: { id: string; width: number; height: number; transform?: string },
): El | undefined {
  if (stretches.length === 0) {
    return undefined
  }
  const stroke = (s: ExonStretch, color: string, width: number) =>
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

import type { FitSize } from './layout/fitAssumptions'
import type { Box } from './overlayLabels'

export const LEGEND_INSET_PX = 6

export interface KeyFrame {
  paneWidth: number
  canvasHeight: number
  legendSize: { width: number; height: number }
  referenceStripZonePx?: number
}

// The key takes a column of its own down the pane's right edge, its width and
// an inset either side, so at the fit neither the drawing nor a walk row nor a
// readout runs under it. The fit and the rows take the pane less this column;
// a pane too narrow for both keeps the key whole and shrinks the drawing. A
// pan or zoom may draw under it, and the key keys that too (keyedView).
export function keyColumnPx({ legendSize }: Pick<KeyFrame, 'legendSize'>) {
  return legendSize.width > 0 ? legendSize.width + 2 * LEGEND_INSET_PX : 0
}

// The pane a host fits its drawing into, and sizes its force layout for: the
// pane less the key's column, so no node or gene pin lies under the key
export function fitBesideKey(
  m: Pick<KeyFrame, 'paneWidth' | 'canvasHeight' | 'legendSize'>,
) {
  return {
    width: m.paneWidth - keyColumnPx(m),
    height: m.canvasHeight,
  } satisfies FitSize
}

// The pane px the key's column covers, top to bottom
export function keyColumnBox(m: KeyFrame) {
  return {
    x0: m.paneWidth - keyColumnPx(m),
    x1: m.paneWidth,
    y0: 0,
    y1: m.canvasHeight,
  }
}

// The pane height that shows every row of the key: the key, an inset above
// and below, and the reference strip over it
export function keyHeightPx(
  m: Pick<KeyFrame, 'legendSize' | 'referenceStripZonePx'>,
) {
  return m.legendSize.height > 0
    ? m.legendSize.height + 2 * LEGEND_INSET_PX + (m.referenceStripZonePx ?? 0)
    : 0
}

// The corners a key over the drawing tries, in order, under legend.placement
// 'corner': the bottom ones first, as a drawing that follows the view keeps
// its reference near the top, under the strip
export const KEY_CORNERS = [
  'bottom-right',
  'bottom-left',
  'top-right',
  'top-left',
] as const

export type KeyCorner = (typeof KEY_CORNERS)[number]

export interface KeyCornerBox extends Box {
  corner: KeyCorner
}

const meets = (a: Box, b: Box) =>
  a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1

// The box a key laid over the drawing takes under legend.placement 'corner':
// the first corner of KEY_CORNERS, an inset in from the pane's edges and below
// the reference strip, where no ink of the drawing comes within an inset of
// it and it covers none of `reserved`, the pane's own controls. The fit is
// the one the pane has without a key; undefined where no corner is clear, and
// the host lays the key where it would without one
export function keyCornerBox(
  m: KeyFrame & { reserved?: readonly Box[] },
  inkUnder: (box: Box) => boolean,
): KeyCornerBox | undefined {
  const { width, height } = m.legendSize
  const top = (m.referenceStripZonePx ?? 0) + LEGEND_INSET_PX
  const bottom = m.canvasHeight - LEGEND_INSET_PX
  if (
    width <= 0 ||
    height <= 0 ||
    bottom - top < height ||
    m.paneWidth - 2 * LEGEND_INSET_PX < width
  ) {
    return undefined
  }
  const boxAt = (corner: KeyCorner): KeyCornerBox => {
    const x0 = corner.endsWith('right')
      ? m.paneWidth - LEGEND_INSET_PX - width
      : LEGEND_INSET_PX
    const y0 = corner.startsWith('bottom') ? bottom - height : top
    return { corner, x0, x1: x0 + width, y0, y1: y0 + height }
  }
  return KEY_CORNERS.map(boxAt).find(
    box =>
      !(m.reserved ?? []).some(r => meets(r, box)) &&
      !inkUnder({
        x0: box.x0 - LEGEND_INSET_PX,
        x1: box.x1 + LEGEND_INSET_PX,
        y0: box.y0 - LEGEND_INSET_PX,
        y1: box.y1 + LEGEND_INSET_PX,
      }),
  )
}

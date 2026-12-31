import { MIN_WALKS_PX } from '../nodeWidths'

import type { NumberChannel, NumberScale } from './spec'

export const NODE_PX = 6
// every link and skip, where a spec states no width: thinner than a node of one
// haplotype (MIN_WALKS_PX), so a line of sequence never reads as a link
export const LINK_PX = 1
// A skip is a row of round dots at least this wide where every link is one width
// (GraphPaint.skipDotPx), with this much between one's edge and the next's. A dot of LINK_PX is
// lost where a figure is shown at half its size, and dots closer than this run
// together there
export const SKIP_DOT_PX = 2
export const SKIP_DOT_GAP_PX = 3
export const DEPTH_SPREAD = 3
export const DELETION_SPREAD = 2.2
const LEAST_DEPTH = 0.3
const LEAST_FREQUENCY = 0.05

// centred so the length-weighted mean depth `mean` draws at `thickness`
export const depthSqrtScale = (mean: number, thickness: number) =>
  ({
    domainMin: 0,
    domainMax: DEPTH_SPREAD * DEPTH_SPREAD * mean,
    range: [thickness * LEAST_DEPTH, thickness * DEPTH_SPREAD],
    type: 'sqrt',
  }) as const satisfies NumberScale

export const widthRange = (channel: NumberChannel, px: number) =>
  channel.field === 'frequency'
    ? [px * LEAST_FREQUENCY, px * DEPTH_SPREAD]
    : channel.field === 'depth' && channel.scale?.type === 'sqrt'
      ? depthSqrtScale(1, px).range
      : [MIN_WALKS_PX, px]

/**
 * A width channel stated `px` thick, its field over the range the resolver
 * gives it there
 *
 * @category The graph spec
 */
export function widthAt<F extends string>(
  channel: NumberChannel<F>,
  px: number,
): NumberChannel<F> {
  return channel.field === undefined
    ? { value: px }
    : {
        ...channel,
        scale: { ...channel.scale, range: widthRange(channel, px) },
      }
}

export const isDepthLinear = (channel: NumberChannel | undefined) =>
  channel?.field === 'depth' && (channel.scale?.type ?? 'linear') === 'linear'

/**
 * The thickness read back off a width channel
 *
 * the channel's value, or its range's top, which by sqrt depth or by frequency
 * is three times it
 *
 * @category The graph spec
 */
export function nodeThickness(channel: NumberChannel | undefined) {
  const top = channel?.scale?.range?.at(-1)
  const spread =
    channel?.field === 'frequency' || channel?.scale?.type === 'sqrt'
      ? DEPTH_SPREAD
      : 1
  return channel?.value ?? (top === undefined ? NODE_PX : top / spread)
}

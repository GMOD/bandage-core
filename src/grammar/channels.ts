import type { NumberChannel, NumberScale } from './spec'

export const NODE_PX = 6
export const LINK_PX = 2
export const DEPTH_SPREAD = 3
export const DELETION_SPREAD = 2.2
const LEAST_DEPTH = 0.3

// The sqrt scale a by-depth width takes, centred on the length-weighted mean
// depth `mean`: the mean draws at `thickness`, nine times it at three times
// that, and the shallowest at three tenths
export const depthSqrtScale = (mean: number, thickness: number) =>
  ({
    domainMin: 0,
    domainMax: DEPTH_SPREAD * DEPTH_SPREAD * mean,
    range: [thickness * LEAST_DEPTH, thickness * DEPTH_SPREAD],
    type: 'sqrt',
  }) as const satisfies NumberScale

export const isDepthLinear = (channel: NumberChannel | undefined) =>
  channel?.field === 'depth' && (channel.scale?.type ?? 'linear') === 'linear'

// The width a node is drawn at where widths take one value: the channel's
// value, or its range's top, which a by-depth or by-frequency scale runs to
// three times that width
export function nodeThickness(channel: NumberChannel | undefined) {
  const top = channel?.scale?.range?.at(-1)
  const spread =
    channel?.field === 'frequency' || channel?.scale?.type === 'sqrt'
      ? DEPTH_SPREAD
      : 1
  return channel?.value ?? (top === undefined ? NODE_PX : top / spread)
}

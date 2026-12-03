import { COLOR_SCHEMES } from '../colorSchemes'
import { EDGE_WIDTHS } from '../edgeWidths'
import { NODE_WIDTHS } from '../nodeWidths'
import { WALK_FIELDS } from '../walkEncoding'
import { LINK_PX, NODE_PX } from './defaults'
import { MISSING_COLOR, UNIFORM_COLOR } from './scale'
import { NODE_DEFAULT_SCHEMES, NOMINAL_FIELDS } from './spec'

import type {
  ColorChannel,
  LaneField,
  LinkNumberField,
  NodeField,
  NodeNumberField,
  NumberChannel,
  ThreadField,
} from './spec'

export interface Preset<C> {
  value: string
  label: string
  channel: C | undefined
}

const labelOf = (
  table: readonly { value: string; label: string }[],
  value: string,
) => table.find(entry => entry.value === value)?.label ?? value

const colorLabel = (value: string) => labelOf(COLOR_SCHEMES, value)

export const NODE_COLOR_PRESETS: readonly Preset<ColorChannel<NodeField>>[] = [
  { value: 'auto', label: colorLabel('auto'), channel: undefined },
  {
    value: 'uniform',
    label: colorLabel('uniform'),
    channel: { value: UNIFORM_COLOR },
  },
  {
    value: 'random',
    label: colorLabel('random'),
    channel: { field: 'node', scale: { type: 'ordinal', scheme: 'random' } },
  },
  {
    value: 'rainbow',
    label: colorLabel('rainbow'),
    channel: { field: 'order', scale: { scheme: 'wheel' } },
  },
  { value: 'depth', label: colorLabel('depth'), channel: { field: 'depth' } },
  {
    value: 'length',
    label: colorLabel('node-length'),
    channel: { field: 'length' },
  },
  {
    value: 'rank',
    label: colorLabel('stable-rank'),
    channel: { field: 'rank', scale: { scheme: 'rank' } },
  },
  {
    value: 'position',
    label: colorLabel('reference-position'),
    channel: { field: 'position', scale: { scheme: 'rainbow' } },
  },
  {
    value: 'grey',
    label: colorLabel('grey'),
    channel: { value: MISSING_COLOR },
  },
]

const nodeWidthLabel = (value: string) => labelOf(NODE_WIDTHS, value)

export const NODE_WIDTH_PRESETS: readonly Preset<
  NumberChannel<NodeNumberField>
>[] = [
  {
    value: 'walks',
    label: nodeWidthLabel('walks'),
    channel: { field: 'depth', scale: { type: 'linear' } },
  },
  {
    value: 'depth',
    label: nodeWidthLabel('depth'),
    channel: { field: 'depth', scale: { type: 'sqrt' } },
  },
  {
    value: 'frequency',
    label: nodeWidthLabel('frequency'),
    channel: { field: 'frequency' },
  },
  {
    value: 'uniform',
    label: nodeWidthLabel('uniform'),
    channel: { value: NODE_PX },
  },
]

export const LINK_WIDTH_PRESETS: readonly Preset<
  NumberChannel<LinkNumberField>
>[] = [
  {
    value: 'uniform',
    label: labelOf(EDGE_WIDTHS, 'uniform'),
    channel: { value: LINK_PX },
  },
  {
    value: 'walks',
    label: labelOf(EDGE_WIDTHS, 'walks'),
    channel: { field: 'depth', scale: { type: 'linear' } },
  },
]

export const LANE_COLOR_PRESETS: readonly Preset<ColorChannel<LaneField>>[] = [
  { value: 'auto', label: 'Auto', channel: undefined },
  {
    value: 'progress',
    label: labelOf(WALK_FIELDS, 'progress'),
    channel: { field: 'progress' },
  },
  {
    value: 'walk',
    label: labelOf(WALK_FIELDS, 'walk'),
    channel: { field: 'walk' },
  },
  {
    value: 'position',
    label: labelOf(WALK_FIELDS, 'reference'),
    channel: { field: 'position' },
  },
  {
    value: 'pass',
    label: labelOf(WALK_FIELDS, 'pass'),
    channel: { field: 'pass' },
  },
]

export const THREAD_WIDTH_PRESETS: readonly Preset<
  NumberChannel<ThreadField>
>[] = [
  {
    value: 'log',
    label: 'By the log of its haplotypes',
    channel: { field: 'count', scale: { type: 'log' } },
  },
  {
    value: 'share',
    label: 'By its share of the haplotypes',
    channel: { field: 'count', scale: { type: 'linear' } },
  },
]

type Channel = ColorChannel | NumberChannel

const typeOf = (channel: Channel) =>
  channel.scale?.type ??
  (channel.field !== undefined && NOMINAL_FIELDS.includes(channel.field)
    ? 'ordinal'
    : 'linear')

function schemeOf(channel: Channel) {
  const scheme =
    channel.scale && 'scheme' in channel.scale
      ? channel.scale.scheme
      : undefined
  const named = typeof scheme === 'object' ? scheme.name : scheme
  return (
    named ??
    NODE_DEFAULT_SCHEMES.find(([field]) => field === channel.field)?.[1]
  )
}

// Whether a channel is the preset's: a colour stated as its value, or a width
// stated as any one value, or the preset's field read through its scale type
// and, where the preset names one, its scheme
function matches(preset: Channel | undefined, channel: Channel | undefined) {
  return preset === undefined || channel === undefined
    ? preset === channel
    : preset.value !== undefined
      ? typeof preset.value === 'number'
        ? channel.value !== undefined
        : channel.value === preset.value
      : preset.field === channel.field &&
        typeOf(preset) === typeOf(channel) &&
        (schemeOf(preset) === undefined ||
          schemeOf(preset) === schemeOf(channel))
}

// The preset a dropdown shows as chosen for a channel, undefined where the
// channel is one no preset states
export function presetOf<C extends Channel>(
  presets: readonly Preset<C>[],
  channel: C | undefined,
) {
  return presets.find(preset => matches(preset.channel, channel))
}

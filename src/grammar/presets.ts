import { WALK_FIELDS } from '../walkEncoding'
import { LINK_PX, NODE_PX } from './channels'
import { MISSING_COLOR, UNIFORM_COLOR } from './scale'
import { NODE_DEFAULT_SCHEMES, NOMINAL_FIELDS } from './spec'

import type {
  ColorChannel,
  WalkColorField,
  LinkNumberField,
  NodeField,
  NodeNumberField,
  NumberChannel,
  ThreadField,
} from './spec'

export interface Preset<C> {
  value: string
  label: string
  description?: string
  channel: C | undefined
}

const labelOf = (
  table: readonly { value: string; label: string }[],
  value: string,
) => table.find(entry => entry.value === value)?.label ?? value

// Auto is no colour of its own: unset, the resolver colours an anchored graph
// by position, which a linear track beside it can be painted with too, and
// any other graph one colour, since there a ramp would be a hue nothing
// earned
export const NODE_COLOR_PRESETS: readonly Preset<ColorChannel<NodeField>>[] = [
  { value: 'auto', label: 'Auto', channel: undefined },
  { value: 'uniform', label: 'Uniform', channel: { value: UNIFORM_COLOR } },
  {
    value: 'random',
    label: 'Random',
    channel: { field: 'node', scale: { type: 'ordinal', scheme: 'random' } },
  },
  {
    value: 'rainbow',
    label: 'Rainbow',
    channel: { field: 'order', scale: { scheme: 'wheel' } },
  },
  { value: 'depth', label: 'Depth', channel: { field: 'depth' } },
  { value: 'length', label: 'Node length', channel: { field: 'length' } },
  {
    value: 'rank',
    label: 'Stable rank',
    channel: { field: 'rank', scale: { scheme: 'rank' } },
  },
  {
    value: 'position',
    label: 'Reference position',
    channel: { field: 'position', scale: { scheme: 'rainbow' } },
  },
  { value: 'grey', label: 'Grey', channel: { value: MISSING_COLOR } },
]

export const NODE_WIDTH_PRESETS: readonly Preset<
  NumberChannel<NodeNumberField>
>[] = [
  {
    value: 'walks',
    label: 'By walks',
    description:
      'As wide as the passes the walks make through a node, or in a graph folded to threads the haplotypes that walk it, each once, on one linear scale with links by walks; unfolded, the widths at a fork add up. One width while a walk holds nodes not loaded, and by depth in a graph without walks.',
    channel: { field: 'depth', scale: { type: 'linear' } },
  },
  {
    value: 'depth',
    label: 'By depth',
    description:
      'Wider the more paths carry a node, on the square root of its depth against the mean. A graph with one depth everywhere draws one width, and so does one whose walks hold nodes not loaded.',
    channel: { field: 'depth', scale: { type: 'sqrt' } },
  },
  {
    value: 'frequency',
    label: 'By frequency',
    description:
      'As wide as the share of haplotypes that pass a node, or its AF tag: full width at 100%, half at 50%, and, unfolded, wider where a haplotype passes it more than once. One width while a walk holds nodes not loaded and no AF tag is stated.',
    channel: { field: 'frequency' },
  },
  {
    value: 'uniform',
    label: 'Uniform',
    description: 'Every node the same width.',
    channel: { value: NODE_PX },
  },
]

export const LINK_WIDTH_PRESETS: readonly Preset<
  NumberChannel<LinkNumberField>
>[] = [
  {
    value: 'uniform',
    label: 'Uniform',
    description: 'Every link the same width.',
    channel: { value: LINK_PX },
  },
  {
    value: 'walks',
    label: 'By walks',
    description:
      'As wide as the passes the walks make along a link, or in a graph folded to threads the haplotypes that take it, each once, on the linear scale of nodes by walks; unfolded, the widths at a fork add up. One width while a walk holds nodes not loaded, and in a graph without walks.',
    channel: { field: 'depth', scale: { type: 'linear' } },
  },
]

export const LANE_COLOR_PRESETS: readonly Preset<
  ColorChannel<WalkColorField>
>[] = [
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

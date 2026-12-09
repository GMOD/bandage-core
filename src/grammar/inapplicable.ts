import { modeUsesLayoutEngine } from '../layoutModes.ts'
import { fallbackOf, statedAt } from './fallbacks.ts'
import { BOX_MODES } from './spec.ts'

import type { Graph } from '../types.ts'
import type { FallbackCode } from './fallbacks.ts'
import type { GraphSpec, ResolvedGraphSpec } from './spec.ts'

interface Unused {
  path: string
  code: FallbackCode
  reason: string
  drew?: unknown
}

const ENGINE_KEYS = [
  'layout.engine',
  'layout.quality',
  'layout.spread',
  'layout.spacing',
  'layout.separation',
  'layout.linear',
]

const under = (
  paths: readonly string[],
  code: FallbackCode,
  reason: string,
): Unused[] => paths.map(path => ({ path, code, reason }))

function unusedByMode(spec: GraphSpec, mode: string, graph: Graph): Unused[] {
  const boxes = BOX_MODES.some(m => m === mode)
  const drawsNodes = !boxes && mode !== 'walkrows'
  const picture = boxes ? 'tubes through boxes' : 'a bar for each walk'
  const autoFold = (spec.transform ?? []).findIndex(
    step => step.type === 'fold' && step.threshold === 'auto',
  )
  return [
    ...(boxes
      ? [
          ...under(
            ['nodes.encoding.strokeWidth'],
            'mode-inapplicable',
            `is not drawn under layout.mode '${mode}': a tube map's node is a box, as long as nodes.encoding.width says`,
          ),
          ...under(
            autoFold >= 0 ? [`transform[${autoFold}].threshold`] : [],
            'mode-inapplicable',
            `takes a number of bp under layout.mode '${mode}': 'auto' is set by the zoom, which a tube map has none of, so nothing folds`,
          ),
        ]
      : [
          ...under(
            ['nodes.encoding.width'],
            'mode-inapplicable',
            `is not drawn under layout.mode '${mode}': its nodes are lines, as wide as nodes.encoding.strokeWidth says`,
          ),
          ...under(
            ['tubes'],
            'mode-inapplicable',
            `is not drawn under layout.mode '${mode}': tubes are a tube map's`,
          ),
        ]),
    ...(drawsNodes
      ? []
      : under(
          ['paths.show', 'deletions'],
          'mode-inapplicable',
          `is not drawn under layout.mode '${mode}', which draws ${picture} and no links`,
        )),
    ...(modeUsesLayoutEngine(mode, graph)
      ? under(
          spec.layout?.engine === 'stress' ? ['layout.quality'] : [],
          'engine-inapplicable',
          "is FMMM's iteration budget, and layout.engine is 'stress'",
        )
      : under(
          ENGINE_KEYS,
          'engine-inapplicable',
          `is the force engine's, and layout.mode '${mode}' lays this graph out itself`,
        )),
  ]
}

const hasFold = (spec: GraphSpec) =>
  (spec.transform ?? []).some(step => step.type === 'fold')

function unusedWithoutItsPart(spec: GraphSpec): Unused[] {
  return [
    ...(!hasFold(spec)
      ? under(
          ['sites.encoding', 'sites.ticks.show', 'threads'],
          'needs-fold',
          'is drawn on a graph folded to threads, and transform has no fold step',
        )
      : spec.walks?.length
        ? []
        : under(
            ['threads'],
            'needs-walks',
            "is the width of a lifted walk's thread, and walks lifts none",
          )),
    ...(spec.facet?.field === undefined
      ? under(
          ['facet.columns', 'facet.sort'],
          'needs-field',
          'arranges panels, and no facet.field splits the drawing into any',
        )
      : []),
    ...(spec.rows?.show === true
      ? []
      : under(
          ['rows.kept', 'rows.sort', 'rows.ribbons.show', 'rows.blocks.show'],
          'not-shown',
          'is not drawn without rows.show',
        )),
    ...(spec.deletions?.show === false
      ? under(
          ['deletions.encoding'],
          'not-shown',
          'is not drawn while deletions.show is false',
        )
      : []),
    ...(spec.legend?.show === false
      ? under(
          ['legend.placement', 'legend.compact', 'legend.counts'],
          'not-shown',
          'is not drawn while legend.show is false',
        )
      : []),
    ...(spec.sites?.encoding?.strokeWidth?.field === 'reaching'
      ? under(
          ['sites.encoding.lightness'],
          'needs-plain-band',
          "pales a band of one width past its shortest haplotypes, and sites.encoding.strokeWidth by 'reaching' steps the band down in width",
        )
      : []),
  ]
}

const SCALED_CHANNELS = [
  'nodes.encoding.color',
  'nodes.encoding.strokeWidth',
  'nodes.encoding.opacity',
  'links.encoding.color',
  'links.encoding.strokeWidth',
  'links.encoding.opacity',
  'deletions.encoding.strokeWidth',
]

const VALUED_CHANNELS = [
  ...SCALED_CHANNELS,
  'threads.encoding.strokeWidth',
  'tubes.encoding.color',
  'tubes.encoding.strokeWidth',
]

function scaleBesideValue(spec: GraphSpec): Unused[] {
  const channels = [
    ...VALUED_CHANNELS,
    ...(spec.walks ?? []).map((_, i) => `walks[${i}].encoding.color`),
  ]
  return under(
    channels
      .filter(channel => statedAt(spec, `${channel}.value`) !== undefined)
      .map(channel => `${channel}.scale`),
    'needs-field',
    'maps a field, and its channel states one value for every mark',
  )
}

const statesNeither = (spec: GraphSpec, channel: string) =>
  ['field', 'value'].every(
    member => statedAt(spec, `${channel}.${member}`) === undefined,
  )

function scaleWithNothingToMap(
  spec: GraphSpec,
  resolved: ResolvedGraphSpec,
): Unused[] {
  const channels = [
    ...VALUED_CHANNELS,
    ...(spec.walks ?? []).map((_, i) => `walks[${i}].encoding.color`),
  ]
  return under(
    channels
      .filter(
        channel =>
          statesNeither(spec, channel) &&
          statedAt(resolved, `${channel}.field`) === undefined,
      )
      .map(channel => `${channel}.scale`),
    'needs-field',
    'maps a field, and its channel states none and has none unset',
  )
}

const isPlain = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function unknownOffOrdinal(
  spec: GraphSpec,
  resolved: ResolvedGraphSpec,
): Unused[] {
  const channels = [
    ...SCALED_CHANNELS,
    ...(spec.walks ?? []).map((_, i) => `walks[${i}].encoding.color`),
  ]
  return channels.flatMap(channel => {
    const scale = statedAt(resolved, `${channel}.scale`)
    const type =
      isPlain(scale) && typeof scale.type === 'string' ? scale.type : 'linear'
    return type === 'ordinal'
      ? []
      : under(
          [`${channel}.scale.unknown`],
          'needs-ordinal-scale',
          `paints a value outside an ordinal scale's domain, and this scale is ${type}`,
        )
  })
}

export const asksForSomething = (stated: unknown) =>
  stated !== undefined && stated !== false && stated !== null

// The stated keys this drawing has no use for: another layout mode's, or one
// whose own part the spec leaves off
export function inapplicableFallbacks(
  spec: GraphSpec,
  resolved: ResolvedGraphSpec,
  mode: string,
  graph: Graph,
) {
  return [
    ...unusedByMode(spec, mode, graph),
    ...scaleBesideValue(spec),
    ...unusedWithoutItsPart(spec),
    ...scaleWithNothingToMap(spec, resolved),
    ...unknownOffOrdinal(spec, resolved),
  ]
    .filter(({ path }) => asksForSomething(statedAt(spec, path)))
    .map(({ path, code, reason, drew }) =>
      fallbackOf(spec, path, code, reason, drew),
    )
}

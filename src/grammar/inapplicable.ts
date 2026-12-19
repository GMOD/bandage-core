import { backboneContigCount } from '../anchoredNodes.ts'
import { ROWS_MODE } from '../layoutModeValues.ts'
import { layoutModeByValue, modeUsesLayoutEngine } from '../layoutModes.ts'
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

const FIGURE_MODES = ['anchored', 'ordered', 'samplerows']

const ENGINE_KEYS = [
  'layout.engine',
  'layout.quality',
  'layout.spread',
  'layout.spacing',
  'layout.separation',
]

const under = (
  paths: readonly string[],
  code: FallbackCode,
  reason: string,
): Unused[] => paths.map(path => ({ path, code, reason }))

function unusedByMode(spec: GraphSpec, mode: string, graph: Graph): Unused[] {
  const boxes = BOX_MODES.some(m => m === mode)
  const drawsNodes = !boxes && mode !== ROWS_MODE
  const picture = boxes ? 'tubes through boxes' : 'a bar for each walk'
  return [
    ...(boxes
      ? [
          ...under(
            ['nodes.encoding.strokeWidth'],
            'mode-inapplicable',
            `is not drawn under layout.mode '${mode}': a tube map's node is a box, as long as nodes.encoding.width says`,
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

function unavailableBecause(graph: Graph) {
  const contigs = backboneContigCount(graph)
  return contigs > 1
    ? `whose reference lies on ${contigs} contigs`
    : contigs === 1
      ? 'which has no node off its reference'
      : 'which has no reference'
}

function unavailableMode(mode: string, graph: Graph): Unused[] {
  const figured = FIGURE_MODES.some(m => m === mode)
  return figured && !layoutModeByValue(mode).available(graph)
    ? under(
        ['layout.mode'],
        'mode-unavailable',
        `cannot lay out this graph, ${unavailableBecause(graph)}: laid out by force`,
      ).map(unused => ({ ...unused, drew: 'force' }))
    : []
}

function unusedUnderALift(
  spec: GraphSpec,
  resolved: ResolvedGraphSpec,
  lifted: number,
  graph: Graph,
): Unused[] {
  const fadesByLifted = resolved.nodes?.encoding?.opacity?.field === 'lifted'
  return lifted === 0
    ? [
        ...under(
          spec.resolve?.scale?.color === 'shared'
            ? ['resolve.scale.color']
            : [],
          'needs-walks',
          'puts every lifted walk on one colour scale, and no walk is lifted',
        ),
      ]
    : [
        ...under(
          resolved.nodes?.encoding?.color?.field === 'position'
            ? []
            : ['nodes.encoding.color.scale', 'nodes.encoding.color.legend'],
          'lifted-over',
          'paints no node while a walk is lifted: what a lifted walk takes draws as the walk, and the rest in one faded ink',
        ),
        ...(fadesByLifted
          ? []
          : [
              {
                path: 'nodes.encoding.opacity',
                code: 'lifted-over' as const,
                reason:
                  "fades nothing while a walk is lifted unless by 'lifted': what no lifted walk takes draws at full ink",
                drew: { value: 1 },
              },
            ]),
        ...under(
          graph.threadFold ? ['deletions.encoding'] : [],
          'lifted-over',
          'is not drawn while a walk is lifted on a graph folded to threads, where a skip draws as the threads that take it',
        ),
        ...under(
          graph.threadFold ? [] : ['labels.shares.show'],
          'lifted-over',
          'writes no share while a walk is lifted on a graph not folded, where no length is written',
        ),
      ]
}

const hasFold = (spec: GraphSpec) =>
  (spec.transform ?? []).some(step => step.type === 'fold')

function unusedWithoutItsPart(spec: GraphSpec, mode: string): Unused[] {
  return [
    ...(!hasFold(spec)
      ? under(
          [
            'sites.encoding',
            'sites.ticks.show',
            'threads.encoding',
            'threads.minWidth',
          ],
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
    ...(spec.rows?.show === true || mode === ROWS_MODE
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

const oneValueDrawn = (channel: string, value: unknown): Unused => ({
  path: `${channel}.scale`,
  code: 'needs-field',
  reason: `maps a field, and ${channel} has none to map: it draws every mark at the one value ${JSON.stringify(value)}`,
  drew: { value },
})

function scaleBesideValue(spec: GraphSpec): Unused[] {
  const channels = [
    ...VALUED_CHANNELS,
    ...(spec.walks ?? []).map((_, i) => `walks[${i}].encoding.color`),
  ]
  return channels.flatMap(channel => {
    const value = statedAt(spec, `${channel}.value`)
    return value === undefined ? [] : [oneValueDrawn(channel, value)]
  })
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
  return channels
    .filter(
      channel =>
        statesNeither(spec, channel) &&
        statedAt(resolved, `${channel}.field`) === undefined,
    )
    .map(channel => {
      const value = statedAt(resolved, `${channel}.value`)
      return value === undefined
        ? {
            path: `${channel}.scale`,
            code: 'needs-field' as const,
            reason: `maps a field, and ${channel} has none to map: none is stated and none is its default`,
          }
        : oneValueDrawn(channel, value)
    })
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

const KEYED_BY_CLASS = ['nodes.encoding.color', 'links.encoding.color']

const CONTINUOUS = ['domainMin', 'domainMax', 'domainMid', 'reverse', 'clamp']

const article = (word: string) => (/^[aeio]/.test(word) ? 'an' : 'a')

// a walk's scheme is its colour family, whatever its scale
const keysUnreadBy = (type: string, channel: string) =>
  type === 'identity'
    ? [
        ...CONTINUOUS,
        'domain',
        'range',
        channel.startsWith('walks[') ? 'scheme.extent' : 'scheme',
      ]
    : type === 'ordinal' || type === 'threshold'
      ? CONTINUOUS
      : []

function unreadByScaleType(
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
    const domainless = !(isPlain(scale) && Array.isArray(scale.domain))
    // a domain measured from the drawing holds every value drawn, so a value
    // outside it is painted only where the spec states one
    const unstated = !Array.isArray(statedAt(spec, `${channel}.scale.domain`))
    const width = channel.endsWith('.strokeWidth')
    return [
      ...under(
        keysUnreadBy(type, channel).map(key => `${channel}.scale.${key}`),
        'scale-unread',
        `is not read by ${article(type)} ${type} scale`,
      ),
      // a width alone runs from 0 px, and a linear or sqrt one alone
      ...under(
        width && (type === 'linear' || type === 'sqrt')
          ? []
          : [`${channel}.scale.zero`],
        'scale-unread',
        width
          ? `is not read by ${article(type)} ${type} scale`
          : 'is read by a width alone',
      ),
      ...(type === 'threshold' && domainless
        ? [
            {
              path: `${channel}.scale`,
              code: 'needs-domain' as const,
              reason:
                'is a threshold scale and states no domain to cut at: one class',
              drew: 'one class',
            },
          ]
        : []),
      ...under(
        type === 'ordinal' && channel.endsWith('.color')
          ? [
              ...(unstated ? [`${channel}.scale.unknown`] : []),
              ...(domainless && KEYED_BY_CLASS.includes(channel)
                ? [`${channel}.scale.names`]
                : []),
            ]
          : [],
        'needs-domain',
        "is read against an ordinal scale's domain, and the scale states none",
      ),
    ]
  })
}

const scaleOf = (channel: unknown) =>
  isPlain(channel) && isPlain(channel.scale) ? channel.scale : undefined

const rangeBottom = (scale: Readonly<Record<string, unknown>>) =>
  Array.isArray(scale.range) ? (scale.range[0] as unknown) : undefined

// links keyed in the nodes' row, as graphKey does where they share one scale
// and its thin end: a fold's nodes start thicker than its links
function linkKeySharedWithNodes(resolved: ResolvedGraphSpec): Unused[] {
  const nodes = scaleOf(resolved.nodes?.encoding?.strokeWidth)
  const links = scaleOf(resolved.links?.encoding?.strokeWidth)
  const shared =
    resolved.resolve?.scale?.strokeWidth !== 'independent' &&
    nodes !== undefined &&
    links !== undefined &&
    nodes.domainMax === links.domainMax &&
    nodes.type === links.type &&
    rangeBottom(nodes) === rangeBottom(links)
  return shared
    ? under(
        [
          'links.encoding.strokeWidth.legend',
          'links.encoding.strokeWidth.scale.names',
        ],
        'key-shared',
        "is keyed with the nodes' thickness, which links share under resolve.scale.strokeWidth 'shared'",
      )
    : []
}

export const asksForSomething = (stated: unknown) =>
  stated !== undefined && stated !== false && stated !== null

// labels.loops' names and their colour, which need walks to name, a field
// to name them by, and for a colour by field the nodes coloured by that field
function unusedLoopNames(
  spec: GraphSpec,
  resolved: ResolvedGraphSpec,
  graph: Graph,
): Unused[] {
  const loops = spec.labels?.loops
  const byField = loops?.encoding?.color?.field
  const nodesBy = resolved.nodes?.encoding?.color?.field
  return loops?.show === false
    ? under(
        ['labels.loops.field', 'labels.loops.max', 'labels.loops.encoding'],
        'not-shown',
        'is not written while labels.loops.show is false',
      )
    : !graph.paths?.length
      ? under(
          ['labels.loops.field', 'labels.loops.max', 'labels.loops.encoding'],
          'needs-walks',
          "names a loop's walks, and the graph has none",
        )
      : loops?.field === undefined
        ? under(
            ['labels.loops.max', 'labels.loops.encoding'],
            'needs-field',
            'shapes the names a loop writes, and no labels.loops.field names any',
          )
        : byField !== undefined && byField !== nodesBy
          ? under(
              ['labels.loops.encoding.color.field'],
              'needs-field',
              `colours a loop's names as the nodes ${byField} colours, and nodes.encoding.color maps ${nodesBy ?? 'no field'}`,
            )
          : []
}

export function inapplicableFallbacks(
  spec: GraphSpec,
  resolved: ResolvedGraphSpec,
  mode: string,
  graph: Graph,
  lifted: number,
) {
  return [
    ...unavailableMode(mode, graph),
    ...unusedByMode(spec, mode, graph),
    ...scaleBesideValue(spec),
    ...unusedWithoutItsPart(spec, mode),
    ...unusedUnderALift(spec, resolved, lifted, graph),
    ...scaleWithNothingToMap(spec, resolved),
    ...unknownOffOrdinal(spec, resolved),
    ...unreadByScaleType(spec, resolved),
    ...linkKeySharedWithNodes(resolved),
    ...unusedLoopNames(spec, resolved, graph),
  ]
    .filter(({ path }) => asksForSomething(statedAt(spec, path)))
    .map(({ path, code, reason, drew }) =>
      fallbackOf(spec, path, code, reason, drew),
    )
}

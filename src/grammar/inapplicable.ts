import { backboneContigCount } from '../anchoredNodes.ts'
import { followsGenes } from '../genes/geneColor'
import { ROWS_MODE } from '../layoutModeValues.ts'
import { layoutModeByValue, modeUsesLayoutEngine } from '../layoutModes.ts'
import { layoutEngineOf } from '../pipeline.ts'
import { buildNeighbors } from '../referenceSpan.ts'
import { fallbackOf, statedAt } from './fallbacks.ts'
import { scaledChannels } from './scaledChannels.ts'
import { BOX_MODES } from './spec.ts'

import type { Graph } from '../types.ts'
import type { FallbackCode } from './fallbacks.ts'
import type { GraphSpec, ResolvedGraphSpec, ScaleType } from './spec.ts'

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

function isOnePiece(graph: Graph) {
  const neighbors = buildNeighbors(graph)
  const first = graph.nodes[0]
  const seen = new Set(first ? [first.id] : [])
  // a set's iteration takes in what is added while it runs
  for (const id of seen) {
    for (const next of neighbors.get(id) ?? []) {
      seen.add(next)
    }
  }
  return seen.size === graph.nodes.length
}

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
      : [
          ...under(
            ['paths.show', 'links', 'deletions'],
            'mode-inapplicable',
            `is not drawn under layout.mode '${mode}', which draws ${picture} and no links`,
          ),
          ...under(
            ['genes.encoding.color'],
            'mode-inapplicable',
            `is not drawn under layout.mode '${mode}', which draws ${picture} and its genes in one colour`,
          ),
        ]),
    ...(modeUsesLayoutEngine(mode, graph)
      ? layoutEngineOf(spec.layout, graph) === 'stress'
        ? [
            ...under(
              ['layout.quality'],
              'engine-inapplicable',
              "is FMMM's iteration budget, and the 'stress' engine lays this graph out",
            ),
            ...under(
              spec.layout?.separation !== undefined && isOnePiece(graph)
                ? ['layout.separation']
                : [],
              'engine-inapplicable',
              'is the gap between disconnected parts, and this graph is one part',
            ),
          ]
        : []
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
        ...under(
          backboneContigCount(graph) === 0 ? ['links.arrows.every'] : [],
          'needs-reference',
          'adds heads to the links that run the way of the reference, and this graph has none: each link with room has a head without it',
        ),
      ]
    : [
        ...under(
          resolved.nodes?.encoding?.color?.field === 'position' ||
            resolved.threads?.mark === 'line'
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
          spec.links?.show === false
            ? []
            : ['links.arrows.show', 'links.arrows.every'],
          'lifted-over',
          'is not drawn while a walk is lifted, where only the walks have heads',
        ),
        ...under(
          graph.threadFold ? ['deletions.encoding'] : [],
          'lifted-over',
          'is not drawn while a walk is lifted on a graph folded to threads, where a skip draws as the threads that take it',
        ),
        ...under(
          graph.threadFold ? [] : ['labels.haplotypes.show'],
          'lifted-over',
          'writes no count while a walk is lifted on a graph not folded, where no length is written',
        ),
      ]
}

// The unroll step lines walks up for a tube map alone, and leaves a graph with
// reads as it is, since a read aligns to a node and not to one copy of it
const unusedUnroll = (spec: GraphSpec, mode: string, graph: Graph) =>
  (spec.transform ?? []).flatMap((step, i) =>
    step.type !== 'unroll'
      ? []
      : !BOX_MODES.some(m => m === mode)
        ? under(
            [`transform[${i}]`],
            'mode-inapplicable',
            `unrolls nothing under layout.mode '${mode}': its copies are a tube map's boxes`,
          )
        : graph.reads
          ? under(
              [`transform[${i}]`],
              'fold-nothing',
              'unrolls nothing on a graph with reads, which align to a node and not to one copy of it',
            )
          : [],
  )

const hasFold = (spec: GraphSpec) =>
  (spec.transform ?? []).some(step => step.type === 'fold')

function unusedWithoutItsPart(spec: GraphSpec, mode: string): Unused[] {
  return [
    ...(hasFold(spec)
      ? []
      : under(
          [
            'sites.encoding',
            'sites.ticks.show',
            ...(spec.walks?.length ? ['threads.encoding'] : []),
          ],
          'needs-fold',
          'is drawn on a graph folded to threads, and transform has no fold step',
        )),
    ...(spec.walks?.length
      ? []
      : under(
          ['threads'],
          'needs-walks',
          'is how a lifted walk is drawn, and walks lifts none',
        )),
    ...(spec.facet?.field === undefined
      ? under(
          ['facet.columns', 'facet.sort'],
          'needs-field',
          'arranges panels, and no facet.field splits the drawing into any',
        )
      : spec.facet.field === 'sample'
        ? under(
            ['facet.columns'],
            'needs-field',
            "wraps a facet by walk, and by 'sample' the panels are a row per sample and a column per haplotype",
          )
        : []),
    ...(spec.rows?.show === true || mode === ROWS_MODE
      ? []
      : under(
          ['rows.kept', 'rows.sort', 'rows.ribbons.show', 'rows.blocks.show'],
          'not-shown',
          'is not drawn without rows.show',
        )),
    ...(mode === ROWS_MODE
      ? []
      : under(
          ['rows.align'],
          'not-shown',
          'places the bars of the walk rows layout alone',
        )),
    ...(spec.links?.show === false
      ? under(
          ['links.arrows.show', 'links.arrows.every', 'links.encoding'],
          'not-shown',
          'is not drawn while links.show is false',
        )
      : spec.links?.arrows?.show === false
        ? under(
            ['links.arrows.every'],
            'not-shown',
            'is not drawn while links.arrows.show is false',
          )
        : []),
    ...(spec.deletions?.show === false
      ? under(
          ['deletions.encoding'],
          'not-shown',
          'is not drawn while deletions.show is false',
        )
      : []),
    ...(spec.axis?.ticks?.show === false
      ? under(
          ['axis.ticks.interval'],
          'not-shown',
          'is not drawn while axis.ticks.show is false',
        )
      : []),
    ...(spec.genes?.show === false
      ? under(
          ['genes.copies', 'genes.encoding', 'genes.data.names'],
          'not-shown',
          'is not drawn while genes.show is false',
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

const oneValueDrawn = (channel: string, value: unknown): Unused => ({
  path: `${channel}.scale`,
  code: 'needs-field',
  reason: `maps a field, and ${channel} has none to map: it draws every mark at the one value ${JSON.stringify(value)}`,
  drew: { value },
})

const channelPaths = (spec: GraphSpec) =>
  scaledChannels(spec).map(({ path }) => path)

function scaleBesideValue(spec: GraphSpec): Unused[] {
  return channelPaths(spec).flatMap(channel => {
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
  return channelPaths(spec)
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

const unknownOffOrdinal = (resolved: ResolvedGraphSpec): Unused[] =>
  scaledChannels(resolved).flatMap(({ path, type }) =>
    type === 'ordinal'
      ? []
      : under(
          [`${path}.scale.unknown`],
          'needs-ordinal-scale',
          `paints a value outside an ordinal scale's domain, and this scale is ${type}`,
        ),
  )

const KEYED_BY_CLASS = ['nodes.encoding.color', 'links.encoding.color']

function genesWithoutADomain(resolved: ResolvedGraphSpec): Unused[] {
  const color = resolved.genes?.encoding?.color
  return color?.field !== undefined && followsGenes(color.scale ?? {})
    ? [
        {
          path: 'genes.encoding.color',
          code: 'needs-domain',
          reason:
            'maps a field over no stated domain, so its colours would follow the genes loaded: every gene outlined in gold',
          drew: 'gold outlines',
        },
      ]
    : []
}

const CONTINUOUS = ['domainMin', 'domainMax', 'domainMid', 'reverse', 'clamp']

const article = (word: string) => (/^[aeio]/.test(word) ? 'an' : 'a')

// The widths tubemap-core draws, whose log scale is its own and takes no ends
const TUBE_MAP_WIDTHS = ['nodes.encoding.width', 'tubes.encoding.strokeWidth']

const keysUnreadBy = (type: ScaleType, channel: string) =>
  TUBE_MAP_WIDTHS.includes(channel)
    ? type === 'linear'
      ? ['invalid']
      : ['domain', 'range']
    : type === 'identity'
      ? [...CONTINUOUS, 'domain', 'range', 'scheme']
      : type === 'ordinal' || type === 'threshold'
        ? CONTINUOUS
        : []

function unreadByScaleType(
  spec: GraphSpec,
  resolved: ResolvedGraphSpec,
): Unused[] {
  return scaledChannels(resolved).flatMap(({ path: channel, scale, type }) => {
    const domainless = !Array.isArray(scale?.domain)
    // a domain measured from the drawing holds every value drawn, so a value
    // outside it is painted only where the spec states one
    const unstated = !Array.isArray(statedAt(spec, `${channel}.scale.domain`))
    return [
      ...under(
        keysUnreadBy(type, channel).map(key => `${channel}.scale.${key}`),
        'scale-unread',
        `is not read by ${article(type)} ${type} scale`,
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

function linkKeySharedWithNodes(resolved: ResolvedGraphSpec): Unused[] {
  const nodes = scaleOf(resolved.nodes?.encoding?.strokeWidth)
  const links = scaleOf(resolved.links?.encoding?.strokeWidth)
  const shared =
    resolved.resolve?.scale?.strokeWidth !== 'independent' &&
    nodes !== undefined &&
    links !== undefined &&
    nodes.domainMax === links.domainMax &&
    nodes.type === links.type &&
    JSON.stringify(nodes.range) === JSON.stringify(links.range)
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

const ownScaleWithOneWidth = (resolved: ResolvedGraphSpec) =>
  under(
    resolved.resolve?.scale?.strokeWidth === 'independent' &&
      resolved.links?.encoding?.strokeWidth?.field === undefined
      ? ['resolve.scale.strokeWidth']
      : [],
    'needs-field',
    'keeps the widths of links on a scale of their own, and links.encoding.strokeWidth maps no field: every link is one width',
  )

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

// Another mode's key is named once, at its part or channel, and what lies
// under it not again
const underNamed = (named: readonly Unused[], path: string) =>
  named.some(
    ({ code, path: outer }) =>
      code === 'mode-inapplicable' && path.startsWith(`${outer}.`),
  )

export function inapplicableFallbacks(
  spec: GraphSpec,
  resolved: ResolvedGraphSpec,
  mode: string,
  graph: Graph,
  lifted: number,
) {
  const byMode = unusedByMode(spec, mode, graph)
  const byKey = [
    ...scaleBesideValue(spec),
    ...unusedUnroll(spec, mode, graph),
    ...unusedWithoutItsPart(spec, mode),
    ...unusedUnderALift(spec, resolved, lifted, graph),
    ...scaleWithNothingToMap(spec, resolved),
    ...unknownOffOrdinal(resolved),
    ...unreadByScaleType(spec, resolved),
    ...genesWithoutADomain(resolved),
    ...linkKeySharedWithNodes(resolved),
    ...ownScaleWithOneWidth(resolved),
    ...unusedLoopNames(spec, resolved, graph),
  ].filter(({ path }) => !underNamed(byMode, path))
  return [...unavailableMode(mode, graph), ...byMode, ...byKey]
    .filter(({ path }) => asksForSomething(statedAt(spec, path)))
    .map(({ path, code, reason, drew }) =>
      fallbackOf(spec, path, code, reason, drew),
    )
}

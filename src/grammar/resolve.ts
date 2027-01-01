import { ONE_WIDTH_NOTE_TEXT } from '@gmod/gfa-tabix/text'

import { isBackbone } from '../anchoredNodes'
import { parseRegion } from '../gbzCut'
import { geneChannel } from '../genes/geneColor'
import { haplotypesShown, walkOverlapsText } from '../graphLabels'
import {
  COUNT_LANE_LOG_PX,
  COUNT_LANE_PX,
  MIN_SHARE_LANE_PX,
  MIN_WALKS_PX,
  SHARE_LANE_PX,
  THREAD_CONTIG_THICKNESS,
  haplotypeCount,
  meanDepth,
  mostPasses,
  passesUncounted,
} from '../nodeWidths'
import {
  anchorGraph,
  anchoredAlong,
  isReferenceWalk,
  pathOrigin,
  walkNamed,
} from '../pathAnchoring'
import { MAX_PATH_COLORS, pathColorsLegible } from '../pathColors'
import { layoutEngineOf } from '../pipeline'
import {
  FADED_ALPHA,
  REFERENCE_RAMP_ALT_CSS,
  abgrHex,
} from '../renderer/colorBits'
import { pushAll } from '../util/groups'
import { maxOf, minOf } from '../util/minMax'
import {
  WALK_SCHEMES,
  oklab,
  resolveEncoding,
  splitFamilies,
} from '../walkEncoding'
import { liftedAlone } from '../walkPieces'
import {
  DELETION_SPREAD,
  DEPTH_SPREAD,
  LINK_PX,
  NODE_PX,
  depthSqrtScale,
  isDepthLinear,
  nodeThickness,
  widthAt,
  widthRange,
} from './channels'
import { GRAPH_DEFAULTS, withDefaults } from './defaults'
import { fallbackOf } from './fallbacks.ts'
import {
  LINK_ACCESSORS,
  fieldContext,
  onPositionContig,
  isNodeField,
  isRowField,
  nodeValue,
  withTextColumn,
  walksWhole,
} from './fields'
import { inapplicableFallbacks } from './inapplicable.ts'
import { graphSpecOf } from './read'
import {
  MISSING_COLOR,
  UNIFORM_COLOR,
  cssAbgr,
  hasDomain,
  unlessStated,
} from './scale'
import { BOX_MODES, NODE_DEFAULT_SCHEMES, NOMINAL_FIELDS } from './spec'
import { panelsSorted, unmatchedFallbacks } from './unmatched.ts'

import type { Graph, GraphPath } from '../types'
import type { WalkEncoding, WalkLayer, WalkScheme } from '../walkEncoding'
import type { Picks } from '../walkPieces'
import type { Fallback, FallbackCode } from './fallbacks.ts'
import type { FieldContext } from './fields'
import type { FieldValue } from './scale'
import type {
  ColorChannel,
  ColorScale,
  GraphSpec,
  LinkEncoding,
  LinkColorField,
  LinkField,
  MarkColorChannel,
  NamedPass,
  NodeEncoding,
  NodeColumn,
  LinkNumberField,
  NodeWidthField,
  NumberChannel,
  NumberedPass,
  NumberScale,
  ResolvedGraphSpec,
  Scheme,
  ThreadWidth,
  WalkColorField,
  WalkSpec,
} from './spec'

export const OFF_REFERENCE_COLOR = abgrHex(cssAbgr(REFERENCE_RAMP_ALT_CSS) ?? 0)

interface Context {
  spec: GraphSpec
  graph: Graph
  picks?: Picks
  fields: FieldContext
  region?: { start: number; end: number }
  shared: boolean
  sharedColor: boolean
  fallbacks: Fallback[]
}

const loaded = (graph: Graph) => graph.nodes.filter(node => !node.placeholder)

function extent(values: readonly (number | string | undefined)[]) {
  const numbers = values.flatMap(v =>
    typeof v === 'number' && Number.isFinite(v) ? [v] : [],
  )
  return numbers.length > 0
    ? { min: minOf(numbers), max: maxOf(numbers) }
    : { min: 0, max: 1 }
}

const leastPositive = (values: readonly FieldValue[]) =>
  values.reduce<number>(
    (least, v) => (typeof v === 'number' && v > 0 && v < least ? v : least),
    Number.POSITIVE_INFINITY,
  )

const UNMEASURED_LOG_FLOOR = 1

function aboveZeroUnderLog<S extends ColorScale | NumberScale>(
  scale: S,
  values: () => readonly FieldValue[],
): S {
  const startsAtZero =
    scale.type === 'log' &&
    scale.domainMin !== undefined &&
    scale.domainMin <= 0
  const least = startsAtZero ? leastPositive(values()) : undefined
  return least === undefined
    ? scale
    : {
        ...scale,
        domainMin: Number.isFinite(least) ? least : UNMEASURED_LOG_FLOOR,
      }
}

const nodeValues = (field: NodeColumn, context: Context) =>
  loaded(context.graph).map(node => nodeValue(node, field, context.fields))

// What the position ramp runs over: the region, or the reference drawn, from
// its first node's start to its last one's end, so the key states the stretch
// the ramp covers and one long node is shaded along its length
function positionDomain({ region, graph, fields }: Context) {
  const ends = graph.nodes.flatMap(node =>
    isBackbone(node) && onPositionContig(node, fields)
      ? [node.stable.start, node.stable.start + node.length]
      : [],
  )
  const { min, max } = extent(ends)
  return region && region.end > region.start
    ? { domainMin: region.start, domainMax: region.end }
    : { domainMin: min, domainMax: max > min ? max : min + 1 }
}

const maxRank = (graph: Graph) =>
  loaded(graph).reduce(
    (most, node) => Math.max(most, node.stable?.rank ?? 0),
    0,
  )

const defaultScheme = (field: NodeColumn) =>
  NODE_DEFAULT_SCHEMES.find(([f]) => f === field)?.[1]

const typeOf = (field: string) =>
  NOMINAL_FIELDS.includes(field) ? 'ordinal' : 'linear'

function colorDomain(field: NodeColumn, context: Context) {
  const { min, max } = extent(nodeValues(field, context))
  return field === 'position'
    ? positionDomain(context)
    : field === 'order'
      ? { domainMin: 0, domainMax: context.graph.nodes.length }
      : field === 'rank'
        ? { domainMin: 1, domainMax: maxRank(context.graph) }
        : { domainMin: min, domainMax: max }
}

// A node table column's values, each once, in order
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

// Whether a node colour's field holds numbers: a field of the grammar's, some
// of whose values are names, or a node table column of numbers alone
const isNumberField = (field: NodeColumn, { fields }: Context) =>
  isNodeField(field) || fields.numericColumns().has(field)

// Whether a colour scale that states no type says its values are classes: its
// domain names them, or its scheme is a hue circle, whose two ends are one hue
const namesClasses = ({ domain, scheme }: ColorScale) => {
  const name = typeof scheme === 'object' ? scheme.name : scheme
  return (
    domain?.some(value => typeof value === 'string') === true ||
    name === 'wheel' ||
    name === 'random'
  )
}

// A field's values, each once: a node field of the grammar's whose values are
// all numbers in numeric order, else in code-point order, as a column of the
// node table holding any text is
function columnValues(field: NodeColumn, context: Context) {
  const fields = withTextColumn(context.fields, field)
  const values = [
    ...new Set(
      nodeValues(field, { ...context, fields }).flatMap(value =>
        value === undefined || value === '' ? [] : [String(value)],
      ),
    ),
  ]
  const numbers = values.map(Number)
  return isNumberField(field, context) && numbers.every(Number.isFinite)
    ? values.toSorted((x, y) => Number(x) - Number(y))
    : values.toSorted(byText)
}

const INVALID_COLORS: Readonly<Partial<Record<string, string>>> = {
  position: OFF_REFERENCE_COLOR,
  rank: MISSING_COLOR,
}

function nodeColor(
  channel: MarkColorChannel<NodeColumn> | undefined,
  context: Context,
  boxes: boolean,
): MarkColorChannel<NodeColumn> {
  const anchored = !!context.graph.anchoredBy && !boxes
  const implied: MarkColorChannel<NodeColumn> = anchored
    ? {
        field: 'position',
        ...(channel?.scale ? { scale: channel.scale } : {}),
        ...(channel?.legend ? { legend: channel.legend } : {}),
      }
    : { value: UNIFORM_COLOR }
  const unset = channel?.field === undefined && channel?.value === undefined
  const stated =
    channel && !unset
      ? channel
      : named(
          context,
          'nodes.encoding.color',
          'color-default',
          anchored
            ? 'unset: the graph is anchored, so by position on the reference'
            : boxes
              ? "unset: a tube map's tubes take the walks' colours, so its boxes one"
              : 'unset: the graph is not anchored, so one colour',
          implied,
        )
  const field = stated.field
  const scale = stated.scale ?? {}
  const type =
    scale.type ??
    (field === undefined
      ? 'linear'
      : isNodeField(field)
        ? typeOf(field)
        : context.fields.numericColumns().has(field) && !namesClasses(scale)
          ? 'linear'
          : 'ordinal')
  const continuous = type === 'linear' || type === 'log' || type === 'sqrt'
  return field === undefined
    ? stated
    : {
        field,
        ...(stated.legend ? { legend: stated.legend } : {}),
        scale: aboveZeroUnderLog(
          {
            ...(continuous && !hasDomain(scale)
              ? colorDomain(field, context)
              : {}),
            ...(type === 'ordinal' && field !== 'node' && !scale.domain
              ? { domain: columnValues(field, context) }
              : {}),
            type,
            ...(defaultScheme(field) && !scale.range
              ? { scheme: defaultScheme(field) }
              : {}),
            ...(INVALID_COLORS[field]
              ? { invalid: INVALID_COLORS[field] }
              : {}),
            ...scale,
          },
          () => nodeValues(field, context),
        ),
      }
}

// The node channels that name a column no node of the graph has: a column
// the node table lacks, or a table the host did not read
function unheldColumns({ graph, spec }: Context) {
  const channels = [
    ['nodes.encoding.color.field', spec.nodes?.encoding?.color?.field],
    ['labels.nodes.field', spec.labels?.nodes?.field],
  ] as const
  return channels.flatMap(([path, field]) =>
    field === undefined ||
    isNodeField(field) ||
    graph.nodes.some(node => node.fields?.[field] !== undefined)
      ? []
      : [
          fallbackOf(
            spec,
            path,
            'column-unheld',
            `names ${field}, which no node of data.nodes has, so it draws as unset`,
          ),
        ],
  )
}

// The node table's columns a node channel names that are named as a node
// field of the grammar's, which the channel reads in their place
function shadowedColumns({ graph, spec }: Context) {
  const columns = new Set(graph.nodes.flatMap(n => Object.keys(n.fields ?? {})))
  return [...columns]
    .filter(column => isNodeField(column))
    .map(column =>
      fallbackOf(
        spec,
        'data.nodes',
        'column-shadowed',
        `has a column ${column}, which the grammar's node field of that name stands in for, in a channel naming it and in the node tables`,
      ),
    )
}

// A node colour by the one walk, sample or haplotype stepping on each node,
// which a cut that did not load every step of every walk cannot say
function soleUnstated({ graph, spec }: Context) {
  const field = spec.nodes?.encoding?.color?.field
  return field !== undefined && isRowField(field) && !walksWhole(graph)
    ? [
        fallbackOf(
          spec,
          'nodes.encoding.color.field',
          'walks-unloaded',
          `colours no node by ${field}: the cut did not load every step of every walk, so another may step on a node`,
        ),
      ]
    : []
}

function named<T>(
  context: Pick<Context, 'fallbacks' | 'spec'>,
  path: string,
  code: FallbackCode,
  reason: string,
  value: T,
  drew: unknown = value,
) {
  context.fallbacks.push(fallbackOf(context.spec, path, code, reason, drew))
  return value
}

function pathsShown(paths: GraphSpec['paths'], context: Context) {
  const count = context.graph.paths?.length ?? 0
  return paths?.show === true && !pathColorsLegible(count)
    ? named(
        context,
        'paths.show',
        'paths-uncoloured',
        count === 0
          ? 'the graph has no paths to colour'
          : `${count} paths are past the ${MAX_PATH_COLORS} colours a drawing can tell apart`,
        { ...paths, show: false },
        false,
      )
    : paths
}

const uniform = <F extends string>(
  context: Context,
  path: string,
  code: FallbackCode,
  reason: string,
  value: number,
): NumberChannel<F> => named(context, path, code, reason, { value })

const mostNodePasses = (graph: Graph) =>
  loaded(graph).reduce((most, node) => Math.max(most, node.depth), 1)

function depthSqrt(
  channel: NumberChannel<NodeWidthField>,
  context: Context,
  thickness: number,
): NumberChannel<NodeWidthField> {
  const mean = meanDepth(context.graph)
  const scale = channel.scale ?? {}
  return mean > 0
    ? {
        ...channel,
        scale: {
          ...depthSqrtScale(mean, thickness),
          ...(scale.domain === undefined
            ? {}
            : { domainMin: undefined, domainMax: undefined }),
          ...scale,
          type: 'sqrt',
        },
      }
    : uniform(
        context,
        'nodes.encoding.strokeWidth',
        'no-depth',
        'by depth where no node has any: one width',
        thickness,
      )
}

function nodeWidth(
  channel: NumberChannel<NodeWidthField>,
  context: Context,
): NumberChannel<NodeWidthField> {
  const { graph } = context
  const path = 'nodes.encoding.strokeWidth'
  const counted = !!graph.paths?.length && !graph.depthStated
  const thickness = nodeThickness(channel)
  const countsPasses =
    channel.field === 'frequency'
      ? !graph.nodes.some(node => node.frequency !== undefined)
      : channel.field !== undefined
  const hidden = counted && countsPasses && passesUncounted(graph)
  const scale = channel.scale ?? {}
  const linear = isDepthLinear(channel)
  const field = channel.field
  const values = () => (field === undefined ? [] : nodeValues(field, context))
  return channel.field === undefined
    ? channel
    : linear && !counted
      ? named(
          context,
          path,
          'no-walks',
          'by walks in a graph without walks: by depth',
          depthSqrt({ field: 'depth' }, context, thickness),
        )
      : hidden
        ? uniform(
            context,
            path,
            'passes-uncounted',
            ONE_WIDTH_NOTE_TEXT,
            thickness,
          )
        : linear
          ? {
              ...channel,
              scale: {
                ...unlessStated(scale, {
                  domainMin: 0,
                  domainMax: context.shared
                    ? mostPasses(graph)
                    : mostNodePasses(graph),
                }),
                range: [MIN_WALKS_PX, NODE_PX],
                ...scale,
                type: 'linear',
              },
            }
          : channel.field === 'depth' && scale.type === 'sqrt'
            ? depthSqrt(channel, context, thickness)
            : channel.field === 'frequency'
              ? {
                  ...channel,
                  scale: aboveZeroUnderLog(
                    {
                      domainMin: 0,
                      domainMax: DEPTH_SPREAD,
                      range: widthRange(channel, thickness),
                      invalid: thickness,
                      ...scale,
                    },
                    values,
                  ),
                }
              : {
                  ...channel,
                  scale: aboveZeroUnderLog(
                    {
                      ...(hasDomain(scale)
                        ? {}
                        : { domainMin: 0, domainMax: extent(values()).max }),
                      range: widthRange(channel, thickness),
                      ...scale,
                    },
                    values,
                  ),
                }
}

const linkValues = (field: LinkField, context: Context) =>
  context.graph.edges.map((edge, i) =>
    LINK_ACCESSORS[field](edge, i, context.fields),
  )

function linkWidth(
  channel: NonNullable<LinkEncoding['strokeWidth']>,
  nodes: NumberChannel | undefined,
  context: Context,
): NumberChannel<LinkNumberField> {
  const { graph } = context
  const scale = channel.scale ?? {}
  const values = () => linkValues(channel.field ?? 'depth', context)
  const shareNodes = context.shared && isDepthLinear(nodes) && nodes?.scale
  return channel.field === undefined
    ? channel
    : isDepthLinear(channel) && (!graph.paths?.length || passesUncounted(graph))
      ? uniform(
          context,
          'links.encoding.strokeWidth',
          graph.paths?.length ? 'passes-uncounted' : 'no-walks',
          graph.paths?.length
            ? ONE_WIDTH_NOTE_TEXT
            : 'by walks in a graph without walks: one width',
          LINK_PX,
        )
      : isDepthLinear(channel) && shareNodes && !hasDomain(scale)
        ? { ...channel, scale: { ...shareNodes, ...scale } }
        : {
            ...channel,
            scale: aboveZeroUnderLog(
              {
                ...unlessStated(scale, {
                  domainMin: 0,
                  domainMax: isDepthLinear(channel)
                    ? mostPasses(graph, false)
                    : extent(values()).max,
                }),
                range: [MIN_WALKS_PX, nodeThickness(nodes)],
                ...scale,
              },
              values,
            ),
          }
}

const LINK_DEFAULT_SCHEMES: Partial<Record<LinkColorField, Scheme>> = {
  depth: 'depth',
  haplotypes: 'depth',
  skipped: 'length',
}

function linkColor(
  channel: LinkEncoding['color'],
  context: Context,
): LinkEncoding['color'] {
  const field = channel?.field
  const scale = channel?.scale ?? {}
  const type = scale.type ?? (field ? typeOf(field) : 'linear')
  const continuous = type === 'linear' || type === 'log' || type === 'sqrt'
  const { min, max } = extent(field ? linkValues(field, context) : [])
  const scheme = field ? LINK_DEFAULT_SCHEMES[field] : undefined
  return field === undefined
    ? channel
    : {
        ...channel,
        scale: aboveZeroUnderLog(
          {
            ...(continuous && !hasDomain(scale)
              ? { domainMin: min, domainMax: max }
              : {}),
            type,
            ...(scale.range
              ? {}
              : {
                  scheme: type === 'ordinal' ? 'random' : (scheme ?? 'depth'),
                }),
            ...scale,
          },
          () => linkValues(field, context),
        ),
      }
}

function opacity<F extends string>(
  channel: NumberChannel<F> | undefined,
  values: (field: F) => readonly FieldValue[],
) {
  const field = channel?.field
  const { min, max } = extent(field === undefined ? [] : values(field))
  return !channel || field === undefined
    ? channel
    : field === 'lifted'
      ? { ...channel, scale: { domainMin: 0, domainMax: 1, ...channel.scale } }
      : {
          ...channel,
          scale: aboveZeroUnderLog(
            {
              ...unlessStated(channel.scale ?? {}, {
                domainMin: min,
                domainMax: max,
              }),
              range: [FADED_ALPHA, 1],
              ...channel.scale,
            },
            () => values(field),
          ),
        }
}

function deletionWidth(
  deletions: GraphSpec['deletions'],
  links: NumberChannel | undefined,
  context: Context,
): GraphSpec['deletions'] {
  const channel = deletions?.encoding?.strokeWidth
  const field = channel?.field
  const connector = links?.value ?? LINK_PX
  return field === undefined || !channel || hasDomain(channel.scale ?? {})
    ? deletions
    : {
        ...deletions,
        encoding: {
          strokeWidth: {
            ...channel,
            scale: aboveZeroUnderLog(
              {
                domainMin: 0,
                domainMax: extent(linkValues(field, context)).max,
                range: [connector, connector * DELETION_SPREAD],
                ...channel.scale,
              },
              () => linkValues(field, context),
            ),
          },
        },
      }
}

// The range with its thin end at `rangeMin`, and its wide end no thinner
function fromRangeMin(range: readonly number[], rangeMin: number | undefined) {
  const thin = (range[0] ?? 0) <= (range.at(-1) ?? 0) ? 0 : range.length - 1
  return rangeMin === undefined
    ? range
    : range.map((px, i) => (i === thin ? rangeMin : Math.max(px, rangeMin)))
}

function threadWidth(channel: ThreadWidth | undefined, context: Context) {
  const folded = context.graph.threadFold?.haplotypes
  const haplotypes = Math.max(1, folded ?? haplotypeCount(context.graph))
  const { rangeMin, ...scale } = channel?.scale ?? {}
  const share = scale.type !== 'log'
  const log = {
    ...channel,
    scale: {
      domainMin: 1,
      domainMax: haplotypes,
      ...scale,
      range: fromRangeMin(
        scale.range ?? [
          COUNT_LANE_PX,
          COUNT_LANE_PX + COUNT_LANE_LOG_PX * Math.log(haplotypes),
        ],
        rangeMin,
      ),
      type: 'log' as const,
    },
  }
  return channel?.field === undefined
    ? channel
    : share && !folded
      ? named(
          context,
          'threads.encoding.strokeWidth',
          'graph-unfolded',
          'a share of the haplotypes in a graph not folded: by log',
          log,
        )
      : share
        ? {
            ...channel,
            scale: {
              domainMin: 0,
              domainMax: haplotypes,
              ...scale,
              range: fromRangeMin(
                scale.range ?? [MIN_SHARE_LANE_PX, SHARE_LANE_PX],
                rangeMin,
              ),
            },
          }
        : log
}

const WALK_FIELD_OF: Readonly<Record<WalkColorField, WalkEncoding['field']>> = {
  walk: 'walk',
  pass: 'pass',
  progress: 'progress',
  position: 'reference',
}

const isWalkScheme = (
  name: string | undefined,
): name is WalkEncoding['scheme'] => WALK_SCHEMES.some(s => s.value === name)

const LANE_FIELD_OF: Readonly<Record<WalkEncoding['field'], WalkColorField>> = {
  walk: 'walk',
  pass: 'pass',
  progress: 'progress',
  reference: 'position',
}

export const laneFieldOf = (field: WalkEncoding['field']) =>
  LANE_FIELD_OF[field]

const isSpan = (pass: NamedPass | NumberedPass): pass is NamedPass =>
  'start' in pass

const isNumbered = (pass: NamedPass | NumberedPass): pass is NumberedPass =>
  'pass' in pass

export function walkLayerOf(walk: WalkSpec<Scheme>): WalkLayer {
  const color = walk.encoding?.color
  const { scheme, ...scale } = color?.scale ?? {}
  const name = typeof scheme === 'object' ? scheme.name : scheme
  const field = color?.field ? WALK_FIELD_OF[color.field] : undefined
  const spans = (walk.passes ?? []).filter(isSpan)
  const numbered = (walk.passes ?? []).filter(isNumbered)
  const most = Math.max(-1, maxOf(numbered.map(({ pass }) => pass)))
  return {
    walk: walk.name,
    ...(walk.label === undefined ? {} : { label: walk.label }),
    color: {
      ...(field ? { field } : {}),
      ...(isWalkScheme(name) ? { scheme: name } : {}),
      ...(color?.value ? { value: color.value } : {}),
    },
    ...(!color?.value && Object.keys(scale).length > 0 ? { scale } : {}),
    ...(!color?.value && color?.legend ? { legend: color.legend } : {}),
    ...(spans.length > 0
      ? {
          passes: spans.map(({ start, end }) => ({ start, end })),
          ...(spans.some(pass => pass.name !== undefined)
            ? { passNames: spans.map(pass => pass.name) }
            : {}),
        }
      : numbered.length > 0
        ? {
            passNames: Array.from(
              { length: most + 1 },
              (_, i) => numbered.find(({ pass }) => pass === i)?.name,
            ),
          }
        : {}),
  }
}

export function walkSpecOf(layer: WalkLayer): WalkSpec {
  const { field, scheme, value } = layer.color ?? {}
  const scale = { ...layer.scale, ...(scheme ? { scheme } : {}) }
  const color: ColorChannel<WalkColorField, WalkScheme> = value
    ? { value }
    : {
        ...(field ? { field: LANE_FIELD_OF[field] } : {}),
        ...(Object.keys(scale).length > 0 ? { scale } : {}),
        ...(layer.legend ? { legend: layer.legend } : {}),
      }
  const spans = layer.passes?.map((pass, i) => {
    const name = layer.passNames?.[i]
    return name ? { ...pass, name } : pass
  })
  const numbered = (layer.passNames ?? []).flatMap((name, pass) =>
    name ? [{ pass, name }] : [],
  )
  const passes = spans?.length ? spans : numbered
  return {
    name: layer.walk,
    ...(layer.label === undefined ? {} : { label: layer.label }),
    ...(Object.keys(color).length > 0 ? { encoding: { color } } : {}),
    ...(passes.length ? { passes } : {}),
  }
}

// How far along a family a ramp may run before it passes `darkest` in
// oklab lightness
function reachOf(scheme: WalkEncoding['scheme'], darkest = 0) {
  const family = WALK_SCHEMES.find(s => s.value === scheme)
  const ends = family && 'ends' in family ? family.ends.map(oklab) : undefined
  const light = ends?.[0]?.[0] ?? 1
  const dark = ends?.[1]?.[0] ?? 0
  return dark < darkest && light > darkest
    ? (light - darkest) / (light - dark)
    : 1
}

function laneChannel(
  encoding: WalkEncoding,
  stated: ColorChannel<WalkColorField> | undefined,
  context: Context,
): ColorChannel<WalkColorField> {
  const reach = reachOf(encoding.scheme, encoding.darkest)
  const [from, to] = encoding.stretch ?? [0, 1]
  const flat = encoding.field === 'walk' || encoding.field === 'pass'
  const shade = encoding.shade ?? 0.5
  const field = LANE_FIELD_OF[encoding.field]
  const scale = stated?.scale ?? {}
  const legend = stated?.legend ? { legend: stated.legend } : {}
  return encoding.value
    ? { value: encoding.value, ...legend }
    : flat
      ? {
          field,
          scale: {
            ...scale,
            type: scale.type ?? 'ordinal',
            scheme:
              typeof scale.scheme === 'object'
                ? scale.scheme
                : { name: encoding.scheme, extent: [shade, shade] },
          },
          ...legend,
        }
      : {
          field,
          scale: {
            ...(field === 'position'
              ? { ...positionDomain(context), invalid: OFF_REFERENCE_COLOR }
              : unlessStated(scale, { domainMin: 0, domainMax: 1 })),
            ...scale,
            type: scale.type ?? 'linear',
            scheme:
              typeof scale.scheme === 'object'
                ? scale.scheme
                : encoding.scheme === 'rainbow'
                  ? 'rainbow'
                  : {
                      name: encoding.scheme,
                      extent: [from * reach, to * reach],
                    },
          },
          ...legend,
        }
}

// The one scale every lifted lane takes under resolve.scale.color 'shared'
function sharedLaneChannel(
  names: readonly string[],
  stated: ColorChannel<WalkColorField> | undefined,
  context: Context,
): ColorChannel<WalkColorField> {
  const field =
    stated?.field ??
    (liftedAlone(context.graph, names, context.picks) ? 'progress' : 'walk')
  const scale = stated?.scale ?? {}
  return stated?.value !== undefined
    ? { value: stated.value }
    : field === 'position'
      ? {
          field,
          scale: {
            ...positionDomain(context),
            invalid: OFF_REFERENCE_COLOR,
            type: 'linear',
            scheme: 'rainbow',
            ...scale,
          },
        }
      : field === 'progress'
        ? {
            field,
            scale: {
              domainMin: 0,
              domainMax: 1,
              type: 'linear',
              scheme: 'blue',
              ...scale,
            },
          }
        : {
            field: 'walk',
            scale: {
              type: 'ordinal',
              domain: names,
              scheme: 'wheel',
              ...scale,
            },
          }
}

const holds = (paths: readonly GraphPath[] | undefined, name: string) =>
  (paths ?? []).some(
    path => pathOrigin(path.name).name === pathOrigin(name).name,
  )

export function walkNamesMatched(walks: readonly WalkSpec[], graph: Graph) {
  const pathNames = (graph.paths ?? []).map(path => path.name)
  const context = { fallbacks: new Array<Fallback>(), spec: { walks } }
  const matched = walks.map((stated, i) => {
    const { walk, begun } = walkNamed(pathNames, stated.name)
    return walk === undefined
      ? named(
          context,
          `walks[${i}].name`,
          begun.length ? 'walk-ambiguous' : 'walk-unmatched',
          begun.length
            ? `begins ${begun.length} walks, ${begun.join(', ')}: none lifted; name one in full`
            : 'names no walk in the graph: not lifted',
          stated,
          null,
        )
      : { ...stated, name: walk }
  })
  return { walks: matched, fallbacks: context.fallbacks }
}

// Overlaps the graph's links state, which no layout takes off a walk
function overlapsIgnored({ graph, spec }: Context) {
  return graph.walkOverlaps
    ? [
        fallbackOf(
          spec,
          'data.url',
          'overlaps-ignored',
          `has overlapping links: ${walkOverlapsText(graph.walkOverlaps)}`,
        ),
      ]
    : []
}

// A host may hand a tag-anchored graph its assembly's name as data.reference
function anchorFallback(
  { graph, spec }: Context,
  path: 'data.reference' | 'layout.along',
  drawn: string,
): Fallback[] {
  const asked =
    path === 'data.reference' ? spec.data?.reference : spec.layout?.along
  const anchor = asked === undefined ? undefined : anchoredAlong(graph, asked)
  const mayBeAnAssembly =
    path === 'data.reference' && !!anchor?.tagged && !anchor.askedIsAWalk
  return anchor?.along !== undefined && !anchor.alongIsAsked && !mayBeAnAssembly
    ? [
        fallbackOf(
          spec,
          path,
          anchor.tagged ? 'anchored-by-tags' : 'walk-unmatched',
          anchor.tagged
            ? `is not the walk the graph's SN tags place its segments on: ${drawn} along ${anchor.along}`
            : `names no walk in the graph: ${drawn} along ${anchor.along}`,
          anchor.along,
        ),
      ]
    : []
}

function walkColors(walks: readonly WalkSpec[], context: Context) {
  const { graph, spec } = context
  const origins = walks.map(walk =>
    holds(graph.paths, walk.name) ? pathOrigin(walk.name).name : undefined,
  )
  const lifted = walks
    .flatMap((walk, at) =>
      origins[at] !== undefined && origins.indexOf(origins[at]) === at
        ? [{ walk, at, reference: isReferenceWalk(graph, walk.name) }]
        : [],
    )
    .toSorted((a, b) => Number(b.reference) - Number(a.reference))
  // the pieces of one walk shade as the walk lifted alone does (walkLift)
  const alone = liftedAlone(
    graph,
    lifted.map(({ walk }) => walk.name),
    context.picks,
  )
  let picked = 0
  const resolved = lifted.map(({ walk, reference }) =>
    resolveEncoding(
      walkLayerOf(walk),
      reference,
      reference || alone ? 0 : picked++,
      alone,
    ),
  )
  const encodings = alone ? resolved : splitFamilies(resolved)
  const sharing = [lifted.find(({ reference }) => !reference), lifted[0]].find(
    lane => lane?.walk.encoding?.color !== undefined,
  )
  const shared =
    context.sharedColor && lifted.length > 0
      ? sharedLaneChannel(
          lifted.map(({ walk }) => walk.name),
          sharing?.walk.encoding?.color,
          context,
        )
      : undefined
  const colors = new Map(
    lifted.map(({ walk }, i) => [
      walk.name,
      shared ?? laneChannel(encodings[i]!, walk.encoding?.color, context),
    ]),
  )
  pushAll(context.fallbacks, [
    ...walks.flatMap((_, at) => {
      const first = origins.indexOf(origins[at])
      return origins[at] !== undefined && first !== at
        ? [
            fallbackOf(
              spec,
              `walks[${at}].name`,
              'walk-repeated',
              `names ${origins[at]}, which walks[${first}] lifts: lifted once`,
              walks[first]!.name,
            ),
          ]
        : []
    }),
    ...lifted.flatMap(({ walk, at }) =>
      shared && sharing?.at !== at && walk.encoding?.color !== undefined
        ? [
            fallbackOf(
              spec,
              `walks[${at}].encoding.color`,
              'color-shared',
              `is not drawn under resolve.scale.color 'shared', where every lifted walk takes one scale${sharing ? `, walks[${sharing.at}]'s` : ''}`,
              shared,
            ),
          ]
        : [],
    ),
    ...lifted.flatMap(({ walk, at }) => {
      const color = colors.get(walk.name)
      return color?.field === 'progress' && color.scale?.type === 'log'
        ? [
            fallbackOf(
              spec,
              `walks[${at}].encoding.color.scale`,
              'log-from-zero',
              'is a log scale over progress, which runs from 0 where a log scale cannot start: one colour',
              'one colour',
            ),
          ]
        : []
    }),
    ...lifted.flatMap(({ walk, at }) =>
      walk.passes?.length && colors.get(walk.name)?.field !== 'pass'
        ? [
            fallbackOf(
              spec,
              `walks[${at}].passes`,
              'needs-pass-color',
              `names passes, which a lane draws where walks[${at}].encoding.color is by pass`,
            ),
          ]
        : [],
    ),
  ])
  return walks.map((walk): WalkSpec<Scheme> => {
    const color = colors.get(walk.name)
    return color ? { ...walk, encoding: { ...walk.encoding, color } } : walk
  })
}

const byHaplotypes: NumberChannel<'haplotypes'> = { field: 'haplotypes' }

function siteWidth(
  sites: GraphSpec['sites'],
  nodes: NumberChannel | undefined,
  context: Context,
) {
  return sites?.encoding?.strokeWidth?.field === 'reaching' &&
    !isDepthLinear(nodes)
    ? named(
        context,
        'sites.encoding.strokeWidth',
        'widths-uncounted',
        'reaching, where node widths count no haplotypes: by haplotypes',
        {
          ...sites,
          encoding: { ...sites.encoding, strokeWidth: byHaplotypes },
        },
        byHaplotypes,
      )
    : sites
}

/**
 * The spec as drawn on a graph: every default filled, each domain measured and
 * the walk lanes' colours assigned, and beside it each fallback taken, as
 * `{ path, code, level, stated, drew, reason }`. On a folded graph `picks` says,
 * by thread, the walks a host picked that it holds (threadPicks), so the
 * threads of one walk picked alone shade as that walk does
 *
 * @category The graph spec
 */
export function resolveGraphSpec(spec: GraphSpec, graph: Graph, picks?: Picks) {
  const filled = withDefaults(spec)
  const along = spec.layout?.along
  const full = {
    ...filled,
    layout: {
      ...filled.layout,
      engine: layoutEngineOf(
        spec.layout,
        along === undefined ? graph : anchorGraph(graph, along),
      ),
    },
    labels: {
      ...filled.labels,
      haplotypes: { show: haplotypesShown(spec.labels, graph) },
    },
  }
  const mode = full.layout.mode ?? GRAPH_DEFAULTS.layout.mode
  const boxes = BOX_MODES.some(m => m === mode)
  const region = full.data?.region ? parseRegion(full.data.region) : undefined
  const context: Context = {
    spec,
    graph,
    ...(picks ? { picks } : {}),
    fields: fieldContext(graph, {}, region),
    region,
    shared: full.resolve?.scale?.strokeWidth !== 'independent',
    sharedColor: full.resolve?.scale?.color === 'shared',
    fallbacks: [],
  }
  const matched = walkNamesMatched(full.walks ?? [], graph)
  const fold = (full.transform ?? []).findIndex(step => step.type === 'fold')
  pushAll(context.fallbacks, [
    ...anchorFallback(context, 'data.reference', 'drawn'),
    ...anchorFallback(context, 'layout.along', 'laid out'),
    ...matched.fallbacks,
    ...overlapsIgnored(context),
    ...(graph.foldRefusal !== undefined && fold >= 0
      ? [
          fallbackOf(
            spec,
            `transform[${fold}]`,
            'fold-nothing',
            `folds nothing: ${graph.foldRefusal}, so the walks draw unfolded`,
          ),
        ]
      : []),
  ])
  const encoding = full.nodes?.encoding ?? {}
  const color = nodeColor(spec.nodes?.encoding?.color, context, boxes)
  pushAll(context.fallbacks, [
    ...unheldColumns(context),
    ...shadowedColumns(context),
    ...soleUnstated(context),
  ])
  // a spec drawing walks as threads draws its nodes as thick as a lone thread
  // and more, where it states no width and there are walks to count, whether
  // or not this cut folds anything, so zooming in past the fold keeps the
  // threads' thickness; a fold the graph refused draws the walks unfolded,
  // and a graph whose depth its tags state keeps its widths by depth
  const threaded =
    fold >= 0 &&
    graph.foldRefusal === undefined &&
    !!graph.paths?.length &&
    !graph.depthStated &&
    spec.nodes?.encoding?.strokeWidth === undefined
  const nodeChannel =
    threaded && encoding.strokeWidth
      ? widthAt(encoding.strokeWidth, THREAD_CONTIG_THICKNESS)
      : encoding.strokeWidth
  const strokeWidth =
    boxes || !nodeChannel ? undefined : nodeWidth(nodeChannel, context)
  const nodes: NodeEncoding = {
    ...encoding,
    color,
    ...(boxes
      ? { strokeWidth: undefined, width: encoding.width }
      : { strokeWidth, width: undefined }),
    opacity:
      encoding.opacity &&
      opacity(encoding.opacity, field => nodeValues(field, context)),
  }
  const linkChannel = full.links?.encoding?.strokeWidth
  const genesBy = full.genes?.encoding?.color
  const loops = full.labels.loops
  const loopsColored =
    loops?.field !== undefined &&
    loops.encoding?.color === undefined &&
    color.field === loops.field
  const resolved: ResolvedGraphSpec = {
    ...full,
    ...(loopsColored
      ? {
          labels: {
            ...full.labels,
            loops: { ...loops, encoding: { color: { field: loops.field } } },
          },
        }
      : {}),
    nodes: { ...full.nodes, encoding: nodes },
    links: {
      ...full.links,
      encoding: {
        ...full.links?.encoding,
        color: linkColor(full.links?.encoding?.color, context),
        strokeWidth:
          linkChannel && linkWidth(linkChannel, strokeWidth, context),
        opacity: opacity(full.links?.encoding?.opacity, field =>
          linkValues(field, context),
        ),
      },
    },
    paths: pathsShown(full.paths, context),
    ...(genesBy
      ? {
          genes: {
            ...full.genes,
            encoding: {
              ...full.genes?.encoding,
              color: geneChannel(genesBy),
            },
          },
        }
      : {}),
    deletions: deletionWidth(full.deletions, linkChannel, context),
    sites: siteWidth(full.sites, strokeWidth, context),
    threads: {
      ...full.threads,
      encoding: {
        strokeWidth: threadWidth(full.threads?.encoding?.strokeWidth, context),
      },
    },
    walks: walkColors(matched.walks, context),
  }
  const liftedWalks = [
    ...new Map(
      (resolved.walks ?? []).flatMap(walk =>
        holds(graph.paths, walk.name)
          ? [[pathOrigin(walk.name).name, walk.name] as const]
          : [],
      ),
    ).values(),
  ]
  const facetField = spec.facet?.field
  const splitsByWalks =
    !boxes &&
    mode !== 'walkrows' &&
    (facetField === 'walk' || facetField === 'sample')
  const panels =
    splitsByWalks && liftedWalks.length > 1
      ? panelsSorted(spec, liftedWalks, graph)
      : undefined
  return {
    spec: panels
      ? { ...resolved, facet: { ...resolved.facet, sort: panels.sort } }
      : resolved,
    fallbacks: [
      ...context.fallbacks,
      ...unmatchedFallbacks(spec, graph),
      ...(panels?.fallbacks ?? []),
      ...inapplicableFallbacks(spec, resolved, mode, graph, liftedWalks.length),
      ...(splitsByWalks && !panels
        ? [
            fallbackOf(
              spec,
              'facet.field',
              'needs-walks',
              `splits by two or more lifted walks, and walks lifts ${liftedWalks.length}: one drawing`,
            ),
          ]
        : []),
    ],
  }
}

/**
 * Reads a spec and resolves it on a graph, as `graphSpecOf` then
 * `resolveGraphSpec`
 *
 * @category The graph spec
 */
export function resolvedSpecOf(value: unknown, graph: Graph, picks?: Picks) {
  return resolveGraphSpec(graphSpecOf(value), graph, picks).spec
}

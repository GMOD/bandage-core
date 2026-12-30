import { readUnabridged } from '@gmod/gfa-tabix'

import { BUBBLE_SPREAD_VALUES } from '../bubbleSpreads'
import { LAYOUT_ENGINE_VALUES } from '../layoutEngines'
import { LAYOUT_MODE_VALUES } from '../layoutModeValues'
import { LAYOUT_QUALITIES } from '../layoutQualities'
import { TRACK_FITS } from '../trackFit'
import { WALK_SCHEMES } from '../walkEncoding'

import type { BubbleSpread } from '../bubbleSpreads'
import type { LayoutEngineKind } from '../layoutEngines'
import type { LayoutModeValue } from '../layoutModeValues'
import type { LayoutQuality } from '../layoutQualities'
import type { TrackFit } from '../trackFit'
import type { WalkScheme } from '../walkEncoding'

/**
 * The address of the graph spec's JSON Schema, which a spec's `$schema` names
 * for an editor to check the spec against as it is written
 *
 * @category The graph spec
 */
export const GRAPH_SPEC_SCHEMA =
  'https://raw.githubusercontent.com/GMOD/bandage-core/main/docs/graph-spec.schema.json'

export const NODE_FIELDS = [
  'node',
  'order',
  'depth',
  'haplotypes',
  'length',
  'rank',
  'position',
  'frequency',
  'lifted',
  'walk',
  'sample',
  'haplotype',
] as const
export const LINK_FIELDS = [
  'from',
  'to',
  'depth',
  'haplotypes',
  'skipped',
  'lifted',
] as const
export const LANE_FIELDS = [
  'walk',
  'lane',
  'pass',
  'slot',
  'progress',
  'position',
] as const
export const WALK_COLOR_FIELDS = [
  'walk',
  'pass',
  'progress',
  'position',
] as const
export const SITE_FIELDS = ['reaching', 'haplotypes', 'count', 'total'] as const
export const THREAD_FIELDS = ['count'] as const
export const ROW_FIELDS = ['walk', 'sample', 'haplotype'] as const
// a gene's own field; any other a gene channel names is an attribute of it
export const GENE_FIELDS = ['gene'] as const
export const FACET_BY = ['walk', 'sample'] as const
export const TUBE_FIELDS = [...ROW_FIELDS, 'count'] as const

export type NodeField = (typeof NODE_FIELDS)[number]
export type LinkField = (typeof LINK_FIELDS)[number]
export type LaneField = (typeof LANE_FIELDS)[number]
export type WalkColorField = (typeof WALK_COLOR_FIELDS)[number]
export type SiteField = (typeof SITE_FIELDS)[number]
export type ThreadField = (typeof THREAD_FIELDS)[number]
export type RowField = (typeof ROW_FIELDS)[number]
export type TubeField = (typeof TUBE_FIELDS)[number]
export type GeneField = (typeof GENE_FIELDS)[number]

export const NOMINAL_FIELDS: readonly string[] = [
  'node',
  'from',
  'to',
  'walk',
  'sample',
  'haplotype',
]

export const NODE_COLOR_FIELDS = [
  'node',
  'order',
  'depth',
  'haplotypes',
  'length',
  'rank',
  'position',
  'frequency',
  'walk',
  'sample',
  'haplotype',
] as const
export const NODE_WIDTH_FIELDS = [
  'order',
  'depth',
  'haplotypes',
  'length',
  'rank',
  'frequency',
] as const
export const NODE_NUMBER_FIELDS = [...NODE_WIDTH_FIELDS, 'lifted'] as const
export const LINK_COLOR_FIELDS = [
  'from',
  'to',
  'depth',
  'haplotypes',
  'skipped',
] as const
export const LINK_NUMBER_FIELDS = ['depth', 'haplotypes', 'skipped'] as const
export const DELETION_WIDTH_FIELDS = ['depth', 'skipped'] as const
export const SITE_WIDTH_FIELDS = ['reaching', 'haplotypes'] as const
export const SITE_LIGHTNESS_FIELDS = ['reaching'] as const
export const TUBE_WIDTH_FIELDS = ['count'] as const
export const BOX_WIDTH_FIELDS = ['length'] as const
export const TUBE_WIDTH_SCALES = ['linear', 'log'] as const
export const THREAD_WIDTH_SCALES = ['log', 'linear'] as const
export const BOX_WIDTH_SCALES = ['log', 'linear', 'identity'] as const

export type NodeColorField = (typeof NODE_COLOR_FIELDS)[number]
export type NodeWidthField = (typeof NODE_WIDTH_FIELDS)[number]
export type NodeNumberField = (typeof NODE_NUMBER_FIELDS)[number]
export type LinkColorField = (typeof LINK_COLOR_FIELDS)[number]
export type LinkNumberField = (typeof LINK_NUMBER_FIELDS)[number]

export const SCALE_TYPES = [
  'ordinal',
  'linear',
  'log',
  'sqrt',
  'threshold',
  'identity',
] as const
export type ScaleType = (typeof SCALE_TYPES)[number]

export const NODE_SCHEMES = [
  { value: 'rainbow', label: 'Rainbow, red to magenta' },
  { value: 'wheel', label: 'The whole colour wheel' },
  { value: 'random', label: 'A hue hashed from each value' },
  { value: 'rank', label: 'Rank 0 blue, then orange to plum' },
  { value: 'depth', label: 'Purple through teal to yellow' },
  { value: 'length', label: 'Red to blue' },
] as const

export const WALK_FAMILIES = WALK_SCHEMES.flatMap(scheme =>
  'ends' in scheme ? [scheme.value] : [],
)

export type WalkFamily = (typeof WALK_FAMILIES)[number]

export const SCHEMES = [
  ...NODE_SCHEMES.map(scheme => scheme.value),
  ...WALK_FAMILIES,
]

export type Scheme = (typeof SCHEMES)[number]

export const WALK_COLOR_SCHEMES: readonly WalkScheme[] = WALK_SCHEMES.map(
  scheme => scheme.value,
)

export const NODE_DEFAULT_SCHEMES: readonly (readonly [NodeField, Scheme])[] = [
  ['node', 'random'],
  ['walk', 'wheel'],
  ['sample', 'wheel'],
  ['haplotype', 'wheel'],
  ['order', 'wheel'],
  ['depth', 'depth'],
  ['haplotypes', 'depth'],
  ['rank', 'rank'],
  ['length', 'length'],
  ['position', 'rainbow'],
]

export const RESOLUTIONS = ['shared', 'independent'] as const
export const DATA_FORMATS = ['gfa', 'walks', 'gbz', 'tabix'] as const
export const DATA_LINKS = ['walked', 'between'] as const
export const UNABRIDGED_WORDS = ['auto', 'all', 'none'] as const
export const DATA_RESOLUTIONS = ['coarse', 'fine'] as const
export const SNARLS = ['none', 'contained', 'overlapping'] as const
export const GENE_FORMATS = ['gff3', 'gtf', 'bed'] as const
// the copies of a gene whose exons are outlined: every one, or the
// reference's alone
export const GENE_COPIES = ['all', 'reference'] as const
export const TRANSFORM_STEPS = ['unroll', 'fold', 'merge', 'unstrand'] as const
export const STATS = ['identity', 'route'] as const
export const TUBE_SORTS = ['route'] as const
// how a lit thread shows a run it reads against the reference
export const THREAD_REVERSED = ['step', 'heads'] as const
export type ThreadReversed = (typeof THREAD_REVERSED)[number]
// how a lifted walk is drawn along the nodes it visits
export const THREAD_MARKS = ['lane', 'line'] as const
export type ThreadMark = (typeof THREAD_MARKS)[number]
export const ROW_SORTS = ['shared'] as const
export const LEGEND_PLACEMENTS = ['column', 'overlay', 'corner'] as const
export const HOVERS = ['off', 'nodes', 'everything'] as const
export const FRAMES = ['view', 'cut', 'drawing'] as const
export const EXTENTS = ['fetched', 'view'] as const
export const REFERENCE_LABEL_FIELDS = ['assembly', 'walk'] as const

export const LAYOUT_TABLES = {
  mode: LAYOUT_MODE_VALUES,
  engine: LAYOUT_ENGINE_VALUES,
  quality: LAYOUT_QUALITIES.map(q => q.value),
  spread: BUBBLE_SPREAD_VALUES,
  heightMode: TRACK_FITS,
}

export const BOX_MODES: readonly LayoutModeValue[] = ['tubemap', 'tubemapref']

export interface ChannelLegend {
  title?: string
  descending?: boolean
}

export interface SchemeExtent<S extends string = Scheme> {
  name: S
  extent?: readonly [number, number]
}

interface ScaleCommon {
  type?: ScaleType
  domain?: readonly (string | number)[]
  domainMin?: number
  domainMax?: number
  domainMid?: number
  reverse?: boolean
  names?: readonly string[]
}

export interface ColorScale<S extends string = Scheme> extends ScaleCommon {
  scheme?: S | SchemeExtent<S>
  range?: readonly string[]
  // how much of the field a linear `rainbow` runs from green to
  // violet and back in
  period?: number
  unknown?: string
  invalid?: string
}

export interface NumberScale extends ScaleCommon {
  range?: readonly number[]
  unknown?: number
  invalid?: number
  clamp?: boolean
}

/**
 * A channel's members with its field and its value held apart: it maps a
 * field, draws a value, or states neither
 *
 * @category The graph spec
 */
export type FieldOrValue<Members> =
  | (Omit<Members, 'value'> & { value?: never })
  | (Omit<Members, 'field'> & { field?: never })

interface ColorChannelMembers<F extends string, Scale, Legend = ChannelLegend> {
  field?: F
  value?: string
  scale?: Scale
  legend?: Legend
}

interface NumberChannelMembers<F extends string, Scale> {
  field?: F
  value?: number
  scale?: Scale
  legend?: ChannelLegend
}

export type ColorChannel<
  F extends string = string,
  S extends string = Scheme,
> = FieldOrValue<ColorChannelMembers<F, ColorScale<S>>>

// A colour channel whose key has a row for what has no value, `invalid` its name
export type MarkColorChannel<F extends string = string> = FieldOrValue<
  ColorChannelMembers<F, ColorScale, ChannelLegend & { invalid?: string }>
>

export type NumberChannel<F extends string = string> = FieldOrValue<
  NumberChannelMembers<F, NumberScale>
>

export interface SiteChannel<F extends string> {
  field?: F
  legend?: { title?: string }
}

export interface Shown {
  show?: boolean
}

export interface SiteSpan {
  leaves: number
  rejoins: number
}

export interface FoldStep {
  type: 'fold'
  threshold: number | 'auto'
  sites?: 'open' | readonly SiteSpan[]
}

export type TransformStep = FoldStep | { type: 'unroll' | 'merge' | 'unstrand' }

export interface GraphData {
  url?: string
  index?: string
  format?: { type: (typeof DATA_FORMATS)[number] }
  region?: string
  reference?: string
  haplotypes?: readonly string[]
  unabridged?:
    | (typeof UNABRIDGED_WORDS)[number]
    | readonly string[]
    | { only: readonly string[] }
  context?: number
  hops?: number
  snarls?: (typeof SNARLS)[number]
  links?: (typeof DATA_LINKS)[number]
  resolution?: (typeof DATA_RESOLUTIONS)[number]
  frequencies?: Readonly<Record<string, number>>
  samples?: { url: string }
  nodes?: { url: string }
  limits?: { nodes?: number; bp?: number }
}

export interface LayoutSpec {
  mode?: LayoutModeValue
  engine?: LayoutEngineKind
  quality?: LayoutQuality
  spread?: BubbleSpread
  spacing?: number
  separation?: number
  along?: string
  linear?: boolean
}

// A linear scale through zero, as tubemap-core spells one: `domain[1]` maps to
// `range[1]`
export type ZeroAnchored = readonly [0, number]

// A tube's width, tubemap-core's TubeWidth: `domain[1]` walks to `range[1]` px
// on a linear scale, and `invalid` px on a log one for a tube with no count
export type TubeWidth = FieldOrValue<{
  field?: (typeof TUBE_WIDTH_FIELDS)[number]
  value?: number
  scale?: {
    type?: (typeof TUBE_WIDTH_SCALES)[number]
    domain?: ZeroAnchored
    range?: ZeroAnchored
    invalid?: number
  }
}>

export type ThreadWidth = FieldOrValue<{
  field?: ThreadField
  value?: number
  scale?: {
    type?: (typeof THREAD_WIDTH_SCALES)[number]
    range?: readonly number[]
    // the range's thin end alone, whose wide end the graph's haplotypes set
    rangeMin?: number
  }
}>

// A tube map box's length along the map, tubemap-core's NodeWidth: `domain[1]`
// bp to `range[1]` px on a linear scale
export type BoxWidth = FieldOrValue<{
  field?: (typeof BOX_WIDTH_FIELDS)[number]
  value?: number
  scale?: {
    type?: (typeof BOX_WIDTH_SCALES)[number]
    domain?: ZeroAnchored
    range?: ZeroAnchored
  }
}>

// A node field of the grammar's, or a column of the node table data.nodes
// names
export type NodeColumn = NodeField | (string & {})

// The gene's name, or an attribute its file or a host gives it
export type GeneColumn = GeneField | (string & {})

export interface NodeEncoding {
  color?: MarkColorChannel<NodeColumn>
  strokeWidth?: NumberChannel<NodeWidthField>
  width?: BoxWidth
  opacity?: NumberChannel<NodeNumberField> | null
}

export type LinkColorChannel<F extends string = string> = FieldOrValue<
  ColorChannelMembers<F, Omit<ColorScale, 'invalid'>>
>

export type LinkNumberChannel<F extends string = string> = FieldOrValue<
  NumberChannelMembers<F, Omit<NumberScale, 'invalid'>>
>

export interface LinkEncoding {
  color?: LinkColorChannel<LinkColorField>
  strokeWidth?: LinkNumberChannel<LinkNumberField>
  opacity?: LinkNumberChannel<LinkNumberField>
}

export interface GeneData {
  url?: string
  index?: string
  format?: { type: (typeof GENE_FORMATS)[number] }
  names?: readonly string[]
  hubs?: readonly string[]
  assembly?: string
  contigs?: Readonly<Record<string, string>>
  track?: string
}

export interface NamedPass {
  start: number
  end: number
  name?: string
}

export interface NumberedPass {
  pass: number
  name: string
}

export interface WalkSpec<S extends string = WalkScheme> {
  name: string
  // the walk's name as a reader sees it, in the key, the strip and labels
  label?: string
  encoding?: { color?: ColorChannel<WalkColorField, S> }
  passes?: readonly NamedPass[] | readonly NumberedPass[]
}

export interface GraphSpec<S extends string = WalkScheme> {
  $schema?: string
  width?: number
  height?: number
  heightMode?: TrackFit
  growMaxHeight?: number
  data?: GraphData
  transform?: readonly TransformStep[]
  layout?: LayoutSpec
  resolve?: {
    scale?: {
      strokeWidth?: (typeof RESOLUTIONS)[number]
      color?: (typeof RESOLUTIONS)[number]
    }
  }
  nodes?: { encoding?: NodeEncoding }
  links?: {
    show?: boolean
    // arrowheads on the links that go back along the reference or turn strand;
    // every: on each link with room for one
    arrows?: Shown & { every?: boolean }
    encoding?: LinkEncoding
  }
  deletions?: {
    show?: boolean
    encoding?: {
      strokeWidth?: LinkNumberChannel<(typeof DELETION_WIDTH_FIELDS)[number]>
    }
  }
  bubbles?: Shown
  paths?: Shown
  ends?: Shown
  // collapsed: every block in one band, where touching blocks otherwise
  // alternate between two tiers, as jbrowse-components' records.collapsed
  // packs a feature track's stack onto one row; walks: a row per
  // lifted walk, or under threads.mark 'line' a line under the band
  strip?: Shown & { collapsed?: boolean; walks?: Shown }
  axis?: Shown & {
    // coordinate ticks along the reference's own nodes, each `interval` bp,
    // the interval a ruler's for the region where unstated
    ticks?: Shown & { interval?: number }
  }
  genes?: {
    show?: boolean
    data?: GeneData
    copies?: (typeof GENE_COPIES)[number]
    // each gene's colour, gold outlines unset, and the exon outlines' line,
    // in px, and their opacity
    encoding?: {
      color?: MarkColorChannel<GeneColumn>
      strokeWidth?: { value?: number }
      opacity?: { value?: number }
    }
  }
  repeats?: {
    data?: { track?: string }
    key?: string
  }
  sites?: {
    small?: Shown
    encoding?: {
      strokeWidth?: Omit<
        SiteChannel<(typeof SITE_WIDTH_FIELDS)[number]>,
        'legend'
      >
      lightness?: SiteChannel<(typeof SITE_LIGHTNESS_FIELDS)[number]> | null
    }
    ticks?: Shown
  }
  threads?: {
    // how a lit thread shows a run of reference nodes it reads the other way:
    // `heads` on its lane, the default, or `step`, lifted off the band over
    // the run where the layout holds the reference straight
    reversed?: ThreadReversed
    // `lane`, the default, draws a lifted walk in its colour in place of the
    // nodes it visits; `line` draws it as a thin line over them, the nodes
    // and links keeping their own colours and widths
    mark?: ThreadMark
    encoding?: { strokeWidth?: ThreadWidth }
  }
  tubes?: {
    stat?: (typeof STATS)[number]
    sort?: (typeof TUBE_SORTS)[number]
    // arrowheads along a stretch a walk runs right to left through a box
    arrows?: Shown
    encoding?: {
      color?: FieldOrValue<{
        field?: string
        value?: string
        scale?: Omit<ColorScale, 'names'>
      }>
      strokeWidth?: TubeWidth
    }
  }
  walks?: readonly WalkSpec<S>[]
  rows?: {
    show?: boolean
    kept?: readonly string[]
    sort?: (typeof ROW_SORTS)[number]
    ribbons?: Shown
    blocks?: Shown
  }
  labels?: {
    lengths?: Shown
    repeats?: Shown
    shares?: Shown
    carriers?: Shown
    loops?: Shown & {
      field?: RowField
      max?: number
      encoding?: {
        color?: FieldOrValue<{ field?: RowField; value?: string }>
      }
    }
    reference?: FieldOrValue<{
      field?: (typeof REFERENCE_LABEL_FIELDS)[number]
      value?: string
    }>
    nodes?: { field?: NodeColumn }
  }
  facet?: { field?: string; columns?: number; sort?: readonly string[] }
  legend?: {
    show?: boolean
    placement?: (typeof LEGEND_PLACEMENTS)[number]
    compact?: boolean
    counts?: boolean
  }
  hover?: (typeof HOVERS)[number]
  frame?: (typeof FRAMES)[number]
  extent?: (typeof EXTENTS)[number]
}

/**
 * What a walk-file read takes as `unabridged` for a spec's `data.unabridged`:
 * `'auto'`, `'all'`, `'none'`, a list of names or `{ only }`
 *
 * What a walk-file reader takes for `data.unabridged`: "auto" where a spec
 * states none or an empty list
 *
 * @category Haplotypes
 */
export const unabridgedOf = ({ unabridged }: Pick<GraphData, 'unabridged'>) =>
  typeof unabridged === 'object' && 'only' in unabridged
    ? unabridged
    : readUnabridged(unabridged)

/**
 * The spec keys a host draws or reads rather than core, each with why
 *
 * @category The graph spec
 */
export const HOST_DRAWN: Readonly<Record<string, string>> = {
  heightMode: "a host's pane fits its height to the drawing",
  growMaxHeight: "a host's pane grows to it, under heightMode",
  hover: "what the pointer lights in a host's pane",
  extent: "how much of the cut a host's pane scrolls over",
  'strip.show': 'the reference strip over a drawing in a linear view',
  'strip.collapsed':
    "the strip's blocks in one band, not two alternating tiers",
  'strip.walks.show': "the strip's row or line per lifted walk",
  'labels.repeats.show': "GGV's names over repeats",
  'repeats.data.track':
    "the tandem repeat track GGV's walk rows measure between",
  'repeats.key': "the repeat array GGV's walk rows tile by",
  'data.url': "the graph a host's adapter or the CLI reads",
  'data.index': "its index, which a host's adapter or the CLI reads",
  'data.format.type': "how a host's adapter or the CLI reads it",
  'data.unabridged': "the walks a host's adapter or the CLI reads in full",
  'data.unabridged.only':
    "the walks a host's adapter or the CLI reads in full, with no others",
  'data.context': "the bp a host's adapter or the CLI reads past the region",
  'data.hops':
    "the link hops a host's segment-index cut follows past the region",
  'data.snarls': "the snarls a host's adapter or the CLI cuts whole",
  'data.links': "the links a host's adapter or the CLI reads",
  'data.resolution': "the tier of a walk file a host's adapter reads",
  'data.samples.url': 'the sample table a host reads',
  'data.nodes.url': 'the node table a host reads',
  'data.limits.nodes':
    "the most nodes a host's adapter or the CLI reads before it stops",
  'data.limits.bp': "the longest region a host's adapter or the CLI reads",
  'genes.data.url': 'the genes a host or the CLI reads',
  'genes.data.index': 'their index, which a host or the CLI reads',
  'genes.data.format.type': 'how a host or the CLI reads them',
  'genes.data.hubs': 'the track hubs a host reads genes from',
  'genes.data.assembly': 'the assembly a host reads genes for',
  'genes.data.contigs':
    "the gene source's names for the graph's contigs, which a host or the CLI reads",
  'genes.data.track': 'the track a host reads genes from',
}

export type ResolvedGraphSpec = GraphSpec<Scheme>

export const statesStep = (
  spec: ResolvedGraphSpec,
  type: TransformStep['type'],
) => (spec.transform ?? []).some(step => step.type === type)

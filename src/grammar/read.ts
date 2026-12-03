import { isCssColor } from './scale'
import {
  BOX_WIDTH_FIELDS,
  DATA_FORMATS,
  DATA_LINKS,
  DATA_RESOLUTIONS,
  DELETION_WIDTH_FIELDS,
  EXTENTS,
  FRAMES,
  GENE_FORMATS,
  HOVERS,
  LANE_FIELDS,
  LAYOUT_TABLES,
  LEGEND_PLACEMENTS,
  LINK_FIELDS,
  LINK_NUMBER_FIELDS,
  NODE_FIELDS,
  NODE_NUMBER_FIELDS,
  REFERENCE_LABEL_FIELDS,
  RESOLUTIONS,
  ROW_FIELDS,
  ROW_SORTS,
  SCALE_TYPES,
  SCHEMES,
  SITE_LIGHTNESS_FIELDS,
  SITE_WIDTH_FIELDS,
  SNARLS,
  STATS,
  THREAD_FIELDS,
  TRANSFORM_STEPS,
  TUBE_FIELDS,
  TUBE_SORTS,
  TUBE_WIDTH_FIELDS,
} from './spec'

import type { GraphSpec } from './spec'

export interface Problem {
  path: string
  message: string
}

type Guard<T> = (
  value: unknown,
  path: string,
  problems: Problem[],
) => value is T

type Guarded<G> = G extends Guard<infer T> ? T : never

type Fields = Record<string, Guard<unknown>>

type Shaped<F extends Fields, R extends keyof F> = {
  [K in keyof F as K extends R ? K : never]: Guarded<F[K]>
} & { [K in keyof F as K extends R ? never : K]?: Guarded<F[K]> }

type Plain = Readonly<Record<string, unknown>>

const isPlain = (value: unknown): value is Plain =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const at = (path: string, key: string) => (path ? `${path}.${key}` : key)

function fail(problems: Problem[], path: string, message: string) {
  problems.push({ path, message })
  return false
}

const shown = (value: unknown) => JSON.stringify(value)

function primitive<T>(
  test: (value: unknown) => value is T,
  wants: string,
): Guard<T> {
  return (value, path, problems): value is T =>
    test(value) || fail(problems, path, `takes ${wants}, not ${shown(value)}`)
}

const bool = primitive(
  (value): value is boolean => typeof value === 'boolean',
  'true or false',
)

const text = primitive(
  (value): value is string => typeof value === 'string' && value !== '',
  'a string',
)

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

const num = primitive(finite, 'a number')

const atLeast = (least: number, whole = false) =>
  primitive(
    (value): value is number =>
      finite(value) && value >= least && (!whole || Number.isInteger(value)),
    `${whole ? 'a whole number' : 'a number'} of ${least} or more`,
  )

const positive = primitive(
  (value): value is number => finite(value) && value > 0,
  'a number above 0',
)

const unit = primitive(
  (value): value is number => finite(value) && value >= 0 && value <= 1,
  'a number from 0 to 1',
)

const color = primitive(
  (value): value is string => typeof value === 'string' && isCssColor(value),
  'a colour as #rrggbb, rgb() or hsl()',
)

function oneOf<const T extends string | number>(
  values: readonly T[],
): Guard<T> {
  return (value, path, problems): value is T =>
    values.some(v => v === value) ||
    fail(
      problems,
      path,
      `takes one of ${values.map(v => shown(v)).join(', ')}, not ${shown(value)}`,
    )
}

function list<T>(guard: Guard<T>): Guard<readonly T[]> {
  return (value, path, problems): value is readonly T[] =>
    Array.isArray(value)
      ? value
          .map((item, i) => guard(item, `${path}[${i}]`, problems))
          .every(Boolean)
      : fail(problems, path, `takes a list, not ${shown(value)}`)
}

function pair<T>(guard: Guard<T>): Guard<readonly [T, T]> {
  return (value, path, problems): value is readonly [T, T] =>
    Array.isArray(value) && value.length === 2
      ? value
          .map((item, i) => guard(item, `${path}[${i}]`, problems))
          .every(Boolean)
      : fail(problems, path, `takes two values, not ${shown(value)}`)
}

function keyed<T>(guard: Guard<T>): Guard<Readonly<Record<string, T>>> {
  return (value, path, problems): value is Readonly<Record<string, T>> =>
    isPlain(value)
      ? Object.entries(value)
          .map(([key, item]) => guard(item, at(path, key), problems))
          .every(Boolean)
      : fail(problems, path, `takes an object, not ${shown(value)}`)
}

function either<A, B>(
  test: (value: unknown) => boolean,
  a: Guard<A>,
  b: Guard<B>,
): Guard<A | B> {
  return (value, path, problems): value is A | B =>
    test(value) ? a(value, path, problems) : b(value, path, problems)
}

// A guard that first refuses a value an older spelling wrote, naming the
// new one
function refusing<T>(
  guard: Guard<T>,
  retired: (value: unknown) => string | undefined,
): Guard<T> {
  return (value, path, problems): value is T => {
    const message = retired(value)
    return message === undefined
      ? guard(value, path, problems)
      : fail(problems, path, message)
  }
}

function shape<F extends Fields, R extends keyof F = never>(
  fields: F,
  {
    required = [],
    retired = {},
  }: {
    required?: readonly R[]
    retired?: Readonly<Record<string, string>>
  } = {},
): Guard<Shaped<F, R>> {
  const keys = Object.keys(fields)
  return (value, path, problems): value is Shaped<F, R> =>
    isPlain(value)
      ? [
          ...Object.entries(value).map(([key, item]) => {
            const guard = fields[key]
            const old = retired[key]
            return item === undefined
              ? true
              : guard
                ? guard(item, at(path, key), problems)
                : old === undefined
                  ? fail(
                      problems,
                      at(path, key),
                      `is no key here: ${path || 'a spec'} takes ${keys.join(', ')}`,
                    )
                  : fail(problems, at(path, key), `is retired: use ${old}`)
          }),
          ...required.map(
            key =>
              value[String(key)] !== undefined ||
              fail(problems, at(path, String(key)), 'is required'),
          ),
        ].every(Boolean)
      : fail(problems, path, `takes an object, not ${shown(value)}`)
}

const isString = (value: unknown) => typeof value === 'string'

const CHANNEL_RETIRED = {
  scheme: 'scale.scheme',
  thickness: 'strokeWidth',
}

const legend = shape({ title: text, descending: bool })

const scaleCommon = {
  type: oneOf(SCALE_TYPES),
  domain: list(either(isString, text, num)),
  domainMin: num,
  domainMax: num,
  domainMid: num,
  reverse: bool,
  names: list(text),
}

const RETIRED_SCHEMES: Readonly<Record<string, string>> = {
  'stable-rank': 'rank',
  'node-length': 'length',
  'reference-position': 'rainbow',
}

const scheme = refusing(oneOf(SCHEMES), value => {
  const renamed = typeof value === 'string' ? RETIRED_SCHEMES[value] : undefined
  return renamed === undefined ? undefined : `is retired: use ${shown(renamed)}`
})

const colorScale = shape({
  ...scaleCommon,
  scheme: either(
    isString,
    scheme,
    shape({ name: scheme, extent: pair(unit) }, { required: ['name'] }),
  ),
  range: list(color),
  unknown: color,
  invalid: color,
})

const numberScale = shape({
  ...scaleCommon,
  range: list(atLeast(0)),
  unknown: atLeast(0),
  invalid: atLeast(0),
  clamp: bool,
})

const RETIRED_COLORS: Readonly<Record<string, string>> = {
  grey: '#a0a0a0',
  uniform: '#3498db',
}

const colorValue = refusing(color, value => {
  const css = typeof value === 'string' ? RETIRED_COLORS[value] : undefined
  return css === undefined ? undefined : `is retired: use ${shown(css)}`
})

// A written field paints and a value beside it would go unread (jbrowse's
// ADR-241), so a channel holds one or the other
function oneState<T extends { field?: unknown; value?: unknown }>(
  guard: Guard<T>,
): Guard<T> {
  return (value, path, problems): value is T =>
    guard(value, path, problems) &&
    (value.field === undefined ||
      value.value === undefined ||
      fail(
        problems,
        path,
        'holds a field or a value: a written field paints, so the value would go unread',
      ))
}

function colorChannel<const F extends string>(
  fields: readonly F[],
  retired: Readonly<Record<string, string>> = {},
) {
  return oneState(
    shape(
      {
        field: refusing(oneOf(fields), value =>
          typeof value === 'string' ? retired[value] : undefined,
        ),
        value: colorValue,
        scale: colorScale,
        legend,
      },
      { retired: CHANNEL_RETIRED },
    ),
  )
}

function numberChannel<const F extends string>(
  fields: readonly F[],
  retired: Readonly<Record<string, string>> = {},
) {
  return oneState(
    shape(
      {
        field: refusing(oneOf(fields), value =>
          typeof value === 'string' ? retired[value] : undefined,
        ),
        value: atLeast(0),
        scale: numberScale,
        legend,
      },
      { retired: CHANNEL_RETIRED },
    ),
  )
}

const freeColorChannel = oneState(
  shape(
    { field: text, value: colorValue, scale: colorScale, legend },
    { retired: CHANNEL_RETIRED },
  ),
)

const shownPart = shape({ show: bool })

const ENCODING_RETIRED = {
  size: 'strokeWidth, the width of a line (ADR-240)',
  thickness: 'strokeWidth',
  site: 'sites.encoding',
}

const span = shape(
  { leaves: num, rejoins: num },
  { required: ['leaves', 'rejoins'] },
)

const foldStep = shape(
  {
    type: oneOf(['fold']),
    threshold: either(isString, oneOf(['auto']), atLeast(0)),
    sites: either(isString, oneOf(['open']), list(span)),
  },
  { required: ['type', 'threshold'] },
)

const bareStep = shape(
  { type: oneOf(['merge', 'unstrand']) },
  { required: ['type'] },
)

const transformStep = refusing(
  either(value => isPlain(value) && value.type === 'fold', foldStep, bareStep),
  value =>
    isPlain(value) && value.type === 'coarsen'
      ? "is retired: core's coarsening is a fold step, { type: 'fold', threshold }"
      : undefined,
)

const SITES_OPTION =
  "the fold step's sites: transform: [{ type: 'fold', threshold, sites }]"

const data = shape(
  {
    url: text,
    index: text,
    format: shape({ type: oneOf(DATA_FORMATS) }, { required: ['type'] }),
    region: primitive(
      (value): value is string =>
        typeof value === 'string' && /^\s*\S+?:[\d,]+-[\d,]+\s*$/.test(value),
      'a region like chr6:160,614,797-160,647,758',
    ),
    reference: text,
    haplotypes: list(text),
    expand: list(text),
    context: atLeast(0),
    snarls: oneOf(SNARLS),
    links: oneOf(DATA_LINKS),
    resolution: refusing(oneOf(DATA_RESOLUTIONS), value =>
      value === 'threads' || value === 'bandage'
        ? "is retired: threads are a fold step, transform: [{ type: 'fold', threshold: 'auto' }], and bandage no fold step"
        : undefined,
    ),
    frequencies: keyed(atLeast(0)),
    samples: shape({ url: text }, { required: ['url'] }),
    limits: shape({ nodes: atLeast(1, true), bp: atLeast(1, true) }),
  },
  {
    retired: {
      referencePath: 'data.reference',
      referenceSample: 'data.reference',
      subgraphHaplotypes: 'data.haplotypes',
      walkRowSamples: 'data.haplotypes',
      expandedWalks: 'data.expand',
      subgraphContext: 'data.context',
      drawing: "transform: [{ type: 'fold', threshold: 'auto' }]",
      maxGraphNodes: 'data.limits.nodes',
      maxNodes: 'data.limits.nodes',
      maxRegionBp: 'data.limits.bp',
    },
  },
)

const layout = shape(
  {
    mode: oneOf(LAYOUT_TABLES.mode),
    engine: oneOf(LAYOUT_TABLES.engine),
    quality: oneOf(LAYOUT_TABLES.quality),
    spread: oneOf(LAYOUT_TABLES.spread),
    spacing: positive,
    separation: positive,
    along: text,
    linear: bool,
  },
  {
    retired: {
      layoutMode: 'layout.mode',
      layoutEngine: 'layout.engine',
      layoutQuality: 'layout.quality',
      bubbleSpread: 'layout.spread',
      componentSeparation: 'layout.separation',
      linearLayout: 'layout.linear',
    },
  },
)

const ONLY_FADED = {
  lifted:
    'is drawn only as nodes.encoding.opacity: under a lift the lifted nodes and links draw as their walks, and the rest fade by it',
}

const nodes = shape(
  {
    encoding: shape(
      {
        color: colorChannel(NODE_FIELDS, ONLY_FADED),
        strokeWidth: numberChannel(NODE_NUMBER_FIELDS, ONLY_FADED),
        width: numberChannel(BOX_WIDTH_FIELDS),
        opacity: numberChannel(NODE_NUMBER_FIELDS),
      },
      { retired: ENCODING_RETIRED },
    ),
  },
  {
    retired: {
      color: 'nodes.encoding.color',
      strokeWidth: 'nodes.encoding.strokeWidth',
    },
  },
)

const links = shape({
  show: bool,
  encoding: shape(
    {
      color: colorChannel(LINK_FIELDS, ONLY_FADED),
      strokeWidth: numberChannel(LINK_NUMBER_FIELDS, ONLY_FADED),
      opacity: numberChannel(LINK_NUMBER_FIELDS, ONLY_FADED),
    },
    { retired: { ...ENCODING_RETIRED, width: 'strokeWidth' } },
  ),
})

const genes = shape(
  {
    show: bool,
    data: shape(
      {
        url: text,
        index: text,
        format: oneOf(GENE_FORMATS),
        refnames: keyed(text),
        names: list(text),
        hubs: list(text),
        assembly: text,
        contigs: keyed(text),
        track: text,
      },
      {
        retired: {
          file: 'genes.data.url',
          refNames: 'genes.data.refnames',
          hub: 'genes.data.hubs, a list',
        },
      },
    ),
  },
  {
    retired: {
      file: 'genes.data.url',
      index: 'genes.data.index',
      format: 'genes.data.format',
      refNames: 'genes.data.refnames',
      names: 'genes.data.names',
    },
  },
)

const repeats = shape({
  show: bool,
  data: shape({ track: text }),
  key: text,
  names: list(text),
})

const sites = shape(
  {
    small: shownPart,
    encoding: shape(
      {
        strokeWidth: numberChannel(SITE_WIDTH_FIELDS),
        lightness: numberChannel(SITE_LIGHTNESS_FIELDS),
      },
      {
        retired: {
          thickness: 'sites.encoding.strokeWidth',
          ticks: 'sites.ticks.show',
        },
      },
    ),
    ticks: shownPart,
  },
  {
    retired: {
      collapsed: SITES_OPTION,
      open: SITES_OPTION,
      thickness: 'sites.encoding.strokeWidth',
      lightness: 'sites.encoding.lightness',
    },
  },
)

const threads = shape({
  encoding: shape(
    { strokeWidth: numberChannel(THREAD_FIELDS) },
    { retired: ENCODING_RETIRED },
  ),
})

const tubes = shape(
  {
    stat: refusing(oneOf(STATS), value =>
      value === 'coarsen'
        ? "is retired: the stat is 'band', and the fold a transform step"
        : undefined,
    ),
    sort: oneOf(TUBE_SORTS),
    encoding: shape(
      {
        color: freeColorChannel,
        strokeWidth: numberChannel(TUBE_WIDTH_FIELDS),
      },
      { retired: ENCODING_RETIRED },
    ),
  },
  {
    retired: {
      fold: "transform: [{ type: 'fold', threshold }]",
      routes:
        "tubes.stat: 'route' for bundled, tubes.sort: 'route' for grouped",
      colorBy: 'tubes.encoding.color.field',
    },
  },
)

const passNumbers = (value: unknown) =>
  Array.isArray(value)
    ? value.map((pass: unknown) => (isPlain(pass) ? pass.pass : undefined))
    : []

const numberedPasses = refusing(
  list(
    shape(
      { pass: atLeast(0, true), name: text },
      { required: ['pass', 'name'] },
    ),
  ),
  value => {
    const numbers = passNumbers(value)
    return numbers.includes(undefined)
      ? 'takes passes as spans, { start, end, name }, or by number, { pass, name }, not both'
      : new Set(numbers).size < numbers.length
        ? 'names a pass twice'
        : undefined
  },
)

const walk = refusing(
  shape(
    {
      name: text,
      encoding: shape({
        color: colorChannel(LANE_FIELDS, {
          reference: "is retired: use 'position', the word nodes use",
        }),
      }),
      passes: either(
        value => passNumbers(value).some(pass => pass !== undefined),
        numberedPasses,
        list(
          shape(
            { start: atLeast(0), end: atLeast(0), name: text },
            { required: ['start', 'end'] },
          ),
        ),
      ),
    },
    {
      required: ['name'],
      retired: {
        walk: 'walks[].name',
        color: 'walks[].encoding.color, its scheme under scale',
        passNames: 'walks[].passes[].name',
      },
    },
  ),
  value =>
    typeof value === 'string'
      ? `is retired: use { name: ${shown(value)} }`
      : undefined,
)

const rows = shape(
  {
    show: bool,
    kept: list(text),
    sort: oneOf(ROW_SORTS),
    ribbons: shownPart,
    blocks: shownPart,
  },
  { retired: { order: 'rows.sort' } },
)

const labels = shape({
  lengths: shownPart,
  repeats: shownPart,
  shares: shownPart,
  loops: shownPart,
  reference: oneState(
    shape({ field: oneOf(REFERENCE_LABEL_FIELDS), value: text }),
  ),
})

const facet = refusing(
  shape(
    { field: text, columns: atLeast(1, true), sort: list(text) },
    { retired: { ncol: 'facet.columns', by: 'facet.field' } },
  ),
  value =>
    typeof value === 'string'
      ? `is retired: use { field: ${shown(value)} }`
      : undefined,
)

const legendPart = shape(
  {
    show: bool,
    placement: refusing(oneOf(LEGEND_PLACEMENTS), value =>
      value === 'hidden' ? 'is retired: use legend.show: false' : undefined,
    ),
    compact: bool,
    counts: bool,
  },
  { retired: { position: 'legend.placement' } },
)

const VIEW_STATE = 'view state, carried beside the spec as { spec, view }'

const RETIRED: Readonly<Record<string, string>> = {
  gfa: "data.url, with data.format: { type: 'gfa' }",
  gbz: "data.url, with data.format: { type: 'gbz' }",
  index: 'data.index',
  loc: 'data.region',
  region: 'data.region',
  ref: 'data.reference',
  referencePath: 'data.reference',
  referenceSample: 'data.reference',
  haps: 'data.haplotypes',
  subgraphHaplotypes: 'data.haplotypes',
  walkRowSamples: 'data.haplotypes',
  expand: 'data.expand',
  expandedWalks: 'data.expand',
  context: 'data.context',
  subgraphContext: 'data.context',
  snarls: 'data.snarls',
  drawing:
    "transform: [{ type: 'fold', threshold: 'auto' }] for threads, and no fold step for bandage",
  frequencies: 'data.frequencies',
  maxGraphNodes: 'data.limits.nodes',
  maxNodes: 'data.limits.nodes',
  maxRegionBp: 'data.limits.bp',
  layoutMode: 'layout.mode',
  mode: 'layout.mode',
  layoutEngine: 'layout.engine',
  engine: 'layout.engine',
  layoutQuality: 'layout.quality',
  quality: 'layout.quality',
  bubbleSpread: 'layout.spread',
  spread: 'layout.spread',
  spacing: 'layout.spacing',
  componentSeparation: 'layout.separation',
  along: 'layout.along',
  linearLayout: 'layout.linear',
  colorScheme: 'nodes.encoding.color',
  color: 'nodes.encoding.color',
  colorDomain: 'nodes.encoding.color.scale.domainMin and domainMax',
  keptDomain: 'nodes.encoding.color.scale.domainMin and domainMax',
  nodeWidth: 'nodes.encoding.strokeWidth',
  contigThickness:
    'nodes.encoding.strokeWidth.value, or the top of its scale.range',
  nodeThickness:
    'nodes.encoding.strokeWidth.value, or the top of its scale.range',
  thickness: 'nodes.encoding.strokeWidth.value, or the top of its scale.range',
  edgeWidth: 'links.encoding.strokeWidth',
  size: 'links.encoding.strokeWidth',
  connectorThickness: 'links.encoding.strokeWidth.value',
  liftFade: 'nodes.encoding.opacity, by lifted',
  showDeletionEdges: 'deletions.show',
  showBubbles: 'bubbles.show',
  drawPaths: 'paths.show',
  showGenes: 'genes.show',
  hub: 'genes.data.hubs, a list',
  assembly: 'genes.data.assembly',
  contigs: 'genes.data.contigs',
  geneTrackId: 'genes.data.track',
  gene_names: 'genes.data.names',
  repeatTrackId: 'repeats.data.track',
  repeatKey: 'repeats.key',
  repeatNames: 'repeats.names',
  lineEnds: 'ends.show',
  layers:
    "each layer's part: deletions.show, bubbles.show, paths.show, genes.show, strip.show, rows.show, rows.ribbons.show, rows.blocks.show, sites.small.show, labels.lengths.show",
  scaleBar: 'axis.show',
  referenceName: 'labels.reference.value',
  walkStrip: 'rows.show',
  bars: 'rows.show',
  smallSites: 'sites.small.show',
  smallsites: 'sites.small.show',
  small_sites: 'sites.small.show',
  openSites: SITES_OPTION,
  encoding: 'nodes.encoding, and sites.encoding for encoding.site',
  countLaneWidth: 'threads.encoding.strokeWidth.scale.type',
  countLaneScale: 'threads.encoding.strokeWidth.scale.range',
  tubeMapRoutes:
    "tubes.stat: 'route' for bundled, tubes.sort: 'route' for grouped",
  tubeMapFold: "transform: [{ type: 'fold', threshold }]",
  tubeMapColorBy: 'tubes.encoding.color.field',
  nodeLengthLabels: 'labels.lengths.show',
  lengths: 'labels.lengths.show',
  nodeLengths: 'labels.lengths.show',
  nodeShares: 'labels.shares.show',
  loopLengths: 'labels.loops.show',
  key: 'legend.placement, and legend.show: false for hidden',
  compactKey: 'legend.compact',
  keyCounts: 'legend.counts',
  walkLayers: 'walks[].name',
  walk: 'walks[].name',
  facetColumns: 'facet.columns',
  columns: 'facet.columns',
  facetBy: 'facet.field',
  fitToDrawing: "frame: 'drawing'",
  paneHeight: 'height',
  view: VIEW_STATE,
  node: VIEW_STATE,
  scale: VIEW_STATE,
  translateX: VIEW_STATE,
  translateY: VIEW_STATE,
  picked: VIEW_STATE,
  nodeWidthOption: 'nodes.encoding.width.scale.type',
  freqWidth: "tubes.encoding.strokeWidth: { field: 'frequency' }",
  trackWidth: 'tubes.encoding.strokeWidth.value',
  mergeNodes: "transform: [{ type: 'merge' }]",
  ignoreStrand: "transform: [{ type: 'unstrand' }]",
  stat: 'a part’s stat, as tubes.stat',
  showPerf: "nothing: it is GGV's own debugging switch, not part of a drawing",
}

const RETIRED_VALUES: Readonly<Record<string, (value: unknown) => boolean>> = {
  layout: isString,
  links: isString,
  sites: isString,
  genes: value => typeof value === 'boolean',
}

const RETIRED_VALUE_PATHS: Readonly<Record<string, string>> = {
  layout: 'layout.mode',
  links: 'data.links',
  sites: SITES_OPTION,
  genes: 'genes.show',
}

const retiredShape = <T>(key: string, guard: Guard<T>) =>
  refusing(guard, value =>
    RETIRED_VALUES[key]?.(value)
      ? `is retired: use ${RETIRED_VALUE_PATHS[key]}`
      : undefined,
  )

const spec = shape(
  {
    width: positive,
    height: positive,
    heightMode: oneOf(LAYOUT_TABLES.heightMode),
    growMaxHeight: positive,
    data,
    transform: list(transformStep),
    layout: retiredShape('layout', layout),
    resolve: shape({
      scale: shape({
        strokeWidth: oneOf(RESOLUTIONS),
        color: oneOf(RESOLUTIONS),
      }),
    }),
    nodes,
    links: retiredShape('links', links),
    deletions: shape({
      show: bool,
      encoding: shape(
        { strokeWidth: numberChannel(DELETION_WIDTH_FIELDS) },
        { retired: ENCODING_RETIRED },
      ),
    }),
    bubbles: shownPart,
    paths: shownPart,
    ends: shownPart,
    strip: shownPart,
    axis: shownPart,
    genes: retiredShape('genes', genes),
    repeats,
    sites: retiredShape('sites', sites),
    threads,
    tubes,
    walks: list(walk),
    rows,
    labels,
    facet,
    legend: legendPart,
    hover: oneOf(HOVERS),
    frame: oneOf(FRAMES),
    extent: oneOf(EXTENTS),
  },
  { retired: RETIRED },
)

const stepOrder = (type: string) =>
  TRANSFORM_STEPS.findIndex(step => step === type)

function transformProblems(steps: GraphSpec['transform'] = []) {
  return steps.flatMap((step, i) =>
    i > 0 && stepOrder(step.type) <= stepOrder(steps[i - 1]!.type)
      ? [
          {
            path: `transform[${i}]`,
            message: `runs once, in the order ${TRANSFORM_STEPS.join(', ')}`,
          },
        ]
      : [],
  )
}

const sampleFieldMessage = (fields: readonly string[]) =>
  `takes one of ${fields.join(', ')}, or a column of data.samples`

function sampleFieldProblems(read: GraphSpec) {
  const sampled = read.data?.samples !== undefined
  const known = (fields: readonly string[], field: string | undefined) =>
    field === undefined || sampled || fields.includes(field)
  return [
    ...(known(ROW_FIELDS, read.facet?.field)
      ? []
      : [{ path: 'facet.field', message: sampleFieldMessage(ROW_FIELDS) }]),
    ...(known(TUBE_FIELDS, read.tubes?.encoding?.color?.field)
      ? []
      : [
          {
            path: 'tubes.encoding.color.field',
            message: sampleFieldMessage(TUBE_FIELDS),
          },
        ]),
  ]
}

// A spec as the grammar reads it, or what is wrong with it: a key the
// grammar does not have, a value outside its table, and every older
// spelling, each named with its new path. Nothing is read quietly as unset.
export function readGraphSpec(value: unknown) {
  const problems: Problem[] = []
  const read: GraphSpec | undefined = spec(value, '', problems)
    ? value
    : undefined
  const all = [
    ...problems,
    ...(read
      ? [...transformProblems(read.transform), ...sampleFieldProblems(read)]
      : []),
  ]
  return read && all.length === 0 ? { spec: read } : { problems: all }
}

export function refused(problems: readonly Problem[]): never {
  throw new Error(
    `the spec does not read: ${problems.map(p => `${p.path || 'the spec'} ${p.message}`).join('; ')}`,
  )
}

// A spec read, or an error listing every problem the reader found
export function graphSpecOf(value: unknown) {
  const read = readGraphSpec(value)
  return read.spec ?? refused(read.problems)
}

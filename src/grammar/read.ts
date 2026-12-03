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

type Leaf = 'bool' | 'text' | 'number' | 'color' | 'pair' | 'keyed'

type Described =
  | { kind: 'leaf'; leaf: Leaf; values?: readonly (string | number)[] }
  | {
      kind: 'shape'
      fields: Readonly<Record<string, Guard<unknown>>>
      required: readonly string[]
    }
  | { kind: 'list'; item: Guard<unknown> }
  | { kind: 'either'; branches: readonly Guard<unknown>[] }

const descriptions = new WeakMap<Guard<unknown>, Described>()

function described<G extends Guard<unknown>>(guard: G, description: Described) {
  descriptions.set(guard, description)
  return guard
}

const through = <G extends Guard<unknown>>(guard: G, inner: Guard<unknown>) =>
  described(guard, { kind: 'either', branches: [inner] })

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
  leaf: Leaf,
): Guard<T> {
  return described(
    (value, path, problems): value is T =>
      test(value) ||
      fail(problems, path, `takes ${wants}, not ${shown(value)}`),
    { kind: 'leaf', leaf },
  )
}

const bool = primitive(
  (value): value is boolean => typeof value === 'boolean',
  'true or false',
  'bool',
)

const text = primitive(
  (value): value is string => typeof value === 'string' && value !== '',
  'a string',
  'text',
)

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

const num = primitive(finite, 'a number', 'number')

const atLeast = (least: number, whole = false) =>
  primitive(
    (value): value is number =>
      finite(value) && value >= least && (!whole || Number.isInteger(value)),
    `${whole ? 'a whole number' : 'a number'} of ${least} or more`,
    'number',
  )

const positive = primitive(
  (value): value is number => finite(value) && value > 0,
  'a number above 0',
  'number',
)

const unit = primitive(
  (value): value is number => finite(value) && value >= 0 && value <= 1,
  'a number from 0 to 1',
  'number',
)

const color = primitive(
  (value): value is string => typeof value === 'string' && isCssColor(value),
  'a colour as #rrggbb, rgb() or hsl()',
  'color',
)

function oneOf<const T extends string | number>(
  values: readonly T[],
): Guard<T> {
  return described(
    (value, path, problems): value is T =>
      values.some(v => v === value) ||
      fail(
        problems,
        path,
        `takes one of ${values.map(v => shown(v)).join(', ')}, not ${shown(value)}`,
      ),
    { kind: 'leaf', leaf: 'text', values },
  )
}

function list<T>(guard: Guard<T>): Guard<readonly T[]> {
  return described(
    (value, path, problems): value is readonly T[] =>
      Array.isArray(value)
        ? value
            .map((item, i) => guard(item, `${path}[${i}]`, problems))
            .every(Boolean)
        : fail(problems, path, `takes a list, not ${shown(value)}`),
    { kind: 'list', item: guard },
  )
}

function pair<T>(guard: Guard<T>): Guard<readonly [T, T]> {
  return described(
    (value, path, problems): value is readonly [T, T] =>
      Array.isArray(value) && value.length === 2
        ? value
            .map((item, i) => guard(item, `${path}[${i}]`, problems))
            .every(Boolean)
        : fail(problems, path, `takes two values, not ${shown(value)}`),
    { kind: 'leaf', leaf: 'pair' },
  )
}

function keyed<T>(guard: Guard<T>): Guard<Readonly<Record<string, T>>> {
  return described(
    (value, path, problems): value is Readonly<Record<string, T>> =>
      isPlain(value)
        ? Object.entries(value)
            .map(([key, item]) => guard(item, at(path, key), problems))
            .every(Boolean)
        : fail(problems, path, `takes an object, not ${shown(value)}`),
    { kind: 'leaf', leaf: 'keyed' },
  )
}

function either<A, B>(
  test: (value: unknown) => boolean,
  a: Guard<A>,
  b: Guard<B>,
): Guard<A | B> {
  return described(
    (value, path, problems): value is A | B =>
      test(value) ? a(value, path, problems) : b(value, path, problems),
    { kind: 'either', branches: [a, b] },
  )
}

// A guard that first refuses a value an older spelling wrote, naming the
// new one
function refusing<T>(
  guard: Guard<T>,
  retired: (value: unknown) => string | undefined,
): Guard<T> {
  return through((value, path, problems): value is T => {
    const message = retired(value)
    return message === undefined
      ? guard(value, path, problems)
      : fail(problems, path, message)
  }, guard)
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
  return described(
    (value, path, problems): value is Shaped<F, R> =>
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
        : fail(problems, path, `takes an object, not ${shown(value)}`),
    { kind: 'shape', fields, required: required.map(String) },
  )
}

const isString = (value: unknown) => typeof value === 'string'

const CHANNEL_RETIRED = { scheme: 'scale.scheme' }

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

const numberScaleOf = (amount: Guard<number>) =>
  shape({
    ...scaleCommon,
    range: list(amount),
    unknown: amount,
    invalid: amount,
    clamp: bool,
  })

// A written field paints and a value beside it would go unread (jbrowse's
// ADR-241), so a channel holds one or the other
function oneState<T extends { field?: unknown; value?: unknown }>(
  guard: Guard<T>,
): Guard<T> {
  return through(
    (value, path, problems): value is T =>
      guard(value, path, problems) &&
      (value.field === undefined ||
        value.value === undefined ||
        fail(
          problems,
          path,
          'holds a field or a value: a written field paints, so the value would go unread',
        )),
    guard,
  )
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
        value: color,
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
  amount: Guard<number> = atLeast(0),
) {
  return oneState(
    shape(
      {
        field: refusing(oneOf(fields), value =>
          typeof value === 'string' ? retired[value] : undefined,
        ),
        value: amount,
        scale: numberScaleOf(amount),
        legend,
      },
      { retired: CHANNEL_RETIRED },
    ),
  )
}

const freeColorChannel = oneState(
  shape(
    { field: text, value: color, scale: colorScale, legend },
    { retired: CHANNEL_RETIRED },
  ),
)

const shownPart = shape({ show: bool })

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

const transformStep = either(
  value => isPlain(value) && value.type === 'fold',
  foldStep,
  bareStep,
)

const data = shape({
  url: text,
  index: text,
  format: shape({ type: oneOf(DATA_FORMATS) }, { required: ['type'] }),
  region: primitive(
    (value): value is string =>
      typeof value === 'string' && /^\s*\S+?:[\d,]+-[\d,]+\s*$/.test(value),
    'a region like chr6:160,614,797-160,647,758',
    'text',
  ),
  reference: text,
  haplotypes: list(text),
  expand: list(text),
  context: atLeast(0),
  snarls: oneOf(SNARLS),
  links: oneOf(DATA_LINKS),
  resolution: oneOf(DATA_RESOLUTIONS),
  frequencies: keyed(atLeast(0)),
  samples: shape({ url: text }, { required: ['url'] }),
  limits: shape({ nodes: atLeast(1, true), bp: atLeast(1, true) }),
})

const layout = shape({
  mode: oneOf(LAYOUT_TABLES.mode),
  engine: oneOf(LAYOUT_TABLES.engine),
  quality: oneOf(LAYOUT_TABLES.quality),
  spread: oneOf(LAYOUT_TABLES.spread),
  spacing: positive,
  separation: positive,
  along: text,
  linear: bool,
})

const ONLY_FADED = {
  lifted:
    'is drawn only as nodes.encoding.opacity: under a lift the lifted nodes and links draw as their walks, and the rest fade by it',
}

const nodes = shape({
  encoding: shape({
    color: colorChannel(NODE_FIELDS, ONLY_FADED),
    strokeWidth: numberChannel(NODE_NUMBER_FIELDS, ONLY_FADED),
    width: numberChannel(BOX_WIDTH_FIELDS),
    opacity: numberChannel(NODE_NUMBER_FIELDS, {}, unit),
  }),
})

const links = shape({
  show: bool,
  encoding: shape({
    color: colorChannel(LINK_FIELDS, ONLY_FADED),
    strokeWidth: numberChannel(LINK_NUMBER_FIELDS, ONLY_FADED),
    opacity: numberChannel(LINK_NUMBER_FIELDS, ONLY_FADED, unit),
  }),
})

const genes = shape(
  {
    show: bool,
    data: shape({
      url: text,
      index: text,
      format: oneOf(GENE_FORMATS),
      refnames: keyed(text),
      names: list(text),
      hubs: list(text),
      assembly: text,
      contigs: keyed(text),
      track: text,
    }),
  },
  {
    retired: {
      file: 'genes.data.url',
      index: 'genes.data.index',
      format: 'genes.data.format',
      refNames: 'genes.data.refnames',
    },
  },
)

const repeats = shape({
  show: bool,
  data: shape({ track: text }),
  key: text,
  names: list(text),
})

const sites = shape({
  small: shownPart,
  encoding: shape({
    strokeWidth: numberChannel(SITE_WIDTH_FIELDS),
    lightness: numberChannel(SITE_LIGHTNESS_FIELDS),
  }),
  ticks: shownPart,
})

const threads = shape({
  encoding: shape({ strokeWidth: numberChannel(THREAD_FIELDS) }),
})

const tubes = shape({
  stat: oneOf(STATS),
  sort: oneOf(TUBE_SORTS),
  encoding: shape({
    color: freeColorChannel,
    strokeWidth: numberChannel(TUBE_WIDTH_FIELDS),
  }),
})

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

const rows = shape({
  show: bool,
  kept: list(text),
  sort: oneOf(ROW_SORTS),
  ribbons: shownPart,
  blocks: shownPart,
})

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
  shape({ field: text, columns: atLeast(1, true), sort: list(text) }),
  value =>
    typeof value === 'string'
      ? `is retired: use { field: ${shown(value)} }`
      : undefined,
)

const legendPart = shape({
  show: bool,
  placement: oneOf(LEGEND_PLACEMENTS),
  compact: bool,
  counts: bool,
})

// Core's own old spellings, of a figure spec and the API: each host refuses
// or lifts its own
const RETIRED: Readonly<Record<string, string>> = {
  gfa: "data.url, with data.format: { type: 'gfa' }",
  gbz: "data.url, with data.format: { type: 'gbz' }, and data.region, data.haplotypes, data.reference, data.context and data.snarls",
  region: 'data.region',
  referencePath: 'data.reference',
  walkRowSamples: 'data.haplotypes',
  frequencies: 'data.frequencies',
  engine: 'layout.engine',
  quality: 'layout.quality',
  bubbleSpread: 'layout.spread',
  spacing: 'layout.spacing',
  componentSeparation: 'layout.separation',
  linearLayout: 'layout.linear',
  colorScheme: 'nodes.encoding.color',
  colorDomain: 'nodes.encoding.color.scale.domainMin and domainMax',
  nodeWidth: 'nodes.encoding.strokeWidth',
  contigThickness:
    'nodes.encoding.strokeWidth.value, or the top of its scale.range',
  edgeWidth: 'links.encoding.strokeWidth',
  connectorThickness: 'links.encoding.strokeWidth.value',
  liftFade:
    "nodes.encoding.opacity: { field: 'lifted', scale: { range: [fade, 1] } }",
  showDeletionEdges: 'deletions.show',
  lineEnds: 'ends.show',
  scaleBar: 'axis.show',
  referenceName: 'labels.reference.value',
  walkStrip: 'rows.show',
  smallSites: 'sites.small.show',
  encoding: 'sites.encoding for encoding.site',
  countLaneWidth: 'threads.encoding.strokeWidth.scale.type',
  countLaneScale: 'threads.encoding.strokeWidth.scale.range',
  nodeLengths: 'labels.lengths.show',
  nodeShares: 'labels.shares.show',
  loopLengths: 'labels.loops.show',
  compactKey: 'legend.compact',
  keyCounts: 'legend.counts',
  walkLayers: 'walks[].name',
  fitToDrawing: "frame: 'drawing'",
}

const RETIRED_VALUES: Readonly<Record<string, (value: unknown) => boolean>> = {
  layout: isString,
  frame: isPlain,
}

const RETIRED_VALUE_PATHS: Readonly<Record<string, string>> = {
  layout: 'layout.mode',
  frame:
    'view state, beside the spec: figureSvg takes the transform as its `view`',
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
    links,
    deletions: shape({
      show: bool,
      encoding: shape({ strokeWidth: numberChannel(DELETION_WIDTH_FIELDS) }),
    }),
    bubbles: shownPart,
    paths: shownPart,
    ends: shownPart,
    strip: shownPart,
    axis: shownPart,
    genes,
    repeats,
    sites,
    threads,
    tubes,
    walks: list(walk),
    rows,
    labels,
    facet,
    legend: legendPart,
    hover: oneOf(HOVERS),
    frame: retiredShape('frame', oneOf(FRAMES)),
    extent: oneOf(EXTENTS),
  },
  { retired: RETIRED },
)

export interface SpecPath {
  path: string
  leaf: Leaf | 'list'
  values?: readonly (string | number)[]
  required: readonly string[]
}

const leafy = (guard: Guard<unknown>): boolean => {
  const d = descriptions.get(guard)
  return d?.kind === 'leaf' || (d?.kind === 'either' && d.branches.every(leafy))
}

function pathsOf(
  guard: Guard<unknown>,
  path: string,
  required: readonly string[],
): SpecPath[] {
  const d = descriptions.get(guard)
  return d?.kind === 'leaf'
    ? [{ path, leaf: d.leaf, values: d.values, required }]
    : d?.kind === 'shape'
      ? Object.entries(d.fields).flatMap(([key, field]) =>
          pathsOf(field, at(path, key), [
            ...required,
            ...d.required.map(r => at(path, r)),
          ]),
        )
      : d?.kind === 'list'
        ? leafy(d.item)
          ? [{ path, leaf: 'list', required }]
          : pathsOf(d.item, `${path}[]`, required)
        : (d?.branches ?? []).flatMap(branch => pathsOf(branch, path, required))
}

const merged = (paths: SpecPath[]) =>
  [...Map.groupBy(paths, p => p.path)].map(([path, same]) => ({
    path,
    leaf: same[0]!.leaf,
    values: same.flatMap(p => p.values ?? []),
    required: [...new Set(same.flatMap(p => p.required))],
  }))

// Every path the reader accepts, a list item's keys under `[]`, each with the
// kind of value it takes, the values its table allows, and the keys that must
// stand beside it, from the reader's own guards
export function specPaths() {
  return merged(pathsOf(spec, '', []))
}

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

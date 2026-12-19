import { commaNumber } from '../locus'
import { isCssColor } from './scale'
import {
  BOX_WIDTH_SCALES,
  DATA_FORMATS,
  DATA_LINKS,
  DATA_RESOLUTIONS,
  DELETION_WIDTH_FIELDS,
  EXTENTS,
  FRAMES,
  GENE_FORMATS,
  HOVERS,
  LAYOUT_TABLES,
  LEGEND_PLACEMENTS,
  LINK_COLOR_FIELDS,
  LINK_NUMBER_FIELDS,
  NODE_COLOR_FIELDS,
  NODE_FIELDS,
  NODE_NUMBER_FIELDS,
  NODE_WIDTH_FIELDS,
  NOMINAL_FIELDS,
  REFERENCE_LABEL_FIELDS,
  ROW_FIELDS,
  RESOLUTIONS,
  FACET_BY,
  ROW_SORTS,
  SCALE_TYPES,
  SCHEMES,
  SITE_LIGHTNESS_FIELDS,
  SITE_WIDTH_FIELDS,
  SNARLS,
  STATS,
  THREAD_FIELDS,
  THREAD_REVERSED,
  THREAD_WIDTH_SCALES,
  TRANSFORM_STEPS,
  TUBE_FIELDS,
  TUBE_SORTS,
  TUBE_WIDTH_FIELDS,
  TUBE_WIDTH_SCALES,
  UNABRIDGED_WORDS,
  WALK_COLOR_FIELDS,
  WALK_COLOR_SCHEMES,
} from './spec'

import type {
  ColorScale,
  FieldOrValue,
  GraphSpec,
  NodeColumn,
  NumberScale,
  ScaleType,
} from './spec'

export interface Problem {
  path: string
  message: string
}

type Guard<T> = (
  value: unknown,
  path: string,
  problems: Problem[],
) => value is T

type Leaf = 'bool' | 'text' | 'number' | 'color' | 'pair' | 'keyed' | 'off'

export type JsonSchema = Readonly<Record<string, unknown>>

type Described =
  | {
      kind: 'leaf'
      leaf: Leaf
      wants: string
      schema: JsonSchema
      values?: readonly (string | number)[]
    }
  | {
      kind: 'shape'
      fields: Readonly<Record<string, Guard<unknown>>>
      required: readonly string[]
    }
  | { kind: 'list'; item: Guard<unknown> }
  | {
      kind: 'either'
      branches: readonly Guard<unknown>[]
      alsoHolds?: JsonSchema
    }

const descriptions = new WeakMap<Guard<unknown>, Described>()

function described<G extends Guard<unknown>>(guard: G, description: Described) {
  descriptions.set(guard, description)
  return guard
}

function wantsOf(guard: Guard<unknown>): string {
  const d = descriptions.get(guard)
  return d?.kind === 'leaf'
    ? d.wants
    : d?.kind === 'list'
      ? `a list, each ${wantsOf(d.item)}`
      : d?.kind === 'either'
        ? [...new Set(d.branches.map(wantsOf))].join(' or ')
        : 'an object'
}

const through = <G extends Guard<unknown>>(
  guard: G,
  inner: Guard<unknown>,
  alsoHolds?: JsonSchema,
) => described(guard, { kind: 'either', branches: [inner], alsoHolds })

function schemaOf(guard: Guard<unknown>): JsonSchema {
  const d = descriptions.get(guard)
  const branches =
    d?.kind === 'either'
      ? [...new Map(d.branches.map(schemaOf).map(s => [shown(s), s])).values()]
      : []
  return d?.kind === 'leaf'
    ? d.schema
    : d?.kind === 'shape'
      ? {
          type: 'object',
          properties: Object.fromEntries(
            Object.entries(d.fields).map(([key, field]) => [
              key,
              schemaOf(field),
            ]),
          ),
          ...(d.required.length > 0 ? { required: d.required } : {}),
          additionalProperties: false,
        }
      : d?.kind === 'list'
        ? { type: 'array', items: schemaOf(d.item) }
        : d?.kind === 'either'
          ? {
              ...(branches.length === 1 ? branches[0] : { anyOf: branches }),
              ...d.alsoHolds,
            }
          : {}
}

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
  schema: JsonSchema,
): Guard<T> {
  return described(
    (value, path, problems): value is T =>
      test(value) ||
      fail(problems, path, `takes ${wants}, not ${shown(value)}`),
    { kind: 'leaf', leaf, wants, schema },
  )
}

const bool = primitive(
  (value): value is boolean => typeof value === 'boolean',
  'true or false',
  'bool',
  { type: 'boolean' },
)

const text = primitive(
  (value): value is string => typeof value === 'string' && value !== '',
  'a string',
  'text',
  { type: 'string', minLength: 1 },
)

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

const num = primitive(finite, 'a number', 'number', { type: 'number' })

const atLeast = (least: number, whole = false) =>
  primitive(
    (value): value is number =>
      finite(value) && value >= least && (!whole || Number.isInteger(value)),
    `${whole ? 'a whole number' : 'a number'} of ${least} or more`,
    'number',
    { type: whole ? 'integer' : 'number', minimum: least },
  )

const positive = primitive(
  (value): value is number => finite(value) && value > 0,
  'a number above 0',
  'number',
  { type: 'number', exclusiveMinimum: 0 },
)

const unit = primitive(
  (value): value is number => finite(value) && value >= 0 && value <= 1,
  'a number from 0 to 1',
  'number',
  { type: 'number', minimum: 0, maximum: 1 },
)

const COLOR_WANTS = 'a colour as #rrggbb, rgb() or hsl()'

const color = primitive(
  (value): value is string => typeof value === 'string' && isCssColor(value),
  COLOR_WANTS,
  'color',
  { type: 'string', $comment: `${COLOR_WANTS}, which the reader checks` },
)

function oneOf<const T extends string | number>(
  values: readonly T[],
): Guard<T> {
  const wants = `one of ${values.map(v => shown(v)).join(', ')}`
  return described(
    (value, path, problems): value is T =>
      values.some(v => v === value) ||
      fail(problems, path, `takes ${wants}, not ${shown(value)}`),
    { kind: 'leaf', leaf: 'text', wants, values, schema: { enum: values } },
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
    {
      kind: 'leaf',
      leaf: 'pair',
      wants: `two values, each ${wantsOf(guard)}`,
      schema: {
        type: 'array',
        items: schemaOf(guard),
        minItems: 2,
        maxItems: 2,
      },
    },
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
    {
      kind: 'leaf',
      leaf: 'keyed',
      wants: `an object whose values are each ${wantsOf(guard)}`,
      schema: { type: 'object', additionalProperties: schemaOf(guard) },
    },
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

const off = primitive((value): value is null => value === null, 'null', 'off', {
  type: 'null',
})

const orOff = <T>(channel: Guard<T>) =>
  either(value => value === null, off, channel)

function refusing<T>(
  guard: Guard<T>,
  refusal: (value: unknown) => string | undefined,
): Guard<T> {
  return through((value, path, problems): value is T => {
    const message = refusal(value)
    return message === undefined
      ? guard(value, path, problems)
      : fail(problems, path, message)
  }, guard)
}

function shape<F extends Fields, R extends keyof F = never>(
  fields: F,
  { required = [] }: { required?: readonly R[] } = {},
): Guard<Shaped<F, R>> {
  const keys = Object.keys(fields)
  return described(
    (value, path, problems): value is Shaped<F, R> =>
      isPlain(value)
        ? [
            ...Object.entries(value).map(([key, item]) => {
              const guard = fields[key]
              return item === undefined
                ? true
                : guard
                  ? guard(item, at(path, key), problems)
                  : fail(
                      problems,
                      at(path, key),
                      `is no key here: ${path || 'a spec'} takes ${keys.join(', ')}`,
                    )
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

function colorSchemeOf<const S extends string>(schemes: readonly S[]) {
  const scheme = oneOf(schemes)
  return either(
    isString,
    scheme,
    shape({ name: scheme, extent: pair(unit) }, { required: ['name'] }),
  )
}

const colorScheme = colorSchemeOf(SCHEMES)

const colorScaleFields = <const S extends string>(schemes: readonly S[]) => ({
  ...scaleCommon,
  scheme: colorSchemeOf(schemes),
  range: list(color),
  unknown: color,
})

const colorScaleOf = <const S extends string>(schemes: readonly S[]) =>
  shape({ ...colorScaleFields(schemes), invalid: color })

const linkScaleFields = (amount: Guard<number>) => ({
  ...scaleCommon,
  range: list(amount),
  unknown: amount,
  clamp: bool,
})

const numberScaleFields = (amount: Guard<number>) => ({
  ...linkScaleFields(amount),
  invalid: amount,
})

// a width's scale reads `zero`, which an opacity's has no use for
const numberScales = (amount: Guard<number>) => ({
  plain: shape(numberScaleFields(amount)),
  width: shape({ ...numberScaleFields(amount), zero: bool }),
})

const linkScales = (amount: Guard<number>) => ({
  plain: shape(linkScaleFields(amount)),
  width: shape({ ...linkScaleFields(amount), zero: bool }),
})

function fieldOf<const F extends string>(
  fields: readonly F[],
  reasons: Readonly<Record<string, string>>,
) {
  return refusing(oneOf(fields), value =>
    typeof value === 'string' ? reasons[value] : undefined,
  )
}

function oneState<T extends { field?: unknown; value?: unknown }>(
  guard: Guard<T>,
): Guard<FieldOrValue<T>> {
  return through(
    (value, path, problems): value is FieldOrValue<T> =>
      guard(value, path, problems) &&
      (value.field === undefined ||
        value.value === undefined ||
        fail(
          problems,
          path,
          'holds a field or a value: a written field paints, so the value would go unread',
        )),
    guard,
    { not: { required: ['field', 'value'] } },
  )
}

function colorChannel<const F extends string, const S extends string>(
  fields: readonly F[],
  schemes: readonly S[],
  reasons: Readonly<Record<string, string>> = {},
) {
  return oneState(
    shape({
      field: fieldOf(fields, reasons),
      value: color,
      scale: colorScaleOf(schemes),
      legend,
    }),
  )
}

function numberChannel<const F extends string, S>(
  fields: readonly F[],
  reasons: Readonly<Record<string, string>>,
  amount: Guard<number>,
  scale: Guard<S>,
) {
  return oneState(
    shape({
      field: fieldOf(fields, reasons),
      value: amount,
      scale,
      legend,
    }),
  )
}

const nodeColumn: Guard<NodeColumn> = text

const ONLY_FADED: Readonly<Record<string, string>> = {
  lifted:
    'is drawn only as nodes.encoding.opacity: under a lift the lifted nodes and links draw as their walks, and the rest fade by it',
}

function linkChannel<const F extends string, S>(
  fields: readonly F[],
  amount: Guard<number>,
  scale: Guard<S>,
) {
  return oneState(
    shape({
      field: fieldOf(fields, ONLY_FADED),
      value: amount,
      scale,
      legend,
    }),
  )
}

const width = atLeast(0)

const siteWidth = shape({ field: oneOf(SITE_WIDTH_FIELDS) })
const siteLightness = shape({
  field: oneOf(SITE_LIGHTNESS_FIELDS),
  legend: shape({ title: text }),
})

const shownPart = shape({ show: bool })

const span = shape(
  { leaves: num, rejoins: num },
  { required: ['leaves', 'rejoins'] },
)

const foldStep = shape(
  {
    type: oneOf(['fold']),
    threshold: refusing(either(isString, oneOf(['auto']), atLeast(0)), value =>
      value === 'auto' || (finite(value) && value >= 0)
        ? undefined
        : `takes "auto" or a number of 0 or more, not ${shown(value)}`,
    ),
    sites: refusing(either(isString, oneOf(['open']), list(span)), value =>
      value === 'open' || Array.isArray(value)
        ? undefined
        : `takes "open" or a list of { leaves, rejoins }, not ${shown(value)}`,
    ),
  },
  { required: ['type', 'threshold'] },
)

const bareStep = shape(
  { type: oneOf(['merge', 'unstrand']) },
  { required: ['type'] },
)

const stepOfItsType = either(
  value => isPlain(value) && value.type === 'fold',
  foldStep,
  bareStep,
)

const isStepType = (type: unknown) =>
  TRANSFORM_STEPS.some(step => step === type)

const transformStep = through(
  (value, path, problems): value is Guarded<typeof stepOfItsType> =>
    isPlain(value) && value.type !== undefined && !isStepType(value.type)
      ? fail(
          problems,
          at(path, 'type'),
          `takes one of ${TRANSFORM_STEPS.map(step => shown(step)).join(', ')}, not ${shown(value.type)}`,
        )
      : stepOfItsType(value, path, problems),
  stepOfItsType,
)

const REGION = /^\s*\S+?:([\d,]+)-([\d,]+)\s*$/

function endsPastStart(region: string) {
  const m = REGION.exec(region)
  return !!m && commaNumber(m[2]!) > commaNumber(m[1]!)
}

const data = shape({
  url: text,
  index: text,
  format: shape({ type: oneOf(DATA_FORMATS) }, { required: ['type'] }),
  region: primitive(
    (value): value is string =>
      typeof value === 'string' && endsPastStart(value),
    'a region like chr6:160,614,797-160,647,758, ending past its start',
    'text',
    { type: 'string', pattern: REGION.source },
  ),
  reference: text,
  haplotypes: list(text),
  unabridged: refusing(
    either(
      isString,
      oneOf(UNABRIDGED_WORDS),
      either(
        isPlain,
        shape({ only: list(text) }, { required: ['only'] }),
        list(text),
      ),
    ),
    value =>
      UNABRIDGED_WORDS.some(word => word === value) ||
      Array.isArray(value) ||
      isPlain(value)
        ? undefined
        : `takes "auto", "all", "none", a list of names or { "only": a list of names }, not ${shown(value)}`,
  ),
  context: atLeast(0, true),
  hops: atLeast(0, true),
  snarls: oneOf(SNARLS),
  links: oneOf(DATA_LINKS),
  resolution: oneOf(DATA_RESOLUTIONS),
  frequencies: keyed(atLeast(0)),
  samples: shape({ url: text }, { required: ['url'] }),
  nodes: shape({ url: text }, { required: ['url'] }),
  limits: shape({ nodes: atLeast(1, true), bp: atLeast(1, true) }),
})

const layoutMode = oneOf(LAYOUT_TABLES.mode)

const layout = shape({
  mode: refusing(layoutMode, value =>
    value === 'auto'
      ? `takes ${wantsOf(layoutMode)}, not "auto": the anchored layout, which "auto" named, is "anchored"`
      : undefined,
  ),
  engine: oneOf(LAYOUT_TABLES.engine),
  quality: oneOf(LAYOUT_TABLES.quality),
  spread: oneOf(LAYOUT_TABLES.spread),
  spacing: positive,
  separation: positive,
  along: text,
  linear: bool,
})

const nodes = shape({
  encoding: shape({
    color: oneState(
      shape({
        field: refusing(nodeColumn, value =>
          typeof value === 'string' ? ONLY_FADED[value] : undefined,
        ),
        value: color,
        scale: colorScaleOf(SCHEMES),
        legend,
      }),
    ),
    strokeWidth: numberChannel(
      NODE_WIDTH_FIELDS,
      ONLY_FADED,
      width,
      numberScales(width).width,
    ),
    width: shape({ scale: shape({ type: oneOf(BOX_WIDTH_SCALES) }) }),
    opacity: orOff(
      numberChannel(NODE_NUMBER_FIELDS, {}, unit, numberScales(unit).plain),
    ),
  }),
})

const links = shape({
  show: bool,
  encoding: shape({
    color: oneState(
      shape({
        field: fieldOf(LINK_COLOR_FIELDS, ONLY_FADED),
        value: color,
        scale: shape(colorScaleFields(SCHEMES)),
        legend,
      }),
    ),
    strokeWidth: linkChannel(
      LINK_NUMBER_FIELDS,
      width,
      linkScales(width).width,
    ),
    opacity: linkChannel(LINK_NUMBER_FIELDS, unit, linkScales(unit).plain),
  }),
})

const genes = shape({
  show: bool,
  data: shape({
    url: text,
    index: text,
    format: shape({ type: oneOf(GENE_FORMATS) }, { required: ['type'] }),
    names: list(text),
    hubs: list(text),
    assembly: text,
    contigs: keyed(text),
    track: text,
  }),
})

const repeats = shape({
  data: shape({ track: text }),
  key: text,
})

const sites = shape({
  small: shownPart,
  encoding: shape({
    strokeWidth: siteWidth,
    lightness: orOff(siteLightness),
  }),
  ticks: shownPart,
})

const threads = shape({
  reversed: oneOf(THREAD_REVERSED),
  minWidth: atLeast(0),
  encoding: shape({
    strokeWidth: oneState(
      shape({
        field: oneOf(THREAD_FIELDS),
        value: atLeast(0),
        scale: shape({
          type: oneOf(THREAD_WIDTH_SCALES),
          range: list(atLeast(0)),
        }),
      }),
    ),
  }),
})

const tubes = shape({
  stat: oneOf(STATS),
  sort: oneOf(TUBE_SORTS),
  arrows: shownPart,
  encoding: shape({
    color: oneState(
      shape({
        field: text,
        value: color,
        scale: shape({
          type: oneOf(SCALE_TYPES),
          domain: list(either(isString, text, num)),
          domainMin: num,
          domainMax: num,
          domainMid: num,
          reverse: bool,
          scheme: colorScheme,
          range: list(color),
          unknown: color,
          invalid: color,
        }),
      }),
    ),
    strokeWidth: oneState(
      shape({
        field: oneOf(TUBE_WIDTH_FIELDS),
        value: atLeast(0),
        scale: shape({
          type: oneOf(TUBE_WIDTH_SCALES),
          range: list(atLeast(0)),
        }),
      }),
    ),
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

const walkColor = colorChannel(WALK_COLOR_FIELDS, WALK_COLOR_SCHEMES)

const walkColorOnRamp = through(
  (value, path, problems): value is Guarded<typeof walkColor> =>
    walkColor(value, path, problems) &&
    (value.field === 'position' ||
      (typeof value.scale?.scheme === 'object'
        ? value.scale.scheme.name
        : value.scale?.scheme) !== 'rainbow' ||
      fail(
        problems,
        at(path, 'scale.scheme'),
        'takes rainbow only beside field position: the rainbow is the reference ramp, and a lane by another field takes a walk family',
      )),
  walkColor,
)

const passSpan = shape(
  { start: atLeast(0), end: atLeast(0), name: text },
  { required: ['start', 'end'] },
)

const walk = shape(
  {
    name: text,
    encoding: shape({ color: walkColorOnRamp }),
    passes: either(
      value => passNumbers(value).some(pass => pass !== undefined),
      numberedPasses,
      list(passSpan),
    ),
  },
  { required: ['name'] },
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
  loops: shape({
    show: bool,
    field: oneOf(ROW_FIELDS),
    max: atLeast(1, true),
    encoding: shape({
      color: oneState(shape({ field: oneOf(ROW_FIELDS), value: color })),
    }),
  }),
  reference: oneState(
    shape({ field: oneOf(REFERENCE_LABEL_FIELDS), value: text }),
  ),
  nodes: shape({
    field: refusing(nodeColumn, value =>
      typeof value === 'string' ? ONLY_FADED[value] : undefined,
    ),
  }),
})

const facet = shape({
  field: text,
  columns: atLeast(1, true),
  sort: list(text),
})

const legendPart = shape({
  show: bool,
  placement: oneOf(LEGEND_PLACEMENTS),
  compact: bool,
  counts: bool,
})

const spec = shape({
  $schema: text,
  width: positive,
  height: positive,
  heightMode: oneOf(LAYOUT_TABLES.heightMode),
  growMaxHeight: positive,
  data,
  transform: list(transformStep),
  layout,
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
    encoding: shape({
      strokeWidth: linkChannel(
        DELETION_WIDTH_FIELDS,
        width,
        linkScales(width).width,
      ),
    }),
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
  frame: oneOf(FRAMES),
  extent: oneOf(EXTENTS),
})

export type ReadGraphSpec = Guarded<typeof spec>

export interface SpecPath {
  path: string
  leaf: Leaf | 'list'
  values?: readonly (string | number)[]
  // what it takes where no table of values says, as the reader's problems word it
  wants: readonly string[]
  // the keys that must stand beside it, one list for each shape that takes it
  required: readonly (readonly string[])[]
  inEveryShape: boolean
}

/**
 * Whether a key must be stated wherever its part is, only in one of the shapes
 * its part takes, or never
 *
 * @category The graph spec
 */
export const requirementOf = (p: SpecPath) =>
  !p.required.some(keys => keys.includes(p.path))
    ? 'never'
    : p.inEveryShape && p.required.every(keys => keys.includes(p.path))
      ? 'always'
      : 'in one shape'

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
    ? [
        {
          path,
          leaf: d.leaf,
          values: d.values,
          wants: d.values ? [] : [d.wants],
          required: [required],
          inEveryShape: true,
        },
      ]
    : d?.kind === 'shape'
      ? Object.entries(d.fields).flatMap(([key, field]) =>
          pathsOf(field, at(path, key), [
            ...required,
            ...d.required.map(r => at(path, r)),
          ]),
        )
      : d?.kind === 'list'
        ? leafy(d.item)
          ? [
              {
                path,
                leaf: 'list',
                wants: [wantsOf(guard)],
                required: [required],
                inEveryShape: true,
              },
            ]
          : pathsOf(d.item, `${path}[]`, required)
        : branchPaths(d?.branches ?? [], path, required)
}

function branchPaths(
  branches: readonly Guard<unknown>[],
  path: string,
  required: readonly string[],
): SpecPath[] {
  const each = branches.map(branch => pathsOf(branch, path, required))
  const shapes = each.filter(paths => paths.some(p => p.path !== path))
  const ownKey = (p: SpecPath) =>
    /^(\[\])?\.[^.]+$/.test(p.path.slice(path.length))
  return each.flat().map(p => ({
    ...p,
    inEveryShape:
      p.inEveryShape &&
      (!ownKey(p) ||
        shapes.every(paths => paths.some(other => other.path === p.path))),
  }))
}

const merged = (paths: SpecPath[]) =>
  [...Map.groupBy(paths, p => p.path)].map(([path, same]) => ({
    path,
    leaf: same[0]!.leaf,
    values: same.flatMap(p => p.values ?? []),
    wants: [...new Set(same.flatMap(p => p.wants))],
    required: [
      ...new Map(
        same.flatMap(p => p.required).map(r => [r.join(), r] as const),
      ).values(),
    ],
    inEveryShape: same.every(p => p.inEveryShape),
  }))

/**
 * Every path the spec reader accepts, from its own guards
 *
 * @category The graph spec
 */
export function specPaths() {
  return merged(pathsOf(spec, '', []))
}

/**
 * The keys, types and enumerated values the spec reader accepts, as a JSON
 * Schema read off its own guards
 *
 * @category The graph spec
 */
export function specJsonSchema() {
  return schemaOf(spec)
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
    ...(known(FACET_BY, read.facet?.field)
      ? []
      : [{ path: 'facet.field', message: sampleFieldMessage(FACET_BY) }]),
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

// A node channel's field: a field of the grammar's, or a column of the
// node table data.nodes names
function nodeFieldProblems(read: GraphSpec) {
  const tabled = read.data?.nodes !== undefined
  const named = [
    {
      path: 'nodes.encoding.color.field',
      field: read.nodes?.encoding?.color?.field,
      taken: NODE_COLOR_FIELDS,
    },
    {
      path: 'labels.nodes.field',
      field: read.labels?.nodes?.field,
      taken: NODE_COLOR_FIELDS,
    },
  ]
  return named.flatMap(({ path, field, taken }) =>
    field === undefined || tabled || NODE_FIELDS.some(known => known === field)
      ? []
      : [
          {
            path,
            message: `takes one of ${taken.join(', ')}, or a column of data.nodes`,
          },
        ],
  )
}

const NUMBERED_DOMAIN_TYPES: readonly ScaleType[] = [
  'linear',
  'log',
  'sqrt',
  'threshold',
]

const typeByField = (field: string | undefined): ScaleType =>
  field !== undefined && NOMINAL_FIELDS.includes(field) ? 'ordinal' : 'linear'

const TWO_ENDED_TYPES: readonly ScaleType[] = ['linear', 'log', 'sqrt']

interface ScaledChannel {
  path: string
  scale: ColorScale<string> | NumberScale | undefined
  typeUnset: ScaleType
}

// typeUnset is the type the resolver gives a scale that states none
function scaledChannels(read: GraphSpec): ScaledChannel[] {
  const nodeEncoding = read.nodes?.encoding
  const linkEncoding = read.links?.encoding
  const nodeColorField = nodeEncoding?.color?.field
  const tubeColor = read.tubes?.encoding?.color
  return [
    {
      path: 'nodes.encoding.color',
      scale: nodeEncoding?.color?.scale,
      typeUnset:
        nodeColorField === undefined ||
        NODE_FIELDS.some(known => known === nodeColorField)
          ? typeByField(nodeColorField)
          : 'ordinal',
    },
    {
      path: 'nodes.encoding.strokeWidth',
      scale: nodeEncoding?.strokeWidth?.scale,
      typeUnset: 'linear',
    },
    {
      path: 'nodes.encoding.opacity',
      scale: nodeEncoding?.opacity?.scale,
      typeUnset: 'linear',
    },
    {
      path: 'links.encoding.color',
      scale: linkEncoding?.color?.scale,
      typeUnset: typeByField(linkEncoding?.color?.field),
    },
    {
      path: 'links.encoding.strokeWidth',
      scale: linkEncoding?.strokeWidth?.scale,
      typeUnset: 'linear',
    },
    {
      path: 'links.encoding.opacity',
      scale: linkEncoding?.opacity?.scale,
      typeUnset: 'linear',
    },
    {
      path: 'deletions.encoding.strokeWidth',
      scale: read.deletions?.encoding?.strokeWidth?.scale,
      typeUnset: 'linear',
    },
    {
      path: 'tubes.encoding.color',
      scale: tubeColor?.scale,
      typeUnset: tubeColor?.field === 'count' ? 'linear' : 'ordinal',
    },
    {
      path: 'threads.encoding.strokeWidth',
      scale: read.threads?.encoding?.strokeWidth?.scale,
      typeUnset: 'log',
    },
    ...(read.walks ?? []).map((lifted, i) => {
      const field = lifted.encoding?.color?.field
      return {
        path: `walks[${i}].encoding.color`,
        scale: lifted.encoding?.color?.scale,
        typeUnset: field === 'pass' ? 'ordinal' : typeByField(field),
      }
    }),
  ]
}

function scaleDomainProblems(read: GraphSpec): Problem[] {
  return scaledChannels(read).flatMap(({ path, scale, typeUnset }) => {
    const type = scale?.type ?? typeUnset
    const domain = scale?.domain ?? []
    const range = scale?.range
    const ends = [
      ['domainMin', scale?.domainMin],
      ['domainMid', scale?.domainMid],
      ['domainMax', scale?.domainMax],
    ] as const
    return [
      ...(NUMBERED_DOMAIN_TYPES.includes(type) &&
      domain.some(value => typeof value !== 'number')
        ? [
            {
              path: `${path}.scale.domain`,
              message: `takes numbers under a ${type} scale, not ${shown(domain)}: only an ordinal scale's domain names values`,
            },
          ]
        : []),
      ...(type === 'log' && domain.some(value => Number(value) <= 0)
        ? [
            {
              path: `${path}.scale.domain`,
              message: `takes numbers above 0 under a log scale, not ${shown(domain)}`,
            },
          ]
        : []),
      ...(TWO_ENDED_TYPES.includes(type) &&
      range !== undefined &&
      range.length !== 2 &&
      !path.endsWith('.color')
        ? [
            {
              path: `${path}.scale.range`,
              message: `takes the amounts at its two ends under a ${type} scale, not ${shown(range)}`,
            },
          ]
        : []),
      ...(type === 'log'
        ? ends.flatMap(([key, end]) =>
            end !== undefined && end <= 0
              ? [
                  {
                    path: `${path}.scale.${key}`,
                    message: `takes a number above 0 under a log scale, not ${end}`,
                  },
                ]
              : [],
          )
        : []),
    ]
  })
}

const objectKeys = (path: string) =>
  path
    .split('[')[0]!
    .split('.')
    .filter(key => key !== '')

const valueUnder = (value: unknown, keys: readonly string[]) =>
  keys.reduce<unknown>(
    (held, key) => (isPlain(held) ? held[key] : undefined),
    value,
  )

function withoutKey(value: unknown, keys: readonly string[]): unknown {
  const [key, ...rest] = keys
  return key === undefined || !isPlain(value)
    ? value
    : rest.length === 0
      ? Object.fromEntries(Object.entries(value).filter(([k]) => k !== key))
      : { ...value, [key]: withoutKey(value[key], rest) }
}

const PRUNING_ROUNDS = 8

// A problem at a key the spec lacks, as a required one, lies with its parent
function readableParts(
  value: unknown,
  problems: readonly Problem[],
  rounds = PRUNING_ROUNDS,
): GraphSpec | undefined {
  const cut = problems.reduce<unknown>((left, { path }) => {
    const keys = objectKeys(path)
    return withoutKey(
      left,
      valueUnder(left, keys) === undefined ? keys.slice(0, -1) : keys,
    )
  }, value)
  const left: Problem[] = []
  return spec(cut, '', left)
    ? cut
    : rounds > 0 && isPlain(cut)
      ? readableParts(cut, left, rounds - 1)
      : undefined
}

/**
 * Reads a spec, refusing a key the grammar does not have, and returns the spec
 * or its problems, those between the keys that did read among them
 *
 * @category The graph spec
 */
export function readGraphSpec(value: unknown) {
  const problems: Problem[] = []
  const read: GraphSpec | undefined = spec(value, '', problems)
    ? value
    : undefined
  const parts = read ?? readableParts(value, problems)
  const all = [
    ...problems,
    ...(parts
      ? [
          ...transformProblems(parts.transform),
          ...sampleFieldProblems(parts),
          ...nodeFieldProblems(parts),
          ...scaleDomainProblems(parts),
        ]
      : []),
  ]
  return read && all.length === 0 ? { spec: read } : { problems: all }
}

export function refused(problems: readonly Problem[]): never {
  throw new Error(
    `the spec does not read: ${problems.map(p => `${p.path || 'the spec'} ${p.message}`).join('; ')}`,
  )
}

/**
 * Reads a spec as `readGraphSpec` does, and throws with every problem listed
 *
 * @category The graph spec
 */
export function graphSpecOf(value: unknown) {
  const read = readGraphSpec(value)
  return read.spec ?? refused(read.problems)
}

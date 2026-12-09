import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

import { WalkFile } from '@gmod/gfa-tabix'

import { figureSvg } from '../figure'
import { figureData } from '../figureData'
import { figureRegion } from '../figureScene'
import { transformedGraph } from '../graphTransform'
import { tubeMapLayout, tubeMapReferenceLayout } from '../layout/tubeMapLayout'
import { layoutModeByValue } from '../layoutModes'
import { loadGraph } from '../pipeline'
import { specFigureInputs } from '../specFigure'
import { tubeMapPicture } from '../tubeMap/draw'
import { GRAPH_DEFAULTS } from './defaults'
import { readGraphSpec, specPaths } from './read'
import { resolvedSpecOf } from './resolve'
import { HOST_DRAWN, NODE_FIELDS } from './spec'

import type { GeneModel } from '../genes/genePins'
import type { GraphTables } from '../gfa/graphTables'
import type { SpecPath } from './read'
import type { GraphSpec } from './spec'

// Every key the reader accepts draws: for some value, beside what it needs to
// mean anything, it changes what core's figure, its tables or its tube map
// draw in one of the scenes below, or it is on HOST_DRAWN. Every value of a
// key's table draws too: apart from each other value of the table, and from
// the key left unset unless it is the default. The paths come from the
// reader's own guards, so a key or value added to the grammar fails here
// until something draws it.

// The reference walks a s b e c; h1#1 takes t for s and skips e, h2 and
// h1#2 skip b and e, h4 reads b reversed
const TOY = `S\ta\t*\tLN:i:1000
S\ts\t*\tLN:i:1
S\tt\t*\tLN:i:1
S\tb\t*\tLN:i:2000
S\te\t*\tLN:i:300
S\tc\t*\tLN:i:1000
L\ta\t+\ts\t+\t0M
L\ta\t+\tt\t+\t0M
L\ts\t+\tb\t+\t0M
L\tt\t+\tb\t+\t0M
L\tb\t+\te\t+\t0M
L\te\t+\tc\t+\t0M
L\tb\t+\tc\t+\t0M
L\ts\t+\tc\t+\t0M
L\tt\t+\tc\t+\t0M
L\ts\t+\tb\t-\t0M
L\tb\t-\te\t+\t0M
W\tref\t0\tchr\t0\t4301\t>a>s>b>e>c
W\th2\t1\tchr\t0\t2001\t>a>t>c
W\th1\t1\tchr\t0\t4001\t>a>t>b>c
W\th1\t2\tchr\t0\t2001\t>a>t>c
W\th4\t1\tchr\t0\t4301\t>a>s<b>e>c`

// One site between a and b whose eight carriers' own sequence runs from 1 kb to
// 4 kb, which a fold under 500 bp collapses to a band
const SITE_OWN = { w: 1000, x: 1010, y: 2000, v: 2600, z: 4000 }
const SITE_CARRIERS = ['w', 'w', 'w', 'x', 'y', 'y', 'v', 'z'] as const
const SITES = [
  'S\ta\t*\tLN:i:5000',
  'S\tb\t*\tLN:i:5000',
  ...Object.entries(SITE_OWN).map(([name, bp]) => `S\t${name}\t*\tLN:i:${bp}`),
  'L\ta\t+\tb\t+\t0M',
  ...Object.keys(SITE_OWN).flatMap(name => [
    `L\ta\t+\t${name}\t+\t0M`,
    `L\t${name}\t+\tb\t+\t0M`,
  ]),
  'W\tref\t0\tchr\t0\t10000\t>a>b',
  ...SITE_CARRIERS.map(
    (own, h) =>
      `W\th${h + 1}\t1\tchr\t0\t${10_000 + SITE_OWN[own]}\t>a>${own}>b`,
  ),
].join('\n')

const HBB = readFileSync('test_data/hprc_hbb.gfa', 'utf8')

async function walkCut(
  name: string,
  refName: string,
  start: number,
  end: number,
) {
  const cut = await new WalkFile({
    walksPath: `test_data/walks8/${name}.walks.gz`,
  }).getCutForRange(refName, start, end, {})
  return cut.graph.tables(cut.kept, cut.fragments, cut.departures)
}

const GENES: GeneModel[] = [
  {
    name: 'TOY1',
    refName: 'ref#0#chr',
    start: 200,
    end: 3800,
    strand: 1,
    exons: [
      { start: 200, end: 900 },
      { start: 3100, end: 3800 },
    ],
  },
]

interface Source {
  name: string
  graph: () => Promise<string | GraphTables>
  base: GraphSpec
}

const sourceOf = (
  name: string,
  graph: () => Promise<string | GraphTables>,
  data: GraphSpec['data'],
): Source => ({
  name,
  graph,
  base: { width: 640, height: 420, data, layout: { mode: 'anchored' } },
})

const toy = sourceOf('toy', () => Promise.resolve(TOY), {
  reference: 'ref#0#chr',
  region: 'chr:0-4301',
})
const hbb = sourceOf('hbb', () => Promise.resolve(HBB), {
  reference: 'GRCh38',
  region: 'chr11:5225460-5228501',
})
const follow = sourceOf(
  'follow',
  () => walkCut('follow.GRCh38', 'GRCh38#0#chr1', 600, 2400),
  { reference: 'GRCh38#0#chr1', region: 'chr1:600-2400' },
)
const unloaded = sourceOf(
  'unloaded',
  () => walkCut('drawnedge.R', 'R#0#chr', 9000, 18000),
  { reference: 'R#0#chr', region: 'chr:9000-18000' },
)

const loose = sourceOf(
  'loose',
  () =>
    Promise.resolve(
      TOY.split('\n')
        .filter(line => !line.startsWith('W'))
        .join('\n'),
    ),
  {},
)

const sites = sourceOf('sites', () => Promise.resolve(SITES), {
  reference: 'ref#0#chr',
  region: 'chr:0-10000',
})

const revisit = sourceOf(
  'revisit',
  () => walkCut('revisit.GRCh38', 'GRCh38#0#chr1', 0, 6000),
  { reference: 'GRCh38#0#chr1', region: 'chr1:0-6000' },
)

const TOY_WALKS = ['h1#1', 'h2#1', 'h4#1']
const HBB_WALKS = ['HG00097#1', 'HG00099#1', 'HG00128#1']

const lift = (names: readonly string[]) => names.map(name => ({ name }))

const FOLD_500: GraphSpec['transform'] = [{ type: 'fold', threshold: 500 }]
const AUTO_FOLD: GraphSpec['transform'] = [{ type: 'fold', threshold: 'auto' }]
const ENCODED: GraphSpec = {
  nodes: {
    encoding: { strokeWidth: { field: 'length', scale: { type: 'log' } } },
  },
  links: { encoding: { strokeWidth: { field: 'skipped' } } },
}

// The drawings a key is tried in, each a source and a spec that draws some
// part: walks lifted, folded to threads, the strip of rows, panels, widths by
// fields, the force engines and the tube maps
const SCENES = {
  toy: [toy, toy.base],
  loose: [loose, loose.base],
  lifted: [toy, { ...toy.base, walks: lift(TOY_WALKS.slice(0, 2)) }],
  one: [toy, { ...toy.base, walks: lift(TOY_WALKS.slice(0, 1)) }],
  sites: [toy, { ...toy.base, transform: FOLD_500 }],
  threads: [
    toy,
    { ...toy.base, transform: FOLD_500, walks: lift(TOY_WALKS.slice(0, 2)) },
  ],
  auto: [toy, { ...toy.base, transform: AUTO_FOLD }],
  rows: [toy, { ...toy.base, rows: { show: true } }],
  facets: [
    toy,
    {
      ...toy.base,
      walks: lift(['h1#1', 'h1#2', 'h2#1']),
      facet: { field: 'walk' },
    },
  ],
  encoded: [toy, { ...toy.base, ...ENCODED }],
  stress: [toy, { ...toy.base, layout: { mode: 'force', engine: 'stress' } }],
  fmmm: [toy, { ...toy.base, layout: { mode: 'force' } }],
  tubes: [toy, { ...toy.base, layout: { mode: 'tubemap' } }],
  routes: [
    toy,
    { ...toy.base, layout: { mode: 'tubemap' }, tubes: { stat: 'route' } },
  ],
  tubesRef: [toy, { ...toy.base, layout: { mode: 'tubemapref' } }],
  hbb: [hbb, hbb.base],
  hbbLifted: [hbb, { ...hbb.base, walks: lift(HBB_WALKS.slice(0, 2)) }],
  hbbEncoded: [hbb, { ...hbb.base, ...ENCODED }],
  hbbRows: [hbb, { ...hbb.base, rows: { show: true } }],
  hbbTubes: [hbb, { ...hbb.base, layout: { mode: 'tubemap' } }],
  follow: [follow, follow.base],
  unloaded: [unloaded, unloaded.base],
  unloadedAuto: [unloaded, { ...unloaded.base, transform: AUTO_FOLD }],
  revisit: [revisit, revisit.base],
  siteBands: [sites, { ...sites.base, transform: FOLD_500 }],
  sitePlain: [
    sites,
    {
      ...sites.base,
      transform: FOLD_500,
      sites: { encoding: { strokeWidth: { field: 'haplotypes' } } },
    },
  ],
  siteSteps: [
    sites,
    {
      ...sites.base,
      transform: FOLD_500,
      sites: { encoding: { strokeWidth: { field: 'reaching' } } },
    },
  ],
  siteThreads: [
    sites,
    { ...sites.base, transform: FOLD_500, walks: lift(['h1#1', 'h8#1']) },
  ],
  revisitLifted: [revisit, { ...revisit.base, walks: lift(['HG002#1']) }],
  passSpans: [
    toy,
    {
      ...toy.base,
      walks: [{ name: 'h1#1', encoding: { color: { field: 'pass' } } }],
    },
  ],
  revisitPasses: [
    revisit,
    {
      ...revisit.base,
      walks: [{ name: 'HG002#1', encoding: { color: { field: 'pass' } } }],
    },
  ],
} satisfies Record<string, readonly [Source, GraphSpec]>

type Scene = keyof typeof SCENES

const DRAWN: readonly Scene[] = [
  'toy',
  'loose',
  'lifted',
  'encoded',
  'hbb',
  'hbbLifted',
  'hbbEncoded',
  'follow',
  'unloaded',
  'unloadedAuto',
  'revisit',
  'sites',
  'threads',
  'facets',
]

// The scenes a part is tried in, every scene for a part not listed
const PART_SCENES: readonly (readonly [RegExp, readonly Scene[]])[] = [
  [/^nodes\.encoding\.width\./, ['tubes', 'tubesRef', 'hbbTubes']],
  [/^tubes\./, ['tubes', 'routes', 'tubesRef', 'hbbTubes']],
  [
    /^(sites|threads)\./,
    [
      'siteBands',
      'siteSteps',
      'sitePlain',
      'siteThreads',
      'sites',
      'threads',
      'auto',
      'unloadedAuto',
    ],
  ],
  [
    /^walks\[\]/,
    [
      'lifted',
      'one',
      'threads',
      'hbbLifted',
      'facets',
      'revisitLifted',
      'revisitPasses',
      'passSpans',
    ],
  ],
  [/^rows\./, ['rows', 'hbbRows']],
  [/^facet\./, ['facets']],
  [/^layout\./, ['toy', 'stress', 'fmmm', 'hbb', 'tubes']],
  [/^(nodes|links|deletions|labels|legend|resolve)\./, DRAWN],
]

function scenesOf(path: string) {
  const named = PART_SCENES.find(([pattern]) => pattern.test(path))?.[1]
  return named ? named.map(name => SCENES[name]) : Object.values(SCENES)
}

const TEXTS: readonly (readonly [RegExp, readonly unknown[]])[] = [
  [/^walks\[\]\.name$/, [...TOY_WALKS, ...HBB_WALKS]],
  [/^walks\[\]\.passes\[\]\.name$/, ['first trip']],
  [/^layout\.along$/, ['h1#1#chr', 'HG00097#1#CM094067.1']],
  [/^labels\.reference\.value$/, ['hg38 chr11']],
  [/^facet\.field$/, ['walk', 'sample', 'haplotype']],
  [/\.legend\.title$/, ['Stated title']],
  [/^tubes\.encoding\.color\.field$/, ['walk', 'sample', 'haplotype', 'count']],
  [
    /^nodes\.encoding\.color\.field$/,
    NODE_FIELDS.filter(field => field !== 'lifted'),
  ],
  [/^labels\.nodes\.field$/, ['node', 'length']],
  [
    /^data\.region$/,
    ['chr:1000-3000', 'chr11:5226000-5227500', 'chr1:1000-2000'],
  ],
  [/^data\.reference$/, ['h1#1#chr', 'HG00097#1#CM094067.1']],
]

const NUMBERS = [0, 0.5, 1, 3, 20, 1500, 5000]

const LISTS: readonly (readonly [RegExp, readonly unknown[]])[] = [
  [
    /\.scale\.range$/,
    [
      [1, 12],
      [0.1, 0.5],
      ['#ff0000', '#0000ff'],
    ],
  ],
  [
    /\.scale\.domain$/,
    [
      [1, 3],
      [0, 1500],
      ['h1#1#chr', 'ref#0#chr'],
    ],
  ],
  [/\.scale\.names$/, [['least', 'most']]],
  [
    /^(rows\.kept|facet\.sort|data\.haplotypes|data\.unabridged(\.only)?)$/,
    [['h4#1#chr', 'h1#1#chr'], ['h2#1#chr'], ['HG00128', 'HG00097']],
  ],
  [/^genes\.data\.names$/, [['TOY1'], ['other']]],
]

const listed = (table: typeof TEXTS, path: string) =>
  table.find(([pattern]) => pattern.test(path))?.[1] ?? []

function candidates(p: SpecPath): readonly unknown[] {
  return p.leaf === 'bool'
    ? [true, false]
    : p.leaf === 'number'
      ? [...(p.values ?? []), ...NUMBERS]
      : p.leaf === 'color'
        ? ['#ff0000', '#00aa00']
        : p.leaf === 'pair'
          ? [
              [0.2, 0.5],
              [0.6, 0.9],
            ]
          : p.leaf === 'keyed'
            ? [{ b: 0.5, '28634322': 0.5 }]
            : p.leaf === 'list'
              ? listed(LISTS, p.path)
              : p.leaf === 'off'
                ? [null]
                : [...(p.values ?? []), ...listed(TEXTS, p.path)]
}

type Plain = Readonly<Record<string, unknown>>

const isPlain = (value: unknown): value is Plain =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isList = (value: unknown): value is readonly unknown[] =>
  Array.isArray(value)

const firstOf = (value: unknown) => (isList(value) ? value[0] : value)

function setAt(
  target: unknown,
  steps: readonly string[],
  value: unknown,
): unknown {
  const [step, ...rest] = steps
  const own = isPlain(target) ? target : {}
  return step === undefined
    ? value
    : step.endsWith('[]')
      ? {
          ...own,
          [step.slice(0, -2)]: [
            setAt(firstOf(own[step.slice(0, -2)]), rest, value),
          ],
        }
      : { ...own, [step]: setAt(own[step], rest, value) }
}

const stepsOf = (path: string) => path.split('.')

const PATHS = specPaths()
const byPath = new Map(PATHS.map(p => [p.path, p]))

const channelOf = (path: string) =>
  /^(.*\.encoding\.[a-zA-Z]+)\.(scale|legend)\./.exec(path)?.[1]

// A scale's key may mean something only beside a scale type that reads it
const SCALES: readonly Plain[] = [
  {},
  { type: 'ordinal', domain: ['h1#1#chr', 'ref#0#chr', 1, 2] },
  { type: 'threshold', domain: [2, 1000] },
  { type: 'log' },
  { domainMin: 0, domainMax: 1 },
  { domainMin: 1, domainMax: 4 },
]

// The keys that must stand beside a key, at their first values, one set for
// each shape that takes it, which give way to a scene's own
function fillersOf(p: SpecPath) {
  return p.required.map(required =>
    required
      .filter(r => r !== p.path)
      .reduce<unknown>(
        (spec, r) => setAt(spec, stepsOf(r), candidates(byPath.get(r)!)[0]),
        {},
      ),
  )
}

const fieldsOf = (channel: string) => {
  const field = byPath.get(`${channel}.field`)
  return field ? candidates(field) : [undefined]
}

// A channel's field is drawn against the channel at a constant
function fieldVariants(p: SpecPath, constant: SpecPath) {
  const base = setAt({}, stepsOf(constant.path), candidates(constant)[0])
  return candidates(p).flatMap(value => [
    { base, variant: setAt({}, stepsOf(p.path), value) },
    { base: {}, variant: setAt({}, stepsOf(p.path), value) },
  ])
}

function valueVariants(p: SpecPath) {
  const channel = channelOf(p.path)
  const fields = channel ? fieldsOf(channel) : [undefined]
  const scales = channel && p.path.includes('.scale.') ? SCALES : [undefined]
  const bases = fields.flatMap(field =>
    scales.map(scale => {
      const withField =
        channel && field !== undefined
          ? setAt({}, stepsOf(`${channel}.field`), field)
          : {}
      return channel && scale
        ? setAt(withField, stepsOf(`${channel}.scale`), scale)
        : withField
    }),
  )
  return bases.flatMap(base =>
    candidates(p).map(value => ({
      base,
      variant: setAt(base, stepsOf(p.path), value),
    })),
  )
}

// Each value a key takes, with what it needs to mean anything: the keys that
// must stand beside it, a field of its channel and a scale type, each drawn
// against that setting alone, and a channel's field against the channel at a
// constant, or turned off where it takes no value
function variants(p: SpecPath) {
  const channel = p.path.endsWith('.field')
    ? p.path.slice(0, -'.field'.length)
    : undefined
  const constant = channel ? byPath.get(`${channel}.value`) : undefined
  const turnedOff =
    channel && byPath.get(channel)?.leaf === 'off'
      ? setAt({}, stepsOf(channel), null)
      : undefined
  const chosen = constant
    ? fieldVariants(p, constant)
    : turnedOff
      ? candidates(p).map(value => ({
          base: turnedOff,
          variant: setAt({}, stepsOf(p.path), value),
        }))
      : valueVariants(p)
  return fillersOf(p).flatMap(fillers =>
    chosen.map(({ base, variant }) => ({ fillers, base, variant })),
  )
}

function merged(a: unknown, b: unknown): unknown {
  return isPlain(a) && isPlain(b)
    ? Object.fromEntries(
        [...new Set([...Object.keys(a), ...Object.keys(b)])].map(key => [
          key,
          merged(a[key], b[key]),
        ]),
      )
    : Array.isArray(a) && Array.isArray(b)
      ? Array.from({ length: Math.max(a.length, b.length) }, (_, i) =>
          merged(a[i], b[i]),
        )
      : b === undefined
        ? a
        : b
}

const VIEW = { scaleX: 0.5, scaleY: 0.5, translateX: 20, translateY: 20 }

const digest = (drawing: string) =>
  createHash('sha1').update(drawing).digest('hex')

async function draw(source: Source, spec: GraphSpec) {
  const graph = await source.graph()
  const mode = spec.layout?.mode
  const loaded = () =>
    transformedGraph(
      loadGraph(graph, source.name, {
        referencePath: spec.layout?.along ?? spec.data?.reference,
      }),
      spec,
    )
  if (mode === 'tubemap' || mode === 'tubemapref') {
    const boxes = loaded()
    const laid = (
      mode === 'tubemapref' ? tubeMapReferenceLayout : tubeMapLayout
    )(boxes, resolvedSpecOf(spec, boxes))
    const tubes = laid?.tubeMap
    return digest(
      JSON.stringify(
        tubes && {
          layout: tubes.layout,
          colors: tubes.pathColors,
          paths: tubes.graph.paths?.map(path => path.name),
          nodePositions: laid.nodePositions,
          columns: tubes.columns,
          arrows: tubeMapPicture(tubes).layers.map(layer =>
            layer.rects.map(rect => rect.backwards),
          ),
        },
      ),
    )
  }
  if (mode === 'walkrows') {
    const rows = loaded()
    return digest(
      JSON.stringify(
        layoutModeByValue(mode).run(rows, figureRegion(spec), {
          spec: resolvedSpecOf(spec, rows),
        }),
      ),
    )
  }
  const inputs = await specFigureInputs(graph, source.name, spec, () =>
    Promise.resolve(GENES),
  )
  const options = {
    ...inputs.options,
    ...(spec.frame === 'view' ? { view: VIEW } : {}),
  }
  const svg = figureSvg(inputs.graph, inputs.layout, options).replace(
    /<metadata>.*?<\/metadata>/,
    '',
  )
  const {
    meta,
    fallbacks: __,
    ...tables
  } = figureData(inputs.graph, inputs.layout, options)
  const { spec: _, ...drawnMeta } = meta
  return digest(svg + JSON.stringify({ drawnMeta, tables }))
}

const drawings = new Map<string, Promise<string | undefined>>()

function drawn(source: Source, spec: GraphSpec) {
  const key = `${source.name}\t${JSON.stringify(spec)}`
  const out = drawings.get(key) ?? draw(source, spec).catch(() => undefined)
  drawings.set(key, out)
  return out
}

const readable = (scene: GraphSpec, fillers: unknown, part: unknown) =>
  readGraphSpec(merged(merged(fillers, scene), part)).spec

async function drawsSomething(p: SpecPath) {
  for (const [source, scene] of scenesOf(p.path)) {
    for (const { fillers, base, variant } of variants(p)) {
      const after = readable(scene, fillers, variant)
      const drawnAfter = after && (await drawn(source, after))
      if (
        drawnAfter !== undefined &&
        drawnAfter !==
          (await drawn(source, readable(scene, fillers, base) ?? scene))
      ) {
        return true
      }
    }
  }
  return false
}

const SCHEMA_KEY = '$schema'

const hostDrawn = (path: string) =>
  Object.hasOwn(HOST_DRAWN, path) || path === SCHEMA_KEY

test('the host-drawn list names keys the reader accepts, each key alone and no part whole', () => {
  for (const host of Object.keys(HOST_DRAWN)) {
    expect(PATHS.some(p => p.path === host)).toBe(true)
  }
})

test("$schema names the spec's JSON Schema for an editor, which the reader carries and no drawing reads", () => {
  expect(PATHS.some(p => p.path === SCHEMA_KEY)).toBe(true)
  expect(hostDrawn(SCHEMA_KEY)).toBe(true)
  expect(Object.hasOwn(HOST_DRAWN, SCHEMA_KEY)).toBe(false)
})

test.each(PATHS.filter(p => !hostDrawn(p.path)).map(p => [p.path, p] as const))(
  '%s changes what core draws for some value',
  async (_, p) => {
    expect(await drawsSomething(p)).toBe(true)
  },
  300_000,
)

const defaultAt = (path: string) =>
  stepsOf(path).reduce<unknown>(
    (at, step) => (isPlain(at) ? at[step] : undefined),
    GRAPH_DEFAULTS,
  )

// The settings a value of a table is drawn in, each with the value left unset:
// the keys that must stand beside it, and for a channel's scale or legend a
// field of the channel and a scale type
function contextsOf(p: SpecPath) {
  const channel = channelOf(p.path)
  const fields = channel ? fieldsOf(channel) : [undefined]
  const scales = channel && p.path.includes('.scale.') ? SCALES : [undefined]
  const bases = fields.flatMap(field =>
    scales.map(scale => {
      const withField =
        channel && field !== undefined
          ? setAt({}, stepsOf(`${channel}.field`), field)
          : {}
      return channel && scale
        ? setAt(withField, stepsOf(`${channel}.scale`), scale)
        : withField
    }),
  )
  return fillersOf(p).flatMap(fillers => bases.map(base => ({ fillers, base })))
}

const pairKey = (a: number, b: number) => `${a}|${b}`

// The values of a key's table that no scene draws, the pairs no scene draws
// apart, and those not the default that no scene draws apart from the key
// left unset, the search stopping once every one is found
async function valuesApart(p: SpecPath) {
  const values = [...new Set(p.values)]
  const fallback = defaultAt(p.path)
  const unread = new Set(values.map((_, i) => i))
  const together = new Set(
    values.flatMap((_, i) =>
      values.slice(i + 1).map((__, j) => pairKey(i, i + 1 + j)),
    ),
  )
  const inert = new Set(
    values.flatMap((value, i) => (value === fallback ? [] : [i])),
  )
  const coRead = new Set<string>()
  const settled = () =>
    unread.size === 0 && together.size === 0 && inert.size === 0
  for (const [source, scene] of scenesOf(p.path)) {
    for (const { fillers, base } of settled() ? [] : contextsOf(p)) {
      const unsetSpec = readable(scene, fillers, base)
      const unset = unsetSpec && (await drawn(source, unsetSpec))
      const byValue = await Promise.all(
        values.map(async value => {
          const spec = readable(
            scene,
            fillers,
            setAt(base, stepsOf(p.path), value),
          )
          return spec && drawn(source, spec)
        }),
      )
      byValue.forEach((drawing, i) => {
        if (drawing !== undefined) {
          unread.delete(i)
          if (unset === undefined || drawing !== unset) {
            inert.delete(i)
          }
          byValue.forEach((other, j) => {
            if (j > i && other !== undefined) {
              coRead.add(pairKey(i, j))
              if (other !== drawing) {
                together.delete(pairKey(i, j))
              }
            }
          })
        }
      })
    }
  }
  const named = (i: number) => String(values[i])
  return {
    unread: [...unread].map(named),
    together: [...together]
      .filter(key => coRead.has(key))
      .map(key =>
        key
          .split('|')
          .map(i => named(Number(i)))
          .join(' and '),
      ),
    inert: [...inert].map(named),
  }
}

const TABLES = PATHS.filter(p => !hostDrawn(p.path) && p.values.length > 0)

test.each(TABLES.map(p => [p.path, p] as const))(
  "%s: each value draws apart from the table's others, and from unset unless it is the default",
  async (_, p) => {
    expect(await valuesApart(p)).toEqual({
      unread: [],
      together: [],
      inert: [],
    })
  },
  600_000,
)

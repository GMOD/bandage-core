import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

import { WalkFile } from '@gmod/gfa-tabix'

import { figureSvg } from '../figure'
import { figureData } from '../figureData'
import { figureRegion } from '../figureScene'
import { transformedGraph } from '../graphTransform'
import { tubeMapLayout, tubeMapReferenceLayout } from '../layout/tubeMapLayout'
import { walkRows } from '../layout/walkRows'
import { layoutModeByValue } from '../layoutModes'
import { loadGraph } from '../pipeline'
import { specFigureInputs } from '../specFigure'
import { tubeMapPicture } from '../tubeMap/draw'
import { readGraphSpec, specPaths } from './read'
import { resolvedSpecOf } from './resolve'
import { NODE_FIELDS } from './spec'

import type { GeneModel } from '../genes/genePins'
import type { SiteGene } from '../genes/siteGenes'
import type { GraphTables } from '../gfa/graphTables'
import type { SpecPath } from './read'
import type { GraphSpec } from './spec'

// The reference walks a s b e c; h1#1 takes t for s and skips e, h2 and
// h1#2 skip b and e, h4 reads b reversed
export const TOY = `S\ta\t*\tLN:i:1000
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
export const SITE_OWN = { w: 1000, x: 1010, y: 2000, v: 2600, z: 4000 }
export const SITE_CARRIERS = ['w', 'w', 'w', 'x', 'y', 'y', 'v', 'z'] as const
export const SITES = [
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

export const HBB = readFileSync('test_data/hprc_hbb.gfa', 'utf8')

export async function walkCut(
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

export const GENES: GeneModel[] = [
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
    fields: { score: '1', biotype: 'coding' },
  },
  // a copy on t, the 1 bp node h1#1 takes for s, so genes.copies has a copy
  // off the reference to leave unoutlined
  {
    name: 'TOY1',
    refName: 'h1#1#chr',
    start: 1000,
    end: 1001,
    strand: 1,
    exons: [{ start: 1000, end: 1001 }],
    fields: { score: '3' },
  },
]

export interface Source {
  name: string
  graph: () => Promise<string | GraphTables>
  base: GraphSpec
  // the genes a host read on loops, by node, which no spec names
  siteGenes?: ReadonlyMap<string, readonly SiteGene[]>
}

export const sourceOf = (
  name: string,
  graph: () => Promise<string | GraphTables>,
  data: GraphSpec['data'],
): Source => ({
  name,
  graph,
  base: { width: 640, height: 420, data, layout: { mode: 'anchored' } },
})

export const toy = sourceOf('toy', () => Promise.resolve(TOY), {
  reference: 'ref#0#chr',
  region: 'chr:0-4301',
})
export const hbb = sourceOf('hbb', () => Promise.resolve(HBB), {
  reference: 'GRCh38',
  region: 'chr11:5225460-5228501',
})
export const follow = sourceOf(
  'follow',
  () => walkCut('follow.GRCh38', 'GRCh38#0#chr1', 600, 2400),
  { reference: 'GRCh38#0#chr1', region: 'chr1:600-2400' },
)
export const unloaded = sourceOf(
  'unloaded',
  () => walkCut('drawnedge.R', 'R#0#chr', 9000, 18000),
  { reference: 'R#0#chr', region: 'chr:9000-18000' },
)

export const loose = sourceOf(
  'loose',
  () =>
    Promise.resolve(
      TOY.split('\n')
        .filter(line => !line.startsWith('W'))
        .join('\n'),
    ),
  {},
)

export const sites = sourceOf('sites', () => Promise.resolve(SITES), {
  reference: 'ref#0#chr',
  region: 'chr:0-10000',
})

// h1 has 3 kb more than the reference before most of what they share
export const extra = sourceOf(
  'extra',
  () =>
    Promise.resolve(
      [
        'S\ta\t*\tLN:i:1000',
        'S\tb\t*\tLN:i:3000',
        'S\tc\t*\tLN:i:5000',
        'W\tref\t0\tchr\t0\t6000\t>a>c',
        'W\th1\t1\tchr\t0\t9000\t>a>b>c',
      ].join('\n'),
    ),
  { reference: 'ref#0#chr', region: 'chr:0-6000' },
)

export const loopGenes: Source = {
  ...sites,
  name: 'loopGenes',
  siteGenes: new Map([
    [
      'z+',
      [
        {
          gene: { ...GENES[0]!, name: 'TOY2', refName: 'h8#1#chr' },
          exons: [[0.2, 0.4]],
          span: [0.2, 0.8],
          held: 1,
        },
      ],
    ],
  ]),
}

export const revisit = sourceOf(
  'revisit',
  () => walkCut('revisit.GRCh38', 'GRCh38#0#chr1', 0, 6000),
  { reference: 'GRCh38#0#chr1', region: 'chr1:0-6000' },
)

export const TOY_WALKS = ['h1#1', 'h2#1', 'h4#1']
export const HBB_WALKS = ['HG00097#1', 'HG00099#1', 'HG00128#1']

export const lift = (names: readonly string[]) => names.map(name => ({ name }))

export const FOLD_500: GraphSpec['transform'] = [
  { type: 'fold', threshold: 500 },
]
export const AUTO_FOLD: GraphSpec['transform'] = [
  { type: 'fold', threshold: 'auto' },
]
export const ENCODED: GraphSpec = {
  nodes: {
    encoding: { strokeWidth: { field: 'length', scale: { type: 'log' } } },
  },
  links: { encoding: { strokeWidth: { field: 'skipped' } } },
}

// loops named by one field of the walks over nodes coloured by another
const loopsColouredBy = (
  field: 'walk' | 'sample' | 'haplotype',
  namedBy: 'walk' | 'haplotype',
): GraphSpec => ({
  ...sites.base,
  nodes: { encoding: { color: { field } } },
  labels: { loops: { field: namedBy } },
})

// The drawings a key is tried in, each a source and a spec that draws some
// part: walks lifted, folded to threads, the strip of rows, panels, widths by
// fields, the force engines and the tube maps
export const SCENES = {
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
  fmmm: [toy, { ...toy.base, layout: { mode: 'force', engine: 'fmmm' } }],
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
  rowsLayout: [extra, { ...extra.base, layout: { mode: 'walkrows' } }],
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
  // h4 reads b backwards between a and e, which ref reads forwards
  inverted: [toy, { ...toy.base, walks: lift(['ref#0', 'h4#1']) }],
  invertedForce: [
    toy,
    {
      ...toy.base,
      layout: { mode: 'force' },
      walks: lift(['ref#0', 'h4#1']),
    },
  ],
  loopNames: [
    sites,
    { ...sites.base, labels: { loops: { field: 'haplotype' } } },
  ],
  loopGenes: [loopGenes, loopGenes.base],
  loopsBy_walk: [sites, loopsColouredBy('walk', 'haplotype')],
  loopsBy_sample: [sites, loopsColouredBy('sample', 'haplotype')],
  loopsBy_haplotype: [sites, loopsColouredBy('haplotype', 'walk')],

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

export type Scene = keyof typeof SCENES

export const DRAWN: readonly Scene[] = [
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
export const PART_SCENES: readonly (readonly [RegExp, readonly Scene[]])[] = [
  [/^nodes\.encoding\.width\./, ['tubes', 'tubesRef', 'hbbTubes']],
  [/^tubes\./, ['tubes', 'routes', 'tubesRef', 'hbbTubes']],
  [/^threads\.reversed$/, ['inverted', 'invertedForce']],
  [/^threads\.mark$/, ['lifted', 'one', 'threads', 'inverted']],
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
  [/^rows\.align$/, ['rowsLayout']],
  [/^rows\./, ['rows', 'hbbRows']],
  [/^facet\./, ['facets']],
  [/^layout\./, ['toy', 'stress', 'fmmm', 'hbb', 'tubes']],
  [/^labels\.loops\.max$/, ['loopNames']],
  [/^labels\.carriers\./, ['loopGenes']],
  [
    /^labels\.loops\.encoding\./,
    ['loopNames', 'loopsBy_walk', 'loopsBy_sample', 'loopsBy_haplotype'],
  ],
  // an anchored toy's px a bp leaves no link room for a head
  [/^links\.arrows\./, ['stress', 'fmmm']],
  [/^(nodes|links|deletions|labels|legend|resolve)\./, DRAWN],
]

export function scenesOf(path: string) {
  const named = PART_SCENES.find(([pattern]) => pattern.test(path))?.[1]
  return named ? named.map(name => SCENES[name]) : Object.values(SCENES)
}

export const TEXTS: readonly (readonly [RegExp, readonly unknown[]])[] = [
  [/^walks\[\]\.name$/, [...TOY_WALKS, ...HBB_WALKS]],
  [/^walks\[\]\.passes\[\]\.name$/, ['first trip']],
  [/^walks\[\]\.label$/, ['Stated walk']],
  [/^layout\.along$/, ['h1#1#chr', 'HG00097#1#CM094067.1']],
  [/^labels\.reference\.value$/, ['hg38 chr11']],
  [/^facet\.field$/, ['walk', 'sample', 'haplotype']],
  [/\.legend\.(title|invalid)$/, ['Stated title']],
  [/^tubes\.encoding\.color\.field$/, ['walk', 'sample', 'haplotype', 'count']],
  [
    /^nodes\.encoding\.color\.field$/,
    NODE_FIELDS.filter(field => field !== 'lifted'),
  ],
  [/^labels\.nodes\.field$/, ['node', 'length']],
  [/^genes\.encoding\.color\.field$/, ['gene', 'score', 'biotype']],
  [
    /^data\.region$/,
    ['chr:1000-3000', 'chr11:5226000-5227500', 'chr1:1000-2000'],
  ],
  [/^data\.reference$/, ['h1#1#chr', 'HG00097#1#CM094067.1']],
]

export const NUMBERS = [0, 0.5, 1, 3, 20, 1500, 5000]

export const FIRST_NUMBERS: readonly (readonly [RegExp, readonly number[]])[] =
  [[/^walks\[\]\.passes\[\]\.end$/, [5000]]]

export const LISTS: readonly (readonly [RegExp, readonly unknown[]])[] = [
  [
    /^(nodes\.encoding\.width|tubes\.encoding\.strokeWidth)\.scale\.(domain|range)$/,
    [
      [0, 3],
      [0, 40],
    ],
  ],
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

export const listed = (table: typeof TEXTS, path: string) =>
  table.find(([pattern]) => pattern.test(path))?.[1] ?? []

export function candidates(p: SpecPath): readonly unknown[] {
  return p.leaf === 'bool'
    ? [true, false]
    : p.leaf === 'number'
      ? [
          ...(FIRST_NUMBERS.find(([pattern]) => pattern.test(p.path))?.[1] ??
            []),
          ...(p.values ?? []),
          ...NUMBERS,
        ]
      : p.leaf === 'color'
        ? ['#ff0000', '#00aa00']
        : p.leaf === 'pair'
          ? p.path.endsWith('.extent')
            ? [
                [0.2, 0.5],
                [0.6, 0.9],
              ]
            : listed(LISTS, p.path)
          : p.leaf === 'keyed'
            ? [{ b: 0.5, '28634322': 0.5 }]
            : p.leaf === 'list'
              ? listed(LISTS, p.path)
              : p.leaf === 'off'
                ? [null]
                : [...(p.values ?? []), ...listed(TEXTS, p.path)]
}

export type Plain = Readonly<Record<string, unknown>>

export const isPlain = (value: unknown): value is Plain =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export const isList = (value: unknown): value is readonly unknown[] =>
  Array.isArray(value)

export const firstOf = (value: unknown) => (isList(value) ? value[0] : value)

export function setAt(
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

export const stepsOf = (path: string) => path.split('.')

export const PATHS = specPaths()
export const byPath = new Map(PATHS.map(p => [p.path, p]))

export const channelOf = (path: string) =>
  /^(.*\.encoding\.[a-zA-Z]+)\.(scale|legend)\./.exec(path)?.[1]

// A scale's key may mean something only beside a scale type that reads it
export const SCALES: readonly Plain[] = [
  {},
  { type: 'ordinal', domain: ['h1#1#chr', 'ref#0#chr', 1, 2] },
  { type: 'threshold', domain: [2, 1000] },
  { type: 'log' },
  { domainMin: 0, domainMax: 1 },
  { domainMin: 1, domainMax: 4 },
  { type: 'linear', domainMin: 1, domainMax: 4 },
]

// A key that means something only beside another part of the spec, which no
// shape of it requires
const BESIDE: readonly (readonly [RegExp, Plain])[] = [
  [
    /^resolve\.scale\.strokeWidth$/,
    { links: { encoding: { strokeWidth: { field: 'depth' } } } },
  ],
]

// The keys that must stand beside a key, at their first values, one set for
// each shape that takes it, which give way to a scene's own
export function fillersOf(p: SpecPath) {
  const beside = BESIDE.find(([pattern]) => pattern.test(p.path))?.[1] ?? {}
  return p.required.map(required =>
    required
      .filter(r => r !== p.path)
      .reduce<unknown>(
        (spec, r) => setAt(spec, stepsOf(r), candidates(byPath.get(r)!)[0]),
        beside,
      ),
  )
}

export const fieldsOf = (channel: string) => {
  const field = byPath.get(`${channel}.field`)
  return field ? candidates(field) : [undefined]
}

// A channel's field is drawn against the channel at a constant
export function fieldVariants(p: SpecPath, constant: SpecPath) {
  const base = setAt({}, stepsOf(constant.path), candidates(constant)[0])
  return candidates(p).flatMap(value => [
    { base, variant: setAt({}, stepsOf(p.path), value) },
    { base: {}, variant: setAt({}, stepsOf(p.path), value) },
  ])
}

export function valueVariants(p: SpecPath) {
  const channel = channelOf(p.path)
  const fields = channel ? fieldsOf(channel) : [undefined]
  const scales =
    channel && /\.(scale\.|legend\.invalid$)/.test(p.path)
      ? SCALES
      : [undefined]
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
export function variants(p: SpecPath) {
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

export function merged(a: unknown, b: unknown): unknown {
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

export const VIEW = { scaleX: 0.5, scaleY: 0.5, translateX: 20, translateY: 20 }

export const digest = (drawing: string) =>
  createHash('sha1').update(drawing).digest('hex')

export async function draw(source: Source, spec: GraphSpec) {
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
    const walked = loaded()
    const region = figureRegion(spec)
    const laid = layoutModeByValue(mode).run(walked, region, {
      spec: resolvedSpecOf(spec, walked),
    })
    const rows = walkRows(walked, region, undefined, { visits: true })
    return digest(
      JSON.stringify(laid) +
        (laid && rows ? figureSvg(walked, laid, { spec, walkRows: rows }) : ''),
    )
  }
  const inputs = await specFigureInputs(graph, source.name, spec, () =>
    Promise.resolve(GENES),
  )
  const options = {
    ...inputs.options,
    ...(spec.frame === 'view' ? { view: VIEW } : {}),
    siteGenes: source.siteGenes,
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

export const drawings = new Map<string, Promise<string | undefined>>()

export function drawn(source: Source, spec: GraphSpec) {
  const key = `${source.name}\t${JSON.stringify(spec)}`
  const out = drawings.get(key) ?? draw(source, spec).catch(() => undefined)
  drawings.set(key, out)
  return out
}

export const readable = (scene: GraphSpec, fillers: unknown, part: unknown) =>
  readGraphSpec(merged(merged(fillers, scene), part)).spec

import { figureSvg } from '../figure.ts'
import { figureData } from '../figureData.ts'
import { loadGraph } from '../pipeline.ts'
import { specFigureInputs } from '../specFigure.ts'
import { pushAll } from '../util/groups'
import { GRAPH_DEFAULTS } from './defaults.ts'
import {
  FOLD_500,
  PATHS,
  SCENES as SCENES_DRAWN,
  candidates,
  channelOf,
  digest,
  drawn as drawnTubes,
  fieldsOf,
  fillersOf,
  isPlain,
  lift,
  merged,
  setAt,
  stepsOf,
} from './everyKey.fixture.ts'
import { statedAt } from './fallbacks.ts'
import { readGraphSpec } from './read.ts'
import { resolveGraphSpec } from './resolve.ts'
import { HOST_DRAWN } from './spec.ts'

import type { GeneModel } from '../genes/genePins.ts'
import type { Fallback } from './fallbacks.ts'
import type { SpecPath } from './read.ts'
import type { GraphSpec } from './spec.ts'

const OWN = { w: 1000, x: 1010, y: 2000, z: 4000 }

const RICH = [
  'S\ta\t*\tLN:i:1000',
  'S\ts\t*\tLN:i:1',
  'S\tt\t*\tLN:i:1',
  'S\tb\t*\tLN:i:2000',
  'S\te\t*\tLN:i:300',
  'S\tc\t*\tLN:i:1000',
  'S\td\t*\tLN:i:1000',
  'S\tf\t*\tLN:i:500',
  ...Object.entries(OWN).map(([name, bp]) => `S\t${name}\t*\tLN:i:${bp}`),
  ...[
    ['a', 's'],
    ['a', 't'],
    ['a', 'c'],
    ['s', 'b'],
    ['t', 'b'],
    ['b', 'e'],
    ['e', 'c'],
    ['b', 'c'],
    ['s', 'c'],
    ['t', 'c'],
    ['c', 'd'],
    ['d', 'f'],
    ...Object.keys(OWN).flatMap(name => [
      ['c', name],
      [name, 'd'],
    ]),
  ].map(([from, to]) => `L\t${from}\t+\t${to}\t+\t0M`),
  'L\ts\t+\tb\t-\t0M',
  'L\tb\t-\te\t+\t0M',
  'W\tref\t0\tchr\t0\t5801\t>a>s>b>e>c>d>f',
  'W\th1\t1\tchr\t0\t6501\t>a>t>b>c>w>d>f',
  'W\th1\t2\tchr\t0\t4511\t>a>t>c>x>d>f',
  'W\th2\t1\tchr\t0\t5501\t>a>t>c>y>d>f',
  'W\th4\t1\tchr\t0\t9801\t>a>s<b>e>c>z>d>f',
  'W\th5\t1\tchr\t0\t6801\t>a>s>b>e>c>w>d>f',
  'W\th6\t1\tchr\t0\t7801\t>a>s>b>e>c>y>d>f',
  'W\th7\t1\tchr\t0\t6801\t>a>s>b>e>c>w>d>f',
  'W\th8\t1\tchr\t0\t3500\t>a>c>d>f',
].join('\n')

const gene = (
  name: string,
  start: number,
  end: number,
  score: string,
): GeneModel => ({
  name,
  refName: 'ref#0#chr',
  start,
  end,
  strand: 1,
  exons: [{ start, end }],
  fields: { score },
})

const GENES = [gene('TOY1', 200, 3800, '1'), gene('TOY2', 4400, 5200, '3')]

const FIGURE_MODES = ['force', 'anchored', 'ordered', 'samplerows'] as const

const PREREQUISITES = {
  fold: { transform: FOLD_500 },
  walks: { walks: lift(['h1#1', 'h2#1']) },
  rows: { rows: { show: true } },
  genes: {},
} satisfies Record<string, GraphSpec>

type Prerequisite = keyof typeof PREREQUISITES

const ALL: readonly Prerequisite[] = ['fold', 'walks', 'rows', 'genes']

interface Scene {
  name: string
  mode: (typeof FIGURE_MODES)[number]
  has: readonly Prerequisite[]
  spec: GraphSpec
}

const sceneOf = (mode: Scene['mode'], has: readonly Prerequisite[]): Scene => ({
  name: `${mode} with ${has.join(', ') || 'nothing'}`,
  mode,
  has,
  spec: has.reduce<GraphSpec>(
    (spec, prerequisite) => Object.assign(spec, PREREQUISITES[prerequisite]),
    {
      width: 640,
      height: 420,
      data: { reference: 'ref#0#chr', region: 'chr:0-5801' },
      layout: { mode },
    },
  ),
})

// h4#1 reads b backwards, so threads.reversed has a run to mark
const backwardsLit = (mode: Scene['mode']): Scene => {
  const scene = sceneOf(mode, ['walks'])
  return {
    ...scene,
    name: `${scene.name} (h1#1 and h4#1, which reads b backwards)`,
    spec: { ...scene.spec, walks: lift(['h1#1', 'h4#1']) },
  }
}

const SCENES: readonly Scene[] = [
  ...FIGURE_MODES.flatMap(mode => [sceneOf(mode, []), sceneOf(mode, ALL)]),
  ...FIGURE_MODES.map(backwardsLit),
  ...ALL.map(left =>
    sceneOf(
      'anchored',
      ALL.filter(p => p !== left),
    ),
  ),
]

const drawings = new Map<
  string,
  Promise<Awaited<ReturnType<typeof draw>> | undefined>
>()

async function draw(scene: Scene, spec: GraphSpec) {
  const inputs = await specFigureInputs(RICH, 'rich', spec, () =>
    Promise.resolve(scene.has.includes('genes') ? GENES : undefined),
  )
  const svg = figureSvg(inputs.graph, inputs.layout, inputs.options).replace(
    /<metadata>.*?<\/metadata>/,
    '',
  )
  const { meta, fallbacks, ...tables } = figureData(
    inputs.graph,
    inputs.layout,
    inputs.options,
  )
  const { spec: resolved, ...drawnMeta } = meta
  return {
    drawing: digest(svg + JSON.stringify({ drawnMeta, tables })),
    fallbacks,
    resolved,
  }
}

function drawn(scene: Scene, spec: GraphSpec) {
  const key = `${scene.name}\t${JSON.stringify(spec)}`
  const out = drawings.get(key) ?? draw(scene, spec).catch(() => undefined)
  drawings.set(key, out)
  return out
}

const defaultAt = (path: string) =>
  stepsOf(path).reduce<unknown>(
    (at, step) => (isPlain(at) ? at[step] : undefined),
    GRAPH_DEFAULTS,
  )

const sameValue = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b)

const statedPath = (path: string) => path.replaceAll('[]', '[0]')

const PREFERRED_FIELDS = ['depth', 'count', 'progress', 'reaching', 'score']

function channelBase(p: SpecPath) {
  const channel = channelOf(p.path)
  const fields = channel ? fieldsOf(channel) : []
  const field =
    PREFERRED_FIELDS.find(preferred => fields.includes(preferred)) ?? fields[0]
  return channel && field !== undefined
    ? setAt({}, stepsOf(`${channel}.field`), field)
    : {}
}

const NUMBERS_TRIED = 3

const tried = (p: SpecPath) =>
  p.leaf === 'number' && !p.values?.length
    ? candidates(p)
        .filter(value => value !== 0 && value !== 1)
        .slice(0, NUMBERS_TRIED)
    : candidates(p)

function statements(p: SpecPath) {
  const base = channelBase(p)
  const fallback = defaultAt(p.path)
  return fillersOf(p).flatMap(fillers =>
    tried(p)
      .filter(value => !sameValue(value, fallback))
      .map(value => ({
        fillers,
        base,
        value,
        variant: setAt(base, stepsOf(p.path), value),
      })),
  )
}

interface Cell {
  scene: Scene
  path: string
  value: unknown
  resolved: unknown
}

const without =
  (prerequisite: Prerequisite) =>
  ({ scene }: Cell) =>
    !scene.has.includes(prerequisite)

const having =
  (prerequisite: Prerequisite) =>
  ({ scene }: Cell) =>
    scene.has.includes(prerequisite)

const stating =
  (...values: unknown[]) =>
  ({ value }: Cell) =>
    values.some(stated => sameValue(stated, value))

// the walks of RICH that read a node backwards, as `sample#haplotype`
const READ_BACKWARDS = RICH.split('\n').flatMap(line => {
  const [kind, sample, haplotype, , , , steps] = line.split('\t')
  return kind === 'W' && steps?.includes('<') ? [`${sample}#${haplotype}`] : []
})

// the exemption for threads.reversed holds only where its reason does: no lit
// walk reads a node backwards, so neither `heads` nor `step` has a run to mark
const litReadsNoneBackwards = ({ scene }: Cell) =>
  !(scene.spec.walks ?? []).some(walk =>
    READ_BACKWARDS.some(name => walk.name.startsWith(name)),
  )

const schemeName = (scheme: unknown) => (isPlain(scheme) ? scheme.name : scheme)

const scaleOf = ({ path, resolved }: Cell) =>
  statedAt(resolved, statedPath(path).replace(/\.scale\..*$/, '.scale'))

const namingItsScheme = (cell: Cell) => {
  const scale = scaleOf(cell)
  return isPlain(scale) && schemeName(scale.scheme) === schemeName(cell.value)
}

const atItsMiddle = (cell: Cell) => {
  const scale = scaleOf(cell)
  return (
    isPlain(scale) &&
    typeof scale.domainMin === 'number' &&
    typeof scale.domainMax === 'number' &&
    cell.value ===
      (scale.type === 'log'
        ? Math.sqrt(scale.domainMin * scale.domainMax)
        : (scale.domainMin + scale.domainMax) / 2)
  )
}

const QUIET_ON_PURPOSE: readonly {
  keys: RegExp
  when?: (cell: Cell) => boolean
  why: string
}[] = [
  {
    keys: /\.scale\.clamp$/,
    when: stating(true),
    why: 'the default: a scale holds a value past its domain at the end',
  },
  {
    keys: /\.(strokeWidth|opacity)\.scale\.type$/,
    when: stating('linear'),
    why: 'the default: a width or opacity scale is linear',
  },
  {
    keys: /\.opacity\.value$/,
    when: stating(1),
    why: 'the default: a mark draws at full ink',
  },
  {
    keys: /\.scale\.scheme(\.name)?$/,
    when: namingItsScheme,
    why: "the default: the scheme its channel's field takes unset",
  },
  {
    keys: /\.scale\.domainMid$/,
    when: atItsMiddle,
    why: "the default: a ramp's middle stop sits midway through its domain",
  },
  {
    keys: /^data\.haplotypes$/,
    when: without('rows'),
    why: 'a cut keeps them before core is handed a graph, and core reads them for the walk rows alone',
  },
  {
    keys: /^data\.reference$/,
    when: having('fold'),
    why: "a reference no walk has, on a graph anchored by tags as a folded one is, may be a host's assembly name",
  },
  {
    keys: /\.scale\.domain$/,
    when: cell => {
      const scale = scaleOf(cell)
      return (
        isPlain(scale) &&
        (scale.type === 'ordinal' ||
          (scale.type === 'threshold' && cell.path.startsWith('walks[]')))
      )
    },
    why: 'a domain that holds none of the values drawn: an ordinal one deals them as it would unstated, and a threshold one cuts none',
  },
  {
    keys: /^walks\[\]\.label$/,
    why: 'names a walk where a reader sees its name, in the key, the strip, a loop or a gene, words that leave the drawing as it is',
  },
  {
    keys: /^walks\[\]\.encoding\.color\.scale\.type$/,
    when: stating('ordinal', 'log'),
    why: 'a walk by progress draws one colour on an ordinal scale with no domain, as on a log one, which is named',
  },
  {
    keys: /\.(scale|legend)\.invalid$/,
    why: 'paints a mark its field has no value for, and every mark of this graph has one',
  },
  {
    keys: /^deletions\.encoding\.strokeWidth\.(scale|legend)\./,
    why: 'the deletions this graph draws are each walked once, at the bottom of the range whatever the scale',
  },
  {
    keys: /^nodes\.encoding\.opacity$/,
    when: without('walks'),
    why: 'fades what no lifted walk takes, and no walk is lifted',
  },
  {
    keys: /^(ends|genes|links\.arrows|labels\.(loops|lengths|carriers))\.show$/,
    when: stating(false),
    why: 'turned off where the drawing shows none: no line leaves a graph read whole, no genes were handed, on the reference or a loop, no loop or length is written, no link that goes back or turns strand has a head at this zoom or under this lift',
  },
  {
    keys: /^labels\.haplotypes\.show$/,
    when: cell =>
      cell.scene.mode === 'anchored' &&
      without('fold')(cell) &&
      without('walks')(cell),
    why: 'counts the haplotypes of each size written, and no loop of this drawing is long enough at its scale to write one',
  },
  {
    keys: /^genes\.(copies|encoding\.(color\..*|(strokeWidth|opacity)\.value))$/,
    when: without('genes'),
    why: 'styles the exon outlines, and no genes were handed',
  },
  {
    keys: /^genes\.encoding\.color\.scale\.type$/,
    when: stating('ordinal'),
    why: "the default: a gene's colour is a class per value",
  },
  {
    keys: /^genes\.copies$/,
    why: "leaves a haplotype's copies unoutlined, and every gene this drawing is handed lies on the reference",
  },
  {
    keys: /^labels\.loops\.(field|max)$/,
    why: 'names the walks of a loop, and no loop of this drawing has room for their names, along it or beside it, or more walks than the most it names',
  },
  {
    keys: /^layout\.linear$/,
    why: 'draws strand arrows only where a layout unit is over 1 px, which is every arrow of this drawing',
  },
  {
    keys: /^links\.arrows\.every$/,
    when: cell =>
      without('walks')(cell) &&
      ['anchored', 'samplerows'].includes(cell.scene.mode),
    why: 'heads wait for a zoom where a link has room for one, and on these the px a bp takes is far under it',
  },
  {
    keys: /^links\.encoding\.(color|opacity)\./,
    when: having('walks'),
    why: 'under a lift a link no lifted walk takes draws in the one faded ink',
  },
  {
    keys: /\.strokeWidth\.(scale\.names|legend\.(title|descending))$/,
    why: 'names the entries of the thickness key, which is drawn where widths count walks on a linear scale',
  },
  {
    keys: /^frame$/,
    when: stating('drawing'),
    why: 'the region read is the whole drawing, so fitting either is one fit',
  },
  {
    keys: /^height$/,
    why: 'a maximum the drawing does not reach',
  },
  {
    keys: /^rows\.sort$/,
    why: 'the rows of this graph already stand in the order sharing gives them',
  },
  {
    keys: /^threads\.reversed$/,
    when: stating('heads'),
    why: 'the default: a lane read backwards carries heads',
  },
  {
    keys: /^threads\.reversed$/,
    when: cell => stating('step')(cell) && cell.scene.mode === 'force',
    why: 'the default under stress, the engine a graph with a reference takes: a lane read backwards steps off the band',
  },
  {
    keys: /^threads\.reversed$/,
    when: litReadsNoneBackwards,
    why: 'marks a run a lit walk reads the other way from the reference, and no lit walk of this drawing reads one',
  },
  {
    keys: /^threads\.mark$/,
    when: stating('lane'),
    why: 'draws each lifted walk as its lane, as a spec stating no mark does',
  },
  {
    keys: /^threads\.encoding\.strokeWidth\.scale\.(range|rangeMin)$/,
    when: stating([1, 12], 0.5),
    why: 'a thin end under the 1.5 px that one of eight haplotypes is a share of, the least a lit thread of this drawing holds, and the wide end the default',
  },
  {
    keys: /^links\.encoding\.strokeWidth\.scale\.domainMin$/,
    when: cell => having('fold')(cell) && having('walks')(cell),
    why: 'the links no lifted walk takes here have one or two haplotypes of nine, at the thin end of the 2 to 7 px a fold to threads draws, wherever the scale starts',
  },
  {
    keys: /^resolve\.scale\.strokeWidth$/,
    why: 'links measured apart from nodes span the same passes on this graph',
  },
]

const quiet = (cell: Cell) =>
  QUIET_ON_PURPOSE.some(
    ({ keys, when }) => keys.test(cell.path) && (when?.(cell) ?? true),
  )

const names = (fallback: Fallback, path: string) =>
  fallback.level !== 'default' &&
  (fallback.path === path ||
    path.startsWith(`${fallback.path}.`) ||
    path.startsWith(`${fallback.path}[`) ||
    fallback.path.startsWith(`${path}.`) ||
    fallback.path.startsWith(`${path}[`))

const read = (scene: Scene, fillers: unknown, part: unknown) =>
  readGraphSpec(merged(merged(fillers, scene.spec), part)).spec

const innermostList = (path: string) =>
  path.includes('[]') ? path.slice(0, path.lastIndexOf('[]')) : undefined

// a pass's number must stand beside its name, so it is tried against no entry
function withoutItsList(fillers: unknown, path: string) {
  const list = innermostList(path)
  return list === undefined ? fillers : setAt(fillers, stepsOf(list), undefined)
}

const inapplicableAt = (fallback: Fallback, path: string) =>
  fallback.level === 'inapplicable' &&
  fallback.drew === null &&
  (fallback.path === path ||
    path.startsWith(`${fallback.path}.`) ||
    path.startsWith(`${fallback.path}[`))

interface Statement {
  fillers: unknown
  base: unknown
  value: unknown
  variant: unknown
}

// untrue: a fallback calls the key inapplicable, yet the drawing changed
async function verdict(scene: Scene, p: SpecPath, statement: Statement) {
  const { fillers, base, value, variant } = statement
  const path = statedPath(p.path)
  const stated = read(scene, fillers, variant)
  const baseline =
    read(scene, fillers, base) ??
    read(scene, withoutItsList(fillers, p.path), base) ??
    scene.spec
  const after =
    stated && !sameValue(stated, baseline)
      ? await drawn(scene, stated)
      : undefined
  const before = await drawn(scene, baseline)
  const unset = before && statedAt(before.resolved, path)
  const changed = !!after && !!before && after.drawing !== before.drawing
  return !after || !before
    ? undefined
    : changed
      ? after.fallbacks.some(fallback => inapplicableAt(fallback, path)) &&
        !before.fallbacks.some(fallback => inapplicableAt(fallback, path))
        ? 'untrue'
        : undefined
      : after.fallbacks.some(fallback => names(fallback, path)) ||
          sameValue(unset, value) ||
          (value === false && unset === undefined) ||
          quiet({ scene, path: p.path, value, resolved: before.resolved })
        ? undefined
        : 'silent'
}

async function failuresIn(
  scene: Scene,
  p: SpecPath,
  stated: readonly Statement[],
) {
  const failures: string[] = []
  for (const statement of stated) {
    const failure = await verdict(scene, p, statement)
    if (failure) {
      failures.push(
        `${failure}: ${JSON.stringify(statement.variant)} over ${JSON.stringify(statement.base)}`,
      )
    }
  }
  return failures
}

const SCHEMA_KEY = '$schema'

const KEYS = PATHS.filter(
  p => !Object.hasOwn(HOST_DRAWN, p.path) && p.path !== SCHEMA_KEY,
)

test.each(SCENES.map(scene => [scene.name, scene] as const))(
  'in %s every stated key changes the drawing, is named or is quiet on purpose, and none named inapplicable changes it',
  async (_, scene) => {
    const failures: string[] = []
    for (const p of KEYS) {
      pushAll(failures, await failuresIn(scene, p, statements(p)))
    }
    expect(failures).toEqual([])
  },
  600_000,
)

const TYPED_SCALES = [
  { type: 'ordinal' },
  { type: 'threshold', domain: [0.5, 2] },
  { type: 'threshold' },
  { type: 'log' },
  { type: 'sqrt' },
  { type: 'identity' },
]

const BARE = sceneOf('anchored', [])

function scaleStatements(p: SpecPath): Statement[] {
  const channel = channelOf(p.path)
  const field = channel ? channelBase(p) : {}
  return channel && p.path.includes('.scale.')
    ? fillersOf(p).flatMap(fillers =>
        TYPED_SCALES.flatMap(scale => {
          const base = setAt(field, stepsOf(`${channel}.scale`), scale)
          return tried(p).map(value => ({
            fillers,
            base,
            value,
            variant: setAt(base, stepsOf(p.path), value),
          }))
        }),
      )
    : []
}

test.each(
  KEYS.filter(p => scaleStatements(p).length > 0).map(
    p => [p.path, p] as const,
  ),
)(
  '%s beside each scale type changes the drawing, is named or is quiet on purpose',
  async (_, p) => {
    expect(await failuresIn(BARE, p, scaleStatements(p))).toEqual([])
  },
  600_000,
)

// A tube map has no figure in core, so its keys are tried on its layout: the
// walks as they are, and bundled by route, where a tube states its count. A key
// is silent where no scene draws it apart, since one may hold nothing for it
const TUBE_MAPS = [
  SCENES_DRAWN.tubes,
  SCENES_DRAWN.routes,
  [
    SCENES_DRAWN.hbbTubes[0],
    { ...SCENES_DRAWN.hbbTubes[1], tubes: { stat: 'route' } },
  ],
] as const

const QUIET_IN_TUBES: readonly {
  keys: RegExp
  values?: readonly unknown[]
  why: string
}[] = [
  {
    keys: /\.scale\.type$/,
    values: ['linear'],
    why: 'the default beside the field each key is tried with',
  },
  {
    keys: /^tubes\.encoding\.color\.scale\.(type|domain)$/,
    values: ['log', 'sqrt', [0.5, 2]],
    why: 'a curve moves what lies between the ends of a domain, and the tubes of these scenes stand for one walk or two',
  },
  {
    keys: /\.scale\.reverse$/,
    values: [false],
    why: 'the default: a range runs as stated',
  },
  {
    keys: /\.scale\.scheme(\.name)?$/,
    values: ['depth', 'wheel', { name: 'depth' }, { name: 'wheel' }],
    why: 'the default: the scheme of a colour by count, and by a name',
  },
  {
    keys: /^tubes\.encoding\.color\.scale\.invalid$/,
    why: 'paints a tube its field has no value for, and every tube has one',
  },
]

const quietInTubes = (path: string, value: unknown) =>
  QUIET_IN_TUBES.some(
    ({ keys, values }) =>
      keys.test(path) &&
      (values === undefined || values.some(known => sameValue(known, value))),
  )

// Whether a scene draws a statement as it does without it and names nothing,
// or undefined where the two are one spec or either is refused
async function silentIn(
  [source, scene]: (typeof TUBE_MAPS)[number],
  { fillers, base, variant }: Statement,
  path: string,
) {
  const over = (part: unknown) =>
    readGraphSpec(merged(merged(fillers, scene), part)).spec
  const stated = over(variant)
  const baseline = over(base)
  if (!stated || !baseline || sameValue(stated, baseline)) {
    return undefined
  }
  const graph = loadGraph(await source.graph(), source.name, {
    referencePath: scene.data?.reference,
  })
  return (
    (await drawnTubes(source, stated)) ===
      (await drawnTubes(source, baseline)) &&
    !resolveGraphSpec(stated, graph).fallbacks.some(fallback =>
      names(fallback, path),
    )
  )
}

test.each(
  KEYS.filter(p => /^(tubes\.|nodes\.encoding\.width\.)/.test(p.path)).map(
    p => [p.path, p] as const,
  ),
)(
  '%s under a tube map changes the drawing, is named or is quiet on purpose',
  async (_, p) => {
    const failures: string[] = []
    for (const statement of [...statements(p), ...scaleStatements(p)]) {
      const silent = await Promise.all(
        TUBE_MAPS.map(scene => silentIn(scene, statement, p.path)),
      )
      if (
        silent.includes(true) &&
        !silent.includes(false) &&
        !quietInTubes(p.path, statement.value)
      ) {
        failures.push(`silent: ${JSON.stringify(statement.variant)}`)
      }
    }
    expect(failures).toEqual([])
  },
  300_000,
)

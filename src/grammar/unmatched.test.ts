import { figureSvg } from '../figure.ts'
import { figureData, laidOutGraph } from '../figureData.ts'
import { figureScene } from '../figureScene.ts'
import { transformedGraph } from '../graphTransform.ts'
import { tubeMapLayout } from '../layout/tubeMapLayout.ts'
import { loadGraph } from '../pipeline.ts'
import { resolveGraphSpec } from './resolve.ts'

import type { FallbackCode } from './fallbacks.ts'
import type { GraphSpec } from './spec.ts'

const GFA = [
  'S\ta\t*\tLN:i:400',
  'S\tb\t*\tLN:i:20',
  'S\tc\t*\tLN:i:500',
  'S\td\t*\tLN:i:300',
  'S\tx\t*\tLN:i:900',
  'L\ta\t+\tb\t+\t0M',
  'L\tb\t+\tc\t+\t0M',
  'L\tc\t+\td\t+\t0M',
  'L\ta\t+\tx\t+\t0M',
  'L\tx\t+\tc\t+\t0M',
  'L\ta\t+\tc\t+\t0M',
  'W\tREF\t0\tchr1\t0\t1220\t>a>b>c>d',
  'W\tEUR1\t1\tctg1\t0\t2100\t>a>x>c>d',
  'W\tEUR1\t2\tctg2\t0\t1220\t>a>b>c>d',
  'W\tAFR1\t1\tctg3\t0\t1200\t>a>c>d',
].join('\n')

const withoutSpec = (svg: string) =>
  svg.replace(/<metadata>.*?<\/metadata>/s, '')

const drawing = async (spec: GraphSpec) => {
  const { graph, layout } = await laidOutGraph(GFA, 'toy', spec)
  return {
    graph,
    layout,
    svg: withoutSpec(figureSvg(graph, layout, { spec })),
    fallbacks: figureScene(graph, layout, { spec }).fallbacks,
  }
}

const ORDERED: GraphSpec = { layout: { mode: 'ordered' } }
const ROWS: GraphSpec = { ...ORDERED, rows: { show: true } }
const LIFTED: GraphSpec = {
  ...ORDERED,
  walks: [{ name: 'EUR1#1' }, { name: 'AFR1#1' }, { name: 'EUR1#2' }],
}
const FOLDED: GraphSpec = {
  layout: { mode: 'anchored' },
  transform: [{ type: 'fold', threshold: 100 }],
}
const byPass = { encoding: { color: { field: 'pass' } } } as const

type Case = readonly [
  stated: GraphSpec,
  baseline: GraphSpec,
  path: string,
  code: FallbackCode,
]

const CASES: readonly Case[] = [
  [
    { ...ORDERED, rows: { show: true, kept: ['EUR1', 'NOPE'] } },
    { ...ORDERED, rows: { show: true, kept: ['EUR1'] } },
    'rows.kept[1]',
    'haplotype-unmatched',
  ],
  [
    { ...ROWS, data: { haplotypes: ['AFR1', 'EUR1#3'] } },
    { ...ROWS, data: { haplotypes: ['AFR1'] } },
    'data.haplotypes[1]',
    'haplotype-unmatched',
  ],
  [
    { ...LIFTED, facet: { field: 'walk', sort: ['NOPE'] } },
    { ...LIFTED, facet: { field: 'walk' } },
    'facet.sort[0]',
    'panel-unmatched',
  ],
  [
    { ...LIFTED, facet: { field: 'walk', sort: ['REF#0'] } },
    { ...LIFTED, facet: { field: 'walk' } },
    'facet.sort[0]',
    'panel-unmatched',
  ],
  [
    { ...LIFTED, facet: { field: 'sample', sort: ['REF'] } },
    { ...LIFTED, facet: { field: 'sample' } },
    'facet.sort[0]',
    'panel-unmatched',
  ],
  [
    { ...ORDERED, data: { frequencies: { zzz: 0.5 } } },
    ORDERED,
    'data.frequencies',
    'segment-unmatched',
  ],
  [
    {
      ...FOLDED,
      transform: [
        { type: 'fold', threshold: 100, sites: [{ leaves: 7, rejoins: 9 }] },
      ],
    },
    FOLDED,
    'transform[0].sites[0]',
    'site-unmatched',
  ],
  [
    { ...ORDERED, transform: [{ type: 'fold', threshold: 0 }] },
    ORDERED,
    'transform[0]',
    'fold-nothing',
  ],
  [
    { ...ORDERED, layout: { mode: 'ordered', along: 'NOPE' } },
    ORDERED,
    'layout.along',
    'walk-unmatched',
  ],
  [
    { ...ORDERED, data: { reference: 'NOPE' } },
    ORDERED,
    'data.reference',
    'walk-unmatched',
  ],
  [
    { ...ORDERED, walks: [{ name: 'EUR1#1' }, { name: 'NOPE' }] },
    { ...ORDERED, walks: [{ name: 'EUR1#1' }] },
    'walks[1].name',
    'walk-unmatched',
  ],
  [
    { ...ORDERED, walks: [{ name: 'EUR1#1' }, { name: 'EUR1' }] },
    { ...ORDERED, walks: [{ name: 'EUR1#1' }] },
    'walks[1].name',
    'walk-ambiguous',
  ],
  [
    {
      ...ORDERED,
      walks: [
        { name: 'EUR1#1', ...byPass, passes: [{ pass: 7, name: 'far' }] },
      ],
    },
    { ...ORDERED, walks: [{ name: 'EUR1#1', ...byPass }] },
    'walks[0].passes[0]',
    'pass-unmatched',
  ],
]

test.each(CASES)(
  '%j draws as %j does, and names %s as %s',
  async (stated, baseline, path, code) => {
    const drawn = await drawing(stated)
    expect(drawn.svg).toBe((await drawing(baseline)).svg)
    expect(drawn.fallbacks).toContainEqual(
      expect.objectContaining({ path, code, level: 'unhonoured' }),
    )
  },
)

test('a fallback on names says what was stated and what was drawn', async () => {
  const { fallbacks } = await drawing({
    ...ORDERED,
    data: { reference: 'NOPE', frequencies: { a: 0.5, zzz: 0.5, yyy: 1 } },
  })
  expect(fallbacks).toContainEqual({
    path: 'data.reference',
    code: 'walk-unmatched',
    level: 'unhonoured',
    stated: 'NOPE',
    drew: 'REF#0#chr1',
    reason: 'names no walk in the graph: drawn along REF#0#chr1',
  })
  expect(fallbacks).toContainEqual({
    path: 'data.frequencies',
    code: 'segment-unmatched',
    level: 'unhonoured',
    stated: { zzz: 0.5, yyy: 1 },
    drew: null,
    reason: 'names 2 segments the graph does not hold, zzz, yyy: unused',
  })
})

test('a gene named that no gene handed to the figure has is named, and none where no genes were read', async () => {
  const spec: GraphSpec = {
    ...ORDERED,
    genes: { data: { names: ['GENEA', 'GENEZ'] } },
  }
  const { graph, layout } = await drawing(spec)
  const gene = {
    name: 'GENEA',
    refName: 'REF#0#chr1',
    start: 10,
    end: 300,
    strand: 1,
    exons: [{ start: 10, end: 300 }],
  }
  expect(
    figureScene(graph, layout, { spec, genes: [gene] })
      .fallbacks.filter(f => f.code === 'gene-unmatched')
      .map(f => [f.path, f.stated]),
  ).toEqual([['genes.data.names[1]', 'GENEZ']])
  expect(
    figureScene(graph, layout, { spec }).fallbacks.map(f => f.code),
  ).not.toContain('gene-unmatched')
})

test('a fold to 0 under a tube map is the tube map unfolded, and named', () => {
  const tubeMapOf = (spec: GraphSpec) => {
    const graph = transformedGraph(loadGraph(GFA, 'toy'), spec)
    const { spec: resolved, fallbacks } = resolveGraphSpec(spec, graph)
    const tubeMap = tubeMapLayout(graph, resolved)?.tubeMap
    return {
      drawn: JSON.stringify([tubeMap?.layout, tubeMap?.pathColors]),
      fallbacks,
    }
  }
  const tubes: GraphSpec = { layout: { mode: 'tubemap' } }
  const folded = tubeMapOf({
    ...tubes,
    transform: [{ type: 'fold', threshold: 0 }],
  })
  expect(folded.drawn).toBe(tubeMapOf(tubes).drawn)
  expect(folded.fallbacks).toContainEqual(
    expect.objectContaining({ path: 'transform[0]', code: 'fold-nothing' }),
  )
})

const sameDrawing = async (a: GraphSpec, b: GraphSpec) =>
  (await drawing(a)).svg === (await drawing(b)).svg

test("one rule names a walk under every key that takes one: EUR1#1, the start of one walk's name, is EUR1#1#ctg1 as a lifted walk, the walk a layout runs along, the reference, a panel put first and a row kept", async () => {
  const along = (name: string): GraphSpec => ({
    layout: { mode: 'anchored', along: name },
  })
  expect(await sameDrawing(along('EUR1#1'), along('EUR1#1#ctg1'))).toBe(true)
  expect(await sameDrawing(along('EUR1#1'), along('REF#0#chr1'))).toBe(false)
  const reference = (name: string): GraphSpec => ({
    layout: { mode: 'anchored' },
    data: { reference: name },
  })
  expect(await sameDrawing(reference('EUR1#1'), reference('EUR1#1#ctg1'))).toBe(
    true,
  )
  expect(await sameDrawing(reference('EUR1#1'), reference('REF#0#chr1'))).toBe(
    false,
  )
  const first = (name: string): GraphSpec => ({
    ...LIFTED,
    facet: { field: 'walk', sort: [name] },
  })
  expect(await sameDrawing(first('AFR1#1'), first('AFR1#1#ctg3'))).toBe(true)
  expect(await sameDrawing(first('AFR1#1'), first('EUR1#1'))).toBe(false)
  const kept = (name: string): GraphSpec => ({
    ...ORDERED,
    rows: { show: true, kept: [name] },
  })
  expect(await sameDrawing(kept('EUR1#2#ctg2'), kept('EUR1#2'))).toBe(true)
  expect(await sameDrawing(kept('EUR1#2#ctg2'), kept('EUR1#1'))).toBe(false)
  for (const spec of [
    along('EUR1#1'),
    reference('EUR1#1'),
    first('AFR1#1'),
    kept('EUR1#2#ctg2'),
  ]) {
    expect(
      (await drawing(spec)).fallbacks.filter(f => f.level === 'unhonoured'),
    ).toEqual([])
  }
})

test('a reference and a row take a bare sample too, the first walk of it and every haplotype of it', async () => {
  const reference = (name: string): GraphSpec => ({
    layout: { mode: 'anchored' },
    data: { reference: name },
  })
  expect(await sameDrawing(reference('EUR1'), reference('EUR1#1#ctg1'))).toBe(
    true,
  )
  const rows = (
    await drawing({ ...ORDERED, rows: { show: true, kept: ['EUR1'] } })
  ).svg
  expect(rows).toMatch(/>EUR1#1<\/text>/)
  expect(rows).toMatch(/>EUR1#2<\/text>/)
})

test('a pass by span that covers no step of the walk is named, and starts and ends at 0', async () => {
  const { graph, layout } = await laidOutGraph(GFA, 'toy', ORDERED)
  const spec: GraphSpec = {
    ...ORDERED,
    walks: [
      {
        name: 'EUR1#1',
        ...byPass,
        passes: [
          { start: 0, end: 1300, name: 'near' },
          { start: 50000, end: 60000, name: 'far' },
        ],
      },
    ],
  }
  const scene = figureScene(graph, layout, { spec })
  expect(scene.fallbacks).toContainEqual(
    expect.objectContaining({
      path: 'walks[0].passes[1]',
      code: 'pass-unmatched',
      level: 'unhonoured',
    }),
  )
  expect(scene.fallbacks.filter(f => f.path === 'walks[0].passes[0]')).toEqual(
    [],
  )
})

test('a pass by span that covers no step of the walk takes no colour and no row of the pass table', async () => {
  const near = { start: 0, end: 1300, name: 'near' }
  const far = { start: 50000, end: 60000, name: 'far' }
  const tables = async (
    passes: { start: number; end: number; name: string }[],
  ) => {
    const spec: GraphSpec = {
      ...ORDERED,
      walks: [{ name: 'EUR1#1', ...byPass, passes }],
    }
    const { graph, layout } = await laidOutGraph(GFA, 'toy', spec)
    return figureData(graph, layout, { spec }).passes
  }
  const alone = await tables([near])
  const after = await tables([far, near])
  expect(after.text).toEqual(alone.text)
  expect(after.color).toEqual(alone.color)
  expect(after.pass).toEqual([1])

  const spec: GraphSpec = {
    ...ORDERED,
    walks: [{ name: 'EUR1#1', ...byPass, passes: [far] }],
  }
  const { graph, layout } = await laidOutGraph(GFA, 'toy', spec)
  expect(figureData(graph, layout, { spec }).passBars.walk).toEqual([])
})

test("a fold step's sites on a graph without walks are named", async () => {
  const walkless = GFA.split('\n')
    .filter(line => !line.startsWith('W'))
    .join('\n')
  const sited = (sites: 'open' | { leaves: number; rejoins: number }[]) => ({
    ...ORDERED,
    transform: [{ type: 'fold' as const, threshold: 100, sites }],
  })
  for (const spec of [sited('open'), sited([{ leaves: 400, rejoins: 420 }])]) {
    const { graph, layout } = await laidOutGraph(walkless, 'toy', spec)
    expect(figureScene(graph, layout, { spec }).fallbacks).toContainEqual(
      expect.objectContaining({
        path: 'transform[0].sites',
        code: 'site-unmatched',
        level: 'unhonoured',
      }),
    )
  }
})

test('a figure with no host names what only it can know: genes picked where it was handed none, and a fold to auto that comes to under the 50 bp walks fold from, which a pane at its view leaves to its zoom', async () => {
  const picked: GraphSpec = {
    ...ORDERED,
    genes: { data: { names: ['GENEA'] } },
  }
  const drawn = await drawing(picked)
  expect(drawn.svg).toBe((await drawing(ORDERED)).svg)
  expect(drawn.fallbacks).toContainEqual(
    expect.objectContaining({
      path: 'genes.data.names',
      code: 'needs-genes',
      level: 'inapplicable',
    }),
  )
  const auto: GraphSpec = {
    ...ORDERED,
    transform: [{ type: 'fold', threshold: 'auto' }],
  }
  const { graph, layout, fallbacks } = await drawing(auto)
  expect(fallbacks).toContainEqual(
    expect.objectContaining({
      path: 'transform[0]',
      code: 'fold-nothing',
      level: 'unhonoured',
      reason:
        "folds nothing: walks fold to threads from 50 bp, and 'auto' is 10 bp at this figure's width over its region, with no host's zoom to set it",
    }),
  )
  expect(
    figureScene(graph, layout, {
      spec: { ...auto, width: 600, height: 300 },
      view: { scaleX: 1, scaleY: 1, translateX: 0, translateY: 0 },
    }).fallbacks.map(f => f.code),
  ).not.toContain('fold-nothing')
})

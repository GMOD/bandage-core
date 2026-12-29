import { gfaFigureData, laidOutGraph } from './figureData'
import { layoutEngineOf } from './pipeline'
import { maxOf, minOf } from './util/minMax'

const bases = (n: number) => 'A'.repeat(n)

const graphOf = (paths: string[]) =>
  [
    `S\ta\t${bases(3000)}`,
    `S\tb\t${bases(4000)}`,
    `S\tc\t${bases(3000)}`,
    `S\td\t${bases(5000)}`,
    'L\ta\t+\tb\t+\t0M',
    'L\tb\t+\tc\t+\t0M',
    'L\tb\t+\tb\t+\t0M',
    'L\ta\t+\td\t+\t0M',
    'L\td\t+\tc\t+\t0M',
    ...paths,
  ].join('\n')

const HAP = 'W\thap\t1\tchr\t0\t*\t>a>d>c'
const ONCE = graphOf(['W\tref\t0\tchr\t0\t10000\t>a>b>c', HAP])
const TWICE = graphOf(['W\tref\t0\tchr\t0\t14000\t>a>b>b>c', HAP])
const NONE = graphOf([])

const spec = { data: { reference: 'ref' } }

const engineDrawn = async (gfa: string, stated: object = {}) => {
  const { graph, layout } = await laidOutGraph(gfa, 'toy', {
    ...spec,
    ...stated,
  })
  const { meta } = await gfaFigureData(gfa, 'toy', { ...spec, ...stated })
  const ys = ['a+', 'b+', 'c+'].flatMap(id =>
    (layout.nodePositions[id] ?? []).map(p => p.y),
  )
  return {
    named: layoutEngineOf(undefined, graph),
    resolved: meta.spec.layout?.engine,
    level: maxOf(ys) - minOf(ys) < 1,
  }
}

test('a graph with a reference is laid out level where no engine is stated', async () => {
  expect(await engineDrawn(ONCE)).toEqual({
    named: 'stress',
    resolved: 'stress',
    level: true,
  })
})

test('a reference that passes a segment twice keeps its ring', async () => {
  expect(await engineDrawn(TWICE)).toEqual({
    named: 'fmmm',
    resolved: 'fmmm',
    level: false,
  })
})

test('a graph with no reference is laid out by FMMM', async () => {
  const { graph } = await laidOutGraph(NONE, 'toy', {})
  expect(layoutEngineOf(undefined, graph)).toBe('fmmm')
})

test('an engine stated is the one drawn and the one the resolved spec names', async () => {
  const { resolved, level } = await engineDrawn(ONCE, {
    layout: { engine: 'fmmm' },
  })
  expect(resolved).toBe('fmmm')
  expect(level).toBe(false)
  expect(
    (await engineDrawn(TWICE, { layout: { engine: 'stress' } })).resolved,
  ).toBe('stress')
})

test('the engine is chosen on the walk the layout is drawn along', async () => {
  expect(
    (await engineDrawn(TWICE, { layout: { along: 'hap' } })).resolved,
  ).toBe('stress')
})

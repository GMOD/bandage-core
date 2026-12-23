import { figureSvg } from './figure'
import { figureData, laidOutGraph } from './figureData'
import { inversionLoops } from './inversionLoops'
import { layoutEngine } from './layoutEngines'
import { forceLayout } from './pipeline'
import { read } from './renderer/inversionWindows.fixture'

const NAMED = />inversion[,<]/
const pane = { width: 860, height: 300 }

test.each([
  'chr12-86.85',
  'chr16-20.50',
  'chr21-40.03',
  'chrX-101.61',
  'flna',
  'rhd',
])('FMMM names the loop of the inversion at %s', async name => {
  const { graph, spec } = read(name)
  const drawn = {
    ...spec,
    ...pane,
    layout: { mode: 'force', engine: 'fmmm' },
  } as const
  const { result } = await forceLayout(graph, drawn, layoutEngine, pane)
  expect(figureSvg(graph, result, { spec: drawn })).toMatch(NAMED)
})

test.each([
  'chr12-86.85',
  'chr16-20.50',
  'chr21-40.03',
  'chrX-101.61',
  'flna',
  'gstt1',
  'rhd',
])(
  'stress lifts the threads that read the inversion at %s backwards and names it over them, unless the spec states heads',
  async name => {
    const { graph, spec } = read(name)
    const drawn = { ...spec, ...pane, layout: { engine: 'stress' } } as const
    const { result } = await forceLayout(graph, drawn, layoutEngine, pane)
    const linesOf = (reversed?: 'step' | 'heads') => {
      const stated = { ...drawn, threads: { ...drawn.threads, reversed } }
      expect(figureSvg(graph, result, { spec: stated })).toMatch(NAMED)
      return figureData(graph, result, { spec: stated }).nodes.y
    }
    const lines = linesOf()
    expect(lines).toEqual(linesOf('step'))
    expect(lines).not.toEqual(linesOf('heads'))
  },
)

const gfa = (links: string[], alt: string) =>
  [
    ...['a', 'b', 'c', 'd'].map(n => `S\t${n}\t*\tLN:i:3000`),
    'L\ta\t+\tb\t+\t0M',
    'L\tb\t+\tc\t+\t0M',
    'L\tc\t+\td\t+\t0M',
    ...links,
    'W\tREF\t0\tchr1\t0\t12000\t>a>b>c>d',
    `W\tALT\t1\tchr1\t0\t12000\t${alt}`,
  ].join('\n')

test('a duplication, which reads nothing backwards, is a loop with no name', async () => {
  const spec = { ...pane, layout: { engine: 'fmmm' } } as const
  const { graph, layout } = await laidOutGraph(
    gfa(['L\tc\t+\tb\t+\t0M'], '>a>b>c>b>c>d'),
    'g',
    spec,
  )
  expect(figureSvg(graph, layout, { spec })).not.toMatch(NAMED)
})

test('the two links of one inversion share one place, and a stretch laid straight or drawn short has none', () => {
  const nodes = ['a', 'b', 'c'].map((name, i) => ({
    id: `${name}+`,
    name,
    length: 100,
    depth: 1,
    stable: { refName: 'r', start: i * 100, rank: 0 },
  }))
  const edges = [
    { from: 'a+', fromStrand: '+', to: 'b+', toStrand: '-' },
    { from: 'b+', fromStrand: '-', to: 'c+', toStrand: '+' },
  ] as const
  const at = (loop: { x: number; y: number }[]) => ({
    'a+': [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ],
    'b+': loop,
    'c+': [
      { x: 110, y: 0 },
      { x: 210, y: 0 },
    ],
  })
  const round = at([
    { x: 100, y: 0 },
    { x: 80, y: 40 },
    { x: 130, y: 40 },
    { x: 110, y: 0 },
  ])
  const axis = (scale: number) => ({ scaleX: scale, scaleY: scale })
  const graph = { nodes, edges: [...edges] }
  const places = inversionLoops(graph, round, axis(1))
  expect([...places.keys()]).toEqual([0, 1])
  expect(places.get(0)).toBe(places.get(1))
  expect(places.get(0)).toMatchObject({ x: 105, y: 20, shared: false })
  expect(inversionLoops(graph, round, axis(0.1)).size).toBe(0)
  const straight = at([
    { x: 100, y: 0 },
    { x: 200, y: 0 },
  ])
  expect(inversionLoops(graph, straight, axis(1)).size).toBe(0)
})

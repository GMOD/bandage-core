import { figureSvg } from './figure'
import { figureData, laidOutGraph } from './figureData'
import { inversionLoops, swapLoops } from './inversionLoops'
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

test.each([
  ['under', 1],
  ['over', -1],
])('a shallow loop hanging %s the band is named', (_, side) => {
  // as deep as CTRB1/CTRB2's in a 300 px pane, where the name was refused under
  // the band
  const line = (...points: [number, number][]) =>
    points.map(([x, y]) => ({ x, y: y * side }))
  const nodes = ['a', 'b', 'c'].map((name, i) => ({
    id: `${name}+`,
    name,
    length: 10_000,
    depth: 1,
    stable: { refName: 'r', start: i * 10_000, rank: 0 },
  }))
  const graph = {
    name: 'toy',
    nodes,
    edges: [
      {
        from: 'a+',
        fromStrand: '+' as const,
        to: 'b+',
        toStrand: '-' as const,
      },
      {
        from: 'b+',
        fromStrand: '-' as const,
        to: 'c+',
        toStrand: '+' as const,
      },
    ],
  }
  const nodePositions = {
    'a+': line([0, 0], [400, 0]),
    'b+': line([420, 2], [440, 36], [390, 36], [408, 2]),
    'c+': line([420, 0], [820, 0]),
  }
  const spec = { ...pane, layout: { engine: 'fmmm' } } as const
  expect(figureSvg(graph, { nodePositions }, { spec })).toMatch(NAMED)
})

// b and c in swapped order, their lengths and the flanks' as given in kb
const swapGfa = (kb: Record<'a' | 'b' | 'c' | 'd', number>) => {
  const bp = 1000 * (kb.a + kb.b + kb.c + kb.d)
  return [
    ...Object.entries(kb).map(([n, l]) => `S\t${n}\t*\tLN:i:${l * 1000}`),
    ...['a b', 'b c', 'c d', 'a c', 'c b', 'b d'].map(
      l => `L\t${l.replace(' ', '\t+\t')}\t+\t0M`,
    ),
    `W\tREF\t0\tchr1\t0\t${bp}\t>a>b>c>d`,
    `W\tH1\t1\tchr1\t0\t${bp}\t>a>c>b>d`,
  ].join('\n')
}

test.each([
  ['fmmm', undefined],
  ['fmmm', 5000],
  ['stress', undefined],
] as const)(
  'two blocks in swapped order are named under %s with a fold of %s',
  async (engine, threshold) => {
    const spec = {
      ...pane,
      layout: { mode: 'force', engine },
      ...(threshold === undefined
        ? {}
        : { transform: [{ type: 'fold' as const, threshold }] }),
    } as const
    for (const kb of [
      { a: 50, b: 60, c: 30, d: 40 },
      { a: 190, b: 25, c: 30, d: 180 },
      { a: 100, b: 12, c: 13, d: 130 },
    ]) {
      const { graph, layout } = await laidOutGraph(swapGfa(kb), 'g', spec)
      const svg = figureSvg(graph, layout, { spec })
      expect(svg).toMatch(/>swapped, 1 hap\./)
      expect(svg).toContain('two blocks in swapped order')
      expect(svg).not.toContain('skips part of')
    }
  },
)

test('a swap is named beside its loop where some take an arch to lack its block, whose length stays', async () => {
  const spec = { ...pane, layout: { mode: 'force', engine: 'fmmm' } } as const
  const lacking = ['H2', 'H3'].map(h => `W\t${h}\t1\tchr1\t0\t120000\t>a>c>d`)
  const { graph, layout } = await laidOutGraph(
    [swapGfa({ a: 50, b: 60, c: 30, d: 40 }), ...lacking].join('\n'),
    'g',
    spec,
  )
  const svg = figureSvg(graph, layout, { spec })
  expect(svg).toMatch(/>swapped, 1 hap\./)
  expect(svg).toMatch(/>skips 60 kb</)
})

test.each([
  ['anchored', { mode: 'anchored' }, { a: 80, b: 40, c: 10, d: 80 }, 40],
  [
    'stress',
    { mode: 'force', engine: 'stress' },
    { a: 80, b: 25, c: 30, d: 80 },
    25,
  ],
] as const)(
  'a swap’s name leaves the length of an arch others take to lack its block under %s, or is not written',
  async (_, layout, kb, lacked) => {
    const bp = 1000 * (kb.a + kb.c + kb.d)
    const lacking = ['H2', 'H3', 'H4'].map(
      h => `W\t${h}\t1\tchr1\t0\t${bp}\t>a>c>d`,
    )
    for (const transform of [
      undefined,
      [{ type: 'fold' as const, threshold: 5000 }],
    ]) {
      const spec = { ...pane, layout, ...(transform ? { transform } : {}) }
      const { graph, layout: laid } = await laidOutGraph(
        [swapGfa(kb), ...lacking].join('\n'),
        'g',
        spec,
      )
      const svg = figureSvg(graph, laid, { spec })
      // with no count: the one that swaps the block takes the arch and does not lack it
      expect(svg).toContain(`>skips ${lacked} kb<`)
      expect(svg).toContain('two blocks in swapped order')
    }
  },
)

test.each([
  [
    'anchored',
    { mode: 'anchored' },
    { a: 50, b: 31, c: 17, d: 86 },
    '>a>b>c>d',
    { H1: '>a>c>b>d', H2: '>a>d', H3: '>a>b>d' },
    'skips 48 kb',
  ],
  [
    'fmmm',
    { mode: 'force', engine: 'fmmm' },
    { a: 38, b: 12, c: 35, d: 43, e: 27, f: 57 },
    '>a>b>c>d>e>f',
    { H1: '>a>e>b>c>d>f', H2: '>a>b>e>f', H3: '>a>e>b>f', H4: '>a>e>b>c>f' },
    // the swap's name leaves its arch room for the length alone
    '70 kb',
  ],
] as const)(
  'a swap’s name leaves the length of a deletion beside it under %s',
  async (_, layout, kb, reference, walks, deleted) => {
    const lengths: Record<string, number> = kb
    const walked = { REF: reference, ...walks }
    const steps = (walk: string) => walk.slice(1).split('>')
    const links = new Set(
      Object.values(walked).flatMap(walk =>
        steps(walk).flatMap((to, i, all) => (i ? [`${all[i - 1]} ${to}`] : [])),
      ),
    )
    const lines = [
      ...Object.entries(lengths).map(
        ([n, l]) => `S\t${n}\t*\tLN:i:${l * 1000}`,
      ),
      ...[...links].map(l => `L\t${l.replace(' ', '\t+\t')}\t+\t0M`),
      ...Object.entries(walked).map(([name, walk]) => {
        const bp = steps(walk).reduce((sum, n) => sum + lengths[n]! * 1000, 0)
        return `W\t${name}\t${name === 'REF' ? 0 : 1}\tchr1\t0\t${bp}\t${walk}`
      }),
    ]
    const spec = { ...pane, layout }
    const { graph, layout: laid } = await laidOutGraph(
      lines.join('\n'),
      'g',
      spec,
    )
    const svg = figureSvg(graph, laid, { spec })
    expect(svg).toContain(`>${deleted}<`)
    expect(svg).toContain('two blocks in swapped order')
  },
)

test('two swapped blocks laid straight are no loop, though they meet each other', async () => {
  for (const [mode, loops] of [
    ['anchored', 0],
    ['force', 2],
  ] as const) {
    const { graph, layout } = await laidOutGraph(
      swapGfa({ a: 50, b: 60, c: 30, d: 40 }),
      'g',
      {
        ...pane,
        layout: mode === 'force' ? { mode, engine: 'fmmm' } : { mode },
      },
    )
    const axis = { scaleX: 1, scaleY: 1 }
    const wide = Object.fromEntries(
      Object.entries(layout.nodePositions).map(([id, line]) => [
        id,
        line.map(p => ({ ...p, x: p.x * 100, y: p.y * 100 })),
      ]),
    )
    expect(swapLoops(graph, wide, axis).size).toBe(loops)
  }
})

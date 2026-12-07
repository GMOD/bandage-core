import { parseGFA } from '../gfa-core/index'
import { convertGFAToGraph } from '../gfa/gfaConverter'
import { anchorGraph } from '../pathAnchoring'
import { walkLift } from '../walkHighlight'
import { buildGeometry } from './GeometryBuilder'
import { drawnSpec } from './specFixtures.fixture'
import {
  MAX_BAND_PX,
  THREAD_TAPER_PX,
  MIN_LANE_STROKE_PX,
  PASSES_KEY,
  bandWidthPx,
  liftLanes,
  passesKey,
  threadsPasses,
} from './walkLanes'

import type { Graph, NodeSegment } from '../types'

const specOf = (graph: Graph, walks: string[]) =>
  drawnSpec(graph, {
    nodes: { encoding: { strokeWidth: { value: 5 } } },
    links: { encoding: { strokeWidth: { value: 2 } } },
    walks: walks.map(name => ({ name })),
  })

const LINE = `S\tv1\tAAAA
S\tv2\tCC
S\tv3\tGGG
L\tv1\t+\tv2\t+\t0M
L\tv2\t+\tv3\t+\t0M
L\tv2\t+\tv1\t+\t0M
L\tv3\t+\tv1\t+\t0M
W\tref\t0\tchr\t0\t9\t>v1>v2>v3`

const flat: Record<string, NodeSegment[]> = {
  'v1+': [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
  ],
  'v2+': [
    { x: 20, y: 0 },
    { x: 30, y: 0 },
  ],
  'v3+': [
    { x: 40, y: 0 },
    { x: 50, y: 0 },
  ],
}

function drawn(
  gfa: string,
  walks: string[],
  nodePositions: Record<string, NodeSegment[]> = flat,
  {
    scale = 1,
    deletions,
    viewportBounds,
    along,
  }: {
    scale?: number
    deletions?: number[]
    viewportBounds?: { minX: number; minY: number; maxX: number; maxY: number }
    along?: string
  } = {},
) {
  const loaded = convertGFAToGraph(parseGFA(gfa))
  const graph = along ? anchorGraph(loaded, along) : loaded
  const spec = specOf(graph, walks)
  const highlight = walkLift(graph, spec)!
  const batch = buildGeometry({
    axis: { scaleX: scale, scaleY: scale },
    nodePositions,
    graph,
    nodeById: new Map(graph.nodes.map(n => [n.id, n])),
    spec,
    highlight,
    deletions: deletions && new Map(deletions.map(e => [e, ['v2+']])),
    viewportBounds,
  })
  const slice = <T>(all: T[], run?: { start: number; count: number }) =>
    run ? all.slice(run.start, run.start + run.count) : []
  return {
    highlight,
    batch,
    strokes: (id: string) =>
      slice(batch.nodeStrokes, batch.nodeStrokeRuns.get(id)),
    links: (edge: number) =>
      slice(batch.edgeCurves, batch.edgeCurveRuns.get(edge)),
  }
}

const walk = (name: string, steps: string) =>
  `W\t${name}\t1\tchr\t0\t100\t${steps}`

const DUP = `${LINE}\n${walk('dup', '>v1>v2>v1>v2>v3')}`

test('walks lifted together draw a stroke per pass, each keyed to its walk and pass', () => {
  const { strokes, links } = drawn(DUP, ['ref#0#chr', 'dup#1#chr'])
  expect(strokes('v1+').map(s => [s.walk, s.pass])).toEqual([
    [0, 0],
    [1, 0],
    [1, 1],
  ])
  expect(strokes('v3+').map(s => [s.walk, s.pass])).toEqual([
    [0, 0],
    [1, 1],
  ])
  const ys = strokes('v1+').map(s => s.points[0]!.y)
  expect(ys).toEqual([...ys].sort((a, b) => a - b))
  expect(links(0).map(c => c.pass)).toEqual([0, 0, 1])
})

test('every pass through a node draws one thread, however the walk runs', () => {
  const cases = [
    walk('w', '>v1>v2>v1>v2>v3'),
    walk('w', '<v3<v2<v1<v2<v1'),
    walk('w', '>v1>v2<v2<v1>v1'),
    `${walk('w', '>v1>v2')}\n${walk('w', '>v1>v2').replace('\t0\t100', '\t100\t200')}`,
    walk('w', '>v1>v2>v3>v1'),
  ]
  for (const line of cases) {
    const { highlight, batch, strokes } = drawn(`${LINE}\n${line}`, [
      'ref#0#chr',
      'w#1#chr',
    ])
    for (const [id, passes] of highlight.walks[1]!.passes) {
      expect(strokes(id).filter(s => s.walk === 1)).toHaveLength(passes)
    }
    const numbers = JSON.stringify(batch, (_, v: unknown) =>
      typeof v === 'number' && !Number.isFinite(v) ? 'NaN' : v,
    )
    expect(numbers).not.toContain('NaN')
  }
})

test('walks lifted together that never repeat join each link to its own lane at both nodes', () => {
  const bent: Record<string, NodeSegment[]> = {
    ...flat,
    'v2+': [
      { x: 20, y: 0 },
      { x: 20, y: 10 },
    ],
    'v3+': [
      { x: 40, y: 20 },
      { x: 50, y: 30 },
    ],
  }
  const gfa = `${LINE}\n${walk('alt', '>v1>v2>v3')}`
  const both = drawn(gfa, ['ref#0#chr', 'alt#1#chr'], bent)
  const laneOf = (id: string, walkIndex: number | undefined) =>
    both.strokes(id).find(s => s.walk === walkIndex)!.points
  for (const [edge, from, to] of [
    [0, 'v1+', 'v2+'],
    [1, 'v2+', 'v3+'],
  ] as const) {
    for (const lane of both.links(edge)) {
      const first = lane.curves[0]!
      const last = lane.curves.at(-1)!
      const leaves = laneOf(from, lane.walk).at(-1)!
      const enters = laneOf(to, lane.walk)[0]!
      expect(first.x0).toBeCloseTo(leaves.x, 9)
      expect(first.y0).toBeCloseTo(leaves.y, 9)
      expect(last.x1).toBeCloseTo(enters.x, 9)
      expect(last.y1).toBeCloseTo(enters.y, 9)
    }
  }
  for (const s of both.strokes('v1+')) {
    for (const n of s.normals!) {
      expect(Math.abs(n.nx)).toBeLessThan(1e-9)
    }
  }
})

const bandAt = (strokes: { offsetX?: number; thickness: number }[]) =>
  Math.max(...strokes.map(s => s.offsetX! + s.thickness)) -
  Math.min(...strokes.map(s => s.offsetX! - s.thickness))

test('a band of threads never grows wider than MAX_BAND_PX, but for the floor under its outer threads, and its key says when it thins', () => {
  const names = Array.from({ length: 19 }, (_, i) => `d${i}`)
  const lines = names.map((name, i) =>
    walk(name, i % 3 ? '>v1>v2>v3' : '>v1>v2>v1>v2>v1>v2>v3'),
  )
  const crowd = drawn(`${LINE}\n${lines.join('\n')}`, [
    'ref#0#chr',
    ...names.map(n => `${n}#1#chr`),
  ])
  expect(bandAt(crowd.strokes('v1+'))).toBeLessThanOrEqual(
    MAX_BAND_PX + MIN_LANE_STROKE_PX,
  )
  expect(bandAt(crowd.strokes('v1+'))).toBeGreaterThan(MAX_BAND_PX - 1)
  expect(passesKey(crowd.highlight.walks)).toBe(`${PASSES_KEY}, thinned to fit`)

  const few = drawn(
    `${LINE}\n${walk('d', '>v1>v2>v1>v2>v1>v2>v3')}\n${walk('e', '>v1>v2>v3')}`,
    ['ref#0#chr', 'e#1#chr', 'd#1#chr'],
  )
  expect(bandAt(few.strokes('v1+'))).toBeLessThan(MAX_BAND_PX)
  expect(passesKey(few.highlight.walks)).toBe(PASSES_KEY)
})

// ref and c take v2, a leaves them for its own x beside it, away for a
// fifth of the reference
const DETOUR = `S\tv1\tAAAA
S\tv2\tCC
S\tx\tTT
S\tv3\tGGG
L\tv1\t+\tv2\t+\t0M
L\tv2\t+\tv3\t+\t0M
L\tv1\t+\tx\t+\t0M
L\tx\t+\tv3\t+\t0M
W\tref\t0\tchr\t0\t9\t>v1>v2>v3
${walk('a', '>v1>x>v3')}
${walk('c', '>v1>v2>v3')}`

const detourAt: Record<string, NodeSegment[]> = {
  'v1+': [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
  ],
  'v2+': [
    { x: 140, y: 0 },
    { x: 240, y: 0 },
  ],
  'x+': [
    { x: 140, y: 60 },
    { x: 240, y: 60 },
  ],
  'v3+': [
    { x: 280, y: 0 },
    { x: 380, y: 0 },
  ],
}

test('where a walk leaves the reference for long, the lanes left close up in their order, and its own runs along the middle of its arm', () => {
  const { strokes } = drawn(
    DETOUR,
    ['ref#0#chr', 'a#1#chr', 'c#1#chr'],
    detourAt,
    { along: 'ref' },
  )
  const lane = strokes('v1+')[0]!.thickness * 2
  const at = (id: string) => strokes(id).map(s => [s.walk, s.offsetX!])
  const all = at('v1+')
  expect(all.map(([index]) => index)).toEqual([0, 1, 2])
  expect(all.map(([, o]) => Math.abs(o!))).toEqual([lane, 0, lane])
  const shared = at('v2+')
  expect(shared.map(([index]) => index)).toEqual([0, 2])
  expect(shared.map(([, o]) => Math.abs(o!))).toEqual([lane / 2, lane / 2])
  expect(Math.sign(shared[0]![1]!)).toBe(Math.sign(all[0]![1]!))
  expect(bandAt(strokes('v2+'))).toBeCloseTo(2 * lane)
  expect(at('x+')).toEqual([[1, 0]])
})

const abutting: Record<string, NodeSegment[]> = {
  'v1+': [
    { x: 0, y: 0 },
    { x: 140, y: 0 },
  ],
  'v2+': [
    { x: 140, y: 0 },
    { x: 240, y: 0 },
  ],
  'x+': [
    { x: 140, y: 60 },
    { x: 240, y: 60 },
  ],
  'v3+': [
    { x: 240, y: 0 },
    { x: 380, y: 0 },
  ],
}

test('a lane leaves a fork where it was and only then glides, over the same screen length of the narrower node at any zoom', () => {
  for (const scale of [1, 4]) {
    const { strokes } = drawn(
      DETOUR,
      ['ref#0#chr', 'a#1#chr', 'c#1#chr'],
      abutting,
      { along: 'ref', scale },
    )
    const lane = strokes('v1+')[0]!.thickness * 2
    const ref = strokes('v2+').find(s => s.walk === 0)!
    const px = (x: number) => (x - 140) * scale
    const offsets = ref.offsets!.map(o => Math.abs(o * scale))
    expect(px(ref.points[0]!.x)).toBeCloseTo(0)
    expect(offsets[0]).toBeCloseTo(lane)
    const settled = ref.points.findIndex(
      (_, k) => Math.abs(offsets[k]! - lane / 2) < 1e-9,
    )
    expect(px(ref.points[settled]!.x)).toBeCloseTo(THREAD_TAPER_PX)
    for (const s of strokes('v1+')) {
      expect(s.offsets).toBeUndefined()
    }
  }
})

test('where a walk is away for less than an ease on screen, no other lane changes place and back', () => {
  const short: Record<string, NodeSegment[]> = {
    ...abutting,
    'v2+': [
      { x: 140, y: 0 },
      { x: 160, y: 0 },
    ],
    'x+': [
      { x: 140, y: 20 },
      { x: 160, y: 20 },
    ],
    'v3+': [
      { x: 160, y: 0 },
      { x: 300, y: 0 },
    ],
  }
  const { strokes } = drawn(
    DETOUR,
    ['ref#0#chr', 'a#1#chr', 'c#1#chr'],
    short,
    { along: 'ref' },
  )
  const offsets = (id: string) =>
    strokes(id)
      .filter(s => s.walk !== 1)
      .map(s => [s.offsetX, s.offsets])
  expect(offsets('v2+')).toEqual(offsets('v1+'))
  expect(offsets('v3+')).toEqual(offsets('v1+'))
})

test('threads only where walks lifted together pass a node more than once', () => {
  expect(threadsPasses([{ mostPasses: 2 }])).toBe(false)
  expect(threadsPasses([{ mostPasses: 1 }, { mostPasses: 1 }])).toBe(false)
  expect(threadsPasses([{ mostPasses: 1 }, { mostPasses: 2 }])).toBe(true)
})

const zigzag: Record<string, NodeSegment[]> = Object.fromEntries(
  Array.from({ length: 20 }, (_, i) => [
    `n${i}+`,
    [
      { x: i, y: i % 2 ? 0.5 : -0.5 },
      { x: i + 1, y: i % 2 ? -0.5 : 0.5 },
    ],
  ]),
)
const chain = (ids: number[]) => ids.map(i => `>n${i}`).join('')
const ZIGZAG = [
  ...Array.from({ length: 20 }, (_, i) => `S\tn${i}\tA`),
  ...Array.from({ length: 19 }, (_, i) => `L\tn${i}\t+\tn${i + 1}\t+\t0M`),
  'L\tn9\t+\tn0\t+\t0M',
  'L\tn19\t+\tn0\t+\t0M',
  'S\tb14\tA',
  'L\tn13\t+\tb14\t+\t0M',
  'L\tb14\t+\tn15\t+\t0M',
].join('\n')
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i)

test('threads follow the walk smoothed, not each short node', () => {
  const gfa = `${ZIGZAG}\n${walk('a', chain(upTo(20)))}\n${walk('b', chain([...upTo(10), ...upTo(20)]))}`
  const { strokes } = drawn(gfa, ['a#1#chr', 'b#1#chr'], zigzag)
  for (let i = 6; i < 14; i++) {
    for (const s of strokes(`n${i}+`)) {
      for (const n of s.normals!) {
        expect(Math.abs(n.nx)).toBeLessThan(0.2)
        expect(n.ny).toBeGreaterThan(0.98)
      }
    }
  }
})

test('a walk running backwards keeps its lane on one side through a bubble only it takes', () => {
  const gfa = [
    'S\tv1\tAAAA',
    'S\tv2\tCC',
    'S\tv3\tGG',
    'S\tv4\tTTT',
    'L\tv1\t+\tv2\t+\t0M',
    'L\tv2\t+\tv4\t+\t0M',
    'L\tv1\t+\tv3\t+\t0M',
    'L\tv3\t+\tv4\t+\t0M',
    'W\tref\t0\tchr\t0\t9\t>v1>v2>v4',
    walk('b', '<v4<v3<v1'),
  ].join('\n')
  const apart: Record<string, NodeSegment[]> = {
    'v1+': [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ],
    'v2+': [
      { x: 30, y: 0 },
      { x: 40, y: 0 },
    ],
    'v3+': [
      { x: 30, y: 20 },
      { x: 40, y: 20 },
    ],
    'v4+': [
      { x: 60, y: 0 },
      { x: 70, y: 0 },
    ],
  }
  const { strokes } = drawn(gfa, ['ref#0#chr', 'b#1#chr'], apart)
  const side = (id: string) =>
    Math.sign(
      strokes(id).find(s => s.walk === 1)!.points[0]!.y - apart[id]![0]!.y,
    )
  expect(side('v3+')).toBe(side('v1+'))
  expect(side('v4+')).toBe(side('v1+'))
})

test('lanes of walks that never repeat follow the walk smoothed too, on their own nodes', () => {
  const gfa = `${ZIGZAG}\n${walk('a', chain(upTo(20)))}\n${walk('b', chain(upTo(20)))}`
  const { strokes } = drawn(gfa, ['a#1#chr', 'b#1#chr'], zigzag)
  for (let i = 6; i < 14; i++) {
    for (const s of strokes(`n${i}+`)) {
      s.normals!.forEach((n, k) => {
        expect(Math.abs(n.nx)).toBeLessThan(0.1)
        expect(n.ny).toBeGreaterThan(0.99)
        const own = zigzag[`n${i}+`]![k]!
        expect(s.points[k]!.x - n.nx * s.offsetX!).toBeCloseTo(own.x, 9)
        expect(s.points[k]!.y - n.ny * s.offsetX!).toBeCloseTo(own.y, 9)
      })
    }
  }
})

test('a walk running against the first keeps the threads in their order', () => {
  const back = upTo(20).slice(5).reverse()
  const gfa = `${ZIGZAG}\n${walk('a', chain([...upTo(10), ...upTo(10)]))}\n${walk('b', back.map(i => `<n${i}`).join(''))}`
  const { strokes } = drawn(gfa, ['a#1#chr', 'b#1#chr'], zigzag)
  for (const s of strokes('n15+')) {
    expect(s.normals![0]!.ny).toBeGreaterThan(0.9)
  }
})

test('a copy keeps its thread round a bubble the other copy skips', () => {
  const twice = [
    ...upTo(20).map(i => `>n${i}`),
    ...upTo(14).map(i => `>n${i}`),
    '>b14',
    ...upTo(20)
      .slice(15)
      .map(i => `>n${i}`),
  ].join('')
  const gfa = `${ZIGZAG}\n${walk('a', chain(upTo(20)))}\n${walk('dup', twice)}`
  const bubbled = { ...zigzag, 'b14+': zigzag['n14+']! }
  const { strokes, links } = drawn(gfa, ['a#1#chr', 'dup#1#chr'], bubbled, {
    scale: 8,
  })
  const passes = (id: string) =>
    strokes(id)
      .filter(s => s.walk === 1)
      .map(s => s.pass)
  expect(passes('n5+')).toEqual([0, 1])
  expect(passes('n14+')).toEqual([0])
  expect(passes('b14+')).toEqual([1])
  const outOfBubble = 22
  expect(links(outOfBubble).map(c => c.pass)).toEqual([1])
})

// Where each node's first thread runs, without its lane offset, for two walks
// lifted round a loop of `radius` px hanging off a straight chain
function curlCentres(radius: number) {
  const curl: Record<string, NodeSegment[]> = Object.fromEntries(
    Array.from({ length: 40 }, (_, i) => {
      const t = ((i - 10) / 20) * 2 * Math.PI
      const at =
        i < 10 || i >= 30
          ? { x: i, y: 0 }
          : { x: 10 + Math.sin(t) * radius, y: radius - Math.cos(t) * radius }
      return [`c${i}+`, [at, { x: at.x + 0.01, y: at.y }]]
    }),
  )
  const ids = Array.from({ length: 40 }, (_, i) => i)
  const gfa = [
    ...ids.map(i => `S\tc${i}\tA`),
    ...ids.slice(1).map(i => `L\tc${i - 1}\t+\tc${i}\t+\t0M`),
    'L\tc39\t+\tc0\t+\t0M',
    walk('a', ids.map(i => `>c${i}`).join('')),
    walk('b', [...ids, ...ids].map(i => `>c${i}`).join('')),
  ].join('\n')
  const { strokes } = drawn(gfa, ['a#1#chr', 'b#1#chr'], curl)
  return (id: string) => {
    const [s] = strokes(id)
    const p = s!.points[0]!
    const n = s!.normals![0]!
    return { x: p.x - n.nx * s!.offsetX!, y: p.y - n.ny * s!.offsetX! }
  }
}

// Two walks lifted round a loop `across` by `out` units hanging off a straight
// chain, the second walk twice, drawn at `scale` px a unit: each node of the
// loop is one stretch of its outline
function loopDrawn(across: number, out: number, scale: number) {
  const arm = 16
  const round = 48
  const outline = Array.from({ length: round + 1 }, (_, k) => {
    const t = (k / round) * 2 * Math.PI
    return {
      x: arm + (Math.sin(t) * across) / 2,
      y: (out * (1 - Math.cos(t))) / 2,
    }
  })
  const before = Array.from({ length: arm }, (_, i) => [
    { x: i, y: 0 },
    { x: i + 1, y: 0 },
  ])
  const after = before.map(seg => seg.map(p => ({ x: p.x + arm, y: 0 })))
  const loop = outline.slice(1).map((p, k) => [outline[k]!, p])
  const segments = [...before, ...loop, ...after]
  const ids = segments.map((_, i) => i)
  const gfa = [
    ...ids.map(i => `S\tc${i}\tA`),
    ...ids.slice(1).map(i => `L\tc${i - 1}\t+\tc${i}\t+\t0M`),
    `L\tc${ids.length - 1}\t+\tc0\t+\t0M`,
    walk('a', ids.map(i => `>c${i}`).join('')),
    walk('b', [...ids, ...ids].map(i => `>c${i}`).join('')),
  ].join('\n')
  const at = Object.fromEntries(segments.map((seg, i) => [`c${i}+`, seg]))
  const loopIds = loop.map((_, k) => `c${arm + k}+`)
  return { ...drawn(gfa, ['a#1#chr', 'b#1#chr'], at, { scale }), at, loopIds }
}

const LOOPS = [0.5, 1, 2, 4].flatMap(scale => [
  { across: 8, out: 8, scale },
  { across: 6, out: 24, scale },
])

test.each(LOOPS)(
  "a walk's threads run over every node of a $across by $out loop it walks, drawn at $scale px a unit",
  ({ across, out, scale }) => {
    const { strokes, at, loopIds } = loopDrawn(across, out, scale)
    let furthest = 0
    for (const id of loopIds) {
      for (const s of strokes(id).filter(t => t.walk !== undefined)) {
        s.points.forEach((p, k) => {
          const own = at[id]![k]!
          furthest = Math.max(
            furthest,
            Math.hypot(p.x - own.x, p.y - own.y) * scale,
          )
        })
      }
    }
    expect(furthest).toBeLessThanOrEqual(bandWidthPx([1, 2]))
  },
)

test.each(LOOPS.filter(l => l.across * l.scale >= bandWidthPx([1, 2])))(
  'every thread runs round a $across by $out loop as wide as the band the way its node does, drawn at $scale px a unit',
  ({ across, out, scale }) => {
    const { strokes, at, loopIds } = loopDrawn(across, out, scale)
    for (const id of loopIds) {
      const [a, b] = at[id]!
      for (const s of strokes(id).filter(t => t.walk !== undefined)) {
        const [p, q] = s.points
        expect(
          (q!.x - p!.x) * (b!.x - a!.x) + (q!.y - p!.y) * (b!.y - a!.y),
        ).toBeGreaterThanOrEqual(-1e-9)
      }
    }
  },
)

// How far inside a loop's outline a thread's point lies, as a share of the way
// from the outline to the loop's middle: 0 on it or outside it
const insideLoop = (p: { x: number; y: number }, across: number, out: number) =>
  Math.max(
    0,
    1 - Math.hypot((p.x - 16) / (across / 2), (p.y - out / 2) / (out / 2)),
  )

test.each([
  { across: 6, out: 24, scale: 1 },
  { across: 6, out: 24, scale: 1.5 },
  { across: 12, out: 36, scale: 0.75 },
])(
  'the threads of a $across by $out loop narrower than the band, drawn at $scale px a unit, run round its sides and none along its middle',
  ({ across, out, scale }) => {
    expect(across * scale).toBeLessThan(bandWidthPx([1, 2]))
    const { strokes, loopIds } = loopDrawn(across, out, scale)
    const deepest = Math.max(
      ...loopIds.slice(8, -8).flatMap(id =>
        strokes(id)
          .filter(t => t.walk !== undefined)
          .flatMap(t => t.points.map(p => insideLoop(p, across, out))),
      ),
    )
    expect(deepest).toBeLessThan(0.5)
  },
)

test('a walk that steps a stretch out and back again keeps its band on the nodes, making no room for itself', () => {
  const ids = Array.from({ length: 24 }, (_, i) => i)
  const gfa = [
    ...ids.map(i => `S\tc${i}\tA`),
    ...ids.slice(1).map(i => `L\tc${i - 1}\t+\tc${i}\t+\t0M`),
    'L\tc23\t+\tc23\t-\t0M',
    walk('a', ids.map(i => `>c${i}`).join('')),
    walk(
      'b',
      [...ids.map(i => `>c${i}`), ...ids.toReversed().map(i => `<c${i}`)].join(
        '',
      ),
    ),
  ].join('\n')
  const at = Object.fromEntries(
    ids.map(i => [
      `c${i}+`,
      [
        { x: i * 4, y: 0 },
        { x: i * 4 + 4, y: 0 },
      ],
    ]),
  )
  const { strokes } = drawn(gfa, ['a#1#chr', 'b#1#chr'], at)
  for (const i of ids.slice(2, 14)) {
    const threads = strokes(`c${i}+`)
      .filter(t => t.walk !== undefined)
      .map(t => t.points[0]!.y)
    expect(threads).toHaveLength(3)
    expect(Math.min(...threads) + Math.max(...threads)).toBeCloseTo(0, 5)
  }
})

test("lanes keep to a loop wide enough for the band's inner thread", () => {
  const centre = curlCentres(10)
  expect(centre('c20+').y).toBeGreaterThan(15)
})

test('a lifted walk over a deletion draws one solid lane, eased as on any link', () => {
  const bent: Record<string, NodeSegment[]> = {
    ...flat,
    'v2+': [
      { x: 60, y: 0 },
      { x: 60, y: 60 },
    ],
  }
  const plain = drawn(DUP, ['ref#0#chr', 'dup#1#chr'], bent, { scale: 4 })
  const deletion = drawn(DUP, ['ref#0#chr', 'dup#1#chr'], bent, {
    scale: 4,
    deletions: [0],
  })
  const lane = (d: typeof plain) =>
    d.links(0).filter(c => c.walk === 1 && c.pass === 0)
  expect(lane(deletion)).toHaveLength(1)
  const [a] = lane(deletion)
  const [b] = lane(plain)
  expect(a!.normal).toEqual(b!.normal)
  expect(a!.endNormal).toEqual(b!.endNormal)
  expect(a!.offsetX).toBeCloseTo(b!.offsetX!)
  expect(a!.endOffsetX).toBeCloseTo(b!.endOffsetX!)
})

test('a viewport only a thread reaches still draws that thread, as an unculled build does', () => {
  const edge = 0
  const all = drawn(DUP, ['ref#0#chr', 'dup#1#chr']).links(edge)
  const outer = Math.max(...all.map(l => Math.abs(l.curves[0]!.y0)))
  const viewportBounds = { minX: 12, maxX: 18, minY: outer - 0.5, maxY: 99 }
  const culled = drawn(DUP, ['ref#0#chr', 'dup#1#chr'], flat, {
    viewportBounds,
  }).links(edge)
  expect(outer).toBeGreaterThan(1)
  expect(culled.length).toBeGreaterThan(0)
  expect(all).toEqual(expect.arrayContaining(culled))
})

test('a drag that moves a node in place redraws its threads once the version changes', () => {
  const graph = convertGFAToGraph(parseGFA(DUP))
  const spec = specOf(graph, ['ref#0#chr', 'dup#1#chr'])
  const lift = () => walkLift(graph, spec)!
  const highlight = lift()
  const nodePositions = structuredClone(flat)
  const build = (version: number, fresh = false) =>
    buildGeometry({
      axis: { scaleX: 1, scaleY: 1 },
      nodePositions,
      graph,
      nodeById: new Map(graph.nodes.map(n => [n.id, n])),
      spec,
      highlight: fresh ? lift() : highlight,
      version,
    })
  build(0)
  nodePositions['v2+']![1]!.y += 6
  expect(build(1)).toEqual(build(1, true))
})

// A box of `length` shared nodes, those past the first `plain` each followed
// by a node only one pass takes, that a duplicated walk runs twice: out of the
// box and up round a loop `reach` past its ends back to its start the first
// time, out and down the second, as the reference does. A box node is `long`. At BOX_SCALE the band is wider than the box's
// nodes are long.
const BOX_SCALE = 0.15

function duplicatedBox(length = 12, plain = 6, reach = 10, long = 3) {
  const ids: string[] = []
  const at: Record<string, NodeSegment[]> = {}
  const node = (id: string, x: number, y: number, dx = 2, dy = 0) => {
    ids.push(id)
    at[`${id}+`] = [0, 1, 2, 3].map(k => ({
      x: x + (dx * k) / 3,
      y: y + (dy * k) / 3,
    }))
  }
  const span = 10 * length
  const loop = 2 * length
  for (let i = 0; i < 6; i++) {
    node(`t${i}`, -60 + 10 * i, 0)
  }
  for (let i = 0; i < length; i++) {
    node(`s${i}`, 10 * i, 0, long)
    node(`a${i}`, 10 * i + 4, 0.6, 3)
    node(`b${i}`, 10 * i + 4, -0.6, 3)
  }
  for (let i = 0; i < loop; i++) {
    const t = (i / (loop - 1)) * Math.PI
    node(
      `u${i}`,
      span / 2 + (span / 2 + reach) * Math.cos(t),
      50 * Math.sin(t) + (reach - 2) * (1 - i / (loop - 1)),
      1,
      1,
    )
  }
  for (let i = 0; i < 8; i++) {
    node(`d${i}`, span + 10 * i, -10 * i)
  }
  const box = (alt: string) =>
    Array.from({ length }, (_, i) =>
      i < plain ? `>s${i}` : `>s${i}>${alt}${i}`,
    ).join('')
  const run = (prefix: string, n: number) =>
    Array.from({ length: n }, (_, i) => `>${prefix}${i}`).join('')
  const ref = `${run('t', 6)}${box('a')}${run('d', 8)}`
  const dup = `${run('t', 6)}${box('a')}${run('u', loop)}${box('b')}${run('d', 8)}`
  const links = new Set<string>()
  for (const w of [ref, dup]) {
    const steps = [...w.matchAll(/>(\w+)/g)].map(m => m[1]!)
    for (let i = 1; i < steps.length; i++) {
      links.add(`L\t${steps[i - 1]}\t+\t${steps[i]}\t+\t0M`)
    }
  }
  const gfa = [
    ...ids.map(id => `S\t${id}\tA`),
    ...links,
    walk('ref', ref),
    walk('dup', dup),
  ].join('\n')
  return { gfa, at }
}

test('a lane slides across a link by no more than half the link', () => {
  const { gfa, at } = duplicatedBox()
  const { batch } = drawn(gfa, ['ref#1#chr', 'dup#1#chr'], at, {
    scale: BOX_SCALE,
  })
  for (const lane of batch.edgeCurves) {
    const { normal, endNormal, offsetX = 0, endOffsetX = 0 } = lane
    if (!normal || !endNormal) {
      continue
    }
    const first = lane.curves[0]!
    const last = lane.curves.at(-1)!
    const slide = Math.hypot(
      endNormal.nx * endOffsetX - normal.nx * offsetX,
      endNormal.ny * endOffsetX - normal.ny * offsetX,
    )
    const along = Math.hypot(
      last.x1 - endNormal.nx * endOffsetX - (first.x0 - normal.nx * offsetX),
      last.y1 - endNormal.ny * endOffsetX - (first.y0 - normal.ny * offsetX),
    )
    expect(slide * BOX_SCALE).toBeLessThanOrEqual(0.5 + (along * BOX_SCALE) / 2)
  }
})

test("a thread runs the way its walk does, even round a hairpin's inside", () => {
  const { gfa, at } = duplicatedBox()
  const { batch } = drawn(gfa, ['ref#1#chr', 'dup#1#chr'], at, {
    scale: BOX_SCALE,
  })
  for (const s of batch.nodeStrokes) {
    const normals = s.normals
    if (s.walk === undefined || !normals) {
      continue
    }
    const offsets = s.offsets ?? s.points.map(() => s.offsetX!)
    const centre = s.points.map((p, k) => ({
      x: p.x - normals[k]!.nx * offsets[k]!,
      y: p.y - normals[k]!.ny * offsets[k]!,
    }))
    for (let k = 1; k < s.points.length; k++) {
      const along =
        (s.points[k]!.x - s.points[k - 1]!.x) *
          (centre[k]!.x - centre[k - 1]!.x) +
        (s.points[k]!.y - s.points[k - 1]!.y) *
          (centre[k]!.y - centre[k - 1]!.y)
      expect(along).toBeGreaterThanOrEqual(-1e-9)
    }
  }
})

test('a thread steps along a node no more than twice as far as the node does', () => {
  const { gfa, at } = duplicatedBox()
  const { batch } = drawn(gfa, ['dup#1#chr', 'ref#1#chr'], at, {
    scale: BOX_SCALE,
  })
  const step = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.hypot(b.x - a.x, b.y - a.y)
  for (const [id, run] of batch.nodeStrokeRuns) {
    const own = at[id]!
    for (const s of batch.nodeStrokes.slice(run.start, run.start + run.count)) {
      for (let k = 1; k < s.points.length; k++) {
        const drawnPx = step(s.points[k - 1]!, s.points[k]!) * BOX_SCALE
        expect(drawnPx).toBeLessThan(
          2 * step(own[k - 1]!, own[k]!) * BOX_SCALE + 1,
        )
      }
    }
  }
})

test('every visit a walk makes to a node gets a frame at every point', () => {
  const { gfa, at } = duplicatedBox(60, 50, 2, 9)
  const graph = convertGFAToGraph(parseGFA(gfa))
  const { walks } = walkLift(graph, specOf(graph, ['dup#1#chr', 'ref#1#chr']))!
  const { lines } = liftLanes(walks, at, 1, 1)
  walks.forEach((lifted, w) => {
    for (const [id, passes] of lifted.passes) {
      for (let visit = 0; visit < passes; visit++) {
        const frame = lines.frames.get(id)![w]![visit]!
        at[id]!.forEach((_, k) => {
          expect(frame.normals[k]).toBeDefined()
          expect(frame.shifts[k]).toBeDefined()
        })
      }
    }
  })
})

// Walk a runs a long node in from the left, b a long node up from below, and
// both carry on along the same short nodes; b runs its last two twice, so the
// lift draws threads
function joinFromBelow() {
  const at: Record<string, NodeSegment[]> = {
    'P+': [
      { x: -200, y: 0 },
      { x: -1, y: 0 },
    ],
    'R+': [
      { x: 0, y: 200 },
      { x: 0, y: 1 },
    ],
  }
  const ids = Array.from({ length: 40 }, (_, i) => `s${i}`)
  ids.forEach((id, i) => {
    at[`${id}+`] = [
      { x: i, y: 0 },
      { x: i + 0.5, y: 0 },
    ]
  })
  const path = ids.map(id => `>${id}`).join('')
  const gfa = [
    'S\tP\tA',
    'S\tR\tA',
    ...ids.map(id => `S\t${id}\tA`),
    'L\tP\t+\ts0\t+\t0M',
    'L\tR\t+\ts0\t+\t0M',
    ...ids.slice(1).map((id, i) => `L\t${ids[i]}\t+\t${id}\t+\t0M`),
    'L\ts39\t+\ts38\t+\t0M',
    walk('a', `>P${path}`),
    walk('b', `>R${path}>s38>s39`),
  ].join('\n')
  return { gfa, at }
}

test('a walk joining from another side frames the shared nodes as it would alone, at any zoom', () => {
  const { gfa, at } = joinFromBelow()
  const graph = convertGFAToGraph(parseGFA(gfa))
  const lift = (names: string[]) => walkLift(graph, specOf(graph, names))!.walks
  for (const worldPerPx of [1, 0.25, 1 / 16]) {
    const joint = liftLanes(lift(['a#1#chr', 'b#1#chr']), at, 1, worldPerPx)
    const alone = liftLanes(lift(['b#1#chr', 'a#1#chr']), at, 1, worldPerPx)
    for (const id of ['s0+', 's1+', 's2+']) {
      const mine = joint.lines.frames.get(id)![1]![0]!
      const own = alone.lines.frames.get(id)![0]![0]!
      at[id]!.forEach((_, k) => {
        const m = mine.normals[k]!
        const o = own.normals[k]!
        expect(Math.abs(m.nx * o.nx + m.ny * o.ny)).toBeGreaterThan(0.999)
        expect(mine.shifts[k]!.dx).toBeCloseTo(own.shifts[k]!.dx, 6)
        expect(mine.shifts[k]!.dy).toBeCloseTo(own.shifts[k]!.dy, 6)
      })
    }
  }
})

test('flat lanes of walks that never repeat share one normal at each node', () => {
  const round = `${chain(upTo(14))}>b14${chain([15, 16])}`
  const gfa = `${ZIGZAG}\n${walk('a', chain(upTo(20)))}\n${walk('b', round)}`
  const bubbled = { ...zigzag, 'b14+': zigzag['n14+']! }
  const { batch } = drawn(gfa, ['a#1#chr', 'b#1#chr'], bubbled)
  for (const [, run] of batch.nodeStrokeRuns) {
    const strokes = batch.nodeStrokes.slice(run.start, run.start + run.count)
    for (const s of strokes) {
      expect(s.normals).toEqual(strokes[0]!.normals)
    }
  }
})

test('a walk that never repeats, lifted beside one that does, joins each link to its lane where the lane is shifted onto the smoothed walk', () => {
  const gfa = `${ZIGZAG}\n${walk('a', chain(upTo(20)))}\n${walk('b', chain([...upTo(10), ...upTo(20)]))}`
  const { highlight, strokes, links } = drawn(
    gfa,
    ['a#1#chr', 'b#1#chr'],
    zigzag,
  )
  expect(highlight.walks[0]!.mostPasses).toBe(1)
  const laneOf = (id: string) => strokes(id).find(s => s.walk === 0)!
  const shifted = (id: string) => {
    const lane = laneOf(id)
    return lane.points.some((p, k) => {
      const n = lane.normals![k]!
      const own = zigzag[id]![k]!
      return (
        Math.hypot(
          p.x - n.nx * lane.offsetX! - own.x,
          p.y - n.ny * lane.offsetX! - own.y,
        ) > 0.1
      )
    })
  }
  const graph = convertGFAToGraph(parseGFA(gfa))
  const ids = upTo(8).map(i => `n${i + 6}+`)
  expect(ids.some(shifted)).toBe(true)
  for (let k = 1; k < ids.length; k++) {
    const from = ids[k - 1]!
    const to = ids[k]!
    const edge = graph.edges.findIndex(e => e.from === from && e.to === to)
    const lane = links(edge).find(c => c.walk === 0)!
    const leaves = laneOf(from).points.at(-1)!
    const enters = laneOf(to).points[0]!
    expect(lane.curves[0]!.x0).toBeCloseTo(leaves.x, 6)
    expect(lane.curves[0]!.y0).toBeCloseTo(leaves.y, 6)
    expect(lane.curves.at(-1)!.x1).toBeCloseTo(enters.x, 6)
    expect(lane.curves.at(-1)!.y1).toBeCloseTo(enters.y, 6)
  }
})

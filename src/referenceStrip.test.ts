// @vitest-environment jsdom

import { gfaGraph } from './gfa/gfaTables'
import { RAMP_PIECE_DEG } from './referenceRampCss'
import {
  drawReferenceStrip,
  litOutline,
  nodeAnchor,
  referenceStripBlocks,
  referenceStripPx,
  stripBand,
  stripBlockAt,
  stripFadedShown,
  stripLabels,
  stripLineBand,
  stripLines,
  stripPixels,
  stripRows,
} from './referenceStrip'
import { abgrToCssRgba, packAbgr, packHsl } from './renderer/colorBits'
import { recordingCanvas } from './renderer/recordingCanvas'
import { drawnSpec } from './renderer/specFixtures.fixture'

import type { Graph, GraphNode } from './types'

function node(id: string, start: number, length: number, rank: number) {
  return {
    id,
    name: id,
    length,
    depth: 1,
    stable: { refName: 'chr1', start, rank },
  } satisfies GraphNode
}

// b and c are listed out of order, and x is an allele over b
const graph: Graph = {
  name: 'g',
  nodes: [
    node('a', 1000, 100, 0),
    node('c', 1150, 50, 0),
    node('b', 1100, 50, 0),
    node('x', 0, 40, 1),
  ],
  edges: [
    { from: 'a', to: 'b' },
    { from: 'b', to: 'c' },
    { from: 'a', to: 'x' },
    { from: 'x', to: 'c' },
  ],
}

const plain = drawnSpec(graph)
const byPosition = drawnSpec(graph, {
  nodes: { encoding: { color: { field: 'position' } } },
  data: { region: 'chr1:1000-1200' },
})

test('the strip is the backbone in bp order, painted the hue of its node', () => {
  const blocks = referenceStripBlocks(graph, { spec: byPosition })
  expect(blocks.map(b => [b.node, b.bp0, b.bp1])).toEqual([
    ['a', 1000, 1100],
    ['b', 1100, 1150],
    ['c', 1150, 1200],
  ])
  // a's midpoint is a quarter along the ramp: hue 75
  expect(blocks[0]!.colors).toEqual(['rgba(172,217,38,1)'])
  expect(new Set(blocks.map(b => b.colors[0])).size).toBe(3)
})

// A reference node the window's ramp spans drew as one block in the hue of
// its middle, as the graph drew it
test('a block the ramp spans is painted in pieces, each the hue of its own middle, in whole pixels that abut', () => {
  const blocks = referenceStripBlocks(graph, { spec: byPosition })
  const a = blocks[0]!
  expect(a.pieces).toHaveLength(150 / RAMP_PIECE_DEG)
  a.pieces!.forEach((piece, k) => {
    const mid = 1000 + ((piece.from + piece.to) / 2) * 100
    expect(piece.colors).toEqual([
      abgrToCssRgba(packHsl(((mid - 1000) / 200) * 300, 0.7, 0.5)),
    ])
    expect(piece.from).toBeCloseTo(k / a.pieces!.length)
  })
  const [pixel] = stripPixels(blocks, { scale: 2, translateX: -2000 }, 400, 2)
  expect(pixel!.pieces![0]!.x0).toBe(pixel!.x0)
  expect(pixel!.pieces!.at(-1)!.x1).toBe(pixel!.x1)
  pixel!.pieces!.slice(1).forEach((piece, k) => {
    expect(piece.x0).toBe(pixel!.pieces![k]!.x1)
    expect(piece.x0 * 2).toBe(Math.round(piece.x0 * 2))
  })
})

test('a lane coloured by reference position cuts its row of a block where the lane is cut, and the other rows keep their one colour', () => {
  const lane = packAbgr(10, 20, 30, 255)
  const other = packAbgr(40, 50, 60, 255)
  const cut = [
    { from: 0, to: 0.5, color: packAbgr(1, 2, 3, 255) },
    { from: 0.5, to: 1, color: packAbgr(4, 5, 6, 255) },
  ]
  const [a] = referenceStripBlocks(graph, {
    spec: byPosition,
    walks: [
      { colors: new Map([['a', lane]]), rampColors: new Map([['a', cut]]) },
      { colors: new Map([['a', other]]) },
    ],
  })
  expect(a!.pieces).toEqual([
    {
      from: 0,
      to: 0.5,
      colors: [abgrToCssRgba(cut[0]!.color), abgrToCssRgba(other)],
    },
    {
      from: 0.5,
      to: 1,
      colors: [abgrToCssRgba(cut[1]!.color), abgrToCssRgba(other)],
    },
  ])
})

test('under lifted walks a block is a row per walk in its lane, pale where the walk skips it', () => {
  const ref = packAbgr(10, 20, 30, 255)
  const hap = packAbgr(40, 50, 60, 255)
  const blocks = referenceStripBlocks(graph, {
    spec: plain,
    walks: [
      { colors: new Map(['a', 'b', 'c'].map(id => [id, ref])) },
      { colors: new Map(['a', 'x', 'c'].map(id => [id, hap])) },
    ],
  })
  const pale: unknown = expect.stringMatching(/^rgba\(160,160,160,0\.3/)
  expect(blocks.map(b => b.colors)).toEqual([
    ['rgba(10,20,30,1)', 'rgba(40,50,60,1)'],
    ['rgba(10,20,30,1)', pale],
    ['rgba(10,20,30,1)', 'rgba(40,50,60,1)'],
  ])
  expect(blocks.map(b => b.faded)).toEqual([false, true, false])
  // strip.walks.show false: one row, the band in the nodes' own colours
  const bandOnly = referenceStripBlocks(graph, {
    spec: drawnSpec(graph, {
      nodes: { encoding: { color: { field: 'position' } } },
      data: { region: 'chr1:1000-1200' },
      strip: { walks: { show: false } },
    }),
    walks: [
      { colors: new Map(['a', 'b', 'c'].map(id => [id, ref])) },
      { colors: new Map(['a', 'x', 'c'].map(id => [id, hap])) },
    ],
  })
  const unlifted = referenceStripBlocks(graph, { spec: byPosition })
  expect(bandOnly.map(b => b.colors)).toEqual(unlifted.map(b => b.colors))
  expect(bandOnly.map(b => b.faded)).toEqual([false, false, false])
  expect(stripRows(bandOnly)).toBe(1)
  expect(stripLines(bandOnly)).toBe(0)
})

test("under threads.mark 'line' a block keeps its ramp band and carries each walk's line, none where the walk skips it", () => {
  const ref = packAbgr(10, 20, 30, 255)
  const hap = packAbgr(40, 50, 60, 255)
  const walks = [
    { colors: new Map(['a', 'b', 'c'].map(id => [id, ref])) },
    { colors: new Map(['a', 'x', 'c'].map(id => [id, hap])) },
  ]
  const lined = drawnSpec(graph, {
    nodes: { encoding: { color: { field: 'position' } } },
    data: { region: 'chr1:1000-1200' },
    threads: { mark: 'line' },
  })
  const blocks = referenceStripBlocks(graph, { spec: lined, walks })
  const unlifted = referenceStripBlocks(graph, { spec: byPosition })
  expect(blocks.map(b => b.colors)).toEqual(unlifted.map(b => b.colors))
  expect(blocks.map(b => b.pieces)).toEqual(unlifted.map(b => b.pieces))
  expect(blocks.map(b => b.lines)).toEqual([
    ['rgba(10,20,30,1)', 'rgba(40,50,60,1)'],
    ['rgba(10,20,30,1)', undefined],
    ['rgba(10,20,30,1)', 'rgba(40,50,60,1)'],
  ])
  expect(blocks.map(b => b.faded)).toEqual([false, false, false])
  expect(stripRows(blocks)).toBe(1)
  expect(stripLines(blocks)).toBe(2)
  // the band's 12 px, then a 15 px row per walk, its 3 px line in the
  // middle, as tall as the walk's 11 px label and the box 2 px round it
  expect(referenceStripPx(1, { lines: 2 })).toBe(42)
  expect([0, 1].map(line => stripLineBand(line, 1))).toEqual([
    [18, 21],
    [33, 36],
  ])
  // strip.walks.show false: the band alone, 12 px, with no line under it
  const bandOnly = referenceStripBlocks(graph, {
    spec: drawnSpec(graph, {
      nodes: { encoding: { color: { field: 'position' } } },
      data: { region: 'chr1:1000-1200' },
      threads: { mark: 'line' },
      strip: { walks: { show: false } },
    }),
    walks,
  })
  expect(bandOnly.map(b => b.colors)).toEqual(unlifted.map(b => b.colors))
  expect(bandOnly.map(b => b.pieces)).toEqual(unlifted.map(b => b.pieces))
  expect(bandOnly.map(b => b.lines)).toEqual([[], [], []])
  expect(stripRows(bandOnly)).toBe(1)
  expect(stripLines(bandOnly)).toBe(0)
})

test("a walk's line is drawn unstaggered under the band's tiers, and broken where the walk skips a block", () => {
  const rects: number[][] = []
  const ctx = recordingCanvas().canvas.getContext('2d')!
  ctx.fillRect = (x: number, y: number, w: number, h: number) => {
    rects.push([x, y, w, h])
  }
  drawReferenceStrip(
    ctx,
    [
      {
        node: 'a',
        bp0: 0,
        bp1: 50,
        colors: ['#111'],
        faded: false,
        lines: ['#a00', '#0a0'],
      },
      {
        node: 'b',
        bp0: 50,
        bp1: 100,
        colors: ['#222'],
        faded: false,
        lines: ['#a00', undefined],
      },
    ],
    { scale: 1, translateX: 0 },
    { width: 200 },
  )
  expect(rects).toEqual([
    [0, 0, 50, 6],
    [0, 18, 50, 3],
    [0, 33, 50, 3],
    [50, 6, 50, 6],
    [50, 18, 50, 3],
  ])
})

test("each walk's line is labelled at its left end in its colour over a box of the paper's colour, by its label or else its sample, and a label with no room is left out", () => {
  const texts: [string, string, number, number][] = []
  const ctx = recordingCanvas().canvas.getContext('2d')!
  Object.assign(ctx, {
    save: () => {},
    restore: () => {},
    font: '',
    textAlign: '',
    textBaseline: '',
    measureText: (text: string) => ({ width: text.length * 6 }),
    fillRect: (x: number, y: number, w: number, h: number) => {
      if (ctx.fillStyle === '#ffffff') {
        texts.push(['box', `${w}x${h}`, x, y])
      }
    },
    fillText: (text: string, x: number, y: number) => {
      texts.push([ctx.fillStyle as string, text, x, y])
    },
  })
  const labels = stripLabels([
    { name: 'C57BL_6J_T2T#1#chr9', label: 'C57BL/6J' },
    { name: 'DBA_2J#1#chr9' },
  ])
  expect(labels).toEqual(['C57BL/6J', 'DBA_2J'])
  const blocks = [
    {
      node: 'a',
      bp0: 0,
      bp1: 100,
      colors: ['#111'],
      faded: false,
      lines: ['#a00', '#0a0'],
    },
  ]
  const frame = { scale: 1, translateX: 0 }
  drawReferenceStrip(ctx, blocks, frame, { width: 200, labels })
  expect(texts).toEqual([
    ['box', '52x15', 2, 12],
    ['#a00', 'C57BL/6J', 4, 19.5],
    ['box', '40x15', 2, 27],
    ['#0a0', 'DBA_2J', 4, 34.5],
  ])
  texts.length = 0
  drawReferenceStrip(ctx, blocks, frame, { width: 50, labels })
  expect(texts.map(([, text]) => text)).toEqual(['40x15', 'DBA_2J'])
})

test("under threads.mark 'line' the reference's band is labelled at its left end in #555 over a box of the paper's colour, under the first line's box", () => {
  const texts: [string, string, number, number][] = []
  const ctx = recordingCanvas().canvas.getContext('2d')!
  Object.assign(ctx, {
    save: () => {},
    restore: () => {},
    font: '',
    textAlign: '',
    textBaseline: '',
    measureText: (text: string) => ({ width: text.length * 6 }),
    fillRect: (x: number, y: number, w: number, h: number) => {
      if (ctx.fillStyle === '#ffffff') {
        texts.push(['box', `${w}x${h}`, x, y])
      }
    },
    fillText: (text: string, x: number, y: number) => {
      texts.push([ctx.fillStyle as string, text, x, y])
    },
  })
  const block = {
    node: 'a',
    bp0: 0,
    bp1: 100,
    colors: ['#111'],
    faded: false,
  }
  const frame = { scale: 1, translateX: 0 }
  drawReferenceStrip(ctx, [{ ...block, lines: ['#a00'] }], frame, {
    width: 200,
    labels: ['C57BL/6J'],
    referenceLabel: 'GRCm39',
  })
  expect(texts).toEqual([
    ['box', '40x15', 2, -1.5],
    ['#555', 'GRCm39', 4, 6],
    ['box', '52x15', 2, 12],
    ['#a00', 'C57BL/6J', 4, 19.5],
  ])
  // under strip.walks.show false, the band is labelled with no line under it
  texts.length = 0
  drawReferenceStrip(ctx, [{ ...block, lines: [] }], frame, {
    width: 200,
    labels: ['C57BL/6J'],
    referenceLabel: 'GRCm39',
  })
  expect(texts).toEqual([
    ['box', '40x15', 2, -1.5],
    ['#555', 'GRCm39', 4, 6],
  ])
  // with no lifted walk drawn as a line, the band is not labelled
  texts.length = 0
  drawReferenceStrip(ctx, [block], frame, {
    width: 200,
    referenceLabel: 'GRCm39',
  })
  expect(texts).toEqual([])
})

test('blocks fill whole pixels, none shared, so neighbours leave no seam', () => {
  const blocks = [
    { node: 'a', bp0: 0, bp1: 10.3, colors: ['a'], faded: false },
    { node: 's', bp0: 10.3, bp1: 10.4, colors: ['s'], faded: true },
    { node: 't', bp0: 10.4, bp1: 10.5, colors: ['t'], faded: true },
    { node: 'b', bp0: 10.5, bp1: 20, colors: ['b'], faded: false },
  ]
  const px = stripPixels(blocks, { scale: 1, translateX: 0 }, 100, 1)
  // s takes its pixel from b, and t, sharing it, is not drawn
  // and, 7 px apiece on average, they draw as one band rather than in tiers
  expect(px).toEqual([
    { colors: ['a'], x0: 0, x1: 10 },
    { colors: ['s'], x0: 10, x1: 11 },
    { colors: ['b'], x0: 11, x1: 20 },
  ])
  // at dpr 2, edges land on half css px
  expect(
    stripPixels(blocks.slice(0, 1), { scale: 1, translateX: 0 }, 100, 2),
  ).toEqual([{ colors: ['a'], x0: 0, x1: 10.5 }])
  // reversed, b is leftmost
  expect(
    stripPixels(blocks, { scale: -1, translateX: 20 }, 100, 1).map(
      p => p.colors[0],
    ),
  ).toEqual(['b', 't', 'a'])
})

test('blocks wide enough to read one by one alternate tiers where they touch', () => {
  const blocks = [
    { node: 'a', bp0: 0, bp1: 20, colors: ['a'], faded: false },
    { node: 'b', bp0: 20, bp1: 40, colors: ['b'], faded: false },
    { node: 'c', bp0: 40, bp1: 60, colors: ['c'], faded: false },
    { node: 'd', bp0: 70, bp1: 90, colors: ['d'], faded: false },
  ]
  expect(
    stripPixels(blocks, { scale: 1, translateX: 0 }, 100, 1).map(p => p.tier),
  ).toEqual([0, 1, 0, 0])
  // strip.collapsed: one band, however wide the blocks
  expect(
    stripPixels(blocks, { scale: 1, translateX: 0 }, 100, 1, {
      collapsed: true,
    }).map(p => p.tier),
  ).toEqual([undefined, undefined, undefined, undefined])
  // a cut whose fold picked a site a column splits its reference at each site
  // kept, and draws it as one band (HPRC chr8 whole drew 116 blocks in tiers)
  expect(
    stripPixels(
      blocks.map(b => ({ ...b, unstaggered: true as const })),
      { scale: 1, translateX: 0 },
      100,
      1,
    ).map(p => p.tier),
  ).toEqual([undefined, undefined, undefined, undefined])
})

test('a cut whose fold picked marks its strip blocks unstaggered, and one it did not does not', () => {
  const cut = gfaGraph(
    [
      'S\ta\t*\tLN:i:20\tSN:Z:chr\tSO:i:0\tSR:i:0',
      'S\tb\t*\tLN:i:20\tSN:Z:chr\tSO:i:20\tSR:i:0',
      'L\ta\t+\tb\t+\t0M',
    ].join('\n'),
  )
  const spec = drawnSpec(cut)
  const unstaggered = (g: Graph) =>
    referenceStripBlocks(g, { spec }).map(b => b.unstaggered)
  expect(unstaggered(cut)).toEqual([undefined, undefined])
  expect(
    unstaggered({ ...cut, variantFold: { belowBp: 10, columnBp: 12 } }),
  ).toEqual([true, true])
  expect(unstaggered({ ...cut, variantFold: { belowBp: 10 } })).toEqual([
    undefined,
    undefined,
  ])
})

test('under lifted walks each walk keeps a row of its own, staggered within it, and the strip grows a row a walk past the first', () => {
  expect([1, 2, 3].map(rows => referenceStripPx(rows))).toEqual([12, 16, 24])
  // one strip: two tiers of 6 px, as before walks were lifted
  expect([0, 1].map(tier => stripBand(0, 1, tier))).toEqual([
    [0, 6],
    [6, 12],
  ])
  // two walks: rows of 8 px, each in two tiers of 4 px, so neither walk's
  // tier runs into the other walk's row
  expect(
    [0, 1].flatMap(row => [0, 1].map(tier => stripBand(row, 2, tier))),
  ).toEqual([
    [0, 4],
    [4, 8],
    [8, 12],
    [12, 16],
  ])
  // blocks too narrow to stagger: each walk's whole row
  expect([0, 1].map(row => stripBand(row, 2, undefined))).toEqual([
    [0, 8],
    [8, 16],
  ])
})

test("the strip draws each walk's row in the tier of each block, so every row steps where blocks touch", () => {
  const recorded = recordingCanvas()
  const rects: number[][] = []
  const ctx = recorded.canvas.getContext('2d')!
  ctx.fillRect = (x: number, y: number, w: number, h: number) => {
    rects.push([x, y, w, h])
  }
  drawReferenceStrip(
    ctx,
    [
      { node: 'a', bp0: 0, bp1: 50, colors: ['#111', '#222'], faded: false },
      { node: 'b', bp0: 50, bp1: 100, colors: ['#333', '#444'], faded: false },
    ],
    { scale: 1, translateX: 0 },
    { width: 200 },
  )
  expect(rects).toEqual([
    [0, 0, 50, 4],
    [0, 8, 50, 4],
    [50, 4, 50, 4],
    [50, 12, 50, 4],
  ])
})

test('a block is hit where the linear view places its bp', () => {
  const blocks = referenceStripBlocks(graph, { spec: plain })
  const frame = { scale: 0.5, translateX: -500 }
  expect(stripBlockAt(blocks, frame, 25, 4)).toBe('a')
  expect(stripBlockAt(blocks, frame, 60, 4)).toBe('b')
  expect(stripBlockAt(blocks, frame, 25, 40)).toBeUndefined()
  // reversed, the strip runs right to left
  const reversed = { scale: -0.5, translateX: 600 }
  expect(stripBlockAt(blocks, reversed, 75, 4)).toBe('a')
  // under two lifted walks the strip is 16 px tall, and hit to its foot
  const twoRows = blocks.map(b => ({ ...b, colors: [...b.colors, '#000'] }))
  expect(stripBlockAt(twoRows, frame, 25, 15)).toBe('a')
  expect(stripBlockAt(blocks, frame, 25, 15)).toBeUndefined()
})

test('pale is shown only while a pale block is inside the window', () => {
  const blocks = referenceStripBlocks(graph, {
    spec: plain,
    walks: [{ colors: new Map(['a', 'c'].map(id => [id, 0])) }],
  })
  // bp 1000 to 1100, which a fills, with b starting on its right edge
  expect(stripFadedShown(blocks, { scale: 1, translateX: -1000 }, 100)).toBe(
    false,
  )
  expect(stripFadedShown(blocks, { scale: 1, translateX: -1050 }, 100)).toBe(
    true,
  )
  // reversed, bp 1100 to 1200 runs right to left
  expect(stripFadedShown(blocks, { scale: -1, translateX: 1200 }, 100)).toBe(
    true,
  )
  expect(stripFadedShown(blocks, { scale: -1, translateX: 1100 }, 100)).toBe(
    false,
  )
})

describe('a lit span is outlined as far as the strip shows it', () => {
  const xs = (lines: { x: number }[][]) => lines.map(line => line.map(p => p.x))

  test('inside the pane, a closed box', () => {
    expect(xs(litOutline([50, 80], 200))).toEqual([[50, 50, 80, 80, 50]])
  })

  test('a point is a box the least width, round it', () => {
    expect(xs(litOutline([50, 50], 200))).toEqual([
      [48.5, 48.5, 51.5, 51.5, 48.5],
    ])
  })

  test('cut by the right edge, open there, its top and bottom running to the edge', () => {
    expect(xs(litOutline([150, 260], 200))).toEqual([
      [150, 150, 200],
      [200, 150],
    ])
  })

  test('cut by the left edge, open there', () => {
    expect(xs(litOutline([-40, 30], 200))).toEqual([[0, 30, 30, 0]])
  })

  test('cut by both, its top and bottom alone', () => {
    expect(xs(litOutline([-40, 260], 200))).toEqual([
      [0, 200],
      [200, 0],
    ])
  })

  test('wholly past an edge, nothing', () => {
    expect(litOutline([300, 400], 200)).toEqual([])
    expect(litOutline([-90, -10], 200)).toEqual([])
  })
})

describe('the strip draws its blocks and the lit outline, and nothing at its ends', () => {
  const frame = { scale: 1, translateX: 0 }
  const strip = (
    bp0: number,
    bp1: number,
    lit?: { start: number; end: number },
  ) => {
    const recorded = recordingCanvas()
    drawReferenceStrip(
      recorded.canvas.getContext('2d')!,
      [{ node: 'a', bp0, bp1, colors: ['#ff0000'], faded: false }],
      frame,
      { width: 200, ...(lit ? { lit } : {}) },
    )
    return recorded
  }

  test('a backbone running on past both edges of the pane gets no mark at either end', () => {
    const { fills, points, clears } = strip(-100, 300)
    expect(fills).toEqual([])
    expect(points).toEqual([])
    expect(clears()).toBe(1)
  })

  test("a span cut by the edge stops at it, open there, in the strip's ink", () => {
    const { strokes, points } = strip(0, 300, { start: 150, end: 280 })
    expect(strokes).toEqual(['#18181c'])
    expect(points.slice(-5).map(p => p.x)).toEqual([150, 150, 200, 200, 150])
  })

  test('a span past the edge is not outlined', () => {
    expect(strip(0, 300, { start: 250, end: 280 }).points).toEqual([])
  })
})

test('a node is anchored at the middle of its polyline', () => {
  const points = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 20, y: 5 },
  ]
  expect(nodeAnchor(points, p => ({ x: p.x * 2, y: p.y + 1 }))).toEqual({
    x: 20,
    y: 1,
  })
  expect(nodeAnchor(undefined, p => p)).toBeUndefined()
})

test('a node of two points, or any even number, is anchored between its middle two', () => {
  const points = [
    { x: 0, y: 0 },
    { x: 10, y: 4 },
    { x: 20, y: 4 },
    { x: 30, y: 0 },
  ]
  expect(nodeAnchor(points.slice(0, 2), p => p)).toEqual({ x: 5, y: 2 })
  expect(nodeAnchor(points, p => p)).toEqual({ x: 15, y: 4 })
  expect(nodeAnchor([], p => p)).toBeUndefined()
})

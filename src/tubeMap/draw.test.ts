import fs from 'fs'
import path from 'path'

import { isOffReference } from '../anchoredNodes'
import { parseGaf } from '../gaf/parseGaf'
import { parseGFA } from '../gfa-core/index'
import { convertGFAToGraph } from '../gfa/gfaConverter'
import { formatBp } from '../graphLabels'
import { tubeMapLayout } from '../layout/tubeMapLayout'
import { anchorGraph } from '../pathAnchoring'
import {
  backwardsHeadInk,
  backwardsHeads,
  drawTubeMap,
  drawTubeMapHighlight,
  drawsBackwardsHeads,
  lengthCaption,
  parsePath,
  trackColors,
  tubeMapMismatchAt,
  tubeMapPicture,
  tubeMapTrackAt,
} from './draw'
import { FORWARD_READ_COLORS, REVERSE_READ_COLORS } from './reads'

import type { ResolvedGraphSpec } from '../grammar/spec'
import type { TubeMapContext, TubeMapPicture } from './draw'

const dir = path.join(__dirname, '../../test_data/cactus')
const GFA = fs.readFileSync(path.join(dir, 'cactus_240_280.gfa'), 'utf8')
const GAF = fs.readFileSync(path.join(dir, 'cactus_240_280.gaf'), 'utf8')

function drawing() {
  const graph = anchorGraph(convertGFAToGraph(parseGFA(GFA)), 'ref')
  return tubeMapLayout({ ...graph, reads: parseGaf(GAF) })!.tubeMap!
}

test('a haplotype takes its path colour and a read its strand palette', () => {
  const { layout, pathColors } = drawing()
  const colors = trackColors(layout, pathColors)
  for (const track of layout.tracks) {
    const palette = track.is_reverse ? REVERSE_READ_COLORS : FORWARD_READ_COLORS
    expect(colors.get(track.id)).toBe(
      track.type === 'read'
        ? palette[track.id % palette.length]
        : pathColors[track.id],
    )
  }
})

test('every shape is filled from the colour of the track it names', () => {
  const tubeMap = {
    ...drawing(),
    pathColors: ['#000001', '#000002', '#000003'],
  }
  const { layout } = tubeMap
  const colors = trackColors(layout, tubeMap.pathColors)
  const [haplotypes, reads] = tubeMapPicture(tubeMap).layers
  const fills = (type: string) =>
    [...layout.shapes.rectangles, ...layout.shapes.verticalRectangles]
      .filter(r => r.type === type)
      .map(r => colors.get(r.id))
  expect(haplotypes!.rects.map(r => r.color)).toEqual(fills('haplotype'))
  expect(reads!.rects.map(r => r.color)).toEqual(fills('read'))
  expect(haplotypes!.shapes.length).toBeGreaterThan(0)
  for (const shape of haplotypes!.shapes) {
    expect(shape.color).toBe(tubeMap.pathColors[shape.id])
  }
  const readPalette = [...FORWARD_READ_COLORS, ...REVERSE_READ_COLORS]
  expect(reads!.shapes.length).toBeGreaterThan(0)
  for (const shape of reads!.shapes) {
    expect(readPalette).toContain(shape.color)
  }
})

const identity = { x: (t: number) => t, y: (t: number) => t, yScale: 1 }

function middle(r: { x0: number; x1: number; y0: number; y1: number }) {
  return [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2] as const
}

test('the pointer names the tube it is over, a read before the tube under it', () => {
  const picture = tubeMapPicture(drawing())
  const [haplotypes, reads] = picture.layers
  const over =
    (px: number, py: number) =>
    (r: NonNullable<typeof reads>['rects'][number]) =>
      r.x0 <= px && px <= r.x1 && r.y0 <= py && py <= r.y1
  const [rx, ry] = middle(reads!.rects[0]!)
  const read = tubeMapTrackAt(picture, identity, rx, ry)
  expect(reads!.rects.some(r => r.id === read && over(rx, ry)(r))).toBe(true)
  const tube = haplotypes!.rects.find(
    h => !reads!.rects.some(over(...middle(h))),
  )!
  expect(tubeMapTrackAt(picture, identity, ...middle(tube))).toBe(tube.id)
  expect(tubeMapTrackAt(picture, identity, -1e6, -1e6)).toBeUndefined()
})

test('the pointer finds a mismatch mark while the marks are drawn', () => {
  const picture = tubeMapPicture(drawing())
  const mark = picture.mismatches.find(m => m.kind === 'substitution')!
  expect(mark).toBeDefined()
  const at = [(mark.x0 + mark.x1) / 2, mark.y + mark.height / 2] as const
  expect(tubeMapMismatchAt(picture, identity, ...at)).toMatchObject({
    kind: 'substitution',
    readId: mark.readId,
  })
  const squeezed = { ...identity, yScale: 0.1 }
  expect(tubeMapMismatchAt(picture, squeezed, ...at)).toBeUndefined()
})

// every stroke's colour, from a context that accepts any other call
function strokeRecorder() {
  const strokes: string[] = []
  const state: Record<string, unknown> = {}
  const ctx = new Proxy(state, {
    get: (target, key: string) =>
      key === 'stroke'
        ? () => strokes.push(String(target.strokeStyle))
        : key === 'measureText'
          ? () => ({ width: 0 })
          : key in target
            ? target[key]
            : () => {},
    set: (target, key: string, value) => {
      target[key] = value
      return true
    },
  }) as unknown as CanvasRenderingContext2D
  return { ctx, strokes }
}

test('a hover layer outlines the lit box alone, as the full drawing does', () => {
  const picture = tubeMapPicture(drawing())
  const frame = {
    ...identity,
    width: 1e6,
    highlightNode: picture.nodes[0]!.name,
  }
  const full = strokeRecorder()
  drawTubeMap(full.ctx, picture, frame)
  expect(full.strokes.filter(s => s === '#ff0000')).toHaveLength(1)
  expect(full.strokes).toHaveLength(picture.nodes.length)

  const layer = strokeRecorder()
  drawTubeMapHighlight(layer.ctx, picture, frame)
  expect(layer.strokes).toEqual(['#ff0000'])
  drawTubeMapHighlight(layer.ctx, picture, { ...frame, highlightNode: null })
  expect(layer.strokes).toHaveLength(1)
})

test('the reference fills last, over any tube that crosses it', () => {
  const tubeMap = drawing()
  const { paths, referencePath } = tubeMap.graph
  const pathColors = paths!.map((_, i) => `#00000${i + 1}`)
  const reference = pathColors[paths!.findIndex(p => p.name === referencePath)]!
  const fills: string[] = []
  const state: Record<string, unknown> = {}
  const ctx = new Proxy(state, {
    get: (target, key: string) =>
      key === 'fill'
        ? () => fills.push(String(target.fillStyle))
        : key === 'measureText'
          ? () => ({ width: 0 })
          : key in target
            ? target[key]
            : () => {},
    set: (target, key: string, value) => {
      target[key] = value
      return true
    },
  }) as unknown as CanvasRenderingContext2D
  const picture = tubeMapPicture({ ...tubeMap, pathColors })
  drawTubeMap(ctx, picture, { ...identity, width: 1e6 })
  const tubes = fills.filter(f => pathColors.includes(f))
  expect(new Set(tubes).size).toBeGreaterThan(1)
  const first = tubes.indexOf(reference)
  expect(first).toBeGreaterThan(0)
  expect(tubes.slice(first).every(f => f === reference)).toBe(true)
})

test('a tag-anchored graph draws the walk its rank 0 segments name as the reference', () => {
  const nodes = ['1', '2', '3'].map((id, i) => ({
    id,
    name: id,
    length: 4,
    depth: 1,
    stable: { refName: 'ref#1#chr', start: i * 4, rank: i === 1 ? 1 : 0 },
  }))
  const tubeMap = tubeMapLayout({
    name: 'tagged',
    nodes,
    edges: [],
    paths: [
      { name: 'alt#1#chr', nodeIds: ['1', '2', '3'] },
      { name: 'ref#1#chr:0-12', nodeIds: ['1', '3'] },
    ],
  })!.tubeMap!
  const [haplotypes] = tubeMapPicture(tubeMap).layers
  const ids = (reference: boolean) =>
    new Set(
      [...haplotypes!.rects, ...haplotypes!.shapes]
        .filter(s => s.reference === reference)
        .map(s => s.id),
    )
  expect(ids(true)).toEqual(new Set([1]))
  expect(ids(false)).toEqual(new Set([0]))
})

interface Cubic {
  x1: number
  y1: number
  x2: number
  y2: number
  x: number
  y: number
}

const cubicMiddle = (x0: number, y0: number, c: Cubic) => [
  (x0 + 3 * c.x1 + 3 * c.x2 + c.x) / 8,
  (y0 + 3 * c.y1 + 3 * c.y2 + c.y) / 8,
]

// A ribbon is M, its top edge, V down its far end, its bottom edge back, Z;
// this is halfway between its edges' midpoints
function ribbonMiddle(commands: ReturnType<typeof parsePath>) {
  const [start, top, down, bottom] = commands
  if (
    start?.op !== 'M' ||
    top?.op !== 'C' ||
    down?.op !== 'V' ||
    bottom?.op !== 'C'
  ) {
    throw new Error('not a ribbon')
  }
  const [tx, ty] = cubicMiddle(start.x, start.y, top)
  const [bx, by] = cubicMiddle(top.x, down.y, bottom)
  return [(tx! + bx!) / 2, (ty! + by!) / 2] as const
}

test('the pointer names the tube on a lane change, the reference over the rest', () => {
  const picture = tubeMapPicture(drawing())
  const [haplotypes] = picture.layers
  const curves = haplotypes!.shapes.filter(
    s => s.commands.length === 5 && s.commands[1]!.op === 'C',
  )
  expect(curves.length).toBeGreaterThan(0)
  const hits = curves.map(curve => {
    const [mx, my] = ribbonMiddle(curve.commands)
    const onRun = haplotypes!.rects.some(
      r => r.x0 <= mx && mx <= r.x1 && r.y0 <= my && my <= r.y1,
    )
    return { curve, onRun, hit: tubeMapTrackAt(picture, identity, mx, my) }
  })
  for (const { curve, hit } of hits.filter(h => h.curve.reference)) {
    expect(hit).toBe(curve.id)
  }
  expect(
    hits.filter(h => !h.onRun && h.hit !== undefined).length,
  ).toBeGreaterThan(0)
  expect(tubeMapTrackAt(picture, identity, -1e6, -1e6)).toBeUndefined()
})

// every fill's colour, from a context that accepts any other call
function fillRecorder() {
  const fills: string[] = []
  const state: Record<string, unknown> = {}
  const ctx = new Proxy(state, {
    get: (target, key: string) =>
      key === 'fill'
        ? () => fills.push(String(target.fillStyle))
        : key === 'measureText'
          ? () => ({ width: 0 })
          : key in target
            ? target[key]
            : () => {},
    set: (target, key: string, value) => {
      target[key] = value
      return true
    },
  }) as unknown as CanvasRenderingContext2D
  return { ctx, fills }
}

// Three tubes over one stretch, and a lane change over the middle of it
function crossing(
  haplotype: boolean,
  colors = ['#000001', '#000002', '#000001'],
): TubeMapPicture {
  const tube = (id: number, color: string) => ({
    id,
    color,
    haplotype,
    reference: false,
  })
  const outline: [number, number][] = [
    [4, 2],
    [8, 2],
    [8, 8],
    [4, 8],
  ]
  return {
    bounds: { minX: 0, maxX: 10, minY: 0, maxY: 10 },
    layers: [
      {
        rects: colors.map((color, id) => ({
          ...tube(id, color),
          x0: 0,
          x1: 10,
          y0: 0,
          y1: 10,
          backwards: [],
        })),
        shapes: [
          {
            ...tube(colors.length, colors[0]!),
            x0: 4,
            x1: 8,
            commands: parsePath('M 4 2 L 8 2 L 8 8 L 4 8 Z'),
            outline,
          },
        ],
      },
    ],
    nodes: [],
    mismatches: [],
  }
}

test('where tubes of shared colours cross, the pointer names the one painted last', () => {
  const picture = crossing(false)
  const { ctx, fills } = fillRecorder()
  drawTubeMap(ctx, picture, { ...identity, width: 100 })
  // both runs of the first colour, then the second colour's over them, then
  // the lane change over every run
  expect(fills).toEqual(['#000001', '#000002', '#000001'])
  expect(tubeMapTrackAt(picture, identity, 1, 5)).toBe(1)
  expect(tubeMapTrackAt(picture, identity, 5, 5)).toBe(3)
})

test('a restyle changes no tube on top, nor the one the pointer names', () => {
  const picture = crossing(true, ['#000001', '#000002', '#000003'])
  const { ctx, fills } = fillRecorder()
  drawTubeMap(ctx, picture, {
    ...identity,
    width: 100,
    tubeColors: ['red', 'blue', 'red', 'blue'],
  })
  expect(fills).toEqual(['red', 'blue', 'red', 'blue'])
  expect(tubeMapTrackAt(picture, identity, 1, 5)).toBe(2)
  expect(tubeMapTrackAt(picture, identity, 5, 5)).toBe(3)
})

test('what is off screen changes no tube on top', () => {
  const picture = crossing(false)
  const [layer] = picture.layers
  const scrolledOff = { ...layer!.rects[0]!, x0: -50, x1: -40 }
  const scrolled = {
    ...picture,
    layers: [{ ...layer!, rects: [scrolledOff, ...layer!.rects.slice(1)] }],
  }
  const { ctx, fills } = fillRecorder()
  drawTubeMap(ctx, scrolled, { ...identity, width: 100 })
  expect(fills).toEqual(['#000001', '#000002', '#000001'])
  expect(tubeMapTrackAt(scrolled, identity, 1, 5)).toBe(1)
})

function textRecorder() {
  const texts: string[] = []
  const ctx: TubeMapContext = {
    beginPath: () => {},
    bezierCurveTo: () => {},
    closePath: () => {},
    fill: () => {},
    fillStyle: '',
    fillText: text => {
      texts.push(text)
    },
    font: '',
    globalAlpha: 1,
    lineTo: () => {},
    lineWidth: 1,
    moveTo: () => {},
    quadraticCurveTo: () => {},
    rect: () => {},
    stroke: () => {},
    strokeStyle: '',
    strokeText: () => {},
    textAlign: 'center',
    textBaseline: 'middle',
    measureText: text => ({ width: text.length * 6 }),
  }
  return { ctx, texts }
}

test('an off-reference box says its length where the box holds it, and no other box says one', () => {
  const tubeMap = drawing()
  const picture = tubeMapPicture(tubeMap)
  const offReference = tubeMap.graph.nodes.filter(isOffReference)
  expect(offReference.length).toBeGreaterThan(0)
  expect(
    new Map(
      picture.nodes.flatMap(node =>
        node.offReference ? [[node.name, node.offReference.bp]] : [],
      ),
    ),
  ).toEqual(new Map(offReference.map(node => [node.id, node.length])))
  const written = (xScale: number, yScale: number) => {
    const { ctx, texts } = textRecorder()
    drawTubeMap(
      ctx,
      { ...picture, mismatches: [] },
      {
        x: tx => tx * xScale,
        y: ty => ty * yScale,
        yScale,
        width: 1e6,
      },
    )
    return texts
  }
  expect(written(20, 1).toSorted()).toEqual(
    offReference.map(node => formatBp(node.length)).toSorted(),
  )
  expect(written(0.1, 1)).toEqual([])
  expect(written(20, 0.01)).toEqual([])
})

test('a length is written only in a box as wide as its text and as tall as its line', () => {
  const textPx = (text: string) => text.length * 6
  expect(lengthCaption(9446, { width: 44, height: 14 }, textPx)).toBe('9.4 kb')
  expect(lengthCaption(9446, { width: 43, height: 14 }, textPx)).toBeUndefined()
  expect(lengthCaption(9446, { width: 44, height: 13 }, textPx)).toBeUndefined()
})

test('a box whose carriers differ in length says the range, or one length where they round alike', () => {
  const textPx = (text: string) => text.length * 6
  const box = { width: 200, height: 14 }
  expect(lengthCaption(99_853, box, textPx, 99_842)).toBe('99.84–99.85 kb')
  expect(lengthCaption(32_739, box, textPx, 32_737)).toBe('32.7 kb')
})

const seq = (n: number) => 'ACGT'.repeat(n / 4)

function walksDrawing(alt: string, gaf?: string, spec?: ResolvedGraphSpec) {
  const gfa = [
    'H\tVN:Z:1.0',
    `S\ts1\t${seq(100)}`,
    `S\ts2\t${seq(400)}`,
    `S\ts3\t${seq(100)}`,
    'L\ts1\t+\ts2\t+\t0M',
    'L\ts2\t+\ts3\t+\t0M',
    'L\ts1\t+\ts2\t-\t0M',
    'L\ts2\t-\ts3\t+\t0M',
    'L\ts2\t+\ts2\t+\t0M',
    'P\tref\ts1+,s2+,s3+\t*',
    `P\talt\t${alt}\t*`,
  ].join('\n')
  const graph = anchorGraph(convertGFAToGraph(parseGFA(gfa)), 'ref')
  return tubeMapLayout(
    {
      ...graph,
      ...(gaf ? { reads: parseGaf(gaf) } : {}),
    },
    spec,
  )!.tubeMap!
}

const HEAD_INKS = new Set(['#000000', '#ffffff'].map(backwardsHeadInk))

function headRecorder() {
  const tips: { x: number; y: number }[] = []
  const { ctx } = textRecorder()
  ctx.moveTo = (x, y) => {
    if (typeof ctx.fillStyle === 'string' && HEAD_INKS.has(ctx.fillStyle)) {
      tips.push({ x, y })
    }
  }
  return { ctx, tips }
}

const scaled = { x: (tx: number) => tx * 4, y: (ty: number) => ty * 4 }
const frame = { ...scaled, yScale: 4, width: 1e6 }

function drawnHeads(tubeMap: ReturnType<typeof walksDrawing>) {
  const picture = tubeMapPicture(tubeMap)
  const { ctx, tips } = headRecorder()
  drawTubeMap(ctx, { ...picture, nodes: [] }, frame)
  return { picture, tips }
}

const reversedRects = (
  tubeMap: ReturnType<typeof walksDrawing>,
  type: 'haplotype' | 'read',
) => tubeMap.layout.shapes.rectangles.filter(r => r.type === type && r.reverse)

test('tubes.arrows.show false draws no heads where a walk runs a node backwards', () => {
  const off = drawnHeads(
    walksDrawing('s1+,s2-,s3+', undefined, {
      tubes: { arrows: { show: false } },
    }),
  )
  expect(drawsBackwardsHeads(off.picture, frame)).toBe(false)
  expect(off.tips).toEqual([])
})

test("a walk that runs a node backwards draws heads inside that node's box, and a forward one none", () => {
  const { picture, tips } = drawnHeads(walksDrawing('s1+,s2-,s3+'))
  const s2 = picture.nodes.find(n => n.name === 's2+')!
  expect(drawsBackwardsHeads(picture, frame)).toBe(true)
  expect(tips.length).toBeGreaterThan(0)
  for (const tip of tips) {
    expect(tip.x).toBeGreaterThan(scaled.x(s2.x0))
    expect(tip.x).toBeLessThan(scaled.x(s2.x1))
  }
  const forward = drawnHeads(walksDrawing('s1+,s2+,s3+'))
  expect(drawsBackwardsHeads(forward.picture, frame)).toBe(false)
  expect(forward.tips).toEqual([])
})

test("a repeat's lane back under the boxes draws no heads", () => {
  const tubeMap = walksDrawing('s1+,s2+,s2+,s3+')
  expect(reversedRects(tubeMap, 'haplotype').length).toBeGreaterThan(0)
  const { picture, tips } = drawnHeads(tubeMap)
  expect(drawsBackwardsHeads(picture, frame)).toBe(false)
  expect(tips).toEqual([])
})

test('a read that runs a node backwards draws no heads', () => {
  const tubeMap = walksDrawing(
    's1+,s2+,s3+',
    'r1\t600\t0\t600\t+\t>s1<s2>s3\t600\t0\t600\t600\t600\t60',
  )
  expect(reversedRects(tubeMap, 'read').length).toBeGreaterThan(0)
  const { picture, tips } = drawnHeads(tubeMap)
  expect(drawsBackwardsHeads(picture, frame)).toBe(false)
  expect(tips).toEqual([])
})

test('a backwards head points right to left and sits inside its tube', () => {
  const rect = { x0: 0, x1: 200, y0: 0, y1: 10 }
  const pane = { x: (tx: number) => tx, y: (ty: number) => ty, width: 1000 }
  const heads = backwardsHeads(rect, pane)
  expect(heads.length).toBeGreaterThan(0)
  for (const [tip, barb, notch, otherBarb] of heads) {
    expect(tip!.x).toBeLessThan(notch!.x)
    expect(notch!.x).toBeLessThan(barb!.x)
    expect(barb!.x).toBe(otherBarb!.x)
    for (const p of [tip!, barb!, otherBarb!]) {
      expect(p.y).toBeGreaterThanOrEqual(rect.y0)
      expect(p.y).toBeLessThanOrEqual(rect.y1)
      expect(p.x).toBeGreaterThanOrEqual(rect.x0)
      expect(p.x).toBeLessThanOrEqual(rect.x1)
    }
  }
  expect(backwardsHeads({ ...rect, y1: 3 }, pane)).toEqual([])
})

test('a tube far longer than the pane makes only the heads in the pane, where the whole tube would put them', () => {
  const rect = { x0: -500_000, x1: 500_000, y0: 0, y1: 10 }
  const pane = { x: (tx: number) => tx, y: (ty: number) => ty, width: 800 }
  const shown = backwardsHeads(rect, pane)
  const whole = backwardsHeads(rect, { ...pane, width: Infinity }).filter(
    ([tip, barb]) => barb!.x >= 0 && tip!.x <= pane.width,
  )
  expect(shown.length).toBeLessThan(pane.width / 20)
  expect(shown).toEqual(whole)
  expect(backwardsHeads({ ...rect, x1: -1 }, pane)).toEqual([])
})

test('a head is black or white, whichever stands out on its tube, and fades as the tube does', () => {
  expect(backwardsHeadInk('hsl(0, 0%, 25%)')).toBe('rgba(255,255,255,1)')
  expect(backwardsHeadInk('hsl(0, 0%, 70%)')).toBe('rgba(0,0,0,1)')
  expect(backwardsHeadInk('#5b8cc4')).toBe('rgba(0,0,0,1)')
  expect(backwardsHeadInk('rgba(255,255,255,0.3)')).toBe(
    'rgba(0,0,0,0.30196078431372547)',
  )
})

test('a walk the host fades fades its heads too', () => {
  const picture = tubeMapPicture(walksDrawing('s1+,s2-,s3+'))
  const faded = 'rgba(255,255,255,0.3)'
  const { ctx } = textRecorder()
  const inks: string[] = []
  ctx.moveTo = () => {
    if (typeof ctx.fillStyle === 'string') {
      inks.push(ctx.fillStyle)
    }
  }
  drawTubeMap(
    ctx,
    { ...picture, nodes: [] },
    { ...scaled, yScale: 4, width: 1e6, tubeColors: ['#000000', faded] },
  )
  expect(inks).toContain(backwardsHeadInk(faded))
  expect(inks).not.toContain(backwardsHeadInk('#ffffff'))
})

test('a frame draws a head only where the backwards stretch is on screen and its tube is wide enough', () => {
  const picture = tubeMapPicture(walksDrawing('s1+,s2-,s3+'))
  expect(drawsBackwardsHeads(picture, frame)).toBe(true)
  expect(drawsBackwardsHeads(picture, { ...frame, width: 100 })).toBe(false)
  expect(
    drawsBackwardsHeads(picture, { ...frame, y: (ty: number) => ty / 4 }),
  ).toBe(false)
})

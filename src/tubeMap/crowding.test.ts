import {
  PLAY_PX,
  crowdedAlphas,
  crowdedBoxAlphas,
  rowsOnScreen,
  sortRows,
} from './crowding'
import { drawDeviationMarks } from './deviations'
import { drawTubeMap } from './draw'

import type { Mark, Span } from './crowding'
import type { TubeMapContext, TubeMapPicture } from './draw'
import type { TubeMapTransform } from './frame'

const evenly = (count: number, gap: number, ink = 1) =>
  Array.from({ length: count }, (_, i) => ({ px: i * gap, ink }))

const boxAlphas = (boxes: readonly (Mark & Span)[]) => {
  const at = boxes.map((_, i) => i)
  return crowdedBoxAlphas(
    boxes,
    rowsOnScreen(sortRows(boxes), v => v, at),
  )
}

const darkest = (inks: readonly number[]) =>
  inks.reduce((a, b) => Math.max(a, b), 0)

test('a mark that stands clear is let keep its ink', () => {
  for (const marks of [[], evenly(1, 0), evenly(5, 20), evenly(40, 17)]) {
    expect(crowdedAlphas(marks)).toEqual(marks.map(() => 1))
  }
})

test('marks fade as they crowd, and never add up to more than a shade', () => {
  const at = (gap: number) => darkest(crowdedAlphas(evenly(4000, gap)))
  expect(at(4)).toBeLessThan(1)
  expect(at(2)).toBeLessThan(at(4))
  expect(at(1)).toBeLessThan(at(2))
  for (const gap of [1, 0.5, 0.1, 0.02]) {
    // each px holds 1 / gap marks, one over the other
    expect(1 - (1 - at(gap)) ** (1 / gap)).toBeLessThan(0.2)
  }
})

test('a mark is crowded only by those it lies beside', () => {
  const row = (y0: number) => ({ y0, y1: y0 + 15 })
  const crowd = evenly(400, 0.2).map(m => ({ ...m, ...row(0) }))
  const lone = { px: 40, ink: 1, ...row(19) }
  const marks = [...crowd, lone].sort((a, b) => a.px - b.px)
  const alphas = boxAlphas(marks)
  expect(alphas[marks.indexOf(lone)]).toBe(1)
  expect(alphas[100]).toBeLessThan(0.1)
})

test('boxes stacked in columns fade by the columns beside them, however tall the stacks', () => {
  for (const tall of [1, 9, 20, 40]) {
    const marks = Array.from({ length: 200 * tall }, (_, i) => ({
      px: Math.floor(i / tall) * 0.2,
      ink: 4,
      y0: (i % tall) * 19,
      y1: (i % tall) * 19 + 15,
    }))
    // 80 of a row lie within reach, 4 px of ink each: true crowd 20
    expect(darkest(boxAlphas(marks))).toBeLessThan(0.05)
  }
})

test('a pan moves no tick and changes no opacity', () => {
  const marks = Array.from({ length: 900 }, (_, i) => ({
    x0: Math.floor(((i * 0.618034) % 1) * 20_000),
    width: i % 40 === 0 ? 400 : 1,
  })).map(({ x0, width }) => ({ x0, x1: x0 + width, y: 0, height: 15 }))
  const drawn = (pan: number) => {
    const seen: string[] = []
    let rects: number[] = []
    const ctx = {
      fillStyle: '',
      beginPath: () => {
        rects = []
      },
      rect: (left: number) => {
        rects.push(left)
      },
      fill() {
        for (const left of rects) {
          seen.push(`${Math.round((left - pan) * 1000)} ${this.fillStyle}`)
        }
      },
    }
    drawDeviationMarks(ctx as unknown as CanvasRenderingContext2D, marks, {
      x: v => v / 50 + pan,
      y: v => v,
      yScale: 1,
      width: 2000,
    })
    return seen.toSorted()
  }
  const still = drawn(500)
  for (let i = 1; i <= 60; i++) {
    expect(drawn(500 + i * 7.3)).toEqual(still)
  }
})

test("a pan changes no mark's share", () => {
  const marks = [0, 1, 1.4, 3, 9, 9.2, 30].map(px => ({ px, ink: 1 }))
  const moved = marks.map(m => ({ ...m, px: m.px + 512 }))
  expect(crowdedAlphas(moved)).toEqual(crowdedAlphas(marks))
})

const WIDTH = 400

// The ink drawDeviationMarks leaves on each px of a tube, 0 clear, 1 black,
// and the height of each tick it draws
function drawnTicks(
  marks: { x0: number; x1: number; height?: number }[],
  scale = 1,
) {
  const px = Array<number>(WIDTH).fill(0)
  const heights: number[] = []
  let rects: [number, number][] = []
  const ctx = {
    fillStyle: '',
    beginPath: () => {
      rects = []
    },
    rect: (left: number, _: number, width: number, height: number) => {
      rects.push([left, left + width])
      heights.push(height)
    },
    fill() {
      const alpha = Number(/,([\d.]+)\)$/.exec(this.fillStyle)![1])
      px.forEach((under, i) => {
        if (rects.some(([a, b]) => a <= i + 0.5 && i + 0.5 < b)) {
          px[i] = under + (1 - under) * alpha
        }
      })
    },
  }
  drawDeviationMarks(
    ctx as unknown as CanvasRenderingContext2D,
    marks.map(m => ({ y: 0, height: 15, ...m })),
    { x: v => v * scale, y: v => v, yScale: 1, width: WIDTH },
  )
  return { px, heights }
}

test('thousands of small variants on a tube shade it, and a lone one is a dark tick', () => {
  const dense = Array.from({ length: 6000 }, (_, i) => ({ x0: i, x1: i + 1 }))
  const { px } = drawnTicks([...dense, { x0: 9000, x1: 9001 }], 1 / 30)
  expect(darkest(px.slice(0, 210))).toBeLessThan(0.25)
  expect(px[100]).toBeGreaterThan(0.1)
  expect(px[300]).toBeCloseTo(0.8)
})

test('a wide variant is as dark beside a small one, or under others, as alone', () => {
  const wide = { x0: 100, x1: 130 }
  const alone = drawnTicks([wide]).px[115]!
  expect(alone).toBeGreaterThan(0.3)
  expect(alone).toBeLessThan(0.5)
  expect(drawnTicks([wide, { x0: 131.5, x1: 132 }]).px[115]).toBe(alone)
  const over = Array.from({ length: 8 }, (_, i) => ({
    x0: 100 + i,
    x1: 130 + i,
  }))
  expect(drawnTicks(over).px[115]).toBe(alone)
})

test('variants side by side never black out a tube, however wide each is', () => {
  for (const wide of [0.2, 1, 2, 4, 8, 15, 17]) {
    const marks = Array.from({ length: 40 }, (_, i) => ({
      x0: i * (wide + 0.5),
      x1: i * (wide + 0.5) + wide,
    }))
    expect(darkest(drawnTicks(marks).px)).toBeLessThan(0.5)
  }
})

test("a tick is as tall as its own walk's tube where two widths share a top", () => {
  const { heights } = drawnTicks([
    { x0: 10, x1: 11, height: 4 },
    { x0: 60, x1: 61, height: 20 },
  ])
  expect(heights.toSorted((a, b) => a - b)).toEqual([4, 20])
})

// The opacity of each box's outline as drawTubeMap strokes them, 0 where it
// strokes none
function outlines(boxes: { x0: number; x1: number; y0: number }[]) {
  const strokes: number[] = []
  const ctx = {
    globalAlpha: 1,
    beginPath: () => {},
    moveTo: () => {},
    fill: () => {
      strokes.push(0)
    },
    stroke(this: TubeMapContext) {
      strokes[strokes.length - 1] = this.globalAlpha
    },
  } as unknown as TubeMapContext
  const picture: TubeMapPicture = {
    bounds: { minX: 0, maxX: WIDTH, minY: 0, maxY: 100 },
    layers: [],
    mismatches: [],
    nodes: boxes.map((box, i) => ({
      ...box,
      name: `${i}`,
      y1: box.y0 + 30,
      commands: [{ op: 'M', x: box.x0, y: box.y0 }],
    })),
  }
  drawTubeMap(ctx, picture, { x: v => v, y: v => v, yScale: 1, width: WIDTH })
  return strokes
}

test('the outlines of boxes too narrow to tell apart shade the tubes, and one clear of them keeps its own', () => {
  const crowd = Array.from({ length: 3000 }, (_, i) => ({
    x0: i * 0.1,
    x1: i * 0.1 + 0.08,
    y0: 0,
  }))
  const lone = { x0: 350, x1: 350.08, y0: 0 }
  const under = { x0: 150, x1: 150.08, y0: 34 }
  const [a, b, ...each] = outlines([lone, under, ...crowd])
  expect(a).toBe(0.15)
  expect(b).toBe(0.15)
  // two edges a box, each 2 px of ink, so 40 strokes over a px
  expect(1 - (1 - darkest(each)) ** 40).toBeLessThan(0.25)
})

// Pseudorandom in [0, 1), the same on every run
function random(seed: number) {
  let n = seed
  return () => {
    n = (n * 48271) % 2147483647
    return n / 2147483647
  }
}

// A picture of boxes on few enough y values that many share or touch one
function scattered(seed: number, count: number): TubeMapPicture {
  const next = random(seed)
  return {
    bounds: { minX: 0, maxX: 4000, minY: 0, maxY: 600 },
    layers: [],
    mismatches: [],
    nodes: Array.from({ length: count }, (_, i) => {
      const x0 = next() * 4000
      const y0 = Math.floor(next() * 120) * 5
      return {
        name: `${i}`,
        x0,
        x1: x0 + next() * 20,
        y0,
        y1: y0 + 5 + Math.floor(next() * 6) * 5,
        commands: [{ op: 'M', x: i, y: 0 }],
      }
    }),
  }
}

// Each box's stroked opacity, counted against every other box on screen
function counted(picture: TubeMapPicture, frame: TubeMapTransform) {
  const { x, y, yScale } = frame
  const ink = 4 * Math.max(0.25, Math.min(1, yScale))
  const boxes = picture.nodes
    .toSorted((a, b) => a.x0 + a.x1 - (b.x0 + b.x1))
    .filter(n => x(n.x1) >= -24 && x(n.x0) <= WIDTH + 24)
    .map(n => ({
      name: n.name,
      wide: x(n.x1) - x(n.x0),
      px: (x(n.x0) + x(n.x1)) / 2,
      y0: y(n.y0),
      y1: y(n.y1),
    }))
    .filter(b => b.wide < 12)
  const alphas = new Map(
    boxes.map((box, i) => {
      // all in reach but those that end above the box or start below it
      const crowd = [boxes.slice(0, i + 1), boxes.slice(i)].map(side => {
        const near = side.filter(b => Math.abs(b.px - box.px) <= 16 + PLAY_PX)
        const beside =
          near.filter(b => b.y0 < box.y1).length -
          near.filter(b => b.y1 <= box.y0).length
        return ((ink * beside) / 16) * (1 - 1 / beside)
      })
      const most = darkest(crowd)
      return [
        box.name,
        Math.min(
          Math.max(0.15, Math.min(1, box.wide / 12)),
          most > 0.15 ? 0.15 / most : 1,
        ),
      ]
    }),
  )
  return picture.nodes
    .filter(n => x(n.x1) >= 0 && x(n.x0) <= WIDTH)
    .map(n => alphas.get(n.name) ?? 1)
}

function stroked(picture: TubeMapPicture, frame: TubeMapTransform) {
  const strokes: number[] = []
  const ctx = {
    globalAlpha: 1,
    beginPath: () => {},
    moveTo: () => {},
    fill: () => {
      strokes.push(0)
    },
    stroke(this: TubeMapContext) {
      strokes[strokes.length - 1] = this.globalAlpha
    },
  } as unknown as TubeMapContext
  drawTubeMap(ctx, picture, { ...frame, width: WIDTH })
  return strokes
}

test('outlines are as counting every pair of boxes has them, frame after frame and picture after picture', () => {
  const frame = (
    k: number,
    pan: number,
    y: (v: number) => number,
    yScale: number,
  ) => ({ x: (v: number) => v * k + pan, y, yScale })
  const frames = [
    frame(0.1, 0, v => v, 1),
    frame(0.1, -37.25, v => v, 1),
    frame(0.4, -300, v => v, 1),
    frame(0.1, 0, v => v * 0.25 + 3, 0.25),
    frame(0.1, 0, v => 500 - v * 0.5, 0.5),
    // rounds neighbouring y values into one
    frame(0.1, 0, v => Math.round(v / 40), 1),
    frame(0.1, 0, v => v, 1),
  ]
  const pictures = [scattered(1, 3000), scattered(2, 1800)]
  let faded = 0
  for (const f of frames) {
    for (const picture of pictures) {
      const expected = counted(picture, f)
      faded += expected.filter(a => a < 0.15).length
      const got = stroked(picture, f)
      expect(got).toEqual(expected.map(a => (a >= 1 / 255 ? a : 0)))
    }
  }
  expect(faded).toBeGreaterThan(200)
})

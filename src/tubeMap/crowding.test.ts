import { crowdedAlphas, crowdedBoxAlphas } from './crowding'
import { drawDeviationMarks } from './deviations'
import { drawTubeMap } from './draw'

import type { TubeMapContext, TubeMapPicture } from './draw'

const evenly = (count: number, gap: number, ink = 1) =>
  Array.from({ length: count }, (_, i) => ({ px: i * gap, ink }))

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
  const alphas = crowdedBoxAlphas(marks)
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
    expect(darkest(crowdedBoxAlphas(marks))).toBeLessThan(0.05)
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

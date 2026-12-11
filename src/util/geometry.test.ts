import {
  computeEdgeCurves,
  curvePointAt,
  dashCurves,
  distanceToSegment,
  edgeJoinOf,
  pathRibbonOffsets,
  pointsNearPolyline,
  projectLine,
  routedEdgeCurves,
  selfLinkOf,
  translateCurves,
} from './geometry'
import { maxOf, minOf } from './minMax'

import type { BezierCurve } from './geometry'

// isotropic: one scale for both axes, which is every layout but the row ones
const iso = (scale = 1) => ({ scaleX: scale, scaleY: scale })

// A quarter-circle-ish arc, enough to tell "on the curve" from "near the chord".
const ARC: BezierCurve = {
  x0: 0,
  y0: 0,
  cx0: 0,
  cy0: 60,
  cx1: 100,
  cy1: 60,
  x1: 100,
  y1: 0,
}

describe('dashCurves', () => {
  test('dashes start and end on the curve, and lie on it', () => {
    const dashes = dashCurves([ARC], 12)
    expect(dashes.length).toBeGreaterThan(1)
    // A dash sits at each end, so the arc reads as attached to both nodes
    expect(dashes[0]![0]!.x0).toBeCloseTo(ARC.x0)
    expect(dashes[0]![0]!.y0).toBeCloseTo(ARC.y0)
    const last = dashes[dashes.length - 1]![0]!
    expect(last.x1).toBeCloseTo(ARC.x1)
    expect(last.y1).toBeCloseTo(ARC.y1)
  })

  test('a dash is the sub-curve of the original, not a chord across it', () => {
    // Two dashes over the same span must trace the same points as the whole
    // curve does there: this is what keeps the dashed arc on the solid one's
    // path rather than cutting corners off it.
    const [first] = dashCurves([ARC], 1e9 / 3) // forced to the 3-span minimum
    const t = 1 / 3
    for (const s of [0, 0.5, 1]) {
      const onDash = curvePointAt(first![0]!, s)
      const onArc = curvePointAt(ARC, s * t)
      expect(onDash.x).toBeCloseTo(onArc.x)
      expect(onDash.y).toBeCloseTo(onArc.y)
    }
  })

  test('y counts toward the length in x units, as in a row layout', () => {
    const tall = { ...ARC, cy0: 6000, cy1: 6000 }
    expect(dashCurves([tall], 12, 1 / 100).length).toBe(
      dashCurves([{ ...ARC, cy0: 60, cy1: 60 }], 12).length,
    )
  })

  test('bounds leave out the dashes clear of them and keep the rest as they were', () => {
    const bounds = { minX: 40, maxX: 60, minY: -10, maxY: 100 }
    const all = dashCurves([ARC], 2)
    const near = dashCurves([ARC], 2, 1, bounds)
    expect(near.length).toBeGreaterThan(0)
    expect(near.length).toBeLessThan(all.length / 2)
    const inBounds = all.filter(dash =>
      dash
        .flatMap(c => [c.x0, c.x1])
        .some(x => x >= bounds.minX && x <= bounds.maxX),
    )
    for (const dash of inBounds) {
      expect(near).toContainEqual(dash)
    }
    for (const dash of near) {
      expect(all).toContainEqual(dash)
    }
  })

  test('bounds leave out every dash whose own box is clear of them', () => {
    const bounds = { minX: 40, maxX: 60, minY: -10, maxY: 100 }
    const near = dashCurves([ARC], 2, 1, bounds)
    expect(near.length).toBeGreaterThan(0)
    for (const dash of near) {
      const xs = dash.flatMap(c => [c.x0, c.cx0, c.cx1, c.x1])
      expect(maxOf(xs)).toBeGreaterThanOrEqual(bounds.minX)
      expect(minOf(xs)).toBeLessThanOrEqual(bounds.maxX)
    }
  })

  test('a length or a period that is not finite dashes nothing', () => {
    expect(dashCurves([{ ...ARC, cx0: Infinity }], 12)).toEqual([])
    expect(dashCurves([{ ...ARC, cy1: NaN }], 12)).toEqual([])
    expect(dashCurves([ARC], 0)).toEqual([])
  })

  test('bounds clear of the whole curve leave no dashes', () => {
    const away = { minX: 500, maxX: 600, minY: 500, maxY: 600 }
    expect(dashCurves([ARC], 2, 1, away)).toEqual([])
  })

  test('a shorter period gives more dashes', () => {
    expect(dashCurves([ARC], 6).length).toBeGreaterThan(
      dashCurves([ARC], 30).length,
    )
  })
  test('the pattern runs across a line of short curves', () => {
    // twenty 5-unit pieces dashed at a 20-unit period: dashing each piece on
    // its own would put three spans in every 5 units and read as solid
    const pieces = Array.from({ length: 20 }, (_, i) => ({
      x0: i * 5,
      y0: 0,
      cx0: i * 5 + 1,
      cy0: 0,
      cx1: i * 5 + 4,
      cy1: 0,
      x1: i * 5 + 5,
      y1: 0,
    }))
    const dashes = dashCurves(pieces, 20)
    expect(dashes).toHaveLength(3)
    expect(dashes[0]![0]!.x0).toBeCloseTo(0)
    expect(dashes.at(-1)!.at(-1)!.x1).toBeCloseTo(100)
  })
})

describe('routedEdgeCurves', () => {
  const from = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
  ]
  const to = [
    { x: 30, y: 0 },
    { x: 40, y: 0 },
  ]
  const route = [
    { x: 12, y: 10 },
    { x: 28, y: 10 },
  ]

  test('runs from the nearer end of each node through every route point', () => {
    const curves = routedEdgeCurves(from, to, route)
    expect(curves).toHaveLength(3)
    expect([curves[0]!.x0, curves[0]!.y0]).toEqual([10, 0])
    expect([curves[1]!.x0, curves[1]!.y0]).toEqual([12, 10])
    expect([curves[2]!.x0, curves[2]!.y0]).toEqual([28, 10])
    expect([curves[2]!.x1, curves[2]!.y1]).toEqual([30, 0])
  })

  test('leaves and enters along each node', () => {
    const curves = routedEdgeCurves(from, to, route)
    expect(curves[0]!.cy0).toBeCloseTo(0)
    expect(curves[0]!.cx0).toBeGreaterThan(10)
    expect(curves[2]!.cy1).toBeCloseTo(0)
    expect(curves[2]!.cx1).toBeLessThan(30)
  })

  test('attaches at whichever end faces the route', () => {
    const reversed = [...from].reverse()
    const curves = routedEdgeCurves(reversed, to, route)
    expect([curves[0]!.x0, curves[0]!.y0]).toEqual([10, 0])
  })

  test('attaches at the ends given, wherever the route is', () => {
    const curves = routedEdgeCurves(from, to, route, {
      from: 'start',
      to: 'end',
    })
    expect([curves[0]!.x0, curves.at(-1)!.x1]).toEqual([0, 40])
  })
})

describe('projectLine', () => {
  test('projects along positive x direction', () => {
    const [x, y] = projectLine(0, 0, 10, 0, 5)
    expect(x).toBeCloseTo(15)
    expect(y).toBeCloseTo(0)
  })

  test('projects along positive y direction', () => {
    const [x, y] = projectLine(0, 0, 0, 10, 5)
    expect(x).toBeCloseTo(0)
    expect(y).toBeCloseTo(15)
  })

  test('projects along diagonal', () => {
    const [x, y] = projectLine(0, 0, 3, 4, 5)
    expect(x).toBeCloseTo(6)
    expect(y).toBeCloseTo(8)
  })

  test('handles zero-length segment', () => {
    const [x, y] = projectLine(5, 5, 5, 5, 10)
    expect(x).toBe(5)
    expect(y).toBe(5)
  })
})

describe('computeEdgeCurves', () => {
  test('returns single curve for normal edge', () => {
    const from = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ]
    const to = [
      { x: 20, y: 0 },
      { x: 30, y: 0 },
    ]
    const curves = computeEdgeCurves(from, to, false, iso())

    expect(curves).toHaveLength(1)
    expect(curves[0]!.x0).toBeCloseTo(10)
    expect(curves[0]!.y0).toBeCloseTo(0)
    expect(curves[0]!.x1).toBeCloseTo(20)
    expect(curves[0]!.y1).toBeCloseTo(0)
  })

  test('returns two curves for self-loop', () => {
    const segments = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ]
    const curves = computeEdgeCurves(segments, segments, true, iso())

    expect(curves).toHaveLength(2)
    expect(curves[0]!.x1).toBeCloseTo(curves[1]!.x0)
    expect(curves[0]!.y1).toBeCloseTo(curves[1]!.y0)
  })

  // the apex's distance off the node's line, in screen px at `scale`
  function loopReachPx(length: number, scale: number) {
    const segments = [
      { x: 0, y: 0 },
      { x: length, y: 0 },
    ]
    const [first] = computeEdgeCurves(segments, segments, true, {
      scaleX: scale,
      scaleY: scale,
    })
    return Math.abs(first!.y1) * scale
  }

  test('a self-loop is sized on screen, from its node', () => {
    expect(loopReachPx(1, 2)).toBeCloseTo(12)
    expect(loopReachPx(1, 20)).toBeCloseTo(12)
    expect(loopReachPx(10, 5)).toBeCloseTo(25)
    expect(loopReachPx(1000, 1)).toBeCloseTo(40)
  })

  test('a link to a node read backwards is a hairpin at the end it names', () => {
    const edge = (fromStrand: '+' | '-', toStrand: '+' | '-') => ({
      from: 'a+',
      to: 'a+',
      fromStrand,
      toStrand,
    })
    expect(selfLinkOf(edge('+', '-'))).toBe('end')
    expect(selfLinkOf(edge('-', '+'))).toBe('start')
    expect(selfLinkOf(edge('+', '+'))).toBe(true)
    expect(selfLinkOf({ from: 'a+', to: 'a+' })).toBe(true)
    expect(selfLinkOf({ from: 'a+', to: 'b+' })).toBe(false)
  })

  test('stranded, a self link reads its ends off its own node', () => {
    const edge = (id: string, fromStrand: '+' | '-', toStrand: '+' | '-') => ({
      from: id,
      to: id,
      fromStrand,
      toStrand,
    })
    expect(edgeJoinOf(edge('a+', '+', '-'), true)).toBe('end')
    expect(edgeJoinOf(edge('a+', '-', '+'), true)).toBe('start')
    expect(edgeJoinOf(edge('a+', '+', '+'), true)).toBe(true)
    expect(edgeJoinOf(edge('a-', '-', '+'), true)).toBe('end')
    expect(edgeJoinOf(edge('a-', '+', '-'), true)).toBe('start')
    expect(edgeJoinOf(edge('a-', '-', '-'), true)).toBe(true)
    expect(edgeJoinOf(edge('a-', '-', '+'))).toBe('start')
  })

  test('a hairpin leaves an end and comes back to it, reaching outward', () => {
    const segments = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ]
    const atEnd = computeEdgeCurves(segments, segments, 'end', iso(2))
    expect(atEnd).toHaveLength(2)
    expect(atEnd[0]).toMatchObject({ x0: 10, y0: 0 })
    expect(atEnd[1]).toMatchObject({ x1: 10, y1: 0 })
    expect(atEnd[0]!.x1).toBeGreaterThan(10)

    const atStart = computeEdgeCurves(segments, segments, 'start', iso(2))
    expect(atStart[0]).toMatchObject({ x0: 0, y0: 0 })
    expect(atStart[0]!.x1).toBeLessThan(0)
  })

  test('a self link off an end its node repeats leaves along the node, and off a node of one point along +x', () => {
    const bent = [
      { x: 0, y: 0 },
      { x: 0, y: 50 },
    ]
    const repeated = [...bent, { x: 0, y: 50 }]
    for (const join of ['end', true] as const) {
      expect(computeEdgeCurves(repeated, repeated, join, iso())).toEqual(
        computeEdgeCurves(bent, bent, join, iso()),
      )
    }
    const dot = [
      { x: 5, y: 5 },
      { x: 5, y: 5 },
    ]
    const point = [{ x: 5, y: 5 }]
    const hairpin = computeEdgeCurves(dot, dot, 'end', iso())
    expect(hairpin).toEqual(computeEdgeCurves(point, point, 'end', iso()))
    expect(hairpin[0]!.x1).toBeGreaterThan(5)
    expect(hairpin[0]!.y1).toBe(5)
  })
})

// A row layout hands this function two axes in different units — x in reference
// bp, y in screen px — so `yToX` (scaleY / scaleX) is what makes a chord length,
// a tangent projection and a bow mean anything. The property that says it is
// right is that the curve comes out the same ON SCREEN either way: laying the
// same drawing out in one unit and scaling it, or laying it out in two and
// converting, has to reach the same pixels.
describe('anisotropic axes', () => {
  const yToX = 200

  // the same bubble twice: once with y already in x units, once with y in the
  // units a row layout states it in (yToX times smaller)
  const inXUnits = {
    from: [
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
    ],
    to: [
      { x: 1400, y: 400 },
      { x: 2000, y: 400 },
    ],
  }
  const asRows = {
    from: inXUnits.from.map(p => ({ x: p.x, y: p.y / yToX })),
    to: inXUnits.to.map(p => ({ x: p.x, y: p.y / yToX })),
  }

  test('a curve is the same drawing whichever unit y arrived in', () => {
    const flat = computeEdgeCurves(inXUnits.from, inXUnits.to, false, iso())
    const rows = computeEdgeCurves(
      asRows.from,
      asRows.to,
      false,
      { scaleX: 1, scaleY: yToX },
      [],
    )
    expect(rows).toHaveLength(flat.length)
    for (let i = 0; i < flat.length; i++) {
      const f = flat[i]!
      const r = rows[i]!
      expect(r.x0).toBeCloseTo(f.x0)
      expect(r.cx0).toBeCloseTo(f.cx0)
      expect(r.cx1).toBeCloseTo(f.cx1)
      expect(r.x1).toBeCloseTo(f.x1)
      // y comes back in the layout's own unit, which is the drawn one over yToX
      expect(r.y0 * yToX).toBeCloseTo(f.y0)
      expect(r.cy0 * yToX).toBeCloseTo(f.cy0)
      expect(r.cy1 * yToX).toBeCloseTo(f.cy1)
      expect(r.y1 * yToX).toBeCloseTo(f.y1)
    }
  })

  // The failure this catches is silent and large. A deletion's bow is sized off
  // the run it passes around, in x units; applied to a y axis 200x finer without
  // the conversion it is a 200x balloon, off the pane and taking the label with
  // it. Both arcs here bow the same distance on screen.
  test('a deletion arc bows the same distance on screen', () => {
    const backbone = (y: number) => ({
      from: [
        { x: 0, y },
        { x: 1000, y },
      ],
      to: [
        { x: 9000, y },
        { x: 10000, y },
      ],
      bypassed: [
        { x: 1000, y },
        { x: 9000, y },
      ],
    })
    const flat = backbone(0)
    const apexOf = (curves: ReturnType<typeof computeEdgeCurves>, k: number) =>
      Math.abs(curvePointAt(curves[0]!, 0.5).y * k)

    const bowFlat = apexOf(
      computeEdgeCurves(flat.from, flat.to, false, iso(), flat.bypassed),
      1,
    )
    const bowRows = apexOf(
      computeEdgeCurves(
        flat.from,
        flat.to,
        false,
        { scaleX: 1, scaleY: yToX },
        flat.bypassed,
      ),
      yToX,
    )
    expect(bowFlat).toBeGreaterThan(0)
    expect(bowRows).toBeCloseTo(bowFlat)
  })

  // THE ROW-LAYOUT BOW IS CAPPED, and the numbers here are the shape of the
  // failure it fixes rather than round ones: 84,683 bp is the CFHR3/CFHR1
  // deletion and 0.5% is the zoom `pangenome/hprc_cfhr_deletion` draws at, so
  // this is that figure's own arc. Uncapped it bows 148 px and its apex lands
  // 111 px — 5.5 rows — into the rank rows below the backbone, which is the loop
  // enclosing a dozen unrelated nodes that review called weird.
  //
  // `pixelRows` is what turns the cap on, and the pair of assertions is the
  // point: the same geometry uncapped is more than twice as deep, so a flag that
  // stopped arriving would be a visible regression rather than a rounding one.
  test('a row layout caps a deletion bow that a simulation would not', () => {
    const DELETED_BP = 84683
    const ZOOM = 0.005
    const backbone = {
      from: [
        { x: 0, y: 0 },
        { x: 1000, y: 0 },
      ],
      to: [
        { x: DELETED_BP, y: 0 },
        { x: DELETED_BP + 1000, y: 0 },
      ],
      bypassed: [
        { x: 1000, y: 0 },
        { x: DELETED_BP, y: 0 },
      ],
    }
    const apexOf = (axis: {
      scaleX: number
      scaleY: number
      pixelRows?: boolean
    }) =>
      Math.abs(
        curvePointAt(
          computeEdgeCurves(
            backbone.from,
            backbone.to,
            false,
            axis,
            backbone.bypassed,
          )[0]!,
          0.5,
        ).y,
      )

    // MAX_ROW_BOW_PX is 3 rows of 20 px, and a cubic whose controls sit `b` off
    // the chord reaches 3b/4 at its midpoint (APEX_FRACTION).
    const capped = apexOf({ scaleX: ZOOM, scaleY: 1, pixelRows: true })
    expect(capped).toBeCloseTo(0.75 * 3 * 20)

    const uncapped = apexOf({ scaleX: ZOOM, scaleY: 1 })
    expect(uncapped).toBeGreaterThan(2 * capped)
  })

  // The cap is a ceiling and not a size: a deletion small enough to bow less
  // than it draws identically either way, which is what keeps the short arcs in
  // the same figure where they already read correctly.
  test('a bow under the cap is untouched by the flag', () => {
    // the run spans 150, so the along-chord term is 52.5 — under the 60 px cap,
    // which is the case this is about
    const short = {
      from: [
        { x: 0, y: 0 },
        { x: 50, y: 0 },
      ],
      to: [
        { x: 200, y: 0 },
        { x: 250, y: 0 },
      ],
      bypassed: [
        { x: 50, y: 0 },
        { x: 200, y: 0 },
      ],
    }
    const curvesOf = (pixelRows?: boolean) =>
      computeEdgeCurves(
        short.from,
        short.to,
        false,
        { scaleX: 1, scaleY: 1, pixelRows },
        short.bypassed,
      )
    expect(curvesOf(true)).toEqual(curvesOf())
  })

  // yToX === 1 is the isotropic layout, and it has to be the identity rather
  // than merely close: every committed force-directed figure is that path.
  test('yToX of 1 is byte-identical to no conversion at all', () => {
    expect(
      computeEdgeCurves(inXUnits.from, inXUnits.to, false, iso(), []),
    ).toEqual(computeEdgeCurves(inXUnits.from, inXUnits.to, false, iso()))
  })
})

test('translateCurves moves every point of every curve', () => {
  const curve = { x0: 0, y0: 0, cx0: 1, cy0: 2, cx1: 3, cy1: 4, x1: 5, y1: 6 }
  expect(translateCurves([curve], 10, -1)).toEqual([
    { x0: 10, y0: -1, cx0: 11, cy0: 1, cx1: 13, cy1: 3, x1: 15, y1: 5 },
  ])
})

test('path ribbons fan the same screen px apart at any zoom', () => {
  const from = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
  ]
  const to = [
    { x: 20, y: 0 },
    { x: 30, y: 0 },
  ]
  for (const axis of [
    { scaleX: 0.01, scaleY: 1 },
    { scaleX: 10, scaleY: 10 },
  ]) {
    const [a, b] = pathRibbonOffsets(from, to, 2, axis)
    expect((b!.y - a!.y) * axis.scaleY).toBeCloseTo(3, 9)
  }
})

// a- to b+ leaves a's start for b's start, across the chord from a's end
test('path ribbons fan across the link as drawn, whichever ends it joins', () => {
  const a = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
  ]
  const b = [
    { x: 5, y: 5 },
    { x: 5, y: 15 },
  ]
  const join = edgeJoinOf(
    { from: 'a+', to: 'b+', fromStrand: '-', toStrand: '+' },
    true,
  )
  const curves = computeEdgeCurves(a, b, join, iso())
  const chord = {
    x: curves.at(-1)!.x1 - curves[0]!.x0,
    y: curves.at(-1)!.y1 - curves[0]!.y0,
  }
  expect(Math.hypot(chord.x, chord.y)).toBeGreaterThan(1)
  const offsets = pathRibbonOffsets(a, b, 3, iso(), curves)
  for (const o of offsets) {
    expect(o.x * chord.x + o.y * chord.y).toBeCloseTo(0, 9)
  }
  expect(Math.hypot(offsets[2]!.x, offsets[2]!.y)).toBeCloseTo(3, 9)
})

test('path ribbons of a link whose feet meet fan as its nodes say', () => {
  const a = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
  ]
  const hairpin = computeEdgeCurves(a, a, 'end', iso())
  expect(pathRibbonOffsets(a, a, 2, iso(), hairpin)).toEqual(
    pathRibbonOffsets(a, a, 2, iso()),
  )
})

// mulberry32
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

test.each([1, 2, 3, 4])(
  'the points counted near a polyline are those distanceToSegment finds a segment within reach of, seed %i',
  seed => {
    const next = random(seed)
    const reach = 12
    for (let n = 0; n < 40; n++) {
      const level = n % 3 === 0
      const upright = n % 3 === 1
      const magnitude = [1, 1e3, 1e6][n % 4 === 3 ? 2 : n % 2]!
      let x = (next() - 0.5) * magnitude
      let y = (next() - 0.5) * magnitude
      const line = Array.from({ length: 1 + Math.floor(next() * 300) }, () => {
        const step = next() < 0.05 ? 2000 : 40
        x += upright ? 0 : (next() - 0.3) * step
        y += level ? 0 : (next() - 0.3) * step
        return { x, y }
      })
      const points = Array.from({ length: 200 }, () => {
        const at = line[Math.floor(next() * line.length)]!
        const off = (next() < 0.5 ? -1 : 1) * (reach + (next() - 0.5) * 2)
        const across = next() < 0.5
        return {
          x: at.x + (across ? off : (next() - 0.5) * 30),
          y: at.y + (across ? (next() - 0.5) * 30 : off),
        }
      })
      const within = points.filter(p => {
        let near = false
        for (let i = 1; i < line.length; i++) {
          const a = line[i - 1]!
          const b = line[i]!
          near ||= distanceToSegment(p.x, p.y, a.x, a.y, b.x, b.y) <= reach
        }
        return near
      })
      const coordinates = (ps: { x: number; y: number }[]) => ({
        xs: ps.map(p => p.x),
        ys: ps.map(p => p.y),
      })
      const counted = (ps: { x: number; y: number }[], enough: number) =>
        pointsNearPolyline(coordinates(ps), coordinates(line), reach, enough)
      expect(counted(points, Infinity)).toBe(within.length)
      expect(Math.min(counted(points, 50), 51)).toBe(
        Math.min(within.length, 51),
      )
      for (const p of points.slice(0, 40)) {
        expect(counted([p], Infinity)).toBe(within.includes(p) ? 1 : 0)
      }
    }
  },
)

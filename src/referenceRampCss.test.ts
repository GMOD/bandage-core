import {
  RAMP_PIECE_DEG,
  rampGradientStops,
  rampHue,
  rampHueCss,
  rampPieces,
  rampStops,
} from './referenceRampCss'

const domain = { start: 1000, end: 2000 }

test('the hue runs 0 to 300 across the domain and holds past its ends', () => {
  expect(rampHue(1000, domain)).toBe(0)
  expect(rampHue(1500, domain)).toBe(150)
  expect(rampHue(2000, domain)).toBe(300)
  expect(rampHue(0, domain)).toBe(0)
  expect(rampHue(9000, domain)).toBe(300)
})

test('a span under a degree of hue reads as one flat hue', () => {
  expect(rampStops({ start: 1500, bp: 2 }, domain)).toEqual([150.3])
})

test('stops step at most 30 degrees, from the far end when reversed', () => {
  const forward = rampStops({ start: 1000, bp: 500 }, domain)
  expect(forward).toEqual([0, 30, 60, 90, 120, 150])
  expect(rampStops({ start: 1000, bp: 500, reversed: true }, domain)).toEqual(
    [...forward].reverse(),
  )
})

test('a span reaching past the domain holds its last hue there', () => {
  expect(rampStops({ start: 1800, bp: 400 }, domain)).toEqual([240, 300, 300])
})

describe('a ramp that runs there and back in a period', () => {
  const period = 360

  test("a base's hue is its own, whichever stretch is drawn", () => {
    const here = { start: 1000, end: 2000, period }
    const over = { start: 1300, end: 2300, period }
    for (const bp of [1300, 1439, 1440, 1999]) {
      expect(rampHue(bp, here)).toBe(rampHue(bp, over))
    }
    expect(rampHue(1440, here)).toBe(100)
    expect(rampHue(1439, here)).toBeCloseTo(101)
    expect(rampHue(1620, here)).toBe(280)
  })

  test('no hue comes near the gold exons are outlined in', () => {
    const hues = Array.from({ length: 1000 }, (_, bp) =>
      rampHue(bp, { start: 0, end: 10, period }),
    )
    expect(hues.every(hue => hue >= 100 && hue <= 280)).toBe(true)
  })

  test('its flat pieces are cut at the same bp from any span', () => {
    const inked = (start: number, bp: number) => {
      const pieces = rampPieces({ start, bp }, { start: 0, end: 1, period })
      return (at: number) =>
        pieces.find(p => at >= start + p.from * bp && at < start + p.to * bp)
          ?.at
    }
    const here = inked(1003, 400)
    const over = inked(1100, 777)
    for (let bp = 1100; bp < 1403; bp++) {
      expect(here(bp + 0.5)).toBe(over(bp + 0.5))
      expect(Math.abs(here(bp + 0.5)! - bp - 0.5)).toBeLessThanOrEqual(
        RAMP_PIECE_DEG / 2,
      )
    }
  })

  test('its stops turn back at the end of a run', () => {
    const at = { start: 1410, bp: 90 }
    const ramp = { start: 0, end: 10, period }
    expect(rampStops(at, ramp)).toEqual([130, 100, 130, 160])
    expect(rampStops({ ...at, reversed: true }, ramp)).toEqual([
      160, 130, 100, 130,
    ])
  })

  test("a key's swatch shows the hues of the range it states", () => {
    expect(
      rampGradientStops({ start: 60, end: 120, period }).map(s => s.color),
    ).toEqual([160, 190, 220].map(rampHueCss))
    expect(
      rampGradientStops({ start: 60, end: 120 }).map(s => s.color),
    ).toEqual(Array.from({ length: 11 }, (_, i) => rampHueCss(i * 30)))
  })
})

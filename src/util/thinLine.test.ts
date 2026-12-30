import { distanceToSegment } from './geometry'
import { thinLine } from './thinLine'

const arc = Array.from({ length: 400 }, (_, i) => ({
  x: 100 * Math.cos((i / 399) * Math.PI),
  y: 100 * Math.sin((i / 399) * Math.PI),
}))

test('a straight line keeps its two ends and the way it heads there', () => {
  const line = Array.from({ length: 300 }, (_, x) => ({ x, y: 7 }))
  expect(thinLine(line, 0.25).map(p => p.x)).toEqual([0, 1, 298, 299])
})

test('no point of a curve is further than asked from the line that is left', () => {
  const thin = thinLine(arc, 0.25)
  expect(thin.length).toBeLessThan(40)
  for (const p of arc) {
    const nearest = thin
      .slice(1)
      .reduce(
        (d, b, i) =>
          Math.min(
            d,
            distanceToSegment(p.x, p.y, thin[i]!.x, thin[i]!.y, b.x, b.y),
          ),
        Infinity,
      )
    expect(nearest).toBeLessThanOrEqual(0.25)
  }
})

test('a line of a few points, or of one point many times over, is left standing', () => {
  expect(thinLine([], 1)).toEqual([])
  expect(thinLine(arc.slice(0, 4), 1)).toEqual(arc.slice(0, 4))
  const point = Array.from({ length: 9 }, () => ({ x: 1, y: 1 }))
  expect(thinLine(point, 1).length).toBeGreaterThanOrEqual(2)
})

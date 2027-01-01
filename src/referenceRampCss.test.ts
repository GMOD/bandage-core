import { rampHue } from './referenceRampCss'

const domain = { start: 1000, end: 2000 }

test('the hue runs 0 to 300 across the domain and holds past its ends', () => {
  expect(rampHue(1000, domain)).toBe(0)
  expect(rampHue(1500, domain)).toBe(150)
  expect(rampHue(2000, domain)).toBe(300)
  expect(rampHue(0, domain)).toBe(0)
  expect(rampHue(9000, domain)).toBe(300)
})

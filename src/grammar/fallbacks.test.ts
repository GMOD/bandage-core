import { FALLBACK_CODES, fallbackOf, statedAt } from './fallbacks.ts'

const spec = {
  walks: [{ name: 'HG002#1' }, { name: 'NOPE' }],
  data: { frequencies: { s12: 0.4 } },
  paths: { show: true },
}

test('a path reads the value a spec states there, through its lists and keyed objects', () => {
  expect(statedAt(spec, 'walks[1].name')).toBe('NOPE')
  expect(statedAt(spec, 'data.frequencies.s12')).toBe(0.4)
  expect(statedAt(spec, 'paths')).toEqual({ show: true })
  expect(statedAt(spec, 'walks[2].name')).toBeUndefined()
  expect(statedAt(spec, 'nodes.encoding.color')).toBeUndefined()
})

test("a fallback holds what the spec stated and what was drawn, at its code's level", () => {
  expect(
    fallbackOf(spec, 'paths.show', 'paths-uncoloured', 'has no paths', false),
  ).toEqual({
    path: 'paths.show',
    code: 'paths-uncoloured',
    level: 'unhonoured',
    stated: true,
    drew: false,
    reason: 'has no paths',
  })
})

test('a fallback on a key the spec leaves unset is a default, whatever its code', () => {
  expect(
    fallbackOf(spec, 'links.encoding.strokeWidth', 'no-walks', 'one width'),
  ).toMatchObject({ level: 'default', stated: null, drew: null })
  expect(
    fallbackOf(
      { nodes: { encoding: { color: { scale: { domainMin: 1 } } } } },
      'nodes.encoding.color',
      'color-default',
      'by position',
    ).level,
  ).toBe('default')
})

test("a fallback on the graph's file keeps its level where the spec states no file", () => {
  expect(fallbackOf({}, 'data.url', 'overlaps-ignored', 'has')).toMatchObject({
    level: 'unhonoured',
    stated: null,
  })
})

test('every code is a kebab-case word', () => {
  for (const code of Object.keys(FALLBACK_CODES)) {
    expect(code).toMatch(/^[a-z]+(-[a-z]+)*$/)
  }
})

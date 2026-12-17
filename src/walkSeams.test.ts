import { SEAM_MAX_BP, seamBp } from './walkSeams'

const end = (kind: 'elsewhere' | 'nowhere' | 'edge' | 'beyond', bp = 0) => ({
  kind,
  ownBp: bp,
  missingBp: kind === 'elsewhere' ? bp : 0,
})

// two records of one contig, the first ending at 1,000 and the next starting
// `gap` on, each end at a departure that lacks `missing` bp
const records = (gap: number, missing = gap) =>
  [
    {
      start: 0,
      end: 1000,
      ends: { before: end('edge'), after: end('elsewhere', missing) },
    },
    {
      start: 1000 + gap,
      end: 3000 + gap,
      ends: { before: end('elsewhere', missing), after: end('edge') },
    },
  ] as const

test('two records meet at a seam where the walk file states one departure between them that lacks its bp', () => {
  const [last, next] = records(1005)
  expect(seamBp(last, next)).toBe(1005)
})

test('records parted by more than SEAM_MAX_BP stay apart, and one of exactly that is a seam', () => {
  const [last, next] = records(SEAM_MAX_BP)
  expect(seamBp(last, next)).toBe(SEAM_MAX_BP)
  const [lower, upper] = records(SEAM_MAX_BP + 1)
  expect(seamBp(lower, upper)).toBeUndefined()
})

test('no seam where the file states no departure that lacks sequence, the ends are of two departures, the records overlap or a span is unstated', () => {
  const [last, next] = records(300)
  expect(seamBp({ ...last, ends: undefined }, next)).toBeUndefined()
  expect(seamBp(last, { ...next, ends: undefined })).toBeUndefined()
  expect(
    seamBp(
      { ...last, ends: { ...last.ends, after: end('nowhere') } },
      { ...next, ends: { ...next.ends, before: end('nowhere') } },
    ),
  ).toBeUndefined()
  // a departure whose own sequence the file holds every step of
  expect(
    seamBp(
      {
        ...last,
        ends: {
          ...last.ends,
          after: { kind: 'elsewhere', ownBp: 300, missingBp: 0 },
        },
      },
      {
        ...next,
        ends: {
          ...next.ends,
          before: { kind: 'elsewhere', ownBp: 300, missingBp: 0 },
        },
      },
    ),
  ).toBeUndefined()
  expect(
    seamBp(last, {
      ...next,
      ends: { ...next.ends, before: end('elsewhere', 301) },
    }),
  ).toBeUndefined()
  expect(seamBp(last, { ...next, start: 999 })).toBeUndefined()
  expect(seamBp({ ...last, end: undefined }, next)).toBeUndefined()
})

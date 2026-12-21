import { expect, test } from 'vitest'

import { rangeText } from './walkKey'

test.each([
  ['chr13', 110_100_480, 114_364_328, 'chr13:110.1-114.4 Mb (4.3 Mb)'],
  ['chr13', 103_803_728, 114_364_328, 'chr13:103.8-114.4 Mb (10.6 Mb)'],
  ['chr22', 42_118_131, 42_152_887, 'chr22:42.118-42.153 Mb (34.8 kb)'],
  ['chr7', 13_506_579, 13_508_579, 'chr7:13.5066-13.5086 Mb (2 kb)'],
  ['chr15', 15_430_000, 15_440_000, 'chr15:15.43-15.44 Mb (10 kb)'],
  ['chr5', 145_584_982, 145_604_982, 'chr5:145.585-145.605 Mb (20 kb)'],
  ['chr2', 100_000_000, 110_000_000, 'chr2:100-110 Mb (10 Mb)'],
  ['chr1', 0, 4_300_000, 'chr1:0.0-4.3 Mb (4.3 Mb)'],
  ['chr8', 205_330, 255_330, 'chr8:205-255 kb (50 kb)'],
  ['chr4', 0, 3000, 'chr4:0-3 kb (3 kb)'],
  [undefined, 109_100, 122_000, '109-122 kb (12.9 kb)'],
])(
  'the ends of a stretch of 1 kb or more are written to within a twentieth of its length: %s %i-%i',
  (contig, start, end, text) => {
    expect(rangeText(contig, start, end)).toBe(text)
  },
)

test('a stretch under 1 kb is written to the base', () => {
  expect(rangeText('chr7', 13_506_579, 13_507_379)).toBe(
    'chr7:13,506,580-13,507,379 (800 bp)',
  )
})

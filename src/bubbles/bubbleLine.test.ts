import { expect, test } from 'vitest'

import { bubbleLabel as shapeLabel } from './bubbleLabel'
import { bubbleDescription, bubbleLabel, parseBubbleLine } from './bubbleLine'

// `gfa-to-tabix bubbles` rows for the same insertion after a 1 bp reference
// allele: known to be 300 bp, holding a gap in its assembly, and one of each
const line = (paths: number, longest: number, unknown: string) =>
  parseBubbleLine(
    `chr11\t99\t100\t4\t${paths}\t0\t1\t${longest}\t${unknown}\t.\t.\t1@99,4`,
  )

test('a length that is not known is not read as one more allele of the known length', () => {
  const gapped = line(2, 1, '1')
  expect(bubbleLabel(gapped)).toBe('1 bp or unknown length')
  expect(bubbleDescription(gapped)).toBe(
    '4 segments, up to 2 paths, 1 with a gap in an assembly',
  )
  expect(bubbleLabel(line(3, 300, '1'))).toBe('1-300 bp or unknown length')
})

test('a row where no length is known, the reference allele having a gap too, says so', () => {
  const none = parseBubbleLine(
    'chr1\t535351\t729571\t9\t4\t0\t.\t.\t2\t.\t.\ts1,s2',
  )
  expect(bubbleLabel(none)).toBe('unknown length')
  expect(bubbleDescription(none)).toBe(
    '9 segments, up to 4 paths, with a gap in an assembly',
  )
  expect(shapeLabel(none)).toBe('unknown length, 4 routes')
})

test('a row with no such allele reads as before, whichever tool wrote it', () => {
  for (const none of ['.', '-1']) {
    expect(bubbleLabel(line(2, 300, none))).toBe('1-300 bp')
    expect(bubbleDescription(line(2, 300, none))).toBe(
      '4 segments, up to 2 paths',
    )
  }
})

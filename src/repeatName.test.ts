import kir from '../test_data/repeats/kir-HG00128-2.json'
import ltr5 from '../test_data/repeats/ltr5-HG00097-1.json'
import mixed from '../test_data/repeats/mixed-HG00097-1.json'
import svaHG00642 from '../test_data/repeats/sva-HG00642-2.json'
import svaHG01109 from '../test_data/repeats/sva-HG01109-1.json'
import tgg from '../test_data/repeats/tgg-HG01109-1.json'
import { outLineAlignments, repeatName } from './repeatName'

// a RepeatMasker .out line over the 1-based inclusive [from, to]
const outLine = (from: number, to: number, family = 'AluY') =>
  `2000 10.0 0.0 0.0 c1 ${from} ${to} (1000) + ${family} SINE/Alu 1 300 (0) 7`

// an AluY alignment over the 0-based half-open [start, end)
const aluY = (start: number, end: number) => ({
  family: 'AluY',
  className: 'SINE/Alu',
  start,
  end,
})

const named = (fixture: {
  start: number
  end: number
  features: { description: string }[]
}) => {
  const alignments = outLineAlignments(fixture.features)
  return alignments && repeatName(alignments, fixture.start, fixture.end)
}

describe('repeatName of the .out lines in bigBed descriptions', () => {
  test('both SVA carriers at chr2:25,999,420 are SVA_F by their aligned bases, though an L1ME3B feature spans more of each', () => {
    expect(named(svaHG01109)).toEqual({
      family: 'SVA_F',
      className: 'Retroposon/SVA',
      bp: 2472,
      of: 2781,
    })
    expect(named(svaHG00642)).toEqual({
      family: 'SVA_F',
      className: 'Retroposon/SVA',
      bp: 2521,
      of: 2921,
    })
  })

  test('a plain LTR5_Hs and a (TGG)n insertion are named', () => {
    expect(named(ltr5)).toEqual({
      family: 'LTR5_Hs',
      className: 'LTR/ERVK',
      bp: 969,
      of: 975,
    })
    expect(named(tgg)).toEqual({
      family: '(TGG)n',
      className: 'Simple_repeat',
      bp: 1239,
      of: 1239,
    })
  })

  test('a stretch of many families and a KIR stretch are not named', () => {
    expect(named(mixed)).toBeUndefined()
    expect(named(kir)).toBeUndefined()
  })

  test('an empty or malformed description gives no alignments, even beside a line that reads', () => {
    expect(outLineAlignments([{ description: '' }])).toBeUndefined()
    expect(
      outLineAlignments([{ description: 'not an out line' }]),
    ).toBeUndefined()
    expect(
      outLineAlignments([
        { description: outLine(1, 100) },
        { description: '1 2 3' },
      ]),
    ).toBeUndefined()
    expect(outLineAlignments([])).toEqual([])
  })

  test('a line’s 1-based inclusive start and end are read as the 0-based half-open stretch it aligns over, each comma separated line its own alignment', () => {
    expect(
      outLineAlignments([
        { description: `${outLine(901, 960)},${outLine(1, 1, 'L2a')}` },
      ]),
    ).toEqual([
      aluY(900, 960),
      { family: 'L2a', className: 'SINE/Alu', start: 0, end: 1 },
    ])
  })
})

describe('repeatName', () => {
  test('names nothing of no alignments', () => {
    expect(repeatName([], 0, 100)).toBeUndefined()
  })

  test('a family covering exactly half the stretch is not named, and one base more is', () => {
    expect(repeatName([aluY(0, 50)], 0, 100)).toBeUndefined()
    expect(repeatName([aluY(0, 51)], 0, 100)).toEqual({
      family: 'AluY',
      className: 'SINE/Alu',
      bp: 51,
      of: 100,
    })
  })

  test("a family's overlapping alignments count each base once", () => {
    expect(repeatName([aluY(0, 30), aluY(10, 40)], 0, 100)).toBeUndefined()
    expect(repeatName([aluY(0, 40), aluY(0, 40)], 0, 100)).toBeUndefined()
    expect(repeatName([aluY(0, 30), aluY(20, 60)], 0, 100)?.bp).toBe(60)
  })

  test('alignments are clipped to the stretch', () => {
    expect(repeatName([aluY(0, 1000)], 900, 1100)).toBeUndefined()
    expect(repeatName([aluY(900, 960)], 900, 1000)).toEqual({
      family: 'AluY',
      className: 'SINE/Alu',
      bp: 60,
      of: 100,
    })
  })

  test('two families each over half name nothing', () => {
    expect(
      repeatName(
        [
          aluY(0, 60),
          { family: 'L2a', className: 'LINE/L2', start: 40, end: 100 },
        ],
        0,
        100,
      ),
    ).toBeUndefined()
  })
})

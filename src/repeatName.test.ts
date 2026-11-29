import kir from '../test_data/repeats/kir-HG00128-2.json'
import ltr5 from '../test_data/repeats/ltr5-HG00097-1.json'
import mixed from '../test_data/repeats/mixed-HG00097-1.json'
import svaHG00642 from '../test_data/repeats/sva-HG00642-2.json'
import svaHG01109 from '../test_data/repeats/sva-HG01109-1.json'
import tgg from '../test_data/repeats/tgg-HG01109-1.json'
import { repeatName } from './repeatName'

// a RepeatMasker .out line over the 1-based inclusive [from, to]
const outLine = (from: number, to: number, family = 'AluY') =>
  `2000 10.0 0.0 0.0 c1 ${from} ${to} (1000) + ${family} SINE/Alu 1 300 (0) 7`

const named = (fixture: {
  start: number
  end: number
  features: { description: string }[]
}) => repeatName(fixture.features, fixture.start, fixture.end)

describe('repeatName', () => {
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

  test('an empty or malformed description names nothing, even beside a line that would', () => {
    expect(repeatName([{ description: '' }], 0, 100)).toBeUndefined()
    expect(
      repeatName([{ description: 'not an out line' }], 0, 100),
    ).toBeUndefined()
    expect(
      repeatName(
        [{ description: outLine(1, 100) }, { description: '1 2 3' }],
        0,
        100,
      ),
    ).toBeUndefined()
    expect(repeatName([], 0, 100)).toBeUndefined()
  })

  test('a family covering exactly half the stretch is not named, and one base more is', () => {
    expect(
      repeatName([{ description: outLine(1, 50) }], 0, 100),
    ).toBeUndefined()
    expect(repeatName([{ description: outLine(1, 51) }], 0, 100)).toEqual({
      family: 'AluY',
      className: 'SINE/Alu',
      bp: 51,
      of: 100,
    })
  })

  test("a family's overlapping lines count each base once, within one feature or across two", () => {
    expect(
      repeatName(
        [{ description: `${outLine(1, 30)},${outLine(11, 40)}` }],
        0,
        100,
      ),
    ).toBeUndefined()
    expect(
      repeatName(
        [{ description: outLine(1, 40) }, { description: outLine(1, 40) }],
        0,
        100,
      ),
    ).toBeUndefined()
    expect(
      repeatName(
        [{ description: `${outLine(1, 30)},${outLine(21, 60)}` }],
        0,
        100,
      )?.bp,
    ).toBe(60)
  })

  test('lines are clipped to the stretch, their 1-based start read as the base before it', () => {
    expect(
      repeatName([{ description: outLine(1, 1000) }], 900, 1100),
    ).toBeUndefined()
    expect(repeatName([{ description: outLine(901, 960) }], 900, 1000)).toEqual(
      { family: 'AluY', className: 'SINE/Alu', bp: 60, of: 100 },
    )
  })
})

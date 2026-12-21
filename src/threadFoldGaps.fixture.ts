import { departureTable } from './gfa/departures'

import type { Departure } from './gfa/departures'
import type { GraphTables } from './gfa/graphTables'

// Tables of reference `ref#0#chr` over `nodes`, 1 kb each unless `lengths`
// says otherwise, laid end to end in their order, and walk records over them,
// each a contig range and steps, a reversed step behind a dash, with the
// departures between them
export function toyTables(
  names: readonly string[],
  records: readonly (readonly [
    name: string,
    start: number,
    end: number,
    steps: string,
  ])[],
  departures: readonly Departure[],
  lengths: Readonly<Record<string, number>> = {},
): GraphTables {
  const at = new Map(names.map((name, i) => [name, i]))
  const bp = names.map(name => lengths[name] ?? 1000)
  const starts = bp.map((_, i) => bp.slice(0, i).reduce((a, b) => a + b, 0))
  const steps = records.map(([, , , route]) => route.split(' '))
  const flat = steps.flat()
  const nodeOf = (step: string) => at.get(step.replace(/^-/, ''))!
  const links = new Map<string, [number, number, number]>()
  for (const route of steps) {
    route.slice(1).forEach((step, k) => {
      const from = route[k]!
      links.set(`${from} ${step}`, [
        nodeOf(from),
        nodeOf(step),
        (from.startsWith('-') ? 1 : 0) | (step.startsWith('-') ? 2 : 0),
      ])
    })
  }
  const offsets = [0]
  for (const route of steps) {
    offsets.push(offsets.at(-1)! + route.length)
  }
  return {
    nodes: {
      names: [...names],
      lengths: Int32Array.from(bp),
      refs: Int32Array.from(names, () => 0),
      starts: Float64Array.from(starts),
      ranks: Int32Array.from(names, () => 0),
      refNames: ['ref#0#chr'],
    },
    links: {
      from: Int32Array.from(links.values(), ([from]) => from),
      to: Int32Array.from(links.values(), ([, to]) => to),
      strands: Uint8Array.from(links.values(), ([, , strands]) => strands),
    },
    walks: {
      names: records.map(([name]) => name),
      starts: Float64Array.from(records, ([, start]) => start),
      ends: Float64Array.from(records, ([, , end]) => end),
      offsets: Int32Array.from(offsets),
      steps: Int32Array.from(flat, nodeOf),
      reversed: Uint8Array.from(flat, step => (step.startsWith('-') ? 1 : 0)),
      refStarts: Float64Array.from(flat, step => starts[nodeOf(step)]!),
    },
    departures: departureTable([...departures]),
    revisited: 0,
  }
}

export const departure = (o: Partial<Departure>): Departure => ({
  name: 'h1#1#ctg1',
  hapStart: 0,
  ownBp: 300,
  missingBp: 300,
  leavePos: 0,
  leaveReversed: false,
  leavePasses: 1,
  rejoinPos: 0,
  rejoinReversed: false,
  rejoinPasses: 1,
  fromSteps: false,
  ...o,
})

// h1 is two records of contig ctg1, forward to the end of a and forward from
// there on over b and c, rejoining where it left: 300 bp inserted that the
// graph leaves out, as HG03017#2's 62.8 kb at chr7:13.5 Mb
export const pointGap = () =>
  toyTables(
    ['a', 'b', 'c'],
    [
      ['ref#0#chr', 0, 3000, 'a b c'],
      ['h1#1#ctg1', 0, 1000, 'a'],
      ['h1#1#ctg1', 1300, 3300, 'b c'],
    ],
    [departure({ hapStart: 1000, leavePos: 1000, rejoinPos: 1000 })],
  )

// h1 as HG02583#1 at chr22:23.97 Mb: two records of contig ctg1, forward to
// the end of a, then from the end of c, 2,159 bp, back to its start and on
// forward over d, with 15,804 bp of the contig between them that the file
// holds no step of, as one departure states it
export const turnedGap = () =>
  toyTables(
    ['a', 'b', 'c', 'd'],
    [
      ['ref#0#chr', 0, 9159, 'a b c d'],
      ['h1#1#ctg1', 0, 1000, 'a'],
      ['h1#1#ctg1', 16_804, 23_963, '-c d'],
      ['h2#1#ctg1', 0, 9159, 'a b c d'],
    ],
    [
      departure({
        hapStart: 1000,
        ownBp: 15_804,
        missingBp: 15_804,
        leavePos: 1000,
        rejoinPos: 4159,
        rejoinReversed: true,
      }),
    ],
    { c: 2159, d: 5000 },
  )

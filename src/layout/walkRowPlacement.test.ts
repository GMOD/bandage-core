import { gfaTables } from '../gfa/gfaTables'
import { loadGraph } from '../pipeline'
import {
  NOT_LOADED_COLOR,
  computeReferenceRamp,
} from '../renderer/GeometryBuilder'
import { abgrHex } from '../renderer/colorBits'
import { encodedColor } from '../walkEncoding'
import { walkLift } from '../walkHighlight'
import { walkRowRuns, walkRowsOf } from './walkRowRuns'
import { walkRows } from './walkRows'

import type { GraphTables } from '../gfa/graphTables'
import type { Graph } from '../types'
import type { WalkRow } from './walkRows'

// Where a row places each step on a node the reference passes more than once.
// The reference walks u1, r, m, r, u2: r, 50 bp, at chr:100 and chr:250, the
// others 100 bp at chr:0, chr:150 and chr:300. x, 30 bp, is off it.
const twoCopies = (walks: string[], reference = '>u1>r>m>r>u2') =>
  loadGraph(
    [
      'H\tVN:Z:1.1',
      ...Object.entries({ u1: 100, r: 50, m: 100, u2: 100, x: 30 }).map(
        ([id, bp]) => `S\t${id}\t${'A'.repeat(bp)}`,
      ),
      `W\tref\t0\tchr\t0\t400\t${reference}`,
      ...walks,
    ].join('\n'),
    'copies',
  )

// each run's bp and where it starts on the reference
const runsOf = (graph: Graph) =>
  walkRows(graph)!.rows[0]!.runs.map(run => [run.bp, run.referenceStart])

const hap = (steps: string, start = 0, end = '*') =>
  `W\thap\t1\tc\t${start}\t${end}\t${steps}`

describe('a step on a node the reference passes twice', () => {
  test('takes the pass the step after it continues, where the walk starts on it', () => {
    expect(runsOf(twoCopies([hap('>r>u2')]))).toEqual([[150, 250]])
    expect(runsOf(twoCopies([hap('>m>r>u2')]))).toEqual([[250, 150]])
    expect(runsOf(twoCopies([hap('>r>m')]))).toEqual([[150, 100]])
  })

  test('takes its first pass on a walk with no step on a node passed once', () => {
    expect(runsOf(twoCopies([hap('>r>x>r')]))).toEqual([
      [50, 100],
      [30, undefined],
      [50, 100],
    ])
  })

  test('takes the pass nearest where the walk last left the reference', () => {
    expect(runsOf(twoCopies([hap('>u1>x>r>x>u2>x>r')]))).toEqual([
      [100, 0],
      [30, undefined],
      [50, 100],
      [30, undefined],
      [100, 300],
      [30, undefined],
      [50, 250],
    ])
  })

  test('takes the pass a walk reading the reference backwards comes to', () => {
    expect(runsOf(twoCopies([hap('<u2<r<m<r<u1')]))).toEqual([[400, 0]])
  })

  // <r<m reads m then r backwards, the pass at chr:250: the steps before the
  // first on a node passed once are placed as a walk running along the
  // reference would lie, whatever strand they are stepped on
  test('takes the pass before a node passed once for a step before it, though the walk steps both reversed', () => {
    expect(runsOf(twoCopies([hap('<r<m')]))).toEqual([
      [50, 100],
      [100, 150],
    ])
  })

  test("follows the walk's earlier piece, across the gap between its pieces", () => {
    expect(
      runsOf(twoCopies([hap('>m', 0, '100'), hap('>r>x', 500, '580')])),
    ).toEqual([
      [100, 150],
      [400, undefined],
      [50, 250],
      [30, undefined],
    ])
    expect(
      runsOf(twoCopies([hap('>x>r', 0, '80'), hap('>u2', 500, '600')])),
    ).toEqual([
      [30, undefined],
      [50, 250],
      [420, undefined],
      [100, 300],
    ])
  })

  test('skips a step on a node not loaded', () => {
    const graph = twoCopies([hap('>u1>m>r')])
    const unloaded = {
      ...graph,
      nodes: graph.nodes.map(node =>
        node.name === 'm' ? { ...node, placeholder: true as const } : node,
      ),
    }
    expect(runsOf(graph)).toEqual([
      [100, 0],
      [150, 150],
    ])
    expect(runsOf(unloaded)).toEqual([
      [100, 0],
      [100, undefined],
      [50, 100],
    ])
  })
})

// The reference walks a, r, r, b, 10 bp each: r in tandem at chr:10 and chr:20
describe('a step between two passes that both abut where the walk left the reference', () => {
  const tandem = (steps: string) =>
    loadGraph(
      [
        'H\tVN:Z:1.1',
        ...['a', 'r', 'b'].map(id => `S\t${id}\t${'A'.repeat(10)}`),
        'W\tref\t0\tchr\t0\t40\t>a>r>r>b',
        hap(steps),
      ].join('\n'),
      'tandem',
    )

  test('takes the one the walk runs on into', () => {
    expect(runsOf(tandem('>a>r>r>b'))).toEqual([[40, 0]])
    expect(runsOf(tandem('>r>r>b'))).toEqual([[30, 10]])
    expect(runsOf(tandem('<b<r<r<a'))).toEqual([[40, 0]])
  })

  test('takes the last of them again on a third pass', () => {
    expect(runsOf(tandem('>a>r>r>r>b'))).toEqual([
      [30, 0],
      [20, 20],
    ])
  })
})

// Where a row's bar has each of its walk's steps on the reference, by node in
// the order the walk takes them, undefined off it
function rowPlaces(row: WalkRow) {
  const places = new Map<string, (number | 'unloaded' | undefined)[]>()
  for (const visit of row.visits ?? []) {
    const run = row.runs.findLast(r => r.start <= visit.start)!
    const along = visit.start - run.start
    const place =
      run.referenceStart === undefined
        ? undefined
        : run.reversed
          ? run.referenceStart + run.bp - along - visit.bp
          : run.referenceStart + along
    places.set(visit.node, [
      ...(places.get(visit.node) ?? []),
      visit.unloaded ? 'unloaded' : place,
    ])
  }
  return places
}

// The ink a walk's lane under the reference ramp takes at each visit, beside
// the ink of where its row has that step
function laneAndRow(
  graph: Graph,
  rows = walkRows(graph, undefined, 1, VISITS)!,
) {
  const bp = new Map(graph.nodes.map(node => [node.id, node.length]))
  const ramp = computeReferenceRamp(graph, {
    start: rows.origin,
    end: rows.origin + rows.reference.bp,
  })
  return [rows.reference, ...rows.rows].map(row => {
    const [walk] = walkLift(
      graph,
      [{ walk: row.name, color: { field: 'reference', scheme: 'rainbow' } }],
      ramp,
    )!.walks
    const inks = (colors: Iterable<[string, number[]]>) =>
      Object.fromEntries([...colors].map(([id, c]) => [id, c.map(abgrHex)]))
    return {
      walk: row.name,
      lane: inks(walk!.passColors),
      row: inks(
        [...rowPlaces(row)].map(([id, places]) => [
          id,
          places.map(place =>
            place === 'unloaded'
              ? NOT_LOADED_COLOR
              : encodedColor(
                  walk!.encoding,
                  place === undefined
                    ? undefined
                    : (place + bp.get(id)! / 2 - ramp.start) / ramp.span,
                ),
          ),
        ]),
      ),
    }
  })
}

const VISITS = { visits: true }

function expectLanesOnRows(graph: Graph) {
  for (const { walk, lane, row } of laneAndRow(graph)) {
    expect({ walk, ink: lane }).toEqual({ walk, ink: row })
  }
}

describe("a walk's lane under the reference ramp takes the pass its row places each step on", () => {
  // the hue of the reference's bp `mid` on a ramp over chr:0-400
  const hueAt = (graph: Graph, mid: number) => {
    const [walk] = walkLift(graph, [REFERENCE_LANE])!.walks
    return abgrHex(encodedColor(walk!.encoding, mid / 400))
  }
  const REFERENCE_LANE = {
    walk: 'hap#1#c',
    color: { field: 'reference', scheme: 'rainbow' },
  } as const
  const inkOf = (graph: Graph, id: string) =>
    walkLift(graph, [REFERENCE_LANE], computeReferenceRamp(graph, CHR))!
      .walks[0]!.passColors.get(id)!
      .map(abgrHex)
  const CHR = { start: 0, end: 400 }

  test('where the walk starts on a node passed twice', () => {
    for (const steps of ['>r>u2', '>m>r>u2']) {
      const graph = twoCopies([hap(steps)])
      expect(inkOf(graph, 'r+')).toEqual([hueAt(graph, 275)])
      expectLanesOnRows(graph)
    }
  })

  test("where a piece starts on one, by the walk's piece before it", () => {
    const graph = twoCopies([hap('>m', 0, '100'), hap('>r>x', 500, '580')])
    expect(inkOf(graph, 'r+')).toEqual([hueAt(graph, 275)])
    expectLanesOnRows(graph)
  })

  test('where two passes abut the step before', () => {
    const graph = loadGraph(
      [
        'H\tVN:Z:1.1',
        ...['a', 'r', 'b'].map(id => `S\t${id}\t${'A'.repeat(100)}`),
        'W\tref\t0\tchr\t0\t400\t>a>r>r>b',
        hap('>r>r>b'),
      ].join('\n'),
      'tandem',
    )
    expect(inkOf(graph, 'r+')).toEqual([hueAt(graph, 150), hueAt(graph, 250)])
    expectLanesOnRows(graph)
  })

  test('on every walk the rows above place', () => {
    for (const walks of [
      [hap('>r>x>r')],
      [hap('>u1>x>r>x>u2>x>r')],
      [hap('<u2<r<m<r<u1')],
      [hap('<r<m')],
      [hap('>x>r', 0, '80'), hap('>u2', 500, '600')],
      [hap('>u1>m>r')],
    ]) {
      expectLanesOnRows(twoCopies(walks))
    }
  })

  test('past a node not loaded', () => {
    const graph = twoCopies([hap('>u1>m>r')])
    expectLanesOnRows({
      ...graph,
      nodes: graph.nodes.map(node =>
        node.name === 'm' ? { ...node, placeholder: true as const } : node,
      ),
    })
  })
})

// The reference walks r at chr:100 and chr:250 as above, its nodes tagged
// with where it first has them, and hap walks u1, x, r and u2: a walk file's
// tables state which pass of r its step lies on
describe("a lane takes the pass a walk file's tables state for a step", () => {
  const stating = (passes: number[]) => {
    const t = gfaTables(
      [
        ...Object.entries({ u1: 0, r: 100, m: 150, u2: 300 }).map(
          ([id, start]) =>
            `S\t${id}\t*\tLN:i:${id === 'r' ? 50 : 100}\tSN:Z:chr\tSO:i:${start}\tSR:i:0`,
        ),
        'S\tx\t*\tLN:i:30',
        'W\tref\t0\tchr\t0\t400\t>u1>r>m>r>u2',
        'W\thap\t1\tc\t0\t280\t>u1>x>r>u2',
      ].join('\n'),
    )!
    return {
      ...t,
      walks: {
        ...t.walks,
        refStarts: Float64Array.from([0, 100, 150, 250, 300, ...passes]),
      },
    }
  }
  const lane = (t: GraphTables) => {
    const graph = loadGraph(t, 'stated')
    const [walk] = walkLift(
      graph,
      [{ walk: 'hap#1#c', color: { field: 'reference', scheme: 'rainbow' } }],
      computeReferenceRamp(graph, { start: 0, end: 400 }),
    )!.walks
    const hue = (mid?: number) =>
      abgrHex(encodedColor(walk!.encoding, mid === undefined ? mid : mid / 400))
    return { ink: abgrHex(walk!.passColors.get('r+')![0]!), hue, graph }
  }

  test('the second, though the first is nearer', () => {
    const { ink, hue, graph } = lane(stating([0, Number.NaN, 250, 300]))
    expect(ink).toBe(hue(275))
    expectLanesOnRows(graph)
  })

  test('the first', () => {
    const { ink, hue, graph } = lane(stating([0, Number.NaN, 100, 300]))
    expect(ink).toBe(hue(125))
    expectLanesOnRows(graph)
  })

  test('none, where they state the step off the reference or at a pass the cut lacks', () => {
    for (const r of [Number.NaN, 9000]) {
      const { ink, hue, graph } = lane(stating([0, Number.NaN, r, 300]))
      expect(ink).toBe(hue())
      expectLanesOnRows(graph)
    }
  })
})

describe('a lane takes the place a node is tagged with', () => {
  const tagged = (...walks: string[]) =>
    loadGraph(
      [
        'H\tVN:Z:1.1',
        ...['a', 'b', 'c', 'd'].map(
          (id, i) =>
            `S\t${id}\t*\tLN:i:100\tSN:Z:chr1\tSO:i:${1000 + 100 * i}\tSR:i:0`,
        ),
        'S\tx\t*\tLN:i:50',
        ...walks,
      ].join('\n'),
      'tagged',
    )
  const HAPLOTYPES = [
    'W\tHG1\t1\tctg\t0\t250\t>b>x>d',
    'W\tHG2\t1\tctg\t0\t400\t>a>b>c>d',
  ]
  const expectLanesOnTags = (graph: Graph) => {
    const ramp = computeReferenceRamp(graph, { start: 1000, end: 1400 })
    const tags = new Map(
      graph.nodes.flatMap(n => (n.stable ? [[n.id, n.stable.start]] : [])),
    )
    for (const { name } of graph.paths!) {
      const [lane] = walkLift(
        graph,
        [{ walk: name, color: { field: 'reference', scheme: 'rainbow' } }],
        ramp,
      )!.walks
      const inkAt = (start: number | undefined) =>
        abgrHex(
          encodedColor(
            lane!.encoding,
            start === undefined ? undefined : (start - 950) / 400,
          ),
        )
      for (const [id, inks] of lane!.passColors) {
        expect([name, id, ...inks.map(abgrHex)]).toEqual([
          name,
          id,
          inkAt(tags.get(id)),
        ])
      }
    }
  }

  test('where no walk is the one the tags name', () => {
    expectLanesOnTags(tagged(...HAPLOTYPES))
    expectLanesOnTags(
      tagged(...HAPLOTYPES, 'W\tGRCh38\t0\tchr1\t1000\t1400\t>a>b>c>d'),
    )
  })

  test('where the reference walk states another start', () => {
    expectLanesOnTags(
      tagged('P\tchr1\ta+,b+,c+,d+\t*', 'P\tHG2#1#ctg\ta+,b+,x+,d+\t*'),
    )
  })

  test("past the end of the cut's reference walk", () => {
    expectLanesOnTags(
      tagged('W\tchr1\t0\tchr1\t1100\t1300\t>b>c', ...HAPLOTYPES),
    )
    expectLanesOnTags(tagged('P\tchr1:1100-1300\tb+,c+\t*', ...HAPLOTYPES))
  })
})

function random(seed: number) {
  let s = seed >>> 0
  const next = () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
  return { next, int: (n: number) => Math.floor(next() * n) }
}

// A cut whose reference walks some of its nodes more than once, in tandem or
// apart, in one record or two, under one to three walks of one to three
// pieces that step along it either way, jump about it and leave it for nodes
// of their own. `tagged` names the reference on its nodes, as a walk file's
// cut does, and states each step's pass: one of its node's at random, none,
// or one the cut lacks.
function randomCut(seed: number, tagged: boolean) {
  const { next, int } = random(seed)
  const strand = (back: boolean) => (back !== next() < 0.1 ? '<' : '>')
  const bp = Array.from({ length: 4 + int(8) }, () => 10 * (1 + int(20)))
  const ownBp = Array.from({ length: 1 + int(4) }, () => 10 * (1 + int(9)))
  const reference = bp.map((_, node) => node)
  for (let again = int(4); again > 0; again--) {
    const at = 1 + int(reference.length)
    reference.splice(at, 0, next() < 0.3 ? reference[at - 1]! : int(bp.length))
  }
  const split = next() < 0.25 ? 1 + int(reference.length - 1) : 0
  const records = split
    ? [reference.slice(0, split), reference.slice(split)]
    : [reference]
  const passes = bp.map((): number[] => [])
  const walks: string[] = []
  const stated: number[] = []
  let pos = 0
  for (const record of records) {
    const start = pos
    for (const node of record) {
      passes[node]!.push(pos)
      stated.push(pos)
      pos += bp[node]!
    }
    walks.push(
      `W\tref\t0\tchr\t${start}\t${pos}\t${record.map(node => `${strand(false)}r${node}`).join('')}`,
    )
    pos += 10 * int(30)
  }
  for (let walk = 0, count = 1 + int(3); walk < count; walk++) {
    let start = 10 * int(20)
    for (let pieces = 1 + int(3); pieces > 0; pieces--) {
      const back = next() < 0.25
      const steps: string[] = []
      let at = int(bp.length)
      let end = start
      for (let n = 1 + int(10); n > 0; n--) {
        const own = next() < 0.2 ? int(ownBp.length) : -1
        const elsewhere = 100_000 + 10 * int(100)
        const roll = next()
        stated.push(
          own >= 0
            ? roll < 0.1
              ? elsewhere
              : Number.NaN
            : roll < 0.7
              ? passes[at]![int(passes[at]!.length)]!
              : roll < 0.85
                ? Number.NaN
                : elsewhere,
        )
        steps.push(`${strand(back)}${own >= 0 ? `x${own}` : `r${at}`}`)
        end += own >= 0 ? ownBp[own]! : bp[at]!
        at =
          own >= 0
            ? at
            : next() < 0.2
              ? int(bp.length)
              : Math.max(0, Math.min(bp.length - 1, at + (back ? -1 : 1)))
      }
      walks.push(`W\th${walk}\t1\tc\t${start}\t${end}\t${steps.join('')}`)
      start = end + 10 * int(30)
    }
  }
  const gfa = [
    'H\tVN:Z:1.1',
    ...bp.map(
      (len, node) =>
        `S\tr${node}\t*\tLN:i:${len}${tagged ? `\tSN:Z:ref#0#chr\tSO:i:${passes[node]![0]}\tSR:i:0` : ''}`,
    ),
    ...ownBp.map((len, node) => `S\tx${node}\t*\tLN:i:${len}`),
    ...walks,
  ].join('\n')
  const tables = gfaTables(gfa)!
  const graph = loadGraph(
    tagged
      ? {
          ...tables,
          walks: { ...tables.walks, refStarts: Float64Array.from(stated) },
        }
      : tables,
    'random',
  )
  const unloaded = next() < 0.15 ? `r${int(bp.length)}` : undefined
  return {
    gfa,
    stated: tagged ? stated : undefined,
    // the steps walks other than the reference take on a node it passes
    // more than once
    onCopies: (graph.paths ?? [])
      .filter(path => !path.name.startsWith('ref#'))
      .flatMap(path => path.nodeIds)
      .filter(id => id.startsWith('r') && passes[+id.slice(1, -1)]!.length > 1)
      .length,
    graph: {
      ...graph,
      nodes: graph.nodes.map(node =>
        node.name === unloaded ? { ...node, placeholder: true as const } : node,
      ),
    },
  }
}

describe('on random cuts whose reference walks nodes more than once', () => {
  const disagreements = (tagged: boolean, seeds: number) => {
    const found: unknown[] = []
    let onCopies = 0
    for (let seed = 1; seed <= seeds; seed++) {
      const cut = randomCut(seed, tagged)
      onCopies += cut.onCopies
      for (const { walk, lane, row } of laneAndRow(cut.graph)) {
        if (JSON.stringify(lane) !== JSON.stringify(row)) {
          found.push({
            seed,
            walk,
            lane,
            row,
            gfa: cut.gfa,
            stated: cut.stated,
          })
        }
      }
    }
    return { found: found.slice(0, 1), onCopies }
  }

  test("a lane's ink is its row's place at every step, placed by the step beside it", () => {
    const { found, onCopies } = disagreements(false, 400)
    expect(found).toEqual([])
    expect(onCopies).toBeGreaterThan(1000)
  })

  test("and placed by the pass a walk file's tables state", () => {
    const { found, onCopies } = disagreements(true, 400)
    expect(found).toEqual([])
    expect(onCopies).toBeGreaterThan(1000)
  })

  test("the tables' rows place each step where their graph's rows do", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const { gfa, stated } = randomCut(seed, true)
      const tables = gfaTables(gfa)!
      const stating = {
        ...tables,
        walks: { ...tables.walks, refStarts: Float64Array.from(stated!) },
      }
      const places = (rows: { reference: WalkRow; rows: WalkRow[] }) =>
        [rows.reference, ...rows.rows].map(row => [
          row.name,
          [...rowPlaces(row)],
        ])
      expect({
        seed,
        places: places(walkRowsOf(walkRowRuns(stating, undefined, VISITS)!)),
      }).toEqual({
        seed,
        places: places(
          walkRows(loadGraph(stating, 'random'), undefined, 1, VISITS)!,
        ),
      })
    }
  })
})

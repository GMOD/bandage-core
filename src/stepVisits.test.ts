import { pathOrigin } from './pathAnchoring'
import { PathVisits, PathVisitsBuilder } from './pathVisits'
import { stepVisits } from './stepVisits'
import { pushAll } from './util/groups'

interface Record {
  name: string
  nodeIds: string[]
}

// a node's id is its segment's name and the strand it is drawn on; `x` is a
// node the graph does not hold
const segmentOf = (id: string) =>
  id.startsWith('x') ? undefined : id.slice(0, -1)

const sampleOf = (name: string) => name.split('#')[0]!

// `records` filed as a graph files them: every record's steps in path order,
// a step `<s` read in reverse
function filed(records: readonly Record[], reversed: readonly string[] = []) {
  const builder = new PathVisitsBuilder()
  records.forEach((record, r) => {
    const origin = pathOrigin(record.name)
    record.nodeIds.forEach((id, i) => {
      const segment = segmentOf(id)
      if (segment !== undefined) {
        builder.add(
          segment,
          origin.name,
          sampleOf(origin.name),
          origin.start + i,
          reversed.includes(`${r}:${i}`),
        )
      }
    })
  })
  return builder.build()
}

// the visits with each segment's kept ones in the order `order` gives them
function refiled(visits: PathVisits, order: (block: number[]) => number[]) {
  const kept: number[] = []
  const offsets = [0]
  visits.segments.forEach((_, s) => {
    const block: number[] = []
    for (let i = visits.offsets[s]!; i < visits.offsets[s + 1]!; i++) {
      block.push(i)
    }
    pushAll(kept, order(block))
    offsets.push(kept.length)
  })
  return new PathVisits({
    segments: visits.segments,
    offsets: Int32Array.from(offsets),
    path: Int32Array.from(kept, i => visits.path[i]!),
    start: Float64Array.from(kept, i => visits.start[i]!),
    reversed: Uint8Array.from(kept, i => visits.reversed[i]!),
    paths: visits.paths,
    samples: visits.samples,
  })
}

// each step's visit as 17.1.0 read it at every site: the records' steps
// replayed in order, each walk's visits at a segment searched for
function replayed(visits: PathVisits, records: readonly Record[]) {
  const next = visits.replay()
  return records.map(record => {
    const walk = visits.pathIndex(pathOrigin(record.name).name)
    return record.nodeIds.map(id => {
      const segment = segmentOf(id)
      return segment === undefined ? -1 : next(visits.slot(segment), walk)
    })
  })
}

const read = (visits: PathVisits, records: readonly Record[]) =>
  stepVisits(visits, records, segmentOf).map(steps => [...steps])

const told = (visits: PathVisits, records: readonly Record[]) =>
  read(visits, records).map(steps =>
    steps.map(at =>
      at < 0 ? undefined : `${visits.strand(at)}${visits.start[at]}`,
    ),
  )

// B steps `a` twice and reads it in reverse the second time, and A is in two
// records, the second stepping `a` again
const records: Record[] = [
  { name: 'A#1#c:0-3', nodeIds: ['a+', 'b+', 'c+'] },
  { name: 'B#1#c:100-104', nodeIds: ['a+', 'd+', 'a+', 'c+'] },
  { name: 'A#1#c:50-52', nodeIds: ['a+', 'c+'] },
]
const reversed = ['1:2']

test("each step reads its own visit's strand and start where the visits are filed in path order, with none searched for", () => {
  const visits = filed(records, reversed)
  const replay = vi.spyOn(visits, 'replay')
  expect(told(visits, records)).toEqual([
    ['+0', '+1', '+2'],
    ['+100', '+101', '-102', '+103'],
    ['+50', '+51'],
  ])
  expect(replay).not.toHaveBeenCalled()
})

test('records taken in another order than their visits were filed in read what a replay reads', () => {
  const visits = filed(records, reversed)
  const order = [records[1]!, records[2]!, records[0]!]
  const replay = vi.spyOn(visits, 'replay')
  expect(told(visits, order)).toEqual([
    ['+100', '+101', '-102', '+103'],
    ['+0', '+2'],
    ['+50', '+1', '+51'],
  ])
  expect(replay).toHaveBeenCalledOnce()
  expect(read(visits, order)).toEqual(replayed(visits, order))
})

test("a segment's visits filed walk by walk, B's ahead of A's, are found for each step", () => {
  const inOrder = filed(records, reversed)
  const visits = refiled(inOrder, block =>
    block.toSorted((i, j) => inOrder.path[j]! - inOrder.path[i]!),
  )
  expect(visits.get('a')?.map(visit => visit.start)).toEqual([100, 102, 0, 50])
  expect(told(visits, records)).toEqual([
    ['+0', '+1', '+2'],
    ['+100', '+101', '-102', '+103'],
    ['+50', '+51'],
  ])
})

test('a step has no visit at a node the graph lacks, on a walk the visits do not name, or past its walk’s last visit there', () => {
  const visits = filed(records, reversed)
  expect(
    told(visits, [
      { name: 'A#1#c:0-3', nodeIds: ['a+', 'x+', 'b+', 'b+'] },
      { name: 'C#1#c', nodeIds: ['a+', 'c+'] },
      { name: 'B#1#c:100-104', nodeIds: ['a+', 'a+', 'a+'] },
    ]),
  ).toEqual([
    ['+0', undefined, '+1', undefined],
    [undefined, undefined],
    ['+100', '-102', undefined],
  ])
})

// mulberry32
function seeded(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// walks that revisit nodes and read steps in reverse, some in several
// records, some records with no steps
function randomRecords(rand: () => number) {
  const int = (n: number) => Math.floor(rand() * n)
  const segments = 1 + int(8)
  const out: Record[] = []
  const flipped: string[] = []
  const walks = 1 + int(5)
  for (let w = 0; w < walks; w++) {
    const pieces = 1 + int(3)
    for (let piece = 0; piece < pieces; piece++) {
      const steps = int(10)
      const start = piece * 100
      for (let i = 0; i < steps; i++) {
        if (rand() < 0.3) {
          flipped.push(`${out.length}:${i}`)
        }
      }
      out.push({
        name: `W${w}#1#c:${start}-${start + steps}`,
        nodeIds: Array.from(
          { length: steps },
          () => `${rand() < 0.05 ? 'x' : `s${int(segments)}`}+`,
        ),
      })
    }
  }
  const shuffled = out
    .map((record, r) => ({ record, r, at: rand() }))
    .sort((a, b) => a.at - b.at)
  return {
    records: rand() < 0.3 ? shuffled.map(({ record }) => record) : out,
    visits: filed(out, flipped),
  }
}

test('agrees with a replay on random walks, their visits in path order and out of it', () => {
  const tally = { inOrder: 0, replayed: 0, steps: 0, unvisited: 0 }
  for (let seed = 1; seed <= 600; seed++) {
    const rand = seeded(seed)
    const { records: walked, visits: inOrder } = randomRecords(rand)
    const shuffle = (block: number[]) =>
      block
        .map(i => ({ i, at: rand() }))
        .sort((a, b) => a.at - b.at)
        .map(({ i }) => i)
    const cases: [string, PathVisits, Record[]][] = [
      ['as filed', inOrder, walked],
      ['shuffled', refiled(inOrder, shuffle), walked],
      [
        'some visits lost',
        refiled(inOrder, block => block.filter(() => rand() < 0.8)),
        walked,
      ],
      [
        'one segment shuffled',
        refiled(inOrder, block =>
          block[0] === 0 ? block.toReversed() : block,
        ),
        walked,
      ],
      ['a record twice', inOrder, [...walked, ...walked.slice(0, 1)]],
      ['a record left out', inOrder, walked.slice(1)],
      [
        'a walk left out of the visits',
        inOrder.filter(path => path !== 'W0#1#c'),
        walked,
      ],
    ]
    for (const [label, visits, steps] of cases) {
      const expected = replayed(visits, steps)
      const replay = vi.spyOn(visits, 'replay')
      expect(read(visits, steps), `seed ${seed}, ${label}`).toEqual(expected)
      tally[replay.mock.calls.length > 0 ? 'replayed' : 'inOrder']++
      tally.steps += expected.flat().length
      tally.unvisited += expected.flat().filter(at => at < 0).length
    }
  }
  expect(tally.inOrder).toBeGreaterThan(600)
  expect(tally.replayed).toBeGreaterThan(600)
  expect(tally.unvisited).toBeGreaterThan(1000)
  expect(tally.steps - tally.unvisited).toBeGreaterThan(10000)
})

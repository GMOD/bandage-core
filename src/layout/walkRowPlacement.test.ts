import { loadGraph } from '../pipeline'
import { walkRows } from './walkRows'

import type { Graph } from '../types'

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

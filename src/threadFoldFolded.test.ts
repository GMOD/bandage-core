import { drawn } from '../scripts/fold-runs/drawn'
import { hostedRuns } from '../test_data/hosted/hostedTables'
import { figureSvg } from './figure'
import {
  foldedNodeLines,
  foldedNodeTitle,
  linkEventLines,
  linkShareText,
  nodeEventLines,
} from './foldedHover'
import { nodeHoverName } from './hoverText'
import { layoutModeByValue } from './layoutModes'
import { foldThreadRuns } from './threadFoldRuns'

import type { WalkRunsTables } from './gfa/walkRuns'
import type { GraphSpec } from './grammar/spec'
import type { ReferenceGaps } from './referenceGaps'
import type { ThreadRunsOptions } from './threadFoldRuns'
import type { Graph } from './types'

// chr1:103,600,000-103,760,000 of the hosted HPRC graph, the amylase genes, in eight
// haplotypes: every change, then read at a threshold of 1 kb with each small change listed
const READ_AT = 1000
const whole = hostedRuns('amylase-whole')
const changes = hostedRuns('amylase-changes')

function fold(
  runs: WalkRunsTables,
  belowBp = READ_AT,
  opts: ThreadRunsOptions = {},
) {
  const result = foldThreadRuns(runs, belowBp, opts)
  if (!result.folded) {
    throw new Error(result.reason)
  }
  return result
}

const SPEC: GraphSpec = {
  width: 1600,
  labels: { shares: { show: true } },
}

function figure(graph: Graph, spec = SPEC) {
  const layout = layoutModeByValue('ordered').run(graph, undefined)
  return layout ? figureSvg(graph, layout, { spec }) : ''
}

const hovers = ({ graph, events }: ReturnType<typeof fold>) => ({
  nodes: graph.nodes.map(node => [
    nodeHoverName(graph, node),
    foldedNodeTitle(graph, node),
    ...foldedNodeLines(graph, node),
    ...nodeEventLines(graph, events, node.id),
  ]),
  links: graph.edges.map((edge, i) => [
    linkShareText(graph, edge),
    ...linkEventLines(graph, events, i),
  ]),
})

describe.each([READ_AT, 10_000])('folded at %i bp', belowBp => {
  test('runs with each small change listed draw, say and count what whole runs do', () => {
    const [a, b] = [fold(whole, belowBp), fold(changes, belowBp)]
    expect(changes.stretches.starts.length).toBeLessThan(
      whole.stretches.starts.length / 10,
    )
    expect(drawn(b.graph, b.events)).toEqual(drawn(a.graph, a.events))
    expect(b.graph.hiddenSites).toEqual(a.graph.hiddenSites)
    expect(b.graph.hiddenSites!.length).toBeGreaterThan(100)
    expect(b.walks).toEqual(a.walks)
    expect(hovers(b)).toEqual(hovers(a))
    expect(figure(b.graph)).toBe(figure(a.graph))
  })
})

test('runs of changes read at 1 kb are not folded under it, and say why', () => {
  const result = foldThreadRuns(changes, 500)
  expect(result.folded).toBe(false)
  expect(!result.folded && result.reason).toMatch(/500.*1000|1000.*500/)
})

// N in the reference inside the inversions, at small changes and at the skip
const GAPS: ReferenceGaps = Array.from({ length: 23 }, (_, i) => {
  const start = 103_600_000 + i * 7000
  return [start, start + 400]
})

test.each([READ_AT, 10_000])(
  'reference that is N is walked past at %i bp from the changes listed as from whole runs',
  belowBp => {
    const [a, b] = [whole, changes].map(runs =>
      fold(runs, belowBp, { referenceGaps: GAPS }),
    )
    // a node of joined ones that a gap opens is named by all of their ids
    const byEnds = (result: ReturnType<typeof fold>) =>
      JSON.stringify(drawn(result.graph, result.events)).replaceAll(
        /(\d+)(?:~\d+)+~(\d+)/g,
        '$1~$2',
      )
    expect(byEnds(b!)).toBe(byEnds(a!))
    expect(b!.graph.hiddenSites).toEqual(a!.graph.hiddenSites)
    expect(a!.graph.hiddenSites!.length).toBeLessThan(
      fold(whole, belowBp).graph.hiddenSites!.length,
    )
  },
)

import { drawn } from '../scripts/fold-runs/drawn'
import { hostedRuns } from '../test_data/hosted/hostedTables'
import { figureSvg } from './figure'
import {
  foldedNodeLines,
  foldedNodeTitle,
  linkEventLines,
  linkShareText,
  nodeEventLines,
  nodeShareText,
} from './foldedHover'
import { hiddenUnderText } from './graphKey'
import { labelledHaplotypes } from './graphLabels'
import { unstranded } from './graphTransform'
import { nodeHoverName } from './hoverText'
import { layoutModeByValue } from './layoutModes'
import { nodeNames } from './nodeNames'
import { linkHaplotypes, nodeFrequency, nodeHaplotypes } from './nodeWidths'
import { withSwapsShared } from './rearrangements'
import { foldThreadRuns, threadRunsInput } from './threadFoldRuns'
import { stretchLengths, turnedStretches } from './turnedStretches'

import type { WalkRunsTables } from './gfa/walkRuns'
import type { GraphSpec } from './grammar/spec'
import type { ReferenceGaps } from './referenceGaps'
import type { ThreadRunsOptions } from './threadFoldRuns'
import type { Graph } from './types'

// chr1:103,600,000-103,760,000 of the hosted HPRC graph, the amylase genes, in eight
// haplotypes: every change, then read at a threshold of 1 kb, from the walk file with
// each small change listed and from the events file's lines with their bp in all
const READ_AT = 1000
const whole = hostedRuns('amylase-whole')
const changes = hostedRuns('amylase-changes')
const totals = hostedRuns('amylase-totals')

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
  labels: { haplotypes: { show: true } },
}

function figure(graph: Graph, spec = SPEC) {
  const layout = layoutModeByValue('ordered').run(graph, undefined)
  return layout ? figureSvg(graph, layout, { spec }) : ''
}

const textsOf = (svg: string) =>
  [...svg.matchAll(/<(text|title)[^>]*>(.*?)<\/\1>/gs)].map(match =>
    match[2]!.replaceAll(/<[^>]+>/g, ''),
  )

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

const onReference = ({ nodes }: Graph) => nodes.filter(node => node.stable)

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

  test('runs with the bp of small changes in all draw the same events in the same threads', () => {
    const [a, b] = [fold(whole, belowBp), fold(totals, belowBp)]
    const facts = ({ graph, events }: ReturnType<typeof fold>) => ({
      events: events
        .map(({ label, kind, haplotypes, crossing, paths }) => ({
          label,
          kind,
          haplotypes,
          crossing,
          paths,
        }))
        .sort((p, q) => (JSON.stringify(p) < JSON.stringify(q) ? -1 : 1)),
      threads: graph.paths!.map(({ count, members }) => ({ count, members })),
      haplotypes: graph.threadFold!.haplotypes,
      nodes: graph.nodes.length,
      links: graph.edges.length,
    })
    expect(facts(b)).toEqual(facts(a))
    expect(b.events.length).toBeGreaterThan(5)
  })

  test('they say the size of the variants hidden and not how many, and no number of the haplotypes on the reference', () => {
    const [a, b] = [fold(whole, belowBp), fold(totals, belowBp)]
    const { graph, events } = b
    expect(graph.hiddenSites).toBeUndefined()
    const reference = onReference(graph)
    expect(reference.length).toBeGreaterThan(3)
    for (const node of reference) {
      expect(node.walkedBy).toBeUndefined()
      expect(node.walkedAgainstBy).toBeUndefined()
      expect(nodeHaplotypes(node, graph)).toBeUndefined()
      expect(nodeFrequency(node, graph)).toBeUndefined()
      expect(nodeShareText(graph, node)).toBeUndefined()
      expect(foldedNodeLines(graph, node)).toEqual([])
      expect(nodeHoverName(graph, node)).toBeUndefined()
    }
    const ids = new Set(reference.map(node => node.id))
    const touching = graph.edges.filter(
      edge => ids.has(edge.from) || ids.has(edge.to),
    )
    expect(touching.length).toBeGreaterThan(5)
    for (const edge of touching) {
      expect(linkHaplotypes(edge, graph)).toBeUndefined()
      expect(linkShareText(graph, edge)).toBeUndefined()
      expect(edge.inversion?.haplotypes).toBeUndefined()
    }
    expect(graph.paths!.some(path => path.variation)).toBe(false)
    // what is left to say is what the whole runs say too
    const labels = new Set(a.events.map(({ label }) => label))
    for (const { label } of events) {
      expect(labels).toContain(label)
    }
    const known = new Set(
      textsOf(figure(a.graph)).flatMap(text => [text, text.split(' · ')[0]!]),
    )
    const written = textsOf(figure(graph))
    expect(written.filter(text => !known.has(text)).toSorted()).toEqual(
      ['1 to 9 haplotypes drawn through', hiddenUnderText(belowBp)].toSorted(),
    )
    expect(hiddenUnderText(1_600_000)).toBe('Variants under 1.6 Mb hidden')
    expect(written.join('\n')).not.toMatch(/\d variants? under/)
  })
})

test.each([
  ['changes', changes],
  ['totals', totals],
])(
  'the fold takes what was left out of each stretch of %s that it takes, the reference left out',
  (_, runs) => {
    const { input } = threadRunsInput(runs)
    const [given, taken] = [runs.foldedAway!, input!.foldedAway!]
    const first = runs.walks.offsets[1]!
    const columns = (folded: typeof given) =>
      folded.kind === 'changes'
        ? [folded.from, folded.to]
        : [folded.addedBp, folded.skippedBp]
    expect(taken.kind).toBe(given.kind)
    expect(first).toBeGreaterThan(0)
    expect(columns(taken).map(column => Array.from(column))).toEqual(
      columns(given).map(column => Array.from(column).slice(first)),
    )
  },
)

test('an inversion of totals is drawn over the stretch whole runs give it, with no bp on its rail', () => {
  const { graph } = fold(totals)
  const stretches = turnedStretches(graph)
  expect(stretches.length).toBeGreaterThan(0)
  for (const { start, end, links, skips } of stretches) {
    expect(skips).toEqual([])
    const reported = links.flatMap(link => graph.edges[link]!.inversion ?? [])
    expect(
      reported.some(
        turn =>
          turn.start === start && turn.end === end && turn.of !== undefined,
      ),
    ).toBe(true)
  }
  // one no haplotype is counted across, and turns no inversion is reported at
  for (const inversion of [{ of: undefined }, undefined]) {
    const edges = graph.edges.map(edge => ({
      ...edge,
      inversion: edge.inversion &&
        inversion && { ...edge.inversion, ...inversion },
    }))
    expect(turnedStretches({ ...graph, edges })).toEqual([])
  }
  expect(stretchLengths(graph).size).toBe(0)
  expect(stretchLengths(fold(whole).graph).size).toBeGreaterThan(0)
})

test('no label or key of totals counts who takes a link, but for a skip, whose event does', () => {
  const { graph } = fold(totals)
  expect(labelledHaplotypes(graph).links.size).toBe(1)
  const byHaplotypes = (shown: Graph) =>
    textsOf(
      figure(shown, {
        ...SPEC,
        links: { encoding: { color: { field: 'haplotypes' } } },
      }),
    ).filter(text => text.startsWith('links by'))
  expect(byHaplotypes(fold(whole).graph)).toHaveLength(1)
  expect(byHaplotypes(graph)).toEqual([])
})

test('a link that joins one that counts what is drawn counts so too, and is shared by what it draws', () => {
  const { graph } = fold(totals)
  const [a, b] = onReference(graph)
  const link = {
    from: a!.id,
    to: b!.id,
    fromStrand: '+',
    toStrand: '+',
  } as const
  const back = {
    from: b!.id,
    to: a!.id,
    fromStrand: '-',
    toStrand: '-',
  } as const
  const { edges } = unstranded({
    ...graph,
    paths: [],
    pathVisits: undefined,
    edges: [
      { ...link, passes: 2 },
      { ...back, passes: 3, countsDrawn: true },
    ],
  })
  expect(edges).toEqual([
    expect.objectContaining({ passes: 5, countsDrawn: true }),
  ])
  const blocks = { refName: 'chr', start: 0, middle: 1, end: 2, haplotypes: 2 }
  const shared = (passes: number) =>
    withSwapsShared({
      ...graph,
      edges: [{ ...link, passes, countsDrawn: true, swapped: blocks }],
    }).edges[0]!.swapped!.shared
  expect(shared(5)).toBe(true)
  expect(shared(2)).toBeUndefined()
})

test('a site off the reference keeps its count and names in runs of totals', () => {
  const [a, b] = [fold(whole), fold(totals)]
  const sites = ({ graph }: ReturnType<typeof fold>) =>
    graph.nodes
      .filter(node => !node.stable)
      .map(node => [
        node.length,
        node.site,
        node.alleleLengths,
        foldedNodeLines(graph, node),
        nodeShareText(graph, node),
      ])
  expect(sites(b)).toEqual(sites(a))
  expect(sites(b).length).toBeGreaterThan(0)
})

test('a reference node of totals is as wide as the haplotypes drawn through it, and the key says so', () => {
  const { graph } = fold(totals)
  for (const node of onReference(graph)) {
    const through = new Set(
      graph
        .paths!.filter(path => path.nodeIds.includes(node.id))
        .flatMap(path => path.members)
        .map(name => name!.split('#').slice(0, 2).join('#')),
    )
    expect(node.countsDrawn).toBe(true)
    expect(node.depth).toBe(through.size)
  }
  const colored = figure(graph, {
    ...SPEC,
    nodes: { encoding: { color: { field: 'depth' } } },
  })
  expect(textsOf(colored).join('\n')).toContain(
    'nodes by haplotypes drawn through',
  )
  const layout = layoutModeByValue('ordered').run(graph, undefined)!
  const named = nodeNames(graph, layout.nodePositions, {
    nodes: { field: 'depth' },
  })
  expect(named).toHaveLength(graph.nodes.length - onReference(graph).length)
})

test('where the window cuts a walk, runs of totals do not say where on its contig it lies', () => {
  const [a, b] = [fold(whole), fold(totals)]
  const spans = ({ graph }: ReturnType<typeof fold>) =>
    graph.paths!.map(({ start, end, memberSpans }) => ({
      start,
      end,
      spans: Object.keys(memberSpans ?? {}).length,
    }))
  expect(
    spans(a).every(path => path.start !== undefined && path.spans > 0),
  ).toBe(true)
  const [reference, ...rest] = spans(b)
  expect(reference!.spans).toBe(1)
  expect(rest.length).toBeGreaterThan(3)
  for (const path of rest) {
    expect(path).toEqual({ start: undefined, end: undefined, spans: 0 })
  }
})

test.each([
  ['changes', changes],
  ['totals', totals],
])(
  'runs of %s read at 1 kb are not folded under it, and say why',
  (_, runs) => {
    const result = foldThreadRuns(runs, 500)
    expect(result.folded).toBe(false)
    expect(!result.folded && result.reason).toMatch(/500.*1000|1000.*500/)
  },
)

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

test('the list of moved copies reaches the labels from every read, and a skip it lacks is said to be a skip alone', () => {
  const skip = fold(whole).events.find(
    event =>
      event.kind === 'deletion' && event.refEnd - event.refStart > 50_000,
  )!
  const [listed] = skip.paths
  const movedCopies = [
    {
      start: skip.refStart,
      end: skip.refEnd,
      haplotypes: [listed!.split('#').slice(0, 2).join('#')],
    },
  ]
  for (const runs of [whole, changes, totals]) {
    const labelOf = (opts: ThreadRunsOptions) =>
      fold(runs, READ_AT, opts).events.find(
        event => event.refStart === skip.refStart && event.kind === 'deletion',
      )!.label
    expect(labelOf({ movedCopies })).toMatch(
      /^skips 94\.\d kb, .*may have it near by$/,
    )
    expect(labelOf({})).toMatch(/^skips 94\.\d kb, [^;]*$/)
  }
})

// every haplotype in `n` pieces
const inPieces = (runs: WalkRunsTables, n: number): WalkRunsTables => ({
  ...runs,
  walks: {
    ...runs.walks,
    names: runs.walks.names.map((name, p) =>
      p === 0 ? name : `HG${Math.ceil(p / n)}#1#piece${p}`,
    ),
  },
})

describe('two pieces of a contig with 5,000 bp between them', () => {
  // the reference over 0 to 100,000, and a haplotype that reads to 60,000 and,
  // turned round, from 90,000 back to 30,000
  const end = (kinds: number[], pos: number[]) => ({
    kinds: Uint8Array.from(kinds),
    pos: Float64Array.from(pos),
    reversed: Uint8Array.of(0, 1, 0),
    ownBp: Float64Array.of(0, 5000, 5000),
    missingBp: Float64Array.of(0, 5000, 5000),
    nBp: Float64Array.of(0, 0, 0),
  })
  const read = (kind: 'totals' | 'changes', threshold: number) =>
    ({
      refName: 'GRCh38#0#chr1',
      revisited: 0,
      reference: {
        names: ['a', 'b', 'c', 'd'],
        starts: Float64Array.of(0, 30_000, 60_000, 90_000),
        lengths: Int32Array.of(30_000, 30_000, 30_000, 10_000),
      },
      walks: {
        names: ['GRCh38#0#chr1', 'H#1#c', 'H#1#c'],
        starts: Float64Array.of(0, 0, 65_000),
        ends: Float64Array.of(100_000, 60_000, 125_000),
        trimmedBefore: new Float64Array(3),
        trimmedAfter: new Float64Array(3),
        offsets: Int32Array.of(0, 1, 2, 3),
        leadBp: new Float64Array(3),
        leadLoaded: new Uint8Array(3).fill(1),
        tailBp: new Float64Array(3),
        tailLoaded: new Uint8Array(3).fill(1),
        before: end([2, 2, 1], [Number.NaN, Number.NaN, 60_000]),
        after: end([2, 1, 2], [Number.NaN, 90_000, Number.NaN]),
      },
      stretches: {
        starts: Float64Array.of(0, 0, 30_000),
        bp: Float64Array.of(100_000, 60_000, 60_000),
        against: Uint8Array.of(0, 0, 1),
        offBefore: new Float64Array(3),
        loaded: new Uint8Array(3).fill(1),
      },
      departing: { names: [] },
      foldedAway:
        kind === 'totals'
          ? {
              kind,
              threshold,
              apart: 50,
              addedBp: new Float64Array(3),
              skippedBp: new Float64Array(3),
            }
          : {
              kind,
              threshold,
              apart: 50,
              from: new Uint32Array(3),
              to: new Uint32Array(3),
              order: new Uint32Array(0),
              starts: new Float64Array(0),
              skippedBp: new Float64Array(0),
              addedBp: new Float64Array(0),
            },
    }) as unknown as WalkRunsTables

  test('are joined by a fold at more, from lines read for that fold', () => {
    expect(threadRunsInput(read('totals', 6000), 6000).input).toBeDefined()
    expect(threadRunsInput(read('totals', 6000), 6000).walks).toHaveLength(2)
    expect(threadRunsInput(read('totals', 1000), 4000).walks).toHaveLength(3)
    expect(threadRunsInput(read('changes', 1000), 6000).input).toBeDefined()
  })

  test('are refused where the lines were read for a fold at less', () => {
    expect(foldThreadRuns(read('totals', 1000), 6000)).toEqual({
      folded: false,
      reason:
        'the lines were read for a fold at 1,000 bp, and one at 6,000 bp joins pieces of a contig that lie further apart than that, so they have to be read again for it',
    })
    expect(threadRunsInput(read('totals', 5001), 6000).input).toBeDefined()
    expect(threadRunsInput(read('totals', 5000), 6000).input).toBeUndefined()
  })
})

test('a fold of totals with more steps than can be drawn is refused with how many', () => {
  const { graph, events } = fold(totals)
  const steps = graph.paths!.reduce((n, path) => n + path.nodeIds.length, 0)
  expect(foldThreadRuns(totals, READ_AT, { maxLineSteps: steps }).folded).toBe(
    true,
  )
  const result = foldThreadRuns(totals, READ_AT, { maxLineSteps: steps - 1 })
  expect(!result.folded && result.reason).toContain(
    `differ in ${events.length} places, and their ${graph.paths!.length} threads take ${steps} steps`,
  )
  expect(foldThreadRuns(changes, READ_AT, { maxLineSteps: 1 }).folded).toBe(
    true,
  )
})

test('haplotypes in many pieces fold from totals and from runs with every small change listed', () => {
  for (const runs of [totals, whole, changes]) {
    expect(foldThreadRuns(inPieces(runs, 4), READ_AT).folded).toBe(true)
  }
})

test('sequence walks have between the same two places, at lengths near each other, is one loop with its range, and a length far from them stays apart', () => {
  const spans = fold(totals).graph.nodes.flatMap(node =>
    node.stable
      ? []
      : [
          [
            node.lengthSpan?.least ?? node.length,
            node.lengthSpan?.most ?? node.length,
          ],
        ],
  )
  expect(spans.toSorted(([a = 0], [b = 0]) => a - b)).toEqual([
    [7707, 7707],
    [9069, 9072],
    [72426, 72426],
    [75004, 77916],
    [91552, 91583],
  ])
})

test('a skip says how many haplotypes take it whether its walks are read whole or as lines', () => {
  const skips = (runs: WalkRunsTables) => {
    const { graph, events } = fold(runs)
    const { links } = labelledHaplotypes(graph)
    return events
      .filter(
        ({ kind, nodeIds }) => kind === 'deletion' && nodeIds.length === 0,
      )
      .map(({ from, to, haplotypes }) => ({
        haplotypes,
        labelled: links.get(
          graph.edges.findIndex(e => e.from === from && e.to === to),
        ),
      }))
  }
  expect(skips(whole)).toEqual([{ haplotypes: 6, labelled: 6 }])
  expect(skips(totals)).toEqual(skips(whole))
})

import { fragmentRuns } from '@gmod/gfa-tabix'
import { foldRuns } from '@jbrowse/graph-fold'

import { drawn, orderedFigure } from '../scripts/fold-runs/drawn'
import { hostedRuns, hostedTables } from '../test_data/hosted/hostedTables'
import { figureData } from './figureData'
import { foldedCut } from './foldedCut'
import { foldedNodeLines, foldedNodeTitle, nodeEventLines } from './foldedHover'
import { departureTable } from './gfa/departures'
import { END_KINDS, cutEnds } from './gfa/walkRuns'
import { absentHaplotypesText } from './graphKey'
import { groupDigits, labelledNodeLengths, openSkipText } from './graphLabels'
import { nodeEndLabel } from './hoverText'
import { liftedRowInks } from './layout/rowInks'
import { layoutModeByValue } from './layoutModes'
import { nodeNames } from './nodeNames'
import { haplotypeOf } from './pathAnchoring'
import { loadGraph } from './pipeline'
import { drawnSpec } from './renderer/specFixtures.fixture'
import { foldThreads, openBranchSpan } from './threadFold'
import { departure, toyTables } from './threadFoldGaps.fixture'
import { foldThreadRuns, threadRunsInput } from './threadFoldRuns'
import { walkLift } from './walkHighlight'
import { walkKey, walkPosition } from './walkKey'

import type { Departure } from './gfa/departures'
import type { GraphTables } from './gfa/graphTables'
import type { WalkEndTable } from './gfa/walkRuns'
import type { ThreadEvent } from './threadFold'
import type { Graph } from './types'

// Cuts of the hosted HPRC walk file for eight haplotypes: HLA class II at
// chr6:32,484,416-32,514,438 with its abridged pieces left out and read in
// full, and chr2:90,391,794-90,397,920
const FIXTURES = ['hla-ii-default', 'hla-ii-expanded', 'sv-mul-1k-10k']

const withoutEnds = (graph: Graph): Graph => ({
  ...graph,
  paths: graph.paths?.map(path => ({ ...path, ends: undefined })),
})

// what a fold draws and says, or the reason it gives for not folding
function shown(
  fold: ReturnType<typeof foldThreads> | ReturnType<typeof foldThreadRuns>,
) {
  if (!fold.folded) {
    throw new Error(fold.reason)
  }
  return {
    drawn: drawn(fold.graph, fold.events),
    figure: orderedFigure(fold.graph),
    walks: fold.walks,
  }
}

const endText = (table: WalkEndTable, p: number) =>
  [
    table.kinds[p],
    table.pos[p],
    table.reversed[p],
    table.ownBp[p],
    table.missingBp[p],
  ].join(' ')

describe.each(FIXTURES)('the hosted cut %s', fixture => {
  const { refName, tables } = hostedTables(fixture)
  const runs = fragmentRuns(tables, refName, [])
  const graph = loadGraph(tables, fixture)

  test("each walk's ends are those graph-walks reads its runs with", () => {
    const ends = cutEnds(tables, refName)
    const walkAt = new Map(
      tables.walks.names.map((name, p) => [
        `${name} ${tables.walks.starts[p]}`,
        p,
      ]),
    )
    const pairs = runs.walks.names.map((name, p) => {
      const at = walkAt.get(`${name} ${runs.walks.starts[p]}`) ?? -1
      const end = ends[at]
      const side = (row: typeof end, which: 'before' | 'after') =>
        row
          ? [
              END_KINDS.indexOf(row[which].kind),
              row[which].pos,
              row[which].reversed ? 1 : 0,
              row[which].ownBp,
              row[which].missingBp,
            ].join(' ')
          : 'none'
      return [
        `${name} ${side(end, 'before')} | ${side(end, 'after')}`,
        `${name} ${endText(runs.walks.before, p)} | ${endText(runs.walks.after, p)}`,
      ]
    })
    expect(pairs.map(([mine]) => mine)).toEqual(
      pairs.map(([, theirs]) => theirs),
    )
  })

  test.each([236, 1000])(
    'folded from its runs at %d bp, it draws and says what its cut does',
    bp => {
      expect(shown(foldThreadRuns(runs, bp, { name: fixture }))).toEqual(
        shown(foldThreads(graph, bp)),
      )
    },
  )

  test('its runs name the walks that depart across the whole window, so the key says such a walk has no step here rather than no walk', () => {
    const steps = foldThreads(graph, 236)
    const fromRuns = foldThreadRuns(runs, 236, { name: fixture })
    const across =
      fixture === 'sv-mul-1k-10k' ? ['HG01960#1#JBHIHM010000042.1'] : []
    const key = (fold: typeof steps | typeof fromRuns) =>
      fold.folded ? absentHaplotypesText(fold.graph, across, refName) : 'none'
    const without = foldThreadRuns(
      { ...runs, departing: { ...runs.departing, names: [] } },
      236,
      { name: fixture },
    )
    expect(runs.departing.names).toEqual(across)
    expect(shown(fromRuns).drawn.threadFold?.departing).toEqual(across)
    expect(key(fromRuns)).toEqual(key(steps))
    expect([key(fromRuns), key(without)]).toEqual(
      across.length > 0
        ? [
            `1 of 1 haplotype has no step on ${refName} here`,
            '1 of 1 haplotype has no walk here',
          ]
        : [undefined, undefined],
    )
  })

  test("its fold has a walk for each of the reference's track and the tracks foldRuns took, which are the walks threadEvents counts by", () => {
    const read = threadRunsInput(runs, 236)
    if (read.input === undefined) {
      throw new Error(read.reason)
    }
    const fold = foldRuns(read.input, { threshold: 236, referenceRevisits: 0 })
    if (!fold.folded) {
      throw new Error(fold.reason)
    }
    const { indexOfFirstBase: _, ...reference } = read.input.reference.track
    expect(fold.walks).toHaveLength(read.walks.length)
    expect(read.walks).toEqual([reference, ...read.input.tracks])
    read.input.tracks.forEach((track, i) => {
      expect(read.walks[i + 1]).toBe(track)
    })
  })

  test("a label from its runs counts the carriers among the haplotypes with a walk across the site, and the equality above holds it to the cut's", () => {
    const events = (fold: ReturnType<typeof foldThreadRuns>) =>
      fold.folded
        ? fold.events.flatMap(({ label, haplotypes, crossing }) =>
            crossing === undefined ? [] : [{ label, haplotypes, crossing }],
          )
        : []
    const crossed = events(foldThreadRuns(runs, 236, { name: fixture }))
    expect(
      crossed.some(
        // the read ends within 24 kb of it
        ({ label }) => label === 'skips 24 kb, 2 of 6 spanning haplotypes',
      ),
    ).toBe(fixture !== 'sv-mul-1k-10k')
    expect(
      crossed.filter(
        ({ label, haplotypes, crossing }) =>
          !label.endsWith(`, ${haplotypes} of ${crossing} spanning haplotypes`),
      ),
    ).toEqual([])
  })

  test('a walk swapped for another breaks that equality', () => {
    const { names } = runs.walks
    const last = names.length - 1
    const swapped = {
      ...runs,
      walks: {
        ...runs.walks,
        names: names.map((name, p) =>
          p === 1 ? names[last]! : p === last ? names[1]! : name,
        ),
      },
    }
    expect(
      shown(foldThreadRuns(swapped, 236, { name: fixture })).drawn,
    ).not.toEqual(shown(foldThreads(graph, 236)).drawn)
  })
})

// chr16:14,932,806-14,952,805, a segmental duplication: four of these
// records go on along GRCh38 past the read and come back, stepping nodes
// placed on GRCh38 that the reference's own record does not step here. Where
// a record of one piece starts is left out: the cut and the runs place the
// start of HG00099#2's and HG00133#1's, which depart past the read, 1,012 bp
// apart, with or without these pieces
test.each([236, 1000])(
  "a cut whose records step the reference outside the reference's own record folds at %d bp as its runs do, those steps no haplotype's own sequence",
  bp => {
    const { tables } = hostedTables('chr16-segdup')
    const graph = loadGraph(tables, 'chr16-segdup')
    const runs = hostedRuns('chr16-segdup')
    const pieced = (fold: ReturnType<typeof shown>) => {
      const records = (name: string) =>
        fold.walks.filter(walk => walk.haplotype === haplotypeOf(name)).length
      return {
        ...fold,
        drawn: {
          ...fold.drawn,
          paths: fold.drawn.paths.map(path =>
            records(path.name) > 1 ? path : { ...path, start: undefined },
          ),
        },
        walks: fold.walks.map(walk =>
          records(walk.name) > 1 ? walk : { ...walk, start: undefined },
        ),
      }
    }
    const cut = pieced(shown(foldThreads(graph, bp)))
    expect(cut.walks.filter(walk => walk.start !== undefined)).toHaveLength(8)
    expect(
      pieced(shown(foldThreadRuns(runs, bp, { name: 'chr16-segdup' }))),
    ).toEqual(cut)
  },
)

test("a cut's fold given its walks' ends no longer has a walk start or end inside the window where it carries on past it", () => {
  const graph = loadGraph(hostedTables('hla-ii-default').tables, 'hla')
  const events = (g: Graph) => {
    const fold = foldThreads(g, 236)
    return fold.folded ? fold.events : []
  }
  const inside = (all: ThreadEvent[]) =>
    all.flatMap(event =>
      event.anchored || event.beyond !== undefined
        ? []
        : [[event.kind, event.haplotypes]],
    )
  const past = (all: ThreadEvent[]) =>
    all.flatMap(event =>
      event.beyond === undefined ? [] : [[event.kind, event.haplotypes]],
    )
  const before = events(withoutEnds(graph))
  const after = events(graph)
  expect([inside(before), past(before)]).toEqual([
    [
      ['other', 2],
      ['other', 2],
    ],
    [],
  ])
  expect([inside(after), past(after)]).toEqual([
    [],
    [
      ['deletion', 2],
      ['deletion', 2],
    ],
  ])
})

// chr18:20,761,246-20,861,246 read 2 kb, 4.1 kb and 11 kb folded away in each
// for one thread at 1, 3 and 10 kb of context
test("a thread's folded-away line does not grow with a piece's own bp before its first reference step, which the read's context sets", () => {
  const { refName, tables } = hostedTables('hla-ii-default')
  const runs = fragmentRuns(tables, refName, [])
  const { before } = runs.walks
  const grown = (more: number) => ({
    ...runs,
    walks: {
      ...runs.walks,
      leadBp: runs.walks.leadBp.map((bp, p) =>
        END_KINDS[before.kinds[p]!] !== 'beyond' || before.missingBp[p]! > 0
          ? bp + more
          : bp,
      ),
    },
  })
  const lines = (more: number) => {
    const fold = foldThreadRuns(grown(more), 236)
    return fold.folded
      ? fold.graph.paths?.map(path => path.variation)
      : fold.reason
  }
  expect(lines(2000)).toEqual(lines(0))
  expect(lines(9000)).toEqual(lines(0))
})

// chr18:20,790,049-20,930,049: a departure's own bp all past the read left
// its open node at depth 0 when depth counted only bp inside the read
test("an open branch's node counts the haplotypes that carry it, whose own bp lie past the read", () => {
  const { refName, tables } = hostedTables('hla-ii-default')
  const runs = fragmentRuns(tables, refName, [])
  const { after } = runs.walks
  const departing = (p: number) => {
    const kinds = after.kinds.slice()
    const pos = after.pos.slice()
    const ownBp = after.ownBp.slice()
    const missingBp = after.missingBp.slice()
    const reversed = after.reversed.slice()
    kinds[p] = END_KINDS.indexOf('beyond')
    pos[p] = runs.drawn.end + 50_000
    ownBp[p] = 5000
    missingBp[p] = 0
    reversed[p] = 0
    return {
      ...runs,
      walks: {
        ...runs.walks,
        tailBp: runs.walks.tailBp.map((bp, q) => (q === p ? 0 : bp)),
        after: { kinds, pos, ownBp, missingBp, reversed },
      },
    }
  }
  const folds = runs.walks.names.map((_, p) =>
    foldThreadRuns(departing(p), 236),
  )
  const opened = folds.flatMap(fold =>
    fold.folded
      ? fold.events
          .filter(e => e.beyond !== undefined && e.nodeIds.length > 0)
          .map(e => fold.graph.nodes.find(n => n.id === e.nodeIds[0])!)
      : [],
  )
  expect(opened.length).toBeGreaterThan(0)
  const keyTexts = folds.flatMap(fold => {
    const layout = fold.folded
      ? layoutModeByValue('ordered').run(fold.graph, undefined)
      : undefined
    return fold.folded && layout
      ? figureData(fold.graph, layout, {
          spec: {
            nodes: {
              encoding: {
                strokeWidth: { field: 'depth', scale: { type: 'linear' } },
              },
            },
            links: {
              encoding: {
                strokeWidth: { field: 'depth', scale: { type: 'linear' } },
              },
            },
          },
        }).meta.graphKey.text
      : []
  })
  expect(keyTexts.length).toBeGreaterThan(0)
  expect(keyTexts.filter(text => text.startsWith('0 '))).toEqual([])
  expect(opened.map(node => node.depth).filter(depth => depth < 1)).toEqual([])
})

// HLA-II with walk p's last end said to be a departure rejoining the reference
// 50 kb past the window through 5 kb of its own, `missingBp` of them not in the
// graph, folded at 236 bp from its cut and from its runs
function leavingWith(p: number, missingBp: number) {
  const { refName, tables } = hostedTables('hla-ii-default')
  const runs = fragmentRuns(tables, refName, [])
  const { after } = runs.walks
  const pos = runs.drawn.end + 50_000
  const at = (value: number) => (v: number, q: number) => (q === p ? value : v)
  const read = loadGraph(tables, 'hla')
  const cut: Graph = {
    ...read,
    paths: read.paths?.map((path, q) =>
      q === p && path.ends
        ? {
            ...path,
            ends: {
              ...path.ends,
              after: {
                kind: 'beyond',
                pos,
                reversed: false,
                ownBp: 5000,
                missingBp,
              },
            },
          }
        : path,
    ),
  }
  const changed = {
    ...runs,
    walks: {
      ...runs.walks,
      after: {
        kinds: after.kinds.map(at(END_KINDS.indexOf('beyond'))),
        pos: after.pos.map(at(pos)),
        ownBp: after.ownBp.map(at(5000)),
        missingBp: after.missingBp.map(at(missingBp)),
        reversed: after.reversed.map(at(0)),
      },
    },
  }
  return [foldThreads(cut, 236), foldThreadRuns(changed, 236)].map(fold => {
    if (!fold.folded) {
      throw new Error(fold.reason)
    }
    return fold.graph.nodes
      .filter(node => node.continuesPastRead && !node.stable && node.length > 0)
      .map(node => [node.length, node.depth])
  })
}

test('a departure past the window is a node of its own bp where the graph lacks none of them, and nothing where it lacks any, from a cut and from runs', () => {
  const p = Array.from({ length: 8 }, (_, q) => q).find(
    q => leavingWith(q, 0)[1]!.length > 0,
  )!
  const whole = [[5000, 1]]
  expect(leavingWith(p, 0)).toEqual([whole, whole])
  expect(leavingWith(p, 1)).toEqual([[], []])
  expect(leavingWith(p, 236)).toEqual([[], []])
  expect(leavingWith(p, 5000)).toEqual([[], []])
})

// the window's runs, one walk's last stretch cut to end on the last reference
// node boundary `short` bp or more before the end of the reference, and said to
// depart there past the window through 9 kb that the graph lacks
function breakingOff(short: number) {
  const { refName, tables } = hostedTables('hla-ii-default')
  const runs = fragmentRuns(tables, refName, [])
  const { walks, stretches, reference } = runs
  const { end } = runs.drawn
  const at = reference.starts.findLast(start => start <= end - short)!
  const lastOf = (q: number) => walks.offsets[q + 1]! - 1
  const p = walks.names.findIndex((name, q) => {
    const start = stretches.starts[lastOf(q)]!
    return (
      !name.startsWith('GRCh38') &&
      stretches.against[lastOf(q)] === 0 &&
      start < at &&
      start + stretches.bp[lastOf(q)]! >= end
    )
  })
  const set = (value: number) => (v: number, q: number) => (q === p ? value : v)
  const fold = foldThreadRuns(
    {
      ...runs,
      stretches: {
        ...stretches,
        bp: stretches.bp.map((bp, k) =>
          k === lastOf(p) ? at - stretches.starts[k]! : bp,
        ),
      },
      walks: {
        ...walks,
        after: {
          kinds: walks.after.kinds.map(set(END_KINDS.indexOf('beyond'))),
          pos: walks.after.pos.map(set(end + 50_000)),
          ownBp: walks.after.ownBp.map(set(9000)),
          missingBp: walks.after.missingBp.map(set(9000)),
          reversed: walks.after.reversed.map(set(0)),
        },
      },
    },
    236,
  )
  if (!fold.folded) {
    throw new Error(fold.reason)
  }
  return { at, breaks: fold.graph.threadFold?.breaks }
}

test('a walk that breaks off inside the window for bp the graph lacks is kept with where, from runs, and one at its edge is not', () => {
  const { at, breaks } = breakingOff(3000)
  expect(breaks?.map(b => [b.at, b.missingBp])).toEqual([[at, 9000]])
  expect(breakingOff(0).breaks).toBeUndefined()
})

test('a deletion that runs past the window ends on a node of 0 bp that states no length, only what it skips and where its haplotypes come back', () => {
  const graph = loadGraph(hostedTables('hla-ii-default').tables, 'hla')
  const fold = foldThreads(graph, 236)
  const ending = fold.graph.nodes.filter(
    node => node.length === 0 && node.continuesPastRead,
  )
  const lengths = labelledNodeLengths(fold.graph, { lengths: { show: true } })
  expect(ending.map(node => [node.depth, lengths.has(node.id)])).toEqual([
    [2, false],
    [2, false],
  ])
  const [stub] = ending
  const { start, end } = stub!.replaces!
  expect(foldedNodeTitle(fold.graph, stub!)).toBe(
    `${openSkipText(end - start)} of GRCh38 chr6:${groupDigits(start + 1)}-${groupDigits(end)}, past the region's edge`,
  )
  expect(nodeEndLabel(fold.graph, stub!, '+', 'to')).toBe(
    `GRCh38 chr6:${groupDigits(end + 1)}, outside the region`,
  )
  const layout = layoutModeByValue('ordered').run(fold.graph, undefined)!
  const named = nodeNames(fold.graph, layout.nodePositions, {
    nodes: { field: 'length' },
  }).map(name => name.node)
  expect(named.length).toBeGreaterThan(0)
  expect(ending.filter(({ id }) => named.includes(id))).toEqual([])
  const events = fold.folded ? fold.events : []
  expect(
    ending.map(node => events.find(e => e.nodeIds.includes(node.id))?.kind),
  ).toEqual(['deletion', 'deletion'])
})

test('a branch that continues past the window states its far breakpoint, past the window edge its refStart or refEnd stops at', () => {
  const graph = loadGraph(hostedTables('hla-ii-default').tables, 'hla')
  const fold = foldThreads(graph, 236)
  const past = fold.folded
    ? fold.events.filter(event => event.beyond !== undefined)
    : []
  expect(
    past.map(({ refStart, refEnd, beyond = Number.NaN }) =>
      Math.round((Math.max(refEnd, beyond) - Math.min(refStart, beyond)) / 100),
    ),
  ).toEqual([860, 18])
  expect(
    past.every(
      ({ refStart, refEnd, beyond = Number.NaN }) =>
        beyond < refStart || beyond > refEnd,
    ),
  ).toBe(true)
})

test("an open branch's node spans the reference out to its far breakpoint, and any other node has no such span", () => {
  const event = (fields: Partial<ThreadEvent>): ThreadEvent => ({
    kind: 'other',
    form: 'departure',
    refStart: 100,
    refEnd: 500,
    haplotypes: 1,
    paths: [],
    nodeIds: [],
    from: undefined,
    to: undefined,
    anchored: true,
    label: '',
    ...fields,
  })
  const events = [
    event({ nodeIds: ['right'], refStart: 400, refEnd: 500, beyond: 900 }),
    event({ nodeIds: ['left'], refStart: 100, refEnd: 150, beyond: 20 }),
    event({ nodeIds: ['inside'], refStart: 200, refEnd: 300 }),
  ]
  expect(openBranchSpan(events, 'right')).toEqual({ start: 400, end: 900 })
  expect(openBranchSpan(events, 'left')).toEqual({ start: 20, end: 150 })
  expect(openBranchSpan(events, 'inside')).toBeUndefined()
  expect(openBranchSpan(events, 'none')).toBeUndefined()
})

test('runs in more stretches than a host has the memory to fold are refused, so it cuts the window, however few pieces the haplotypes are in', () => {
  const { refName, tables } = hostedTables('sv-mul-1k-10k')
  const runs = fragmentRuns(tables, refName, [])
  const pieces = (perHaplotype: number) => ({
    ...runs,
    walks: {
      ...runs.walks,
      names: runs.walks.names.map((name, p) =>
        p === 0 ? name : `HG${Math.ceil(p / perHaplotype)}#1#piece${p}`,
      ),
    },
  })
  expect(runs.walks.names).toHaveLength(9)
  const stretches = runs.stretches.starts.length
  for (const perHaplotype of [1, 4]) {
    const held = pieces(perHaplotype)
    expect(foldThreadRuns(held, 236).folded).toBe(true)
    expect(foldThreadRuns(held, 236, { maxStretches: stretches }).folded).toBe(
      true,
    )
    expect(
      foldThreadRuns(held, 236, { maxStretches: stretches - 1 }),
    ).toMatchObject({
      folded: false,
      reason: expect.stringContaining(
        `stretches along the reference, more than ${(stretches - 1).toLocaleString('en-US')}, so the window is cut`,
      ) as string,
    })
  }
})

test('a graph read from GFA text states no ends, so its fold is as before', () => {
  const graph = loadGraph(
    [
      'S\ta\t*\tLN:i:1000',
      'S\tb\t*\tLN:i:2000',
      'S\tc\t*\tLN:i:1000',
      'L\ta\t+\tb\t+\t0M',
      'L\tb\t+\tc\t+\t0M',
      'L\ta\t+\tc\t+\t0M',
      'W\tref\t0\tchr\t0\t4000\t>a>b>c',
      'W\th1\t1\tchr\t0\t2000\t>a>c',
    ].join('\n'),
    'toy',
    { referencePath: 'ref#0#chr' },
  )
  expect(graph.paths?.map(path => path.ends)).toEqual([undefined, undefined])
})

test('runs of a file that does not state its reference passes no node twice are refused', () => {
  const { refName, tables } = hostedTables('hla-ii-default')
  const runs = fragmentRuns(tables, refName, [])
  expect(foldThreadRuns({ ...runs, revisited: 2 }, 236)).toEqual({
    folded: false,
    reason:
      'the reference passes 2 nodes of the graph more than once, so a run off it may be a copy of reference sequence and not a variant',
  })
  expect(foldThreadRuns({ ...runs, revisited: Number.NaN }, 236)).toEqual({
    folded: false,
    reason:
      'the walk file does not say how many nodes its reference passes more than once, so a run off it may be a copy of reference sequence and not a variant',
  })
  expect(foldThreadRuns(runs, 0)).toEqual({
    folded: false,
    reason: 'nothing to fold',
  })
})

// ref#0#chr walks a, c and d, 1 kb each. h1 adds a 5 bp insertion b, under the
// fold, and a 200 bp insertion e, over it, so with its site open its thread
// is its own and drawn 5 bp short. h2 and h3 add the same 300 bp insertion f
// and are one thread.
const NODES = [
  ['a', 1000, 0],
  ['b', 5, Number.NaN],
  ['c', 1000, 1000],
  ['d', 1000, 2000],
  ['e', 200, Number.NaN],
  ['f', 300, Number.NaN],
] as const
const WALKS = [
  ['ref#0#chr', 0, 3000, ['a', 'c', 'd']],
  ['h1#1#ctg1', 100, 3305, ['a', 'b', 'c', 'e', 'd']],
  ['h2#1#ctg2', 0, 3300, ['a', 'c', 'f', 'd']],
  ['h3#1#ctg3', 50, 3350, ['a', 'c', 'f', 'd']],
] as const

type TableNode = readonly [name: string, bp: number, at: number]
type TableWalk = readonly [
  name: string,
  start: number,
  end: number,
  route: readonly string[],
]

function tablesOf(
  nodes: readonly TableNode[],
  walks: readonly TableWalk[],
): GraphTables {
  const index = new Map<string, number>(nodes.map(([name], i) => [name, i]))
  const nodeOf = (step: string) => index.get(step.replace(/^-/, ''))!
  const against = (step: string) => (step.startsWith('-') ? 1 : 0)
  const routes = walks.map(([, , , route]) => route)
  const steps = routes.flat()
  const offsets = [0]
  for (const route of routes) {
    offsets.push(offsets.at(-1)! + route.length)
  }
  const links = [
    ...new Map(
      routes.flatMap(route =>
        route.slice(1).map((step, k) => {
          const from = route[k]!
          const link = [
            nodeOf(from),
            nodeOf(step),
            against(from) | (2 * against(step)),
          ] as const
          return [`${from} ${step}`, link] as const
        }),
      ),
    ).values(),
  ]
  const onReference = (i: number) => !Number.isNaN(nodes[i]![2])
  return {
    nodes: {
      names: nodes.map(([name]) => name),
      lengths: Int32Array.from(nodes, ([, bp]) => bp),
      refs: Int32Array.from(nodes, (_, i) => (onReference(i) ? 0 : -1)),
      starts: Float64Array.from(nodes, ([, , at], i) =>
        onReference(i) ? at : 0,
      ),
      ranks: Int32Array.from(nodes, (_, i) => (onReference(i) ? 0 : 1)),
      refNames: ['ref#0#chr'],
    },
    links: {
      from: Int32Array.from(links, ([from]) => from),
      to: Int32Array.from(links, ([, to]) => to),
      strands: Uint8Array.from(links, ([, , strands]) => strands),
    },
    walks: {
      names: walks.map(([name]) => name),
      starts: Float64Array.from(walks, ([, start]) => start),
      ends: Float64Array.from(walks, ([, , end]) => end),
      offsets: Int32Array.from(offsets),
      steps: Int32Array.from(steps, nodeOf),
      reversed: Uint8Array.from(steps, against),
      refStarts: Float64Array.from(steps, step => nodes[nodeOf(step)]![2]),
    },
    departures: departureTable(),
    revisited: 0,
  }
}

const indelTables = () => tablesOf(NODES, WALKS)

const indelFolds = () => {
  const tables = indelTables()
  return [
    [
      'runs',
      foldThreadRuns(fragmentRuns(tables, 'ref#0#chr', []), 50, {
        sites: 'open',
      }),
    ],
    ['a cut', foldThreads(loadGraph(tables, 'toy'), 50, { sites: 'open' })],
  ] as const
}

const cutAndRunsFolds = (
  nodes: readonly TableNode[],
  walks: readonly TableWalk[],
  belowBp: number,
) => {
  const tables = tablesOf(nodes, walks)
  return [
    foldThreads(loadGraph(tables, 'toy'), belowBp),
    foldThreadRuns(fragmentRuns(tables, 'ref#0#chr', []), belowBp),
  ]
}

// how many sites a fold merged into the reference, and how many of them most
// haplotypes carry
const foldedCount = (graph: Graph) => ({
  count: graph.hiddenSites?.length,
  common: graph.hiddenSites?.filter(site => site.common).length,
})

const keptAndFolded = (
  fold: ReturnType<typeof foldThreads> | ReturnType<typeof foldThreadRuns>,
) =>
  fold.folded
    ? {
        kept: fold.events.map(({ form, refStart, refEnd }) => [
          form,
          refStart,
          refEnd,
        ]),
        folded: foldedCount(fold.graph),
      }
    : fold.reason

test('a reversed run the fold draws as one inversion over its whole extent folds no site in it, cut or runs', () => {
  const folds = cutAndRunsFolds(
    [
      ['a', 1000, 0],
      ['b1', 4900, 1000],
      ['b2', 50, 5900],
      ['c', 1000, 5950],
    ],
    [
      ['ref#0#chr', 0, 6950, ['a', 'b1', 'b2', 'c']],
      ['h1#1#ctg1', 0, 6950, ['a', '-b2', '-b1', 'c']],
    ],
    1000,
  )
  expect(folds.map(keptAndFolded)).toEqual(
    folds.map(() => ({
      kept: [['inversion', 1000, 5950]],
      folded: { count: 0, common: 0 },
    })),
  )
})

test('a short reversed run the fold drops inside one detour folds no site of its own, cut or runs', () => {
  const folds = cutAndRunsFolds(
    [
      ['a', 1000, 0],
      ['m', 600, 1000],
      ['b', 10, 1600],
      ['n', 600, 1610],
      ['c', 1000, 2210],
      ['x', 800, Number.NaN],
      ['y', 800, Number.NaN],
    ],
    [
      ['ref#0#chr', 0, 3210, ['a', 'm', 'b', 'n', 'c']],
      ['h1#1#ctg1', 0, 3610, ['a', 'x', '-b', 'y', 'c']],
    ],
    1000,
  )
  expect(folds.map(keptAndFolded)).toEqual(
    folds.map(() => ({
      kept: [['detour', 1000, 2210]],
      folded: { count: 0, common: 0 },
    })),
  )
})

const liftedThread = (graph: Graph, member: string) => {
  const path = graph.paths?.find(p => p.members?.includes(member))
  return (
    path &&
    walkLift(
      graph,
      drawnSpec(graph, {
        walks: [
          { name: path.name, encoding: { color: { field: 'progress' } } },
        ],
      }),
    )?.walks[0]
  )
}

test.each(indelFolds())(
  "folded from %s, the fold counts h1's 5 bp insertion as the one site it merges, carried by 1 of 4 haplotypes",
  (_, fold) => {
    expect(fold.folded && foldedCount(fold.graph)).toEqual({
      count: 1,
      common: 0,
    })
  },
)

test.each(indelFolds())(
  "folded from %s over an indel under the fold, a thread of one record writes its record's start and end",
  (_, fold) => {
    const graph = fold.folded ? fold.graph : undefined
    expect(graph && liftedThread(graph, 'h1#1#ctg1')?.extent).toMatchObject({
      start: 100,
      end: 3300,
    })
    expect(graph && walkKey(liftedThread(graph, 'h1#1#ctg1')!)).toMatchObject({
      scale: 'ctg1:0.1-3.3 kb (3.2 kb)',
      gaps: '',
    })
    expect(graph && walkKey(liftedThread(graph, 'ref#0#chr')!).scale).toBe(
      'chr:0-3 kb (3 kb)',
    )
  },
)

test.each(indelFolds())(
  'folded from %s, a thread of two records writes no range, since no one span is true of both',
  (_, fold) => {
    const graph = fold.folded ? fold.graph : undefined
    const thread = graph && liftedThread(graph, 'h2#1#ctg2')
    expect(thread?.members).toEqual(['h2#1#ctg2', 'h3#1#ctg3'])
    expect(thread?.range).toBeUndefined()
    expect(thread && walkKey(thread)).toMatchObject({
      scale: undefined,
      hover: undefined,
    })
  },
)

test.each(indelFolds())(
  'folded from %s, a node on a thread has no position on its contig, and one off it is not on it',
  (_, fold) => {
    const graph = fold.folded ? fold.graph : undefined
    const thread = graph && liftedThread(graph, 'h1#1#ctg1')
    const on = graph?.nodes.find(node => thread?.nodeIds.has(node.id))
    const off = graph?.nodes.find(node => !thread?.nodeIds.has(node.id))
    expect(on && thread && walkPosition(thread, on.id, on.length)).toEqual({
      onWalk: true,
      at: undefined,
    })
    expect(off && thread && walkPosition(thread, off.id, off.length)).toEqual({
      onWalk: false,
      at: undefined,
    })
  },
)

test.each(indelFolds())(
  "folded from %s, the figure data's key columns are the range the key writes, and its row inks read the same",
  (_, fold) => {
    const graph = fold.folded ? fold.graph : undefined
    const thread = graph?.paths?.find(p => p.members?.includes('h1#1#ctg1'))
    const layout = graph && layoutModeByValue('ordered').run(graph, undefined)
    const { keys } =
      graph && layout && thread
        ? figureData(graph, layout, {
            spec: {
              walks: [
                {
                  name: thread.name,
                  encoding: { color: { field: 'progress' } },
                },
              ],
            },
          })
        : { keys: undefined }
    const k = keys?.name.indexOf(thread?.name ?? '') ?? -1
    expect([keys?.contig[k], keys?.start[k], keys?.end[k]]).toEqual([
      'ctg1',
      100,
      3305,
    ])
    const walk = graph && liftedThread(graph, 'h1#1#ctg1')
    expect(walk && liftedRowInks([walk])[0]?.range).toEqual({
      contig: 'ctg1',
      start: 100,
      end: 3305,
    })
  },
)

// h1's own bp put e, 2,005 to 2,205 past its start, in the second span; drawn
// 5 bp short by the fold, its middle falls in the first
const SPANS = [
  { start: 0, end: 2102 },
  { start: 2102, end: 3205 },
]

test("unfolded, pass spans stated in a walk's own bp take each node by where it lies on the walk", () => {
  const graph = loadGraph(indelTables(), 'toy')
  const walk = walkLift(
    graph,
    drawnSpec(graph, {
      walks: [
        {
          name: 'h1#1#ctg1',
          encoding: { color: { field: 'pass' } },
          passes: SPANS,
        },
      ],
    }),
  )?.walks[0]
  const e = graph.nodes.find(node => node.name === 'e')
  expect(e && walk?.walkPasses?.visitPass.get(e.id)).toEqual([1])
})

test.each(indelFolds())(
  "folded from %s, pass spans stated in the walk's own bp colour no pass, as its drawn steps do not lie at those bp",
  (_, fold) => {
    const graph = fold.folded ? fold.graph : undefined
    const thread = graph?.paths?.find(p => p.members?.includes('h1#1#ctg1'))
    const walk =
      graph &&
      thread &&
      walkLift(
        graph,
        drawnSpec(graph, {
          walks: [
            {
              name: thread.name,
              encoding: { color: { field: 'pass' } },
              passes: SPANS,
            },
          ],
        }),
      )?.walks[0]
    expect(walk?.ownLengths).toBe(false)
    expect(walk?.walkPasses?.passes).toEqual([])
  },
)

// h1's contig is two walk records 300 bp apart, as `gfa-to-tabix from-gaf`
// writes an assembly whose alignment to the graph broke there
const PIECES = [
  ['ref#0#chr', 0, 3000, ['a', 'c', 'd']],
  ['h1#1#ctg1', 0, 1000, ['a']],
  ['h1#1#ctg1', 1300, 3300, ['c', 'd']],
  ['h2#1#ctg2', 0, 3000, ['a', 'c', 'd']],
] as const

test('records of one contig a gap under the fold threshold parts are one thread, its gap a smaller difference, cut or runs', () => {
  const threadsOf = (belowBp: number) =>
    cutAndRunsFolds(NODES, PIECES, belowBp).map(fold =>
      fold.folded
        ? fold.graph.paths!.map(p => [p.name, p.count, p.pieces, p.variation])
        : fold.reason,
    )
  const [cut, runs] = threadsOf(500)
  expect(cut).toEqual(runs)
  // the break between the records is no variant, so neither route keys one
  expect(
    cutAndRunsFolds(NODES, PIECES, 500).map(fold =>
      fold.folded ? foldedCount(fold.graph) : fold.reason,
    ),
  ).toEqual([
    { count: 0, common: 0 },
    { count: 0, common: 0 },
  ])
  expect(cut).toEqual([
    ['ref#0#chr', 1, undefined, '1 haplotype: no smaller differences'],
    [
      'h1#1#ctg1',
      2,
      undefined,
      '2 haplotypes: 0 bp to 300 bp of smaller differences not drawn, in each',
    ],
  ])
  const [cutApart, runsApart] = threadsOf(200)
  expect(cutApart).toEqual(runsApart)
  expect(
    (cutApart as unknown[][]).map(([name, , pieces]) => [name, pieces]),
  ).toEqual([
    ['ref#0#chr', undefined],
    ['h2#1#ctg2', undefined],
    ['h1#1#ctg1 piece 2', 2],
    ['h1#1#ctg1 piece 1', 2],
  ])
})

test('records join only where all the own sequence between them, the contig between and the nodes off the reference at their facing ends, is under the fold threshold, cut or runs', () => {
  const names = (walks: readonly TableWalk[], belowBp: number) =>
    cutAndRunsFolds(NODES, walks, belowBp).map(fold =>
      fold.folded ? fold.graph.paths!.map(p => p.name).sort() : fold.reason,
    )
  const apart = [
    'h1#1#ctg1 piece 1',
    'h1#1#ctg1 piece 2',
    'h2#1#ctg2',
    'ref#0#chr',
  ]
  // a gap of the threshold itself is not under it
  expect(names(PIECES, 300)).toEqual([apart, apart])
  // h1 holds e, 200 bp, after a and f, 300 bp, before c, 100 bp apart: 600 bp
  const edged = [
    PIECES[0],
    ['h1#1#ctg1', 0, 1200, ['a', 'e']],
    ['h1#1#ctg1', 1300, 3600, ['f', 'c', 'd']],
    PIECES[3],
  ] as const
  expect(names(edged, 600)).toEqual([apart, apart])
  const [cut, runs] = names(edged, 601)
  expect(cut).toEqual(runs)
  expect(cut).not.toContain('h1#1#ctg1 piece 1')
})

// as a walk file states h1's gap: a departure from the end of a to the start
// of c, its 300 bp of its own not in the graph
const hop = (missingBp: number) =>
  departureTable([
    {
      name: 'h1#1#ctg1',
      hapStart: 1000,
      ownBp: 300,
      missingBp,
      leavePos: 1000,
      leaveReversed: false,
      leavePasses: 1,
      rejoinPos: 1000,
      rejoinReversed: false,
      rejoinPasses: 1,
      fromSteps: false,
    },
  ])

test('records a stated departure hops between are one thread where it crosses a break between walk records, and pieces where it does not, cut or runs', () => {
  const names = (missingBp: number) => {
    const tables = { ...tablesOf(NODES, PIECES), departures: hop(missingBp) }
    return [
      foldThreads(loadGraph(tables, 'toy'), 500),
      foldThreadRuns(fragmentRuns(tables, 'ref#0#chr', []), 500),
    ].map(fold =>
      fold.folded ? fold.graph.paths!.map(p => p.name) : fold.reason,
    )
  }
  expect(names(300)).toEqual([
    ['ref#0#chr', 'h1#1#ctg1'],
    ['ref#0#chr', 'h1#1#ctg1'],
  ])
  const apart = [
    'ref#0#chr',
    'h2#1#ctg2',
    'h1#1#ctg1 piece 2',
    'h1#1#ctg1 piece 1',
  ]
  expect(names(0)).toEqual([apart, apart])
})

// GSTT1's 2,159 bp node at chr22:23,969,582-23,971,740 on the hosted HPRC
// walk file, in small: b is a stretch two haplotypes read backwards between
// a and c; rev#1 is a contig set down the other way round from the
// reference, which reads all of a to d backwards, as NA20129#1's does there;
// and gap#1 is in two records either side of 600 bp of its own the graph
// lacks, the second starting on b backwards, as HG02583#1 is either side of
// 15,804 bp
const TURNED_NODES = [
  ['a', 1000, 0],
  ['b', 1000, 1000],
  ['c', 1000, 2000],
  ['d', 1000, 3000],
] as const

const turnedTables = (walks: readonly TableWalk[]) => ({
  ...tablesOf(TURNED_NODES, [
    ['ref#0#chr', 0, 4000, ['a', 'b', 'c', 'd']],
    ...walks,
  ]),
  departures: departureTable([
    {
      name: 'gap#1#ctg',
      hapStart: 1000,
      ownBp: 600,
      missingBp: 600,
      leavePos: 1000,
      leaveReversed: false,
      leavePasses: 1,
      rejoinPos: 2000,
      rejoinReversed: true,
      rejoinPasses: 1,
      fromSteps: false,
    },
  ]),
})

const turnedFolds = (walks: readonly TableWalk[]) => {
  const tables = turnedTables(walks)
  return [
    foldThreads(loadGraph(tables, 'toy'), 500),
    foldThreadRuns(fragmentRuns(tables, 'ref#0#chr', []), 500),
  ]
}

const labelsOf = (
  fold: ReturnType<typeof foldThreads> | ReturnType<typeof foldThreadRuns>,
) =>
  fold.folded ? fold.events.map(event => event.label).toSorted() : fold.reason

// the hover of the reference node at `start`, as the plugin puts it together
const hoverAt = (
  fold: ReturnType<typeof foldThreads> | ReturnType<typeof foldThreadRuns>,
  start: number,
) => {
  if (!fold.folded) {
    throw new Error(fold.reason)
  }
  const node = fold.graph.nodes.find(
    ({ stable }) => stable?.rank === 0 && stable.start === start,
  )!
  return [
    foldedNodeTitle(fold.graph, node),
    ...nodeEventLines(fold.graph, fold.events, node.id),
    ...foldedNodeLines(fold.graph, node),
  ]
}

test("a node an inversion is drawn as names who run through it opposite to the reference once: no line of the inversion's own counts them again, and none says one that stops inside the window continues past it, cut or runs", () => {
  const folds = turnedFolds([
    ['inv#1#ctg', 0, 4000, ['a', '-b', 'c', 'd']],
    ['inv#2#ctg', 0, 4000, ['a', '-b', 'c', 'd']],
    ['rev#1#ctg', 0, 4000, ['-d', '-c', '-b', '-a']],
    ['gap#1#ctg', 0, 1000, ['a']],
    ['gap#1#ctg', 1600, 4600, ['-b', 'c', 'd']],
  ])
  expect(folds.map(labelsOf)).toEqual(
    folds.map(() => [
      'inversion 1 kb, 1 haplotype',
      // inv#1, inv#2 and rev#1 cross the stretch; gap#1's records break on
      // it, so it has no call there, and the reference is no haplotype it is
      // counted of
      'inversion 1 kb, 2 of 3 spanning haplotypes',
    ]),
  )
  // rev#1's walk reads b backwards too, so the line names it with the
  // inversion's carriers, as GSTT1's names NA20129#1
  expect(folds.map(fold => hoverAt(fold, 1000))).toEqual(
    folds.map(() => [
      '1,000 bp, ref chr:1,001-2,000',
      '5 haplotypes',
      'all of the haplotypes drawn',
      '4 haplotypes run through this opposite to ref: gap#1, inv#1, inv#2, rev#1',
      '1 haplotype runs through this as ref does: ref',
    ]),
  )
  // the rail over the stretch counts as the label does: its two carriers of
  // the three with a walk across it, where it counted every haplotype shown
  // but the reference, gap#1 among them, "2 of 4"
  for (const fold of folds) {
    if (!fold.folded) {
      throw new Error(fold.reason)
    }
    const counts = fold.graph.edges.flatMap(({ inversion }) =>
      inversion?.haplotypes === 2 ? [inversion.of] : [],
    )
    expect(counts.length).toBeGreaterThan(0)
    expect(new Set(counts)).toEqual(new Set([3]))
  }
})

test('an inversion a record stops on at the edge of the window continues past it', () => {
  const folds = turnedFolds([
    ['inv#1#ctg', 0, 4000, ['a', '-b', 'c', 'd']],
    ['fold#1#ctg', 0, 3000, ['c', 'd', '-a']],
  ])
  expect(folds.map(labelsOf)).toEqual(
    folds.map(() => [
      'inversion 1 kb, 1 haplotype',
      'inversion 1 kb, continues past the window, 1 haplotype',
      'walk end at 2,001, 1 haplotype',
    ]),
  )
})

// The skips over all that is drawn, by a fold of a window's cut and by one of its runs
const skipsOver = (
  tables: GraphTables,
  refName: string,
  belowBp: number,
  referenceGaps: [number, number][] = [],
) => {
  const cut = foldedCut(
    loadGraph(tables, 'cut', { referencePath: refName }),
    belowBp,
    { referenceGaps },
  )
  const runs = foldThreadRuns(fragmentRuns(tables, refName, []), belowBp, {
    referenceGaps,
  })
  if (cut.foldedBelowBp === undefined || !runs.folded) {
    throw new Error('not folded')
  }
  return [cut.graph, runs.graph].map(graph =>
    graph.nodes.filter(
      node => node.replaces && node.continuesPastRead === 'both',
    ),
  )
}

// chr1:25,290,001-25,300,000, inside the 70.3 kb that HG00099#1 and HG00126#1
// skip from 25,265,418 to 25,335,744: from the runs, the reference stood alone
test('a skip over all of the window is a line across it with the haplotypes that take it, cut or runs', () => {
  const { refName, tables } = hostedTables('rhd-inside')
  const [cut, runs] = skipsOver(tables, refName, 1000)
  expect(runs).toHaveLength(1)
  expect(runs![0]).toMatchObject({
    length: 0,
    depth: 2,
    replaces: { start: 25_265_418, end: 25_335_744 },
    walkedBy: ['HG00099#1', 'HG00126#1'],
  })
  expect(runs).toEqual(cut)
})

// What the runs hand the rule regionEdge.test.ts holds a cut to: the stretch
// drawn, the haplotypes with a step there, the fold's threshold and the runs of N
test.each<
  [string, Partial<Departure>[], [number, number][], [number, number, number][]]
>([
  ['from edge to edge', [{}], [], [[0, 6000, 1]]],
  ['from inside its start', [{ leavePos: 1000 }], [], []],
  ['to inside its end', [{ rejoinPos: 5000 }], [], []],
  ['with less of its own than is folded', [{ ownBp: 99 }], [], [[0, 6000, 1]]],
  ['with as much of its own as is folded', [{ ownBp: 100 }], [], []],
  ['by a haplotype with a step there', [{ name: 'h2#1#ctg2' }], [], []],
  ['of reference that is N for half of it', [{}], [[1000, 4000]], []],
  [
    'by two haplotypes, their starts closer than is folded',
    [{}, { name: 'h3#1#ctg1', leavePos: -99 }],
    [],
    [[-99, 6000, 2]],
  ],
  [
    'by two haplotypes, their starts as far apart as is folded',
    [{}, { name: 'h3#1#ctg1', leavePos: -100 }],
    [],
    [
      [-100, 6000, 1],
      [0, 6000, 1],
    ],
  ],
  [
    'by two haplotypes, their ends as far apart as is folded',
    [{}, { name: 'h3#1#ctg1', rejoinPos: 6100 }],
    [],
    [
      [0, 6000, 1],
      [0, 6100, 1],
    ],
  ],
])(
  'a skip of the window %s is drawn over it or not, cut or runs',
  (_, stated, gaps, drawnOver) => {
    const tables = toyTables(
      ['a', 'b', 'c', 'd', 'e', 'f'],
      [
        ['ref#0#chr', 0, 6000, 'a b c d e f'],
        ['h2#1#ctg1', 0, 6000, 'a b c d e f'],
      ],
      stated.map(o =>
        departure({ ownBp: 0, missingBp: 0, rejoinPos: 6000, ...o }),
      ),
    )
    const [cut, runs] = skipsOver(tables, 'ref#0#chr', 100, gaps)
    expect(
      runs!.map(({ replaces, depth }) => [
        replaces!.start,
        replaces!.end,
        depth,
      ]),
    ).toEqual(drawnOver)
    expect(runs).toEqual(cut)
  },
)

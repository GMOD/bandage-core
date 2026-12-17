import { fragmentRuns } from '@gmod/gfa-tabix'

import { drawn, orderedFigure } from '../scripts/fold-runs/drawn'
import { hostedRuns, hostedTables } from '../test_data/hosted/hostedTables'
import { figureData } from './figureData'
import { departureTable } from './gfa/departures'
import { END_KINDS, cutEnds } from './gfa/walkRuns'
import { walkSpecOf } from './grammar/resolve'
import {
  THREAD_INK,
  absentHaplotypesText,
  drawnMarks,
  graphKey,
} from './graphKey'
import { liftedRowInks } from './layout/rowInks'
import { layoutModeByValue } from './layoutModes'
import { loadGraph } from './pipeline'
import { buildGeometry } from './renderer/GeometryBuilder'
import { SEAM_KEY } from './renderer/seamMarks'
import { drawnSpec } from './renderer/specFixtures.fixture'
import {
  foldThreads,
  haplotypeOf,
  openBranchSpan,
  threadLayers,
  threadPicks,
} from './threadFold'
import { foldThreadRuns } from './threadFoldRuns'
import { walkLift } from './walkHighlight'
import { walkKey, walkPosition } from './walkKey'
import { SEAM_MAX_BP } from './walkSeams'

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

test('runs whose haplotypes are in more pieces than 1.5 a haplotype are refused, so a host cuts the window', () => {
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
  expect(foldThreadRuns(pieces(4), 236)).toEqual({
    folded: false,
    reason:
      'the 3 haplotypes here are in 9 pieces, more than 1.5 a haplotype, so the window is cut rather than folded from runs',
  })
  expect(foldThreadRuns(pieces(1), 236).folded).toBe(true)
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
        folded: fold.graph.threadFold?.foldedSites,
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
    expect(fold.folded && fold.graph.threadFold?.foldedSites).toEqual({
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
      scale: 'ctg1:101-3,305 (3.2 kb)',
      gaps: '',
    })
    expect(graph && walkKey(liftedThread(graph, 'ref#0#chr')!).scale).toBe(
      'chr:1-3,000 (3 kb)',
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

// h1's two records and the departure a walk file states between them, its
// `gap` bp of h1's contig all sequence the file holds no step of
const seamTables = (gap: number) => ({
  ...tablesOf(NODES, [
    PIECES[0],
    PIECES[1],
    ['h1#1#ctg1', 1000 + gap, 3000 + gap, ['c', 'd']],
    PIECES[3],
  ]),
  departures: departureTable([
    {
      name: 'h1#1#ctg1',
      hapStart: 1000,
      ownBp: gap,
      missingBp: gap,
      leavePos: 1000,
      leaveReversed: false,
      leavePasses: 1,
      rejoinPos: 1000,
      rejoinReversed: false,
      rejoinPasses: 1,
      fromSteps: false,
    },
  ]),
})

const seamFolds = (gap: number, belowBp: number) => {
  const tables = seamTables(gap)
  return [
    foldThreads(loadGraph(tables, 'toy'), belowBp),
    foldThreadRuns(fragmentRuns(tables, 'ref#0#chr', []), belowBp),
  ].map(fold => {
    if (!fold.folded) {
      throw new Error(fold.reason)
    }
    return fold.graph
  })
}

// a graph drawn in an ordered layout with h1 lifted, and its key
function drawnWithH1(graph: Graph, view?: Parameters<typeof drawnMarks>[1]) {
  const layers = threadLayers(graph, [{ walk: 'h1#1#ctg1' }])
  const spec = drawnSpec(graph, { walks: layers.map(walkSpecOf) })
  const lift = walkLift(graph, spec, threadPicks(layers))!
  const layout = layoutModeByValue('ordered').run(graph, undefined)!
  const batch = buildGeometry({
    graph,
    nodeById: new Map(graph.nodes.map(n => [n.id, n])),
    nodePositions: layout.nodePositions,
    spec,
    highlight: lift,
    axis: { scaleX: 0.1, scaleY: 0.1 },
  })
  const marks = drawnMarks([batch], view)
  return {
    lift,
    batch,
    marks,
    seams: batch.nodeStrokes.filter(stroke => stroke.mark === 'seam'),
    entries: graphKey(graph, layout, { marks, spec, lift }).flatMap(
      section => section.entries,
    ),
  }
}

test('records of one contig parted by more than the fold threshold, at a seam the walk file states, are threads of one name that lift as one walk: one lane, one key row, cut or runs', () => {
  for (const graph of seamFolds(300, 200)) {
    const threads = graph.paths!.filter(p => p.members?.[0] === 'h1#1#ctg1')
    expect(threads.map(p => [p.name, p.start, p.end, p.pieces])).toEqual([
      ['h1#1#ctg1', 1300, 3300, undefined],
      ['h1#1#ctg1', 0, 1000, undefined],
    ])
    expect(threads[0]!.memberSpans).toEqual({
      'h1#1#ctg1': { start: 0, end: 3300 },
    })
    const { lift, entries } = drawnWithH1(graph)
    expect(lift.walks).toHaveLength(1)
    const [walk] = lift.walks
    expect(walk!.route).toHaveLength(2)
    expect(walk!.seams).toEqual([
      { from: 0, to: 1, bp: 300, start: 1000, end: 1300 },
    ])
    expect(walk!.range).toEqual({ contig: 'ctg1', start: 0, end: 3300 })
    const rows = entries.filter(entry => entry.key.startsWith('walk-'))
    expect(rows.map(row => [row.strong, row.text])).toEqual([['h1#1', '']])
  }
})

test("a seam is marked across the lane where the walk's record stops, and the key has its row with the bp and the stretch of the contig in its hover, only while the mark is in view", () => {
  for (const graph of [
    loadGraph(seamTables(300), 'toy'),
    ...seamFolds(300, 200),
  ]) {
    const { seams, marks, entries, batch } = drawnWithH1(graph)
    // a thread is named by its haplotype, a walk not folded as its path
    const hover = `${graph.threadFold ? 'h1#1' : 'h1#1#ctg1'}: 300 bp the graph has no step for, ctg1:1,001-1,300`
    expect(seams.length).toBeGreaterThan(0)
    expect(
      seams.every(stroke => stroke.seam === 300 && stroke.walk === 0),
    ).toBe(true)
    // on the node the first record stops on
    const a = graph.nodes.find(node => node.name === 'a')!
    const run = batch.nodeStrokeRuns.get(a.id)!
    expect(
      batch.nodeStrokes
        .slice(run.start, run.start + run.count)
        .filter(stroke => stroke.mark === 'seam'),
    ).toHaveLength(3)
    expect(marks.seams).toBe(true)
    expect(entries.find(entry => entry.key === 'seam')).toEqual({
      key: 'seam',
      text: SEAM_KEY,
      swatch: { kind: 'seam', ink: THREAD_INK },
      hover,
    })
    // the mark's own thin strokes key no thickness
    const { marks: unmarked } = drawnWithH1({
      ...graph,
      paths: graph.paths!.map(path => ({ ...path, ends: undefined })),
    })
    expect(marks.widthsVary).toBe(unmarked.widthsVary)
    const away = drawnWithH1(graph, {
      minX: 1e7,
      minY: 1e7,
      maxX: 2e7,
      maxY: 2e7,
    })
    expect(away.marks.seams).toBe(false)
    expect(away.entries.some(entry => entry.key === 'seam')).toBe(false)
  }
})

test('records parted by more than SEAM_MAX_BP, or by a gap no walk file states, stay pieces with no mark between them, cut or runs', () => {
  const apart = [
    ['h1#1#ctg1 piece 2', 2],
    ['h1#1#ctg1 piece 1', 2],
  ]
  const stated = seamFolds(SEAM_MAX_BP + 1, 200)
  const unstated = cutAndRunsFolds(NODES, PIECES, 200).map(fold => {
    if (!fold.folded) {
      throw new Error(fold.reason)
    }
    return fold.graph
  })
  for (const graph of [...stated, ...unstated]) {
    expect(
      graph
        .paths!.filter(p => p.members?.[0] === 'h1#1#ctg1')
        .map(p => [p.name, p.pieces]),
    ).toEqual(apart)
    const { lift, seams, entries } = drawnWithH1(graph)
    expect(lift.walks.map(walk => walk.seams)).toEqual([undefined, undefined])
    expect(seams).toEqual([])
    expect(entries.some(entry => entry.key === 'seam')).toBe(false)
    expect(
      entries
        .filter(entry => entry.key.startsWith('walk-'))
        .map(row => row.strong),
    ).toEqual(['h1#1, 2 pieces here', 'h1#1, 2 pieces here'])
  }
  // not folded, its records are one walk either way, and only a seam is marked
  const whole = drawnWithH1(loadGraph(seamTables(SEAM_MAX_BP + 1), 'toy'))
  expect(whole.lift.walks).toHaveLength(1)
  expect(whole.lift.walks[0]!.seams).toBeUndefined()
  expect(whole.seams).toEqual([])
})

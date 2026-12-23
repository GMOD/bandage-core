import fs from 'fs'
import path from 'path'

import { layoutTubeMap } from '@jbrowse/tubemap-core'

import { parseGaf, parseGafLine } from '../gaf/parseGaf'
import { gfaGraph } from '../gfa/gfaTables'
import { resolvedSpecOf } from '../grammar/resolve'
import { layoutModeByValue } from '../layoutModes'
import { anchorGraph, pathOrigin } from '../pathAnchoring'
import { loadGraph } from '../pipeline'
import { buildNeighbors, nodeReferenceSpan } from '../referenceSpan'
import { referenceBoxes, rulerBoxes } from '../tubeMap/axis'
import {
  tubeMapLayout,
  tubeMapReferenceLayout,
  tubeMapTracks,
} from './tubeMapLayout'

import type { GraphSpec } from '../grammar/spec'
import type { Graph } from '../types'
import type { NodeWidth, TubeMapSpec, TubeWidth } from '@jbrowse/tubemap-core'

interface DrawnBox {
  name: string
  pixelWidth: number
}

// Five E. coli haplotypes through a pggb subgraph; IAI39 walks it on the
// reverse strand and CFT073 covers only its right half.
const PGGB = fs.readFileSync(
  path.join(__dirname, '../../test_data/ecoli_pggb_subgraph.gfa'),
  'utf8',
)

function pggb() {
  return anchorGraph(gfaGraph(PGGB), 'NCTC86#1#chr')
}

test('the reference path is track 0 and every path is a track', () => {
  const graph = pggb()
  const tracks = tubeMapTracks(graph)
  expect(tracks[0]!.name).toBe('NCTC86#1#chr:1189696-1190158')
  expect(tracks.map(t => t.name!).sort()).toEqual(
    graph.paths!.map(p => p.name).sort(),
  )
})

test('a path walking the reverse strand reads its nodes in reverse', () => {
  const tracks = tubeMapTracks(pggb())
  const iai39 = tracks.find(t => t.name?.startsWith('IAI39'))!
  expect(iai39.sequence[0]).toBe('-54+')
  const nctc86 = tracks.find(t => t.name?.startsWith('NCTC86'))!
  expect(nctc86.sequence.every(step => !step.startsWith('-'))).toBe(true)
})

test('own axis: every node the paths reach is placed, left to right', () => {
  const result = tubeMapLayout(pggb())!
  const { layout } = result.tubeMap!
  expect(Object.keys(result.nodePositions)).toHaveLength(
    layout.nodes.filter(n => n.order >= 0).length,
  )
  const reference = layout.tracks.find(t => t.name?.startsWith('NCTC86'))!
  const xs = reference.path.flatMap(seg =>
    seg.node === null ? [] : [layout.nodes[seg.node]!.x],
  )
  for (let i = 1; i < xs.length; i++) {
    expect(xs[i]!).toBeGreaterThan(xs[i - 1]!)
  }
  expect(result.referenceAxis).toBeUndefined()
})

test('reference axis: columns run left to right over the cut in bp', () => {
  const graph = pggb()
  const result = tubeMapReferenceLayout(graph)!
  const columns = result.tubeMap!.columns!
  for (let i = 1; i < columns.length; i++) {
    expect(columns[i]!.bp0).toBeGreaterThanOrEqual(columns[i - 1]!.bp1)
    expect(columns[i]!.x0).toBeGreaterThan(columns[i - 1]!.x0)
  }
  expect(columns[0]!.bp0).toBe(1189696)
  expect(columns.at(-1)!.bp1).toBe(1190158)
  expect(result.referenceAxis).toBe(true)
  expect(result.pixelRows).toBe(true)
})

// alt carries 7 bp the reference does not, between the same flanks
const INSERTION = `S\t1\tACGTACGTAC
S\t2\tGGGGGGG
S\t3\tTTTTTTTTTT
L\t1\t+\t2\t+\t0M
L\t2\t+\t3\t+\t0M
L\t1\t+\t3\t+\t0M
P\tref#1#chr:100-120\t1+,3+\t*
P\talt#1#chr:200-227\t1+,2+,3+\t*`

test('a column of inserted sequence covers no reference', () => {
  const graph = anchorGraph(gfaGraph(INSERTION), 'ref#1#chr')
  const { columns } = tubeMapReferenceLayout(graph)!.tubeMap!
  expect(columns!.map(c => [c.bp0, c.bp1])).toEqual([
    [100, 110],
    [110, 110],
    [110, 120],
  ])
})

// alt is cut into two pieces, the second reading both segments backwards
const PIECES = `S\t1\tACGT
S\t2\tGGGG
L\t1\t+\t2\t+\t0M
P\tref#1#chr:0-8\t1+,2+\t*
P\talt#1#chr:0-8\t1+,2+\t*
P\talt#1#chr:100-108\t2-,1-\t*`

test("a walk's pieces each read their own strand of a segment they share", () => {
  const graph = anchorGraph(gfaGraph(PIECES), 'ref#1#chr')
  expect(tubeMapTracks(graph).map(t => [t.name, t.sequence])).toEqual([
    ['ref#1#chr:0-8', ['1+', '2+']],
    ['alt#1#chr:0-8', ['1+', '2+']],
    ['alt#1#chr:100-108', ['-2+', '-1+']],
  ])
})

test('a tag-anchored graph straightens the walk its rank 0 segments name', () => {
  const nodes = ['1', '2'].map((id, i) => ({
    id,
    name: id,
    length: 4,
    depth: 1,
    stable: { refName: 'ref#1#chr', start: i * 4, rank: 0 },
  }))
  const graph: Graph = {
    name: 'tagged',
    nodes,
    edges: [],
    paths: [
      { name: 'alt#1#chr', nodeIds: ['1', '2'] },
      { name: 'ref#1#chr:0-8', nodeIds: ['1', '2'] },
    ],
  }
  expect(tubeMapTracks(graph)[0]!.name).toBe('ref#1#chr:0-8')
})

const SEGMENTS = `S\t1\tACGTACGTAC
S\t2\tGGGGGGGGGG
S\t3\tTTTTTTTTTT
S\t4\tA
S\t5\tC
S\t6\tAAAAAAAAAA
`

const LINKS = `L\t1\t+\t2\t+\t0M
L\t2\t+\t3\t+\t0M
L\t3\t+\t4\t+\t0M
L\t3\t+\t5\t+\t0M
L\t4\t+\t6\t+\t0M
L\t5\t+\t6\t+\t0M
`

function walks(ref: string, alt: string, links = LINKS) {
  const gfa = `${SEGMENTS}${links}P\tref#1#chr:0-41\t${ref}\t*
P\talt#1#chr:0-41\t${alt}\t*`
  return anchorGraph(gfaGraph(gfa), 'ref#1#chr')
}

// 1 2 3 run straight through on every path, then a SNP 4|5 and 6. `alt` is
// given forwards or backwards.
const MERGED: GraphSpec = { transform: [{ type: 'merge' }] }

// the layout lists tracks as it draws them, top to bottom
const byId = <T extends { id: number }>(tracks: readonly T[]) =>
  tracks.toSorted((a, b) => a.id - b.id)

function snp(alt: string, extra = '') {
  return walks('1+,2+,3+,4+,6+', alt, `${LINKS}${extra}`)
}

function boxOf(graph: Graph, id: string) {
  const { graph: drawn } = tubeMapLayout(graph, MERGED)!.tubeMap!
  return nodeReferenceSpan({
    nodeId: id,
    nodeById: new Map(drawn.nodes.map(n => [n.id, n])),
    neighbors: buildNeighbors(drawn),
  })
}

test('a merged run is one node of the drawn graph, as long as its members', () => {
  const { tubeMap, nodePositions } = tubeMapLayout(
    snp('1+,2+,3+,5+,6+'),
    MERGED,
  )!
  expect(tubeMap!.members).toEqual(new Map([['1+', ['1+', '2+', '3+']]]))
  expect(Object.keys(nodePositions).sort()).toEqual(['1+', '4+', '5+', '6+'])
  const { nodes, edges, paths } = tubeMap!.graph
  expect(nodes.map(n => [n.id, n.length, n.stable?.start])).toEqual([
    ['1+', 30, 0],
    ['4+', 1, 30],
    ['5+', 1, 30],
    ['6+', 10, 31],
  ])
  expect(edges.map(e => `${e.from}>${e.to}`)).toEqual([
    '1+>4+',
    '1+>5+',
    '4+>6+',
    '5+>6+',
  ])
  expect(paths!.map(p => p.nodeIds)).toEqual([
    ['1+', '4+', '6+'],
    ['1+', '5+', '6+'],
  ])
  expect(boxOf(snp('1+,2+,3+,5+,6+'), '1+')).toEqual({ start: 0, end: 30 })
  expect(boxOf(snp('1+,2+,3+,5+,6+'), '5+')).toEqual({ start: 30, end: 31 })
})

test('a walk through merged boxes states no pass for its steps', () => {
  const graph = snp('1+,2+,3+,5+,6+')
  const { tubeMap } = tubeMapLayout(
    {
      ...graph,
      paths: graph.paths!.map(stated => ({
        ...stated,
        refStarts: new Float64Array(stated.nodeIds.length),
      })),
    },
    MERGED,
  )!
  expect(tubeMap!.graph.paths!.map(boxed => boxed.refStarts)).toEqual([
    undefined,
    undefined,
  ])
})

test('a run walked backwards merges into the same box', () => {
  const { tubeMap } = tubeMapLayout(snp('6-,5-,3-,2-,1-'), MERGED)!
  expect(tubeMap!.members).toEqual(new Map([['1+', ['1+', '2+', '3+']]]))
  expect(tubeMap!.graph.paths![1]!.nodeIds).toEqual(['6+', '5+', '1+'])
})

test('a link looping back over a run stays, as a loop on its box', () => {
  const graph = snp('1+,2+,3+,1+,2+,3+,5+,6+', 'L\t3\t+\t1\t+\t0M\n')
  const { tubeMap } = tubeMapLayout(graph, MERGED)!
  expect(tubeMap!.members.get('1+')).toEqual(['1+', '2+', '3+'])
  expect(tubeMap!.graph.edges.map(e => `${e.from}>${e.to}`)).toContain('1+>1+')
})

test('a reference read backwards merges its run as the layout turns it', () => {
  const graph = walks('6-,4-,3-,2-,1-', '6-,5-,3-,2-,1-')
  const { members } = tubeMapLayout(graph, MERGED)!.tubeMap!
  expect(members).toEqual(new Map([['3-', ['3-', '2-', '1-']]]))
  expect(boxOf(graph, '3-')).toEqual({ start: 11, end: 41 })
})

test('the links inside a run read each node against its own strand', () => {
  const graph = walks(
    '1+,2-,3+,4+,6+',
    '1+,2-,3+,5+,6+',
    LINKS.replace('L\t1\t+\t2\t+', 'L\t1\t+\t2\t-').replace(
      'L\t2\t+\t3\t+',
      'L\t2\t-\t3\t+',
    ),
  )
  const { members, graph: drawn } = tubeMapLayout(graph, MERGED)!.tubeMap!
  expect([...members.values()].map(run => run.length)).toEqual([3])
  expect(drawn.edges.filter(e => e.from === e.to)).toEqual([])
})

test('a secondary read, which the layout drops, merges nothing', () => {
  const graph = snp('1+,2+,3+,5+,6+', 'L\t5\t+\t2\t+\t0M\n')
  const read = parseGafLine(
    'r\t11\t0\t11\t+\t>5>2\t11\t0\t11\t11\t11\t0\ttp:A:S',
  )!
  expect(read.secondary).toBe(true)
  const { members } = tubeMapLayout(
    { ...graph, reads: [read] },
    MERGED,
  )!.tubeMap!
  expect(members).toEqual(new Map([['1+', ['1+', '2+', '3+']]]))
})

// a box the layout merged is one the drawn graph merged too, so each reports
// the length the layout gave it
test('every merged box in the fixtures is accounted for', () => {
  const cactus = anchorGraph(
    gfaGraph(
      fs.readFileSync(
        path.join(__dirname, '../../test_data/cactus/cactus_240_280.gfa'),
        'utf8',
      ),
    ),
    'ref',
  )
  const reads = parseGaf(
    fs.readFileSync(
      path.join(__dirname, '../../test_data/cactus/cactus_240_280.gaf'),
      'utf8',
    ),
  )
  for (const graph of [pggb(), cactus, { ...cactus, reads }]) {
    const { layout, graph: drawn } = tubeMapLayout(graph, MERGED)!.tubeMap!
    const lengthOf = new Map(drawn.nodes.map(n => [n.id, n.length]))
    layout.nodes.forEach(node => {
      expect(Math.max(1, lengthOf.get(node.name)!)).toBe(node.sequenceLength)
    })
  }
})

test("a box's reference bp are its members', not the layout's 1 bp floor", () => {
  const graph = walks('1+,2+,3+,4+,6+', '1+,2+,3+,5+,6+', LINKS)
  const empty = {
    ...graph,
    nodes: graph.nodes.map(n => (n.name === '2' ? { ...n, length: 0 } : n)),
  }
  const drawing = tubeMapLayout(empty, MERGED)!.tubeMap!
  const [box] = rulerBoxes(referenceBoxes(drawing))!
  expect(box).toMatchObject({ name: '1+', bp0: 0, bp1: 20 })
})

test('no layout without paths', () => {
  const graph = { ...pggb(), paths: [] }
  expect(tubeMapLayout(graph)).toBeUndefined()
  expect(tubeMapReferenceLayout(graph)).toBeUndefined()
})

describe('the tube map draws the resolved spec', () => {
  const routes = loadGraph(
    `S\ta\t*\tLN:i:100
S\ts\t*\tLN:i:1
S\tt\t*\tLN:i:1
S\tc\t*\tLN:i:300
L\ta\t+\ts\t+\t0M
L\ta\t+\tt\t+\t0M
L\ts\t+\tc\t+\t0M
L\tt\t+\tc\t+\t0M
W\tref\t0\tchr\t0\t401\t>a>s>c
W\tx\t1\tchr\t0\t401\t>a>t>c
W\ty\t1\tchr\t0\t401\t>a>s>c
W\tx\t2\tchr\t0\t401\t>a>t>c
W\tz\t1\tchr\t0\t401\t>a>t>c`,
    'routes',
    { referencePath: 'ref#0#chr' },
  )
  const drawn = (spec: GraphSpec) =>
    tubeMapLayout(routes, resolvedSpecOf(spec, routes))!.tubeMap!
  const names = (spec: GraphSpec) =>
    drawn(spec).graph.paths!.map(p => pathOrigin(p.name).name)

  test("tubes.stat 'route' draws a tube per route and sort 'route' orders the walks by route", () => {
    expect(names({})).toEqual([
      'ref#0#chr',
      'x#1#chr',
      'y#1#chr',
      'x#2#chr',
      'z#1#chr',
    ])
    expect(names({ tubes: { stat: 'route' } })).toEqual([
      'ref#0#chr',
      'x#1#chr',
      'y#1#chr',
    ])
    expect(names({ tubes: { sort: 'route' } })).toEqual([
      'ref#0#chr',
      'x#1#chr',
      'x#2#chr',
      'z#1#chr',
      'y#1#chr',
    ])
  })

  test('tubes.encoding.color colours the tubes by a value or a field, and a route splits by it', () => {
    expect(
      new Set(
        drawn({ tubes: { encoding: { color: { value: '#ff0000' } } } })
          .pathColors,
      ),
    ).toEqual(new Set(['#ff0000']))
    const [, x1, , x2, z1] = drawn({
      tubes: { encoding: { color: { field: 'sample' } } },
    }).pathColors
    expect(x1).toBe(x2)
    expect(x1).not.toBe(z1)
    expect(
      names({
        tubes: { stat: 'route', encoding: { color: { field: 'sample' } } },
      }),
    ).toEqual(['ref#0#chr', 'x#1#chr', 'z#1#chr', 'y#1#chr'])
  })

  test('a tube colour by count runs over the domain stated, where the measured ends stood in for it', () => {
    const colorsOver = (scale: object) =>
      drawn({
        tubes: {
          stat: 'route',
          encoding: { color: { field: 'count', scale } },
        },
      }).pathColors
    expect(colorsOver({ domain: [0, 50] })).toEqual(
      colorsOver({ domainMin: 0, domainMax: 50 }),
    )
    expect(colorsOver({ domain: [0, 50] })).not.toEqual(colorsOver({}))
    expect(colorsOver({ domainMin: 0 })).not.toEqual(colorsOver({}))
  })

  test("a tube-map mode colours the tubes by a column of the host's sample table", () => {
    const spec = resolvedSpecOf(
      {
        data: { samples: { url: 'samples.tsv' } },
        tubes: { encoding: { color: { field: 'population' } } },
      },
      routes,
    )
    const samples = new Map([
      ['x', { population: 'EUR' }],
      ['y', { population: 'EUR' }],
      ['z', { population: 'AFR' }],
    ])
    for (const mode of ['tubemap', 'tubemapref']) {
      const [, x1, y1, x2, z1] = layoutModeByValue(mode).run(
        routes,
        undefined,
        { spec, samples },
      )!.tubeMap!.pathColors
      expect(new Set([x1, y1, x2])).toEqual(new Set([x1]))
      expect(z1).not.toBe(x1)
    }
  })

  test('tubes.encoding.strokeWidth sets a tube px wide, or as wide as the walks it stands for', () => {
    const widths = (spec: GraphSpec) =>
      byId(drawn(spec).layout.tracks).map(track => track.width)
    expect(
      new Set(widths({ tubes: { encoding: { strokeWidth: { value: 7 } } } })),
    ).toEqual(new Set([7]))
    expect(
      new Set(
        widths({
          tubes: { stat: 'route', encoding: { strokeWidth: { value: 7 } } },
        }),
      ),
    ).toEqual(new Set([7]))
    expect(
      widths({
        tubes: {
          stat: 'route',
          encoding: {
            strokeWidth: { field: 'count', scale: { range: [0, 5] } },
          },
        },
      }),
    ).toEqual([5, 15, 5])
    expect(
      widths({
        tubes: {
          stat: 'route',
          encoding: {
            strokeWidth: { scale: { domain: [0, 3], range: [0, 12] } },
          },
        },
      }),
    ).toEqual([4, 12, 4])
    expect(
      new Set(
        widths({
          tubes: {
            encoding: { strokeWidth: { scale: { type: 'log', invalid: 9 } } },
          },
        }),
      ),
    ).toEqual(new Set([9]))
  })

  // typed by tubemap-core, so what it takes core takes too
  test('a width stated in the words of tubemap-core draws as tubemap-core reads it', () => {
    const unstated = drawn({ tubes: { stat: 'route' } }).layout
    const direct = (spec: TubeMapSpec) =>
      layoutTubeMap(
        unstated.nodes.map(({ name, sequenceLength }) => ({
          name,
          sequenceLength,
        })),
        byId(unstated.tracks).map(({ id, name, sequence, count }) => ({
          id,
          name,
          sequence,
          count,
          sourceTrackID: 0,
        })),
        [],
        spec,
      )!
    const tubeWidths: TubeWidth[] = [
      { scale: { type: 'linear', domain: [0, 2], range: [0, 9] } },
      { field: 'count', scale: { type: 'linear' } },
      { scale: { type: 'log' } },
      { value: 6 },
    ]
    for (const strokeWidth of tubeWidths) {
      const tubes = { encoding: { strokeWidth } }
      expect(
        byId(drawn({ tubes: { stat: 'route', ...tubes } }).layout.tracks).map(
          track => track.width,
        ),
      ).toEqual(byId(direct({ tubes }).tracks).map(track => track.width))
    }
    const boxWidths: NodeWidth[] = [
      { scale: { type: 'linear', domain: [0, 10], range: [0, 3] } },
      { scale: { type: 'linear' } },
      { scale: { type: 'identity' } },
      { scale: { type: 'log' } },
      { value: 84 },
    ]
    const boxesOf = ({ nodes }: { nodes: readonly DrawnBox[] }) =>
      // the layout leaves a hole at index 0
      nodes
        .flatMap(node => [[node.name, node.pixelWidth] as const])
        .toSorted(([a], [b]) => (a < b ? -1 : 1))
    for (const width of boxWidths) {
      const nodes = { encoding: { width } }
      expect(
        boxesOf(
          drawn({
            layout: { mode: 'tubemap' },
            tubes: { stat: 'route' },
            nodes,
          }).layout,
        ),
      ).toEqual(boxesOf(direct({ nodes })))
    }
  })

  test("under tubes.stat 'route' every route states its count, a route of one walk 1, so on a log scale a tube is never thinner than one of fewer walks: a lone walk's route stated none and drew 15 px beside three walks' 8", () => {
    const routed = (strokeWidth: object) =>
      byId(
        drawn({ tubes: { stat: 'route', encoding: { strokeWidth } } }).layout
          .tracks,
      )
    const log = routed({ field: 'count', scale: { type: 'log' } })
    expect(log.map(track => track.count)).toEqual([1, 3, 1])
    const [one, three] = log.map(track => track.width)
    expect(three).toBeGreaterThan(one!)
    expect(log.map(track => Math.round(track.width))).toEqual([4, 8, 4])
    expect(
      routed({ field: 'count', scale: { type: 'linear' } }).map(
        track => track.width,
      ),
    ).toEqual([15, 45, 15])
    expect(
      drawn({
        tubes: {
          encoding: { strokeWidth: { field: 'count', scale: { type: 'log' } } },
        },
      }).layout.tracks.map(track => track.count),
    ).toEqual([undefined, undefined, undefined, undefined, undefined])
  })

  test("nodes.encoding.width's scale sets a box's length along the map", () => {
    const boxes = (spec: GraphSpec) =>
      drawn({ layout: { mode: 'tubemap' }, ...spec }).layout.nodes.map(
        node => node.pixelWidth,
      )
    const log = boxes({})
    const linear = boxes({
      nodes: { encoding: { width: { scale: { type: 'linear' } } } },
    })
    const identity = boxes({
      nodes: { encoding: { width: { scale: { type: 'identity' } } } },
    })
    expect(linear).not.toEqual(log)
    expect(identity).not.toEqual(linear)
    expect(
      boxes({ nodes: { encoding: { width: { field: 'length' } } } }),
    ).toEqual(linear)
    expect(
      boxes({
        nodes: {
          encoding: {
            width: {
              scale: { type: 'linear', domain: [0, 10], range: [0, 1] },
            },
          },
        },
      }),
    ).not.toEqual(linear)
    expect(
      new Set(
        boxes({ nodes: { encoding: { width: { value: 84 } } } }).flatMap(px => [
          px,
        ]),
      ),
    ).toEqual(new Set([84]))
    const lengths = drawn({ layout: { mode: 'tubemap' } }).layout.nodes.map(
      node => node.sequenceLength,
    )
    expect(linear).toEqual(
      lengths.map(bp => Math.max(Math.round((bp / 100 - 1) * 8.401), 0)),
    )
  })
})

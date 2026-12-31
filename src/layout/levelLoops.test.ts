import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

import { isBackbone } from '../anchoredNodes'
import { layoutEngine } from '../layoutEngines'
import { forceLayout, layoutExtent } from '../pipeline'
import { disjointSets } from '../util/disjointSets'
import { baseEdgeCurves } from '../util/edgeCurves'
import { curvePointAt } from '../util/geometry'
import { groupBy } from '../util/groups'
import { fitScale } from './referenceClearance'

import type { Graph, GraphEdge, NodeSegment } from '../types'

// Cuts of HPRC v2.1's GRCh38 walk file with every haplotype, their unbranching
// runs merged: each node's length and, on GRCh38, its start, and each link's two
// nodes and, where it reads either backwards, its strands
function locus(name: string): Graph {
  const { nodes, edges } = JSON.parse(
    gunzipSync(
      readFileSync(
        new URL(`../../test_data/loops/${name}.json.gz`, import.meta.url),
      ),
    ).toString(),
  ) as { nodes: [number, number?][]; edges: [number, number, string?][] }
  return {
    name,
    nodes: nodes.map(([length, start], i) => ({
      id: `${i}+`,
      name: `${i}`,
      length,
      depth: 1,
      ...(start === undefined
        ? {}
        : { stable: { refName: 'chr', start, rank: 0 } }),
    })),
    edges: edges.map(([from, to, strands = '++']) => ({
      from: `${from}+`,
      to: `${to}+`,
      fromStrand: strands[0] as GraphEdge['fromStrand'],
      toStrand: strands[1] as GraphEdge['toStrand'],
    })),
  }
}

const FIT = { width: 1440, height: 600 }
// half the reference's stroke and its rim, under which nothing shows
const BAND_PX = 4
// what a site has to be to be seen
const SEEN_PX = 24

interface Line {
  ids: string[]
  points: NodeSegment[]
  link: boolean
}

const turn = (p: NodeSegment, q: NodeSegment, r: NodeSegment) =>
  (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)

const px = (points: readonly NodeSegment[]) =>
  points.reduce(
    (sum, p, i) =>
      i ? sum + Math.hypot(p.x - points[i - 1]!.x, p.y - points[i - 1]!.y) : 0,
    0,
  )

// What a reader sees of a level drawing at its fit: how often two loops cross, a
// loop crosses a bare link or an arch, how many px of the loops are over the
// reference, and how many links longer than a few px hold one
async function seen(name: string) {
  const graph = locus(name)
  const { result } = await forceLayout(
    graph,
    { layout: { mode: 'force', engine: 'stress' } },
    layoutEngine,
    FIT,
  )
  const { nodePositions, deletionRoutes = {} } = result
  const nodes = new Map(graph.nodes.map(n => [n.id, n]))
  const onReference = (id: string) => isBackbone(nodes.get(id)!)
  const first = graph.nodes.find(isBackbone)!
  const level = nodePositions[first.id]![0]!.y
  const a = layoutExtent(nodePositions)
  const b = layoutExtent(deletionRoutes)
  const scale = fitScale(
    {
      minX: Math.min(a.minX, b.minX),
      minY: Math.min(a.minY, b.minY),
      maxX: Math.max(a.maxX, b.maxX),
      maxY: Math.max(a.maxY, b.maxY),
    },
    FIT,
  )
  const shown = (points: readonly NodeSegment[]) =>
    points.map(p => ({ x: p.x * scale, y: (p.y - level) * scale }))

  // a piece too small to be seen draws nothing
  const { find, join } = disjointSets<string>()
  for (const { from, to } of graph.edges) {
    if (!onReference(from) && !onReference(to)) {
      join(from, to)
    }
  }
  const pieces = groupBy(
    graph.nodes.filter(n => !isBackbone(n)),
    n => find(n.id),
  )
  const drawn = new Set(
    [...pieces.values()]
      .filter(
        piece =>
          piece.reduce((sum, n) => sum + px(shown(nodePositions[n.id]!)), 0) >=
          SEEN_PX,
      )
      .flatMap(piece => piece.map(n => n.id)),
  )
  const lines: Line[] = graph.nodes
    .filter(n => drawn.has(n.id))
    .map(n => ({
      ids: [n.id],
      points: shown(nodePositions[n.id]!),
      link: false,
    }))
  const curves = baseEdgeCurves(
    nodePositions,
    graph,
    { scaleX: scale, scaleY: scale },
    undefined,
    0,
    deletionRoutes,
    true,
  )
  graph.edges.forEach((edge, i) => {
    const curve = curves.get(i)
    if (curve && !deletionRoutes[i]) {
      if (drawn.has(edge.from) || drawn.has(edge.to)) {
        lines.push({
          ids: [edge.from, edge.to],
          points: shown(
            curve.flatMap(c =>
              Array.from({ length: 9 }, (_, k) => curvePointAt(c, k / 8)),
            ),
          ),
          link: true,
        })
      }
    }
  })
  const arches: Line[] = Object.entries(deletionRoutes).map(([i, route]) => ({
    ids: [graph.edges[Number(i)]!.from, graph.edges[Number(i)]!.to],
    points: shown(route),
    link: true,
  }))

  // two nodes are one site where the way between them is too short to be seen
  const joined = new Map<string, { id: string; px: number }[]>()
  const length = new Map(
    lines.filter(l => !l.link).map(l => [l.ids[0]!, px(l.points)]),
  )
  for (const { from, to } of graph.edges) {
    for (const [u, v] of [
      [from, to],
      [to, from],
    ] as const) {
      const list = joined.get(u) ?? []
      joined.set(u, list)
      list.push({ id: v, px: length.get(v) ?? 0 })
    }
  }
  const near = (from: string, to: string) => {
    const reached = new Map([[from, 0]])
    const queue = [from]
    for (const u of queue) {
      if (u === to) {
        return true
      }
      for (const { id, px: by } of joined.get(u) ?? []) {
        const far = reached.get(u)! + (id === to ? 0 : by)
        if (far < SEEN_PX && far < (reached.get(id) ?? Infinity)) {
          reached.set(id, far)
          queue.push(id)
        }
      }
    }
    return false
  }

  const CELL = 8
  const cells = new Map<
    string,
    { a: NodeSegment; b: NodeSegment; of: Line }[]
  >()
  const count = {
    loops: new Set<string>(),
    links: new Set<string>(),
    arches: new Set<string>(),
  }
  let above = 0
  for (const [kind, list] of [
    ['loops', lines],
    ['arches', arches],
  ] as const) {
    for (const of of list) {
      of.points.slice(1).forEach((end, i) => {
        const start = of.points[i]!
        const n = Math.max(1, Math.ceil(px([start, end]) / CELL))
        const at = (t: number) => ({
          x: start.x + ((end.x - start.x) * t) / n,
          y: start.y + ((end.y - start.y) * t) / n,
        })
        for (let k = 0; k < n; k++) {
          const s = { a: at(k), b: at(k + 1), of }
          const gx = Math.floor((s.a.x + s.b.x) / 2 / CELL)
          const gy = Math.floor((s.a.y + s.b.y) / 2 / CELL)
          if (kind === 'loops' && (s.a.y + s.b.y) / 2 < -BAND_PX) {
            above += px([s.a, s.b])
          }
          for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
              for (const t of cells.get(`${gx + dx},${gy + dy}`) ?? []) {
                const c = turn(s.a, s.b, t.a) * turn(s.a, s.b, t.b)
                const d = turn(t.a, t.b, s.a) * turn(t.a, t.b, s.b)
                if (
                  c < 0 &&
                  d < 0 &&
                  Math.abs(s.a.y) > BAND_PX &&
                  !(arches.includes(t.of) && kind === 'arches') &&
                  !(
                    Math.min(px(s.of.points), px(t.of.points)) < SEEN_PX &&
                    near(s.of.ids[0]!, t.of.ids[0]!)
                  )
                ) {
                  count[
                    kind === 'loops' && (s.of.link || t.of.link)
                      ? 'links'
                      : kind
                  ].add(
                    `${Math.round(s.a.x / CELL)},${Math.round(s.a.y / CELL)}`,
                  )
                }
              }
            }
          }
          const key = `${gx},${gy}`
          const held = cells.get(key) ?? []
          cells.set(key, held)
          held.push(s)
        }
      })
    }
  }
  return {
    loopsCross: count.loops.size,
    linksCross: count.links.size,
    archesCross: count.arches.size,
    abovePx: Math.round(above),
    stubs: lines.filter(
      l =>
        l.link &&
        px(l.points.filter(p => Math.abs(p.y) > BAND_PX)) > 2 * BAND_PX,
    ).length,
  }
}

const CLEAR = {
  loopsCross: 0,
  linksCross: 0,
  archesCross: 0,
  abovePx: 0,
  stubs: 0,
}

test.each(['cyp2d6', 'rhd', 'gstm1'])(
  '%s: no loop crosses another, an arch or the reference, or hangs from a bare link',
  async name => {
    expect(await seen(name)).toEqual(CLEAR)
  },
)

test('c4: the same, but for the one link into a loop from elsewhere than its foot', async () => {
  expect(await seen('c4')).toEqual({ ...CLEAR, stubs: 1 })
})

// 13,773 nodes of it are one piece that joins the reference at nine places
test('kiv2: no loop crosses another, an arch or the reference, though bare links cross', async () => {
  const { loopsCross, archesCross, abovePx } = await seen('kiv2')
  expect({ loopsCross, archesCross, abovePx }).toEqual({
    loopsCross: 0,
    archesCross: 0,
    abovePx: 0,
  })
})

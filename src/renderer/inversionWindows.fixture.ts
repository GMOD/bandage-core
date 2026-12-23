/* oxlint-disable typescript/no-unsafe-type-assertion -- tagged JSON the
   fixtures were written as */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'

import { footBp, isBackbone } from '../anchoredNodes'
import { deletionDrawing, deletionEdges } from '../deletionEdges'
import { PathVisits } from '../pathVisits'
import { drawingBounds, fitTransform } from '../pipeline'
import { maxOf, minOf } from '../util/minMax'
import { axisScaleOf } from '../viewport'
import { walkLift } from '../walkHighlight'
import { buildGeometry } from './GeometryBuilder'
import { layoutGeometryInputs } from './geometryInputs'
import { drawnSpec } from './specFixtures.fixture'

import type { GraphSpec } from '../grammar/spec'
import type { Graph, LayoutResult } from '../types'

// An HPRC window as jb2hubs' page draws it with an inversion's row lit: the
// folded graph, its layout and its spec (test_data/inversion/*.json.gz)
export function read(name: string) {
  const window = readRaw(name)
  return { ...window, graph: withStretches(window.graph) }
}

// The files were written before a fold's inversion said where its stretch lies:
// from where the link out of it leaves to where the link into it arrives, or
// what the one of them the window has turns over
function withStretches(graph: Graph): Graph {
  const byId = new Map(graph.nodes.map(n => [n.id, n]))
  const feet = graph.edges.map(({ from, to, fromStrand, toStrand }) => {
    const a = byId.get(from)
    const b = byId.get(to)
    return a && b && isBackbone(a) && isBackbone(b)
      ? [footBp(a, fromStrand, true), footBp(b, toStrand, false)]
      : []
  })
  return {
    ...graph,
    edges: graph.edges.map(edge => {
      const { inversion } = edge
      if (!inversion) {
        return edge
      }
      const of = (into: boolean) =>
        graph.edges.findIndex(
          e =>
            e.inversion?.event === inversion.event && e.inversion.into === into,
        )
      const own = feet[graph.edges.indexOf(edge)]!
      return {
        ...edge,
        inversion: {
          ...inversion,
          start: minOf(of(false) < 0 ? own : feet[of(false)]!),
          end: maxOf(of(true) < 0 ? own : feet[of(true)]!),
        },
      }
    }),
  }
}

function readRaw(name: string) {
  const raw = readFileSync(
    join(__dirname, `../../test_data/inversion/${name}.json.gz`),
  )
  return JSON.parse(
    gunzipSync(raw).toString('utf8'),
    (_key, value: unknown) => {
      if (value && typeof value === 'object') {
        const tagged = value as Record<string, unknown>
        if ('visitColumns' in tagged) {
          const v = tagged.visitColumns as Record<string, number[] & string[]>
          return new PathVisits({
            segments: v.segments!,
            offsets: Int32Array.from(v.offsets!),
            path: Int32Array.from(v.path!),
            start: Float64Array.from(v.start!),
            reversed: Uint8Array.from(v.reversed!),
            paths: v.paths!,
            samples: v.samples!,
          })
        }
        if ('typedArray' in tagged) {
          const data = tagged.data as number[]
          return tagged.typedArray === 'Float64Array'
            ? Float64Array.from(data)
            : tagged.typedArray === 'Int32Array'
              ? Int32Array.from(data)
              : Uint8Array.from(data)
        }
        if ('mapEntries' in tagged) {
          return new Map(tagged.mapEntries as [unknown, unknown][])
        }
        if ('setValues' in tagged) {
          return new Set(tagged.setValues as unknown[])
        }
      }
      return value
    },
  ) as { graph: Graph; layout: LayoutResult; spec: GraphSpec }
}

// the window drawn 900 by 400 with `threads` laid over its spec's, and the px
// a layout unit is drawn at
export function drawnWindow(name: string, threads: GraphSpec['threads']) {
  const { graph, layout, spec: stated } = read(name)
  const fit = fitTransform(drawingBounds(layout, {}), 900, 400, false)!
  const spec = drawnSpec(graph, {
    ...stated,
    threads: { encoding: stated.threads?.encoding, ...threads },
  })
  const highlight = walkLift(graph, spec)!
  const batch = buildGeometry({
    ...layoutGeometryInputs(
      layout,
      deletionDrawing(graph, deletionEdges(graph), true),
    ),
    graph,
    nodeById: new Map(graph.nodes.map(n => [n.id, n])),
    spec,
    highlight,
    axis: axisScaleOf(fit.scale, false),
  })
  return { batch, graph, walks: highlight.walks, scale: fit.scale }
}

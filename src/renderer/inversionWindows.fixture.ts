/* oxlint-disable typescript/no-unsafe-type-assertion -- tagged JSON the
   fixtures were written as */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'

import { deletionDrawing, deletionEdges } from '../deletionEdges'
import { PathVisits } from '../pathVisits'
import { drawingBounds, fitTransform } from '../pipeline'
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

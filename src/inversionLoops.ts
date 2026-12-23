import { isLoadedBackbone } from './anchoredNodes'
import { turnedStretch } from './hoverText'
import { maxOf, minOf } from './util/minMax'

import type { AnchoredNode } from './anchoredNodes'
import type { RenderBatch } from './renderer/types'
import type { Graph, GraphNode, NodeSegment } from './types'
import type { AxisScale } from './util/geometry'

interface Loop {
  refName: string
  start: number
  end: number
  links: number[]
}

// Its ends come within this share of its length of each other: a stretch laid
// straight has a rail over it and is named there (turnMidpoints)
const CLOSED_SHARE = 0.5
const LEAST_PX = 45
// how far past the loop's own points its side is, clear of the band drawn there
const BAND_PX = 10

const shared = (a: Loop, b: Loop) =>
  a.refName === b.refName
    ? Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start))
    : 0

// The stretches turning links close, two links over most of one stretch, as
// an inversion's way in and way out are, as one
function turnedStretches(
  graph: Pick<Graph, 'edges'>,
  nodeById: Map<string, GraphNode>,
) {
  const loops: Loop[] = []
  graph.edges.forEach((edge, i) => {
    const stretch = turnedStretch(edge, id => nodeById.get(id))
    if (stretch) {
      const loop = { ...stretch, links: [i] }
      const same = loops.find(
        other =>
          2 * shared(other, loop) >
          Math.max(other.end - other.start, loop.end - loop.start),
      )
      if (same) {
        same.links.push(i)
        same.start = Math.min(same.start, loop.start)
        same.end = Math.max(same.end, loop.end)
      } else {
        loops.push(loop)
      }
    }
  })
  return loops
}

// The reference nodes that lie in a stretch
const nodesOver = (backbone: readonly AnchoredNode[], loop: Loop) =>
  backbone.filter(
    ({ stable, length }) =>
      stable.refName === loop.refName &&
      stable.start >= loop.start &&
      stable.start + length <= loop.end,
  )

const sharesReference = (loops: readonly Loop[], loop: Loop) =>
  loops.some(other => other !== loop && shared(other, loop) > 0)

function stretchesOf(graph: Pick<Graph, 'nodes' | 'edges'>) {
  const nodeById = new Map(graph.nodes.map(node => [node.id, node]))
  const loops = turnedStretches(graph, nodeById)
  const backbone =
    loops.length > 0
      ? graph.nodes
          .filter(isLoadedBackbone)
          .sort((a, b) => a.stable.start - b.stable.start)
      : []
  return { loops, backbone }
}

/**
 * Where an inversion a lit thread steps off the reference over
 * (inversionSteps.ts) is named, by each of its links: over the highest of the
 * threads lifted there
 */
export function steppedInversions(
  graph: Pick<Graph, 'nodes' | 'edges'>,
  batch: Pick<RenderBatch, 'nodeStrokes' | 'nodeStrokeRuns'>,
  axis: AxisScale,
) {
  const { loops, backbone } = stretchesOf(graph)
  return new Map(
    loops.flatMap(loop => {
      const strokes = nodesOver(backbone, loop).flatMap(node => {
        const run = batch.nodeStrokeRuns.get(node.id)
        return run
          ? batch.nodeStrokes
              .slice(run.start, run.start + run.count)
              .filter(stroke => stroke.stepped)
          : []
      })
      if (strokes.length === 0) {
        return []
      }
      const xs = strokes.flatMap(stroke => stroke.points.map(p => p.x))
      const y = minOf(
        strokes.flatMap(({ points, thickness }) =>
          points.map(p => p.y - thickness / axis.scaleY),
        ),
      )
      const [x0, x1] = [minOf(xs), maxOf(xs)]
      const at = {
        x: (x0 + x1) / 2,
        y,
        shared: sharesReference(loops, loop),
        ends: [
          { x: x0, y },
          { x: x1, y },
        ] as const,
      }
      return loop.links.map(link => [link, at] as const)
    }),
  )
}

/**
 * Where an inversion a bent layout draws as a loop is named, by each of its
 * links, as turnMidpoints places a rail's name: the loop's middle and its two
 * sides, in layout units. A loop on its own reads as inserted sequence does
 */
export function inversionLoops(
  graph: Pick<Graph, 'nodes' | 'edges'>,
  positions: Readonly<Record<string, NodeSegment[]>>,
  axis: AxisScale,
) {
  const px = (a: NodeSegment, b: NodeSegment) =>
    Math.hypot((a.x - b.x) * axis.scaleX, (a.y - b.y) * axis.scaleY)
  const { loops, backbone } = stretchesOf(graph)
  return new Map(
    loops.flatMap(loop => {
      const points = nodesOver(backbone, loop).flatMap(node => {
        const line = positions[node.id]
        return line?.length ? [line] : []
      })
      const xs = points.flat().map(p => p.x)
      const ys = points.flat().map(p => p.y)
      const length = points.reduce(
        (sum, line) =>
          sum +
          line.reduce((s, p, i) => s + (i > 0 ? px(line[i - 1]!, p) : 0), 0),
        0,
      )
      // the stretch's nodes run along the reference, each line either way
      const near = points[0]
      const far = points.at(-1)
      const chord =
        near && far
          ? near === far
            ? px(near[0]!, near.at(-1)!)
            : minOf(
                [near[0]!, near.at(-1)!].flatMap(p => [
                  px(p, far[0]!),
                  px(p, far.at(-1)!),
                ]),
              )
          : Infinity
      if (length < LEAST_PX || chord > CLOSED_SHARE * length) {
        return []
      }
      const [x0, x1, y0, y1] = [minOf(xs), maxOf(xs), minOf(ys), maxOf(ys)]
      const y = (y0 + y1) / 2
      const at = {
        x: (x0 + x1) / 2,
        y,
        shared: sharesReference(loops, loop),
        ends: [
          { x: x0 - BAND_PX / axis.scaleX, y },
          { x: x1 + BAND_PX / axis.scaleX, y },
        ] as const,
      }
      return loop.links.map(link => [link, at] as const)
    }),
  )
}

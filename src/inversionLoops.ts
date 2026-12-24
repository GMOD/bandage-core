import { isLoadedBackbone } from './anchoredNodes'
import { turnedStretches } from './turnedStretches'
import { maxOf, minOf } from './util/minMax'

import type { WalkedGraph } from './againstReference'
import type { AnchoredNode } from './anchoredNodes'
import type { RenderBatch } from './renderer/types'
import type { TurnedStretch } from './turnedStretches'
import type { NodeSegment } from './types'
import type { AxisScale } from './util/geometry'

// Its ends come within this share of its length of each other: a stretch laid
// straight has a rail over it and is named there (turnMidpoints)
const CLOSED_SHARE = 0.5
const LEAST_PX = 45
// how far past the loop's own points its side is, clear of the band drawn there
const BAND_PX = 10

const overlap = (a: TurnedStretch, b: TurnedStretch) =>
  a.refName === b.refName && a.start < b.end && b.start < a.end

// The reference nodes that lie in a stretch
const nodesOver = (
  backbone: readonly AnchoredNode[],
  loop: Pick<TurnedStretch, 'refName' | 'start' | 'end'>,
) =>
  backbone.filter(
    ({ stable, length }) =>
      stable.refName === loop.refName &&
      stable.start >= loop.start &&
      stable.start + length <= loop.end,
  )

const sharesReference = (
  loops: readonly TurnedStretch[],
  loop: TurnedStretch,
) => loops.some(other => other !== loop && overlap(other, loop))

const backboneOf = (graph: Pick<WalkedGraph, 'nodes'>) =>
  graph.nodes
    .filter(isLoadedBackbone)
    .sort((a, b) => a.stable.start - b.stable.start)

function stretchesOf(graph: WalkedGraph) {
  const loops = turnedStretches(graph)
  return { loops, backbone: loops.length > 0 ? backboneOf(graph) : [] }
}

/**
 * Where an inversion a lit thread steps off the reference over
 * (inversionSteps.ts) is named, by each of its links: over the highest of the
 * threads lifted there
 */
export function steppedInversions(
  graph: WalkedGraph,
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

type Px = (a: NodeSegment, b: NodeSegment) => number
type Line = readonly NodeSegment[]

const endsOf = (line: Line) => [line[0]!, line.at(-1)!] as const

// How near the first and last nodes of a stretch come: they run along the
// reference, each line either way
const nearestEnds = (lines: readonly Line[], px: Px) =>
  minOf(
    endsOf(lines[0]!).flatMap(p => endsOf(lines.at(-1)!).map(q => px(p, q))),
  )

// How near the two ends of a stretch come, each the end of its line away from the
// next node: the nearest ends of a stretch of two nodes are where they join
function outerEnds(lines: readonly Line[], px: Px) {
  const outer = (line: Line, next: Line) => {
    const [a, b] = endsOf(line)
    const off = (p: NodeSegment) => minOf(endsOf(next).map(q => px(p, q)))
    return off(a) > off(b) ? a : b
  }
  return px(outer(lines[0]!, lines[1]!), outer(lines.at(-1)!, lines.at(-2)!))
}

// The middle, highest and lowest y and two sides of the loop a bent layout
// draws the nodes of a stretch as, in layout units, or none where they are laid
// straight, by how near `chordOf` says its ends come, or drawn short
function closedLoop(
  nodes: readonly AnchoredNode[],
  positions: Readonly<Record<string, NodeSegment[]>>,
  axis: AxisScale,
  chordOf: (lines: readonly Line[], px: Px) => number,
) {
  const px: Px = (a, b) =>
    Math.hypot((a.x - b.x) * axis.scaleX, (a.y - b.y) * axis.scaleY)
  const lines = nodes.flatMap(node => {
    const line = positions[node.id]
    return line?.length ? [line] : []
  })
  const length = lines.reduce(
    (sum, line) =>
      sum + line.reduce((s, p, i) => s + (i > 0 ? px(line[i - 1]!, p) : 0), 0),
    0,
  )
  if (length < LEAST_PX) {
    return undefined
  }
  const chord =
    lines.length === 1
      ? px(lines[0]![0]!, lines[0]!.at(-1)!)
      : chordOf(lines, px)
  if (chord > CLOSED_SHARE * length) {
    return undefined
  }
  const xs = lines.flat().map(p => p.x)
  const ys = lines.flat().map(p => p.y)
  const [x0, x1, y0, y1] = [minOf(xs), maxOf(xs), minOf(ys), maxOf(ys)]
  const y = (y0 + y1) / 2
  return {
    x: (x0 + x1) / 2,
    y,
    loop: [y0, y1] as const,
    ends: [
      { x: x0 - BAND_PX / axis.scaleX, y },
      { x: x1 + BAND_PX / axis.scaleX, y },
    ] as const,
  }
}

/**
 * Where an inversion a bent layout draws as a loop is named, by each of its
 * links, as turnMidpoints places a rail's name: the loop's middle and its two
 * sides, in layout units. A loop on its own reads as inserted sequence does
 */
export function inversionLoops(
  graph: WalkedGraph,
  positions: Readonly<Record<string, NodeSegment[]>>,
  axis: AxisScale,
) {
  const { loops, backbone } = stretchesOf(graph)
  return new Map(
    loops.flatMap(loop => {
      const closed = closedLoop(
        nodesOver(backbone, loop),
        positions,
        axis,
        nearestEnds,
      )
      const at = closed && { ...closed, shared: sharesReference(loops, loop) }
      return at ? loop.links.map(link => [link, at] as const) : []
    }),
  )
}

/**
 * The loop a bent layout draws two swapped blocks as, by each link over one of
 * them (`GraphEdge.swapped`)
 */
export function swapLoops(
  graph: Pick<WalkedGraph, 'nodes' | 'edges'>,
  positions: Readonly<Record<string, NodeSegment[]>>,
  axis: AxisScale,
) {
  const backbone = backboneOf(graph)
  return new Map(
    graph.edges.flatMap(({ swapped }, edge) => {
      const at =
        swapped &&
        closedLoop(nodesOver(backbone, swapped), positions, axis, outerEnds)
      return at ? [[edge, at] as const] : []
    }),
  )
}

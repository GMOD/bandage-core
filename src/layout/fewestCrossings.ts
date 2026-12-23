import { strandSides } from '../util/geometry'

import type { EngineRequest } from '../pipeline'
import type { GraphEdge, NodeSegment } from '../types'

type Lines = Record<string, NodeSegment[]>

// How many of FMMM's drawings to choose from. It draws a graph one of a few
// ways by its seed, and eight seeds find the best of them at most loci.
const SEEDS = 8

// The most points a drawing may have for others to be tried: each costs FMMM's
// time over again, and counting crossings grows as the points' square. A cut of
// KIR is 4,300 points, where eight seeds take about 7 s of a layout of 30 s
const MOST_POINTS = 6000

interface Stroke {
  a: NodeSegment
  b: NodeSegment
  // the node or link it is part of, and where along it
  line: number
  at: number
  // whether it is the first or last of its line
  end: boolean
}

const side = (p: NodeSegment, q: NodeSegment, r: NodeSegment) =>
  (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)

const cross = (s: Stroke, t: Stroke) =>
  side(s.a, s.b, t.a) * side(s.a, s.b, t.b) < 0 &&
  side(t.a, t.b, s.a) * side(t.a, t.b, s.b) < 0

// Strokes that meet at a node's end, where a link joins it, touch there
const meet = (s: Stroke, t: Stroke) =>
  s.a === t.a || s.a === t.b || s.b === t.a || s.b === t.b

/**
 * How many times a drawing's nodes and straight links cross one another, but for
 * where both are at an end. Many lines meet at a loop's foot, and crossings there,
 * too small to see, outnumbered those between loops.
 */
export function crossings(lines: Lines, edges: readonly GraphEdge[]) {
  const links = edges.flatMap(edge => {
    const from = lines[edge.from]
    const to = lines[edge.to]
    const sides = strandSides(edge)
    const a = sides.from === 'end' ? from?.at(-1) : from?.[0]
    const b = sides.to === 'end' ? to?.at(-1) : to?.[0]
    return a && b ? [[a, b]] : []
  })
  const strokes = [...Object.values(lines), ...links].flatMap((points, line) =>
    points.slice(1).map((b, at): Stroke => ({
      a: points[at]!,
      b,
      line,
      at,
      end: at === 0 || at === points.length - 2,
    })),
  )
  let count = 0
  strokes.forEach((s, i) => {
    for (let j = i + 1; j < strokes.length; j++) {
      const t = strokes[j]!
      if (!(s.end && t.end) && cross(s, t) && !meet(s, t)) {
        count++
      }
    }
  })
  return count
}

/**
 * The drawing with the fewest crossings of those FMMM's first seeds give, the
 * earliest seed's where some are as good, so a drawing that crosses nowhere is
 * the last one made. A large graph is drawn at the first seed alone.
 */
export async function fewestCrossings(
  request: EngineRequest,
  fmmm: (request: EngineRequest) => Promise<Lines>,
): Promise<Lines> {
  const drawnAt = (seed: number) =>
    fmmm({ ...request, options: { ...request.options, seed } })
  const { edges } = request.graph
  let best = await drawnAt(1)
  const points = Object.values(best).reduce((sum, l) => sum + l.length, 0)
  let fewest = points > MOST_POINTS ? 0 : crossings(best, edges)
  for (let seed = 2; seed <= SEEDS && fewest > 0; seed++) {
    const lines = await drawnAt(seed)
    const count = crossings(lines, edges)
    if (count < fewest) {
      best = lines
      fewest = count
    }
  }
  return best
}

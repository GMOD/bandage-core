import { isBackbone, isLoadedBackbone } from '../anchoredNodes'
import { rampContigOf } from '../reference'

import type { Graph, GraphNode } from '../types'
import type { Ruler } from './fitAssumptions'
import type { LayoutNode } from './referenceSeeds'

// Where a ruler puts the reference: `unit` layout units a bp from `origin`, the
// one contig it counts, and how long each reference node on it is
export interface Ruled {
  origin: number
  unit: number
  refName: string
  lengths: ReadonlyMap<string, number>
}

// The contig a ruler counts, the one the host names and else the one that covers
// most of its stretch (rampContigOf), at one unit a bp of the mean node laid out,
// so that what the engine sizes in units is about as it is off a ruler. Undefined
// where that contig has nothing on the stretch. `held` is the unit to lay it out at
// in place of its own
export function onRuler(
  graph: Graph,
  runs: readonly GraphNode[],
  ruler: Ruler,
  held?: number,
): Ruled | undefined {
  const { refName: named = '', start, end } = ruler
  const refName =
    rampContigOf(graph, { refName: named, start, end }) ??
    graph.nodes.find(isLoadedBackbone)?.stable.refName
  const covered = graph.nodes.some(
    n =>
      isLoadedBackbone(n) &&
      n.stable.refName === refName &&
      n.stable.start < end &&
      n.stable.start + n.length > start,
  )
  if (refName === undefined || !covered || !(ruler.pxPerBp > 0)) {
    return undefined
  }
  const nodes = graph.nodes.filter(
    n => isBackbone(n) && n.stable.refName === refName,
  )
  const bp = nodes.reduce((sum, n) => sum + n.length, 0)
  const unit = held ?? (UNITS_PER_RUN * runs.length) / bp
  return {
    origin: ruler.start,
    unit,
    refName,
    lengths: new Map(nodes.map(n => [n.id, n.length * unit])),
  }
}

// Bandage's mean drawn length of a node
const UNITS_PER_RUN = 40

// The links a ruler keeps out of a run (mergeRuns): those between the reference
// and what is off it, or another contig. A run lies at its first bp of the
// reference and is shared out by its nodes' lengths, so one that holds anything
// else moves the reference off its bp
export function offRuler({ nodes, edges }: Pick<Graph, 'nodes' | 'edges'>) {
  const contigOf = new Map(
    nodes.map(n => [n.id, isBackbone(n) ? n.stable.refName : undefined]),
  )
  return new Set(
    edges.flatMap(({ from, to }, i) =>
      contigOf.get(from) === contigOf.get(to) ? [] : [i],
    ),
  )
}

// The request's nodes with the bases each stands for, whatever length it is given
// to be drawn at, and on a ruler each run of the reference at its bp
export function atTheirBases(
  nodes: readonly LayoutNode[],
  runs: readonly GraphNode[],
  ruled: Ruled | undefined,
): LayoutNode[] {
  const lengths = new Map(runs.map(n => [n.id, n.length]))
  // what the ruler does not count goes past its end, as it was seeded
  let past = -Infinity
  if (ruled) {
    for (const n of nodes) {
      if (isBackbone(n)) {
        if (n.stable.refName === ruled.refName) {
          const end = n.stable.start + (lengths.get(n.id) ?? 0)
          past = Math.max(past, (end - ruled.origin) * ruled.unit)
        }
      }
    }
  }
  return nodes.map(n => {
    const seeded = n.x ?? 0
    const bp = lengths.get(n.id)
    const based = bp === undefined ? n : { ...n, bp }
    return !ruled
      ? based
      : !isBackbone(n)
        ? bp === undefined
          ? based
          : { ...based, drawn: Math.max(bp, 1) * ruled.unit }
        : n.stable.refName === ruled.refName
          ? {
              ...based,
              x: (n.stable.start - ruled.origin) * ruled.unit,
              y: 0,
              drawn: (bp ?? n.length) * ruled.unit,
            }
          : { ...based, x: seeded + past + UNITS_PER_RUN }
  })
}

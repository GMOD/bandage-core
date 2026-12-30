import { isBackbone, isLoadedBackbone } from '../anchoredNodes'
import { groupBy } from '../util/groups'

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

// The contig a ruler counts, the one that covers most of its stretch, at one unit
// a bp of the mean node laid out, so that what the engine sizes in units is about
// as it is off a ruler. Undefined where none of the reference is on it
export function onRuler(
  graph: Graph,
  runs: readonly GraphNode[],
  ruler: Ruler,
): Ruled | undefined {
  const covers = ({
    length,
    stable,
  }: {
    length: number
    stable: { start: number }
  }) =>
    Math.max(
      0,
      Math.min(ruler.end, stable.start + length) -
        Math.max(ruler.start, stable.start),
    )
  const byContig = groupBy(
    graph.nodes.filter(isLoadedBackbone),
    n => n.stable.refName,
  )
  let refName: string | undefined
  let most = 0
  for (const [name, nodes] of byContig) {
    const covered = nodes.reduce((sum, n) => sum + covers(n), 0)
    if (covered > most) {
      most = covered
      refName = name
    }
  }
  if (refName === undefined || !(ruler.pxPerBp > 0)) {
    return undefined
  }
  const nodes = graph.nodes.filter(
    n => isBackbone(n) && n.stable.refName === refName,
  )
  const bp = nodes.reduce((sum, n) => sum + n.length, 0)
  const unit = (UNITS_PER_RUN * runs.length) / bp
  return {
    origin: ruler.start,
    unit,
    refName,
    lengths: new Map(nodes.map(n => [n.id, n.length * unit])),
  }
}

// Bandage's mean drawn length of a node
const UNITS_PER_RUN = 40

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

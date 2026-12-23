import { isLoadedBackbone, readsAsReference } from './anchoredNodes'
import { stepVisits } from './stepVisits'
import { turnedStretches } from './turnedStretches'
import { weakMemo } from './util/weakMemo'

import type { WalkedGraph } from './againstReference'

const cache = weakMemo<WalkedGraph, ReadonlySet<number>>()
const opposite = (strand: '+' | '-') => (strand === '+' ? '-' : '+')

/**
 * The links that turn a stretch of the reference and that some walk takes with
 * the stretch's neighbour on both sides of it, facing each other, by index: of
 * a b read `-b -a b`, the link between the starts of a and b. Backwards that is
 * `-b a b`, so such a walk reads the stretch either way by how its contig is
 * stored, and those who take the link are not those who carry an inversion
 */
export function linksReadPast(graph: WalkedGraph) {
  return cache(graph, [], () => {
    const { edges, paths, pathVisits: visits } = graph
    const past = new Set<number>()
    const turning =
      paths && visits ? turnedStretches(graph).flatMap(s => s.links) : []
    if (!paths || !visits || turning.length === 0) {
      return past
    }
    const ends = new Set<string>()
    const links = new Map<string, number>()
    for (const edge of turning) {
      const { from, to, fromStrand = '+', toStrand = '+' } = edges[edge]!
      ends.add(from).add(to)
      links.set(`${from} ${fromStrand} ${to} ${toStrand}`, edge)
      links.set(
        `${to} ${opposite(toStrand)} ${from} ${opposite(fromStrand)}`,
        edge,
      )
    }
    const nodes = new Map(graph.nodes.map(node => [node.id, node]))
    const steps = stepVisits(visits, paths, id => nodes.get(id)?.name)
    paths.forEach(({ nodeIds }, p) => {
      const at = steps[p]!
      // the next reference the walk reads from step i on, `by` steps at a time,
      // past any piece off it
      const reference = (i: number, by: 1 | -1) => {
        for (let k = i; k >= 0 && k < nodeIds.length; k += by) {
          const node = nodes.get(nodeIds[k]!)
          if (isLoadedBackbone(node) && at[k]! >= 0) {
            const { refName, start } = node.stable
            const along = readsAsReference(node, visits.strand(at[k]!))
            return { k, id: node.id, refName, start, along }
          }
        }
        return undefined
      }
      const readsPast = (i: number) => {
        const before = reference(i - 1, -1)
        const after = reference(i, 1)
        if (
          !before ||
          !after ||
          before.along === after.along ||
          before.refName !== after.refName
        ) {
          return false
        }
        // a link joins two starts or two ends, and turns what lies from the lower
        // start, or from the higher end, to the other
        const goesOn = after.along === after.start < before.start
        const [near, far] = goesOn ? [after, before] : [before, after]
        const by = goesOn ? 1 : -1
        const up = near.along === goesOn
        let step = reference(near.k + by, by)
        while (
          step?.along === near.along &&
          step.refName === far.refName &&
          (up ? step.start < far.start : step.start > far.start)
        ) {
          step = reference(step.k + by, by)
        }
        if (step?.along !== near.along) {
          return false
        }
        // and what it comes to it also reads on the link's other side
        const reached = step.id
        let other: typeof step | undefined = far
        while (other?.along === far.along && other.id !== reached) {
          other = reference(other.k - by, by === 1 ? -1 : 1)
        }
        return other?.along === far.along
      }
      for (let i = 1; i < nodeIds.length; i++) {
        const [a, b] = [nodeIds[i - 1]!, nodeIds[i]!]
        if (ends.has(a) && ends.has(b) && at[i - 1]! >= 0 && at[i]! >= 0) {
          const link = links.get(
            `${a} ${visits.strand(at[i - 1]!)} ${b} ${visits.strand(at[i]!)}`,
          )
          if (link !== undefined && !past.has(link) && readsPast(i)) {
            past.add(link)
          }
        }
      }
    })
    return past
  })
}

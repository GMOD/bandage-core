import { drawnAlongStable, isLoadedBackbone } from '../anchoredNodes'
import { haplotypeOf } from '../nodeWidths'
import { strandSides } from '../util/geometry'
import { pushTo } from '../util/groups'
import { hungBetween } from './routeArches'

import type { Graph, LayoutResult, NodeSegment } from '../types'
import type { RoutedFoot } from './replacementFeet'

export type InsertionSites = NonNullable<LayoutResult['leftOut']>

// where a link joins a node off the reference to it
interface Foot {
  edge: number
  // the reference node, and the bp of its end the link joins, which is its last
  // or its first as the reference reads it
  ref: string
  side: 'start' | 'end'
  refName: string
  at: number
  last: boolean
}

interface Link {
  edge: number
  to: string
}

// The links of the nodes off the reference, by the end of each they join: every
// one is read from its start to its end
interface Joined {
  next: Map<string, Link[]>
  before: Map<string, Link[]>
  enters: Map<string, Foot[]>
  leaves: Map<string, Foot[]>
  // the nodes a link reads one of forwards and the other backwards
  turned: Set<string>
}

// One haplotype's way through a piece from the reference to the reference, read
// as the piece's links go forward
interface Passage {
  haplotype: string
  enter: Foot
  nodes: string[]
  leave: Foot
}

// The reference a passage goes forward past, and none where it comes back to the
// reference before where it left it or turned round
const skippedBy = ({ enter, leave }: Passage) =>
  enter.last === leave.last
    ? 0
    : Math.max(0, (leave.at - enter.at) * (enter.last ? 1 : -1))

const allOf = <T>(lists: ReadonlyMap<string, T[]>, ids: readonly string[]) =>
  ids.flatMap(id => lists.get(id) ?? [])

const edgesOf = (joins: readonly { edge: number }[]) =>
  joins.map(({ edge }) => edge)

const spread = (at: readonly number[]) =>
  at.reduce((m, bp) => Math.max(m, bp), -Infinity) -
  at.reduce((m, bp) => Math.min(m, bp), Infinity)

function joinedOf(graph: Graph, off: ReadonlySet<string>): Joined {
  const byId = new Map(graph.nodes.map(node => [node.id, node]))
  const next = new Map<string, Link[]>()
  const before = new Map<string, Link[]>()
  const enters = new Map<string, Foot[]>()
  const leaves = new Map<string, Foot[]>()
  const turned = new Set<string>()
  graph.edges.forEach((link, edge) => {
    const sides = strandSides(link)
    const ends = [
      { id: link.from, side: sides.from },
      { id: link.to, side: sides.to },
    ] as const
    for (const [own, foot] of [ends, [ends[1], ends[0]] as const]) {
      const ref = byId.get(foot.id)
      if (off.has(own.id) && ref && isLoadedBackbone(ref)) {
        const last = (foot.side === 'end') === drawnAlongStable(ref)
        pushTo(own.side === 'start' ? enters : leaves, own.id, {
          edge,
          ref: ref.id,
          side: foot.side,
          refName: ref.stable.refName,
          at: ref.stable.start + (last ? ref.length : 0),
          last,
        })
      }
    }
    const [a, b] = ends[0].side === 'end' ? ends : [ends[1], ends[0]]
    if (off.has(a.id) && off.has(b.id)) {
      if (a.side === b.side) {
        turned.add(a.id).add(b.id)
      } else {
        pushTo(next, a.id, { edge, to: b.id })
        pushTo(before, b.id, { edge, to: a.id })
      }
    }
  })
  return { next, before, enters, leaves, turned }
}

// The nodes of `among` that links join to one another, group by group
function groupsOf(
  among: ReadonlySet<string>,
  { next, before }: Joined,
): string[][] {
  const seen = new Set<string>()
  return [...among].flatMap(first => {
    if (seen.has(first)) {
      return []
    }
    seen.add(first)
    const group = [first]
    for (const id of group) {
      for (const { to } of [
        ...(next.get(id) ?? []),
        ...(before.get(id) ?? []),
      ]) {
        if (among.has(to) && !seen.has(to)) {
          seen.add(to)
          group.push(to)
        }
      }
    }
    return [group]
  })
}

// Every haplotype's ways through each piece, by the piece a node is of
function passagesOf(
  graph: Graph,
  pieceOf: ReadonlyMap<string, number>,
  { next, enters, leaves }: Joined,
) {
  const passages = new Map<number, Passage[]>()
  for (const path of graph.paths ?? []) {
    const { nodeIds } = path
    for (let i = 0; i < nodeIds.length;) {
      const piece = pieceOf.get(nodeIds[i]!)
      let end = i + 1
      if (piece !== undefined) {
        while (end < nodeIds.length && pieceOf.get(nodeIds[end]!) === piece) {
          end++
        }
        const steps = nodeIds.slice(i, end)
        // read the way its links go, which one node alone has none to say
        for (const [nodes, from, to] of [
          [steps, nodeIds[i - 1], nodeIds[end]],
          [steps.toReversed(), nodeIds[end], nodeIds[i - 1]],
        ] as const) {
          const [first, second] = nodes
          const enter = enters.get(first!)?.find(foot => foot.ref === from)
          const leave = leaves.get(nodes.at(-1)!)?.find(foot => foot.ref === to)
          if (
            enter &&
            leave &&
            (second === undefined ||
              next.get(first!)?.some(link => link.to === second))
          ) {
            pushTo(passages, piece, {
              haplotype: haplotypeOf(path),
              enter,
              nodes: [...nodes],
              leave,
            })
            break
          }
        }
      }
      i = end
    }
  }
  return passages
}

// The nodes every passage goes through once, where all come to them in one order,
// and none where they do not
function sharedOf(passages: readonly Passage[]) {
  const times = new Map<string, number>()
  for (const { nodes } of passages) {
    for (const id of nodes) {
      times.set(id, (times.get(id) ?? 0) + 1)
    }
  }
  const [shared = [], ...others] = passages.map(({ nodes }) =>
    nodes.filter(id => times.get(id) === passages.length),
  )
  return others.every(
    own =>
      own.length === shared.length && own.every((id, i) => id === shared[i]),
  )
    ? shared
    : []
}

/**
 * The way through an insertion more haplotypes take than any other: between each
 * two nodes that all of them go through, and before the first and after the
 * last, the whole way between them that the most take. Of two taken by as many
 * it is the one of more bases, and of two as long the one whose nodes' names come
 * first, which draws the same as the other.
 */
function lineOf(
  passages: readonly Passage[],
  lengthOf: (id: string) => number,
) {
  const shared = new Set(sharedOf(passages))
  const ways: Map<string, { way: Passage; haplotypes: Set<string> }>[] = []
  for (const { haplotype, enter, nodes, leave } of passages) {
    let stretch = 0
    let from = 0
    for (let i = 0; i <= nodes.length; i++) {
      if (i === nodes.length || shared.has(nodes[i]!)) {
        const way = { haplotype, enter, nodes: nodes.slice(from, i), leave }
        const name = [...way.nodes, i === nodes.length ? leave.edge : ''].join(
          ' ',
        )
        const known = (ways[stretch] ??= new Map())
        const same = known.get(name) ?? { way, haplotypes: new Set() }
        known.set(name, same)
        same.haplotypes.add(haplotype)
        stretch++
        from = i + 1
      }
    }
  }
  const bases = (way: Passage) =>
    way.nodes.reduce((sum, id) => sum + lengthOf(id), 0)
  const most = ways.map(
    known =>
      [...known].reduce((a, b) => {
        const by =
          b[1].haplotypes.size - a[1].haplotypes.size ||
          bases(b[1].way) - bases(a[1].way) ||
          (b[0] < a[0] ? 1 : -1)
        return by > 0 ? b : a
      })[1].way,
  )
  const between = [...shared]
  return {
    nodes: most.flatMap(({ nodes }, i) => [
      ...nodes,
      ...(i < between.length ? [between[i]!] : []),
    ]),
    leave: most.at(-1)!.leave,
  }
}

/**
 * The variants of insertions a drawing leaves out, `small` saying of a variant's
 * bases whether one of the reference is.
 *
 * An insertion is what haplotypes have between leaving the reference and coming
 * back to it, its bases and the reference it passes over together not small. One
 * that some haplotype has in place of a longer stretch of the reference is drawn
 * as a skip of it (paddedFeet), and is left whole: any variant of it may be where
 * that skip is dotted from. Its
 * line is the way through it most of them take (lineOf), and to its variants it is
 * what the reference is to its own: one is left out where its bases and those of
 * the line it passes over are together small. Nothing of the line is ever left
 * out, so an insertion keeps both its feet and every way that is not small.
 *
 * A small variant of the reference is one of these too where a haplotype goes on
 * from it into an insertion, or comes to it from one: the insertion would draw it,
 * where one tied to nothing is a site of its own.
 *
 * A piece with a link that turns strand is left whole, and so is one a contig
 * starts or ends in, by a node with no link at that end, or that the drawing holds
 * only part of, and every piece of a graph without walks.
 */
export function insertionSites(
  graph: Graph,
  small: (bp: number) => boolean,
): InsertionSites {
  const nodes = new Map(graph.nodes.map(node => [node.id, node]))
  const off = new Set(
    graph.nodes.filter(node => !isLoadedBackbone(node)).map(node => node.id),
  )
  const joined = joinedOf(graph, off)
  const { next, before, enters, leaves, turned } = joined
  const pieces = groupsOf(off, joined).filter(
    piece =>
      !piece.some(id => {
        const node = nodes.get(id)!
        return (
          turned.has(id) ||
          (!enters.has(id) && !before.has(id)) ||
          (!leaves.has(id) && !next.has(id)) ||
          !!node.placeholder ||
          node.continuesPastRead !== undefined ||
          !!node.landsPast?.length
        )
      }),
  )
  const pieceOf = new Map(
    pieces.flatMap((piece, i) => piece.map((id): [string, number] => [id, i])),
  )
  const passages = passagesOf(graph, pieceOf, joined)
  const lengthOf = (id: string) => nodes.get(id)!.length
  const basesOf = (ids: readonly string[]) =>
    ids.reduce((sum, id) => sum + lengthOf(id), 0)
  return pieces.flatMap((piece, i) => {
    const insertions = (passages.get(i) ?? []).filter(
      p => !small(basesOf(p.nodes) + Math.abs(p.leave.at - p.enter.at)),
    )
    if (
      insertions.length === 0 ||
      insertions.some(p => basesOf(p.nodes) < skippedBy(p))
    ) {
      return []
    }
    const line = lineOf(insertions, lengthOf)
    // where along the line each of its nodes starts
    const starts = new Map<string, number>()
    let along = 0
    for (const id of line.nodes) {
      starts.set(id, along)
      along += lengthOf(id)
    }
    if (starts.size < line.nodes.length) {
      return []
    }
    const endOf = (id: string) => starts.get(id)! + lengthOf(id)
    const sites: InsertionSites = []
    const place = {
      refName: line.leave.refName,
      start: line.leave.at,
      end: line.leave.at,
    }
    for (const id of line.nodes) {
      for (const { edge, to } of next.get(id) ?? []) {
        const bp = (starts.get(to) ?? -Infinity) - endOf(id)
        if (bp > 0 && small(bp)) {
          sites.push({
            nodes: [],
            edges: [edge],
            stands: { node: id, side: 'end' },
            ...place,
            bp,
          })
        }
      }
    }
    const beside = new Set(piece.filter(id => !starts.has(id)))
    for (const own of groupsOf(beside, joined)) {
      const bases = basesOf(own)
      const from = allOf(before, own).filter(({ to }) => starts.has(to))
      const onto = allOf(next, own).filter(({ to }) => starts.has(to))
      const inside = allOf(next, own).filter(({ to }) => beside.has(to))
      const come = allOf(enters, own)
      const go = allOf(leaves, own)
      const [start] = from
      const [enter] = come
      const [leave] = go
      if (start && !enter && !leave) {
        const bp =
          bases +
          spread([
            ...from.map(({ to }) => endOf(to)),
            ...onto.map(({ to }) => starts.get(to)!),
          ])
        if (small(bp)) {
          sites.push({
            nodes: own,
            edges: edgesOf([...from, ...inside, ...onto]),
            stands: { node: start.to, side: 'end' },
            ...place,
            bp,
          })
        }
      } else if (
        enter &&
        leave &&
        (!start || onto.length === 0) &&
        come.every(foot => foot.at === enter.at) &&
        go.every(foot => foot.at === leave.at)
      ) {
        const bp = bases + Math.abs(leave.at - enter.at)
        const { ref: node, side, refName } = start ? leave : enter
        if (small(bp)) {
          sites.push({
            nodes: own,
            edges: edgesOf([...come, ...inside, ...go]),
            stands: { node, side },
            refName,
            start: Math.min(enter.at, leave.at),
            end: Math.max(enter.at, leave.at),
            bp,
          })
        }
      }
    }
    return sites
  })
}

/** The feet on the links `place` has, each at the place it gives */
export const movedFeet = (
  feet: readonly RoutedFoot[],
  place: ReadonlyMap<number, number>,
) =>
  feet.flatMap((foot): RoutedFoot[] => {
    const edgeIndex = place.get(foot.edgeIndex)
    return edgeIndex === undefined ? [] : [{ ...foot, edgeIndex }]
  })

/**
 * A layout of `graph` made without the nodes and links of `sites`: each node left
 * out is a point where its variant stands. The link of one on the reference to an
 * insertion is drawn from there, hung under the reference that would hide it, as
 * deep as a skip as wide arches over it but no lower than the drawing is without
 * it, whose loops it would take height from. It is a plain link, but for one that
 * is a foot of a skip of the reference. The skips' `feet` are those of `graph`
 * whole, and `lay` is handed what of them is left: read again off walks with nodes
 * missing they would be others
 */
export async function withoutSites(
  graph: Graph,
  sites: InsertionSites,
  feet: readonly RoutedFoot[],
  lay: (
    graph: Graph,
    feet: RoutedFoot[],
  ) => Promise<{ result: LayoutResult; duration: number }>,
) {
  const nodes = new Set(sites.flatMap(site => site.nodes))
  const links = new Set(sites.flatMap(site => site.edges))
  const kept = graph.edges.flatMap(({ from, to }, i) =>
    links.has(i) || nodes.has(from) || nodes.has(to) ? [] : [i],
  )
  const place = new Map(kept.map((edge, i) => [edge, i]))
  const { result, duration } = await lay(
    {
      ...graph,
      nodes: graph.nodes.filter(node => !nodes.has(node.id)),
      edges: kept.map(i => graph.edges[i]!),
    },
    movedFeet(feet, place),
  )
  const nodePositions: Record<string, NodeSegment[]> = {
    ...result.nodePositions,
  }
  for (const { nodes: own, stands } of sites) {
    const point = nodePositions[stands.node]?.at(stands.side === 'end' ? -1 : 0)
    for (const id of point ? own : []) {
      nodePositions[id] = [{ ...point! }]
    }
  }
  const lowest = Object.values(result.nodePositions)
    .flat()
    .reduce((m, p) => Math.max(m, p.y), -Infinity)
  const hung = graph.edges.flatMap((edge, i): [number, NodeSegment[]][] => {
    if (links.has(i) || (!nodes.has(edge.from) && !nodes.has(edge.to))) {
      return []
    }
    const sides = strandSides(edge)
    const from = nodePositions[edge.from]?.at(sides.from === 'end' ? -1 : 0)
    const to = nodePositions[edge.to]?.at(sides.to === 'end' ? -1 : 0)
    return from && to ? [[i, hungBetween(from, to, lowest)]] : []
  })
  const routes = Object.entries(result.deletionRoutes ?? {}).map(
    ([i, line]): [number, NodeSegment[]] => [kept[Number(i)]!, line],
  )
  const dotted = new Set(feet.map(foot => foot.edgeIndex))
  const plain = hung.map(([i]) => i).filter(i => !dotted.has(i))
  return {
    result: {
      ...result,
      nodePositions,
      leftOut: sites,
      ...(result.deletionRoutes || hung.length > 0
        ? { deletionRoutes: Object.fromEntries([...routes, ...hung]) }
        : {}),
      ...(plain.length > 0 ? { courses: plain } : {}),
    },
    duration,
  }
}

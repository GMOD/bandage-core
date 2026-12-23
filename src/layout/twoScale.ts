import { ROUTE_ID } from '@jbrowse/graph-stress-layout'

import { REFERENCE_RANK, isBackbone } from '../anchoredNodes'
import { ownStrand, strandSides } from '../util/geometry'
import { pushTo } from '../util/groups'
import { maxOf, minOf } from '../util/minMax'
import { BANDAGE_MINIMUM_NODE_LENGTH, drawnNodeLength } from './drawnScale'
import { longestWay } from './loopLines'
import { loopSeeds } from './loopSeeds'
import { FMMM_SEED_STRETCH } from './referenceSeeds'
import { smoothChain } from './smoothChains'

import type { AnchoredNode } from '../anchoredNodes'
import type { EngineRequest } from '../pipeline'
import type { GraphEdge, NodeSegment } from '../types'
import type { LayoutNode } from './referenceSeeds'

type Lines = Record<string, NodeSegment[]>
type ReferenceNode = LayoutNode & AnchoredNode
type Lay = (request: EngineRequest) => Lines | Promise<Lines>

// How far across the reference, in px at the fit, a piece reaches before FMMM
// lays it out. FMMM puts a point every 20 units, so it folds a loop much under
// this into a hook and bends the reference round it. Of 20, 38, 45, 60, 80 and
// 110, tried on nine loci, 60 is the least that leaves a 200 kb fly window's
// reference unbent, and 80 also takes RHD from 3 crossings to 1.
const SMALL_PIECE_PX = 80

// A loop of length L stands about this share of L across
const LOOP_WIDTH_SHARE = 1 / 2.2

// The most of a big loop's length a piece on it may reach over and still be hung
// on its curve. FMMM opens the rest as arms, which lay against the loop
const LOOP_PIECE_SHARE = 1 / 10

// The px at the fit FMMM puts a point every, where its own step is finer: a
// graph of many nodes is drawn in so many units that a loop had thousands
const POINT_PX = 4

// How near other ink a small piece may come before it tries the other side,
// and how far past its own feet the reference does not count
const CLEAR_PX = 8
const OWN_FEET_PX = 14

// How high a piece stands per unit of the reference it reaches over, as the
// stress engine arches a deletion
const ARCH_SHARE = 1 / 4

interface Foot {
  // where along the reference, in drawn units, the piece joins it
  at: number
  refName: string
}

interface Piece {
  nodes: LayoutNode[]
  feet: Foot[]
  // whether some link of it turns strand against the reference
  turns: boolean
  lo: number
  hi: number
  drawn: number
}

interface Run {
  id: string
  members: ReferenceNode[]
  lo: number
  hi: number
}

// The nearest fourth root of a power of two, so that a pane a few px wider asks
// FMMM for the same pieces at the same points. Asked for one point more, it drew
// C4's tail on the other side
const rounded = (units: number) => 2 ** (Math.round(Math.log2(units) * 4) / 4)

// How far across what it hangs on a piece reaches
const reachOf = (p: Piece) => Math.max(p.hi - p.lo, p.drawn * LOOP_WIDTH_SHARE)

const compareAt = (a: { x?: number }, b: { x?: number }) =>
  (a.x ?? 0) - (b.x ?? 0)

const between = (a: NodeSegment, b: NodeSegment, t: number) => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
})

// The reference of one contig as FMMM drew it, read by drawn units along it
class Track {
  private at: number[] = []
  private points: NodeSegment[] = []

  // `line` stretched to run from `lo` to `hi`
  add(line: readonly NodeSegment[], lo: number, hi: number) {
    const arc = [0]
    line.slice(1).forEach((p, i) => {
      arc.push(arc[i]! + Math.hypot(p.x - line[i]!.x, p.y - line[i]!.y))
    })
    const total = arc.at(-1)! || 1
    line.forEach((p, i) => {
      this.at.push(lo + ((hi - lo) * arc[i]!) / total)
      this.points.push(p)
    })
  }

  pointAt(s: number): NodeSegment {
    let lo = 0
    let hi = this.at.length - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (this.at[mid]! <= s) {
        lo = mid
      } else {
        hi = mid
      }
    }
    const from = this.at[lo]!
    const gap = this.at[hi]! - from
    const t = gap > 0 ? Math.min(1, Math.max(0, (s - from) / gap)) : 0
    return between(this.points[lo]!, this.points[hi]!, t)
  }

  // The reference's direction about `s`, read over `reach` to either side
  directionAt(s: number, reach: number) {
    const a = this.pointAt(s - reach)
    const b = this.pointAt(s + reach)
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    return length > 0
      ? { x: (b.x - a.x) / length, y: (b.y - a.y) / length }
      : { x: 1, y: 0 }
  }
}

// What is drawn already, in cells, to find whether a piece would lie on it
class Ink {
  private cells = new Map<string, { p: NodeSegment; at?: number }[]>()

  constructor(private near: number) {}

  add(line: readonly NodeSegment[], span?: { lo: number; hi: number }) {
    line.forEach((p, i) => {
      const at = span
        ? span.lo + ((span.hi - span.lo) * i) / Math.max(1, line.length - 1)
        : undefined
      pushTo(this.cells, this.key(p, 0, 0), {
        p,
        ...(at === undefined ? {} : { at }),
      })
    })
  }

  private key(p: NodeSegment, dx: number, dy: number) {
    return `${Math.floor(p.x / this.near) + dx},${Math.floor(p.y / this.near) + dy}`
  }

  // How many of `points` lie on ink, but for the reference between `lo` and `hi`
  touches(points: readonly NodeSegment[], lo: number, hi: number) {
    return points.filter(p =>
      [-1, 0, 1].some(dx =>
        [-1, 0, 1].some(dy =>
          this.cells
            .get(this.key(p, dx, dy))
            ?.some(
              ink =>
                Math.hypot(ink.p.x - p.x, ink.p.y - p.y) < this.near &&
                !(ink.at !== undefined && ink.at > lo && ink.at < hi),
            ),
        ),
      ),
    ).length
  }
}

// A link stated from its far end, as `L b - a -` states a+ to b+, said from the
// near one, so that no rule here hangs on which way a file or a node's id says it
function alongIds(edge: GraphEdge): GraphEdge {
  const sides = strandSides(edge)
  return sides.from === 'start' && sides.to === 'end'
    ? {
        ...edge,
        from: edge.to,
        to: edge.from,
        fromStrand: ownStrand(edge.to),
        toStrand: ownStrand(edge.from),
      }
    : edge
}

type Side = 'start' | 'end'

// Whether a piece turns strand anywhere: whether no way of running its nodes
// along the reference has each link leave one node's far end for the next one's
// near end. The reference's own nodes run along it
function turnsStrand(
  joins: readonly (readonly [string, Side, string, Side])[],
  isReference: (id: string) => boolean,
) {
  const linksOf = new Map<string, (readonly [Side, string, Side])[]>()
  for (const [a, sideA, b, sideB] of joins) {
    pushTo(linksOf, a, [sideA, b, sideB])
    pushTo(linksOf, b, [sideB, a, sideA])
  }
  const along = new Map(
    [...linksOf.keys()].filter(isReference).map(id => [id, true]),
  )
  const queue = [...along.keys()]
  // for-of over an array that grows as it goes
  for (const id of queue) {
    for (const [side, other, otherSide] of linksOf.get(id)!) {
      const runs = (side === otherSide) !== along.get(id)!
      const held = along.get(other)
      if (held === undefined) {
        along.set(other, runs)
        queue.push(other)
      } else if (held !== runs) {
        return true
      }
    }
  }
  return false
}

// The connected pieces off the reference, each with where it joins it
function piecesOff(
  nodes: readonly LayoutNode[],
  edges: readonly GraphEdge[],
  reference: ReadonlyMap<string, ReferenceNode>,
  spanOf: (node: LayoutNode) => { lo: number; hi: number },
) {
  const byId = new Map(nodes.map(n => [n.id, n]))
  const links = new Map<string, GraphEdge[]>()
  for (const edge of edges) {
    pushTo(links, edge.from, edge)
    if (edge.to !== edge.from) {
      pushTo(links, edge.to, edge)
    }
  }
  const seen = new Set<string>()
  return nodes.flatMap((start): Piece[] => {
    if (reference.has(start.id) || seen.has(start.id)) {
      return []
    }
    seen.add(start.id)
    const members = [start]
    const feet: Foot[] = []
    const joins: [string, Side, string, Side][] = []
    // for-of over an array that grows as it goes
    for (const { id } of members) {
      for (const edge of links.get(id) ?? []) {
        const leaves = edge.to === id
        const otherId = leaves ? edge.from : edge.to
        const anchor = reference.get(otherId)
        const other = byId.get(otherId)
        const sides = strandSides(edge)
        const side = leaves ? sides.from : sides.to
        joins.push([id, leaves ? sides.to : sides.from, otherId, side])
        if (anchor) {
          const span = spanOf(anchor)
          feet.push({
            at: side === 'end' ? span.hi : span.lo,
            refName: anchor.stable.refName,
          })
        } else if (other && !seen.has(otherId)) {
          seen.add(otherId)
          members.push(other)
        }
      }
    }
    return [
      {
        nodes: members,
        feet,
        turns: turnsStrand(joins, id => reference.has(id)),
        lo: minOf(feet.map(f => f.at)),
        hi: maxOf(feet.map(f => f.at)),
        drawn: members
          .filter(n => !n.id.startsWith(ROUTE_ID))
          .reduce((sum, n) => sum + spanOf(n).hi - spanOf(n).lo, 0),
      },
    ]
  })
}

// A piece about as long as the reference it stands in for has no slack to open
// with, and the stress placement leaves it lying there. Bowed to stand as high
// as a deletion's arch over the same stretch, with its feet where they were. No
// least height is asked of it, which drew each few px of variant as a spike
function arched(lines: NodeSegment[][], { lo, hi }: Piece) {
  const points = lines.flat()
  const top = maxOf(points.map(p => Math.abs(p.y)))
  const lift = (hi - lo) * ARCH_SHARE - top
  if (lift <= 0) {
    return lines
  }
  const side = points.reduce((sum, p) => sum + p.y, 0) < 0 ? -1 : 1
  return lines.map(line =>
    line.map(p => {
      const t = Math.min(1, Math.max(0, (p.x - lo) / (hi - lo)))
      return { x: p.x, y: p.y + side * lift * 4 * t * (1 - t) }
    }),
  )
}

// Whether a link reads on from one reference node to the next
const readsOn = (edge: GraphEdge) => {
  const sides = strandSides(edge)
  return sides.from === 'end' && sides.to === 'start'
}

// The reference with the small pieces gone: their links and the short skips
// are left out, and a link stands in where only one of them carried it on
function skeletonLinks(
  line: readonly ReferenceNode[],
  edges: readonly GraphEdge[],
  small: readonly Piece[],
  spanOf: (node: LayoutNode) => { lo: number; hi: number },
  smallOn: (refName: string) => number,
) {
  const gone = new Set(small.flatMap(p => p.nodes.map(n => n.id)))
  const rank = new Map(line.map((n, i) => [n.id, i]))
  const rest = edges.filter(e => !gone.has(e.from) && !gone.has(e.to))
  const skipped: Pick<Piece, 'lo' | 'hi'>[] = []
  const kept = rest.filter(edge => {
    const a = rank.get(edge.from)
    const b = rank.get(edge.to)
    if (
      a === undefined ||
      b === undefined ||
      b <= a + 1 ||
      line[a]!.stable.refName !== line[b]!.stable.refName ||
      !readsOn(edge)
    ) {
      return true
    }
    const lo = spanOf(line[a]!).hi
    const hi = spanOf(line[b]!).lo
    if (hi - lo >= smallOn(line[a]!.stable.refName)) {
      return true
    }
    skipped.push({ lo, hi })
    return false
  })
  const joined = new Set(
    kept.flatMap(edge => {
      const a = rank.get(edge.from)
      return a !== undefined && rank.get(edge.to) === a + 1 && readsOn(edge)
        ? [a]
        : []
    }),
  )
  // the reference nodes each small piece or skip runs over, by rank
  const over = [...small, ...skipped].sort((a, b) => a.lo - b.lo)
  const carried = new Set<number>()
  let next = 0
  let reach = -Infinity
  line.slice(1).forEach((node, i) => {
    const end = spanOf(line[i]!).hi
    while (over[next] && over[next]!.lo <= end) {
      reach = Math.max(reach, over[next]!.hi)
      next++
    }
    if (reach >= spanOf(node).lo) {
      carried.add(i)
    }
  })
  return [
    ...kept,
    ...line.slice(1).flatMap((node, i) => {
      const before = line[i]!
      return carried.has(i) &&
        !joined.has(i) &&
        before.stable.refName === node.stable.refName
        ? [{ from: before.id, to: node.id }]
        : []
    }),
  ]
}

// The reference in chains that nothing but the next node joins. A chain whose
// own end leads back to its start is cut in two, since FMMM lays one node
// straight whatever joins its ends.
function referenceRuns(
  line: readonly ReferenceNode[],
  links: readonly GraphEdge[],
  spanOf: (node: LayoutNode) => { lo: number; hi: number },
) {
  const rank = new Map(line.map((n, i) => [n.id, i]))
  const joined = new Set<number>()
  const uses = new Map<string, number>()
  const use = (key: string) => uses.set(key, (uses.get(key) ?? 0) + 1)
  for (const edge of links) {
    const sides = strandSides(edge)
    use(`${edge.from} ${sides.from}`)
    use(`${edge.to} ${sides.to}`)
    const a = rank.get(edge.from)
    if (
      a !== undefined &&
      rank.get(edge.to) === a + 1 &&
      line[a]!.stable.refName === line[a + 1]!.stable.refName &&
      readsOn(edge)
    ) {
      joined.add(a)
    }
  }
  const closing = new Set(
    links.filter(readsOn).map(edge => `${edge.from} ${edge.to}`),
  )
  const runs: Run[] = []
  line.forEach((node, i) => {
    const last = runs.at(-1)
    const { lo, hi } = spanOf(node)
    if (
      last &&
      joined.has(i - 1) &&
      uses.get(`${line[i - 1]!.id} end`) === 1 &&
      uses.get(`${node.id} start`) === 1
    ) {
      last.members.push(node)
      last.hi = hi
    } else {
      runs.push({ id: node.id, members: [node], lo, hi })
    }
  })
  return runs.flatMap(run => {
    const { members } = run
    const half = members[Math.ceil(members.length / 2)]
    return half && closing.has(`${members.at(-1)!.id} ${run.id}`)
      ? [
          members.slice(0, members.indexOf(half)),
          members.slice(members.indexOf(half)),
        ].map(part => ({
          id: part[0]!.id,
          members: part,
          lo: spanOf(part[0]!).lo,
          hi: spanOf(part.at(-1)!).hi,
        }))
      : [run]
  })
}

// The nodes with the longest way through each piece `leftOf` names read as the
// reference of a contig of its own, each laid out past the end of the one
// before, and how long each such contig is. What is small beside it then hangs
// on it, as on the reference. A piece between such a line and the reference, or
// two of them, is given a line in its turn
function withLoopLines(
  given: readonly LayoutNode[],
  edges: readonly GraphEdge[],
  leftOf: (
    nodes: readonly LayoutNode[],
    lengths: ReadonlyMap<string, number>,
  ) => readonly Piece[],
  drawnOf: (node: LayoutNode) => number,
  { end, gap, link }: { end: number; gap: number; link: number },
) {
  const lengths = new Map<string, number>()
  let nodes = given
  let x = end + gap
  for (let found = true; found;) {
    const lines = new Set(nodes.filter(isBackbone).map(n => n.id))
    const pieces = leftOf(nodes, lengths).filter(p => p.nodes.length > 1)
    const pieceOf = new Map(
      pieces.flatMap(p => p.nodes.map((n): [string, Piece] => [n.id, p])),
    )
    const linksOf = new Map<Piece, GraphEdge[]>()
    for (const edge of edges) {
      const piece = pieceOf.get(edge.from) ?? pieceOf.get(edge.to)
      if (piece) {
        pushTo(linksOf, piece, edge)
      }
    }
    const onLines = new Map<string, LayoutNode>()
    for (const piece of pieces) {
      const way = longestWay(
        piece.nodes,
        linksOf.get(piece) ?? [],
        id => lines.has(id),
        drawnOf,
      )
      if (way) {
        const refName = `loop at ${way[0]!.id}`
        const from = x
        let start = 0
        for (const node of way) {
          onLines.set(node.id, {
            ...node,
            x: x * FMMM_SEED_STRETCH,
            y: 0,
            stable: { refName, start, rank: REFERENCE_RANK },
          })
          x += drawnOf(node) + link
          start += node.length
        }
        lengths.set(refName, x - from)
        x += gap
      }
    }
    nodes = nodes.map(n => onLines.get(n.id) ?? n)
    found = onLines.size > 0
  }
  return { nodes, lengths }
}

/**
 * Lays out a graph anchored to a reference at two scales. A piece off the
 * reference that would draw too small for FMMM to shape bends the reference
 * round it and folds into a hook, so `fmmm` lays out the rest without such
 * pieces, and `stress` places them against a straight reference, from where
 * each is carried onto the curve FMMM drew, square to it and on whichever side
 * is clearer. The longest way through a big piece is a line of the same kind,
 * with what is small beside it hung on it. `width` is the room, in px, the
 * drawing will be fitted across.
 */
export async function twoScaleLayout(
  request: EngineRequest,
  width: number,
  fmmm: Lay,
  stress: Lay,
): Promise<Lines> {
  const { options } = request
  const edges = request.graph.edges.map(alongIds)
  const seeded = new Map(request.graph.nodes.map(n => [n.id, n]))
  const backbone = request.graph.nodes
    .filter((n): n is ReferenceNode => isBackbone(n))
    .sort(compareAt)
  const first = backbone[0]
  const last = backbone.at(-1)
  if (!first || !last) {
    return fmmm(request)
  }
  const drawnOf = (n: LayoutNode) => drawnNodeLength(options, n.length)
  // where each reference node stands on a straight reference at drawn length,
  // which is what its seed is stretched from
  const spanOf = (n: LayoutNode) => {
    const lo = (n.x ?? 0) / FMMM_SEED_STRETCH
    return { lo, hi: lo + drawnOf(n) }
  }
  const px = (spanOf(last).hi - spanOf(first).lo) / width
  const roundPx = rounded(px)
  const smallUnits = SMALL_PIECE_PX * roundPx
  const smallOf = (
    pieces: readonly Piece[],
    loops: ReadonlyMap<string, number>,
  ) =>
    pieces.filter(
      p =>
        p.feet.length > 0 &&
        !p.turns &&
        p.feet.every(f => f.refName === p.feet[0]!.refName) &&
        reachOf(p) < smallOn(p.feet[0]!.refName, loops),
    )
  const smallOn = (refName: string, loops: ReadonlyMap<string, number>) =>
    Math.min(smallUnits, (loops.get(refName) ?? Infinity) * LOOP_PIECE_SHARE)
  const piecesOn = (all: readonly LayoutNode[]) =>
    piecesOff(
      all,
      edges,
      new Map(
        all
          .filter((n): n is ReferenceNode => isBackbone(n))
          .map(n => [n.id, n]),
      ),
      spanOf,
    )
  const { nodes, lengths } = withLoopLines(
    request.graph.nodes,
    edges,
    (all, found) => {
      const pieces = piecesOn(all)
      const small = new Set(smallOf(pieces, found))
      return pieces.filter(p => p.feet.length > 0 && !p.turns && !small.has(p))
    },
    drawnOf,
    { end: spanOf(last).hi, gap: smallUnits, link: options.edgeLength },
  )
  const line = nodes
    .filter((n): n is ReferenceNode => isBackbone(n))
    .sort(compareAt)
  const reference = new Map(line.map(n => [n.id, n]))
  const small = smallOf(piecesOn(nodes), lengths)
  const smallIds = new Set(small.flatMap(p => p.nodes.map(n => n.id)))

  const links = skeletonLinks(line, edges, small, spanOf, refName =>
    smallOn(refName, lengths),
  )
  const runs = referenceRuns(line, links, spanOf)
  const runOf = new Map(
    runs.flatMap(run => run.members.map(n => [n.id, run.id])),
  )
  const skeletonEdges = links.flatMap(edge => {
    const from = runOf.get(edge.from) ?? edge.from
    const to = runOf.get(edge.to) ?? edge.to
    // a link inside a run, which its chain draws
    return from === to && edge.to !== from && readsOn(edge)
      ? []
      : [{ ...edge, from, to }]
  })
  const skeletonNodes = [
    ...runs.map(run => ({
      ...seeded.get(run.id)!,
      length: ((run.hi - run.lo) * 1_000_000) / options.nodeLengthPerMegabase,
    })),
    ...nodes.filter(n => !reference.has(n.id) && !smallIds.has(n.id)),
  ]
  const skeleton = await fmmm({
    ...request,
    options: {
      ...options,
      nodeSegmentLength: Math.max(
        options.nodeSegmentLength,
        POINT_PX * roundPx,
      ),
    },
    graph: {
      nodes: loopSeeds(skeletonNodes, skeletonEdges),
      edges: skeletonEdges,
    },
  })

  const tracks = new Map<string, Track>()
  for (const run of runs) {
    const { refName } = run.members[0]!.stable
    const track = tracks.get(refName) ?? new Track()
    tracks.set(refName, track)
    track.add(smoothChain(skeleton[run.id]!), run.lo, run.hi)
  }
  const out: Lines = {}
  const near = CLEAR_PX * px
  const ink = new Ink(near)
  const step = Math.min(options.nodeSegmentLength, near) / 2
  for (const node of nodes) {
    const anchor = reference.get(node.id)
    if (anchor) {
      const track = tracks.get(anchor.stable.refName)!
      const span = spanOf(node)
      const steps = Math.max(1, Math.ceil((span.hi - span.lo) / step))
      out[node.id] = Array.from({ length: steps + 1 }, (_, i) =>
        track.pointAt(span.lo + ((span.hi - span.lo) * i) / steps),
      )
      ink.add(out[node.id]!, span)
    } else if (!smallIds.has(node.id)) {
      out[node.id] = skeleton[node.id]!
      ink.add(out[node.id]!)
    }
  }
  if (small.length === 0) {
    return out
  }

  const placed = await stress({
    ...request,
    graph: {
      nodes: [
        ...line.map(n => ({ ...n, x: spanOf(n).lo, y: 0 })),
        ...small.flatMap(p => p.nodes.map(({ x, y, ...n }) => n)),
      ],
      edges: [
        ...edges.filter(e => smallIds.has(e.from) || smallIds.has(e.to)),
        ...line.slice(1).map((n, i) => ({ from: line[i]!.id, to: n.id })),
      ],
    },
    options: {
      ...options,
      // fine enough to round a loop, whatever least length a spread sets
      nodeSegmentLength: BANDAGE_MINIMUM_NODE_LENGTH,
    },
  })
  // the engine may move the whole drawing
  const origin = placed[first.id]![0]!
  const startsAt = spanOf(first).lo
  for (const piece of small.sort((a, b) => b.drawn - a.drawn)) {
    const track = tracks.get(piece.feet[0]!.refName)!
    const flat = arched(
      piece.nodes.map(n =>
        placed[n.id]!.map(p => ({
          x: p.x - origin.x + startsAt,
          y: p.y - origin.y,
        })),
      ),
      piece,
    )
    const points = flat.flat()
    const wide = maxOf(points.map(p => p.x)) - minOf(points.map(p => p.x))
    const deep = maxOf(points.map(p => Math.abs(p.y)))
    const reach = Math.max(OWN_FEET_PX * px, Math.min(wide, deep)) / 2
    const onSide = (side: 1 | -1) =>
      flat.map(bend =>
        bend.map(p => {
          const s = Math.min(piece.hi, Math.max(piece.lo, p.x))
          const at = track.pointAt(s)
          const along = track.directionAt(s, reach)
          return {
            x: at.x + along.x * (p.x - s) - along.y * p.y * side,
            y: at.y + along.y * (p.x - s) + along.x * p.y * side,
          }
        }),
      )
    const touches = (lines: NodeSegment[][]) =>
      ink.touches(
        lines.flat(),
        piece.lo - OWN_FEET_PX * px,
        piece.hi + OWN_FEET_PX * px,
      )
    const given = onSide(1)
    const touched = touches(given)
    const turned = touched > 0 ? onSide(-1) : given
    const lines = touches(turned) < touched ? turned : given
    piece.nodes.forEach((node, i) => {
      out[node.id] = lines[i]!
      ink.add(lines[i]!)
    })
  }
  // in the order FMMM returns them, which is the order they are painted in: the
  // small pieces last lay over the reference as specks of their own colours
  return Object.fromEntries(nodes.map(n => [n.id, out[n.id]!]))
}

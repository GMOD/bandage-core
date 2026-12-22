import { footBp, isBackbone, readsAsReference } from './anchoredNodes'
import { pushTo } from './util/groups'
import { partitionPoint } from './util/partitionPoint'

import type { AnchoredNode } from './anchoredNodes'
import type { Graph, GraphEdge, GraphNode, SwappedBlocks } from './types'

// Two rearrangements of the reference that a graph states with a few bases of
// its own sequence at their breakpoints, and what each is read as.
//
// An inversion's walk leaves the reference, crosses a small piece, and comes
// back on reading it backwards. Drawn as the piece, it is a small insertion.
//
// Two neighbouring blocks in swapped order, A B read as B A, take three links:
// one over A, one from B's end back to A's start, and one over B. Drawn as the
// two that go forward, it is two deletions, of sequence the walk has.

type Strand = '+' | '-'

const against = (strand: Strand | undefined): Strand =>
  strand === '-' ? '+' : '-'

// A way from one reference node to another that crosses no reference: a link,
// or links through pieces off it. Each is read so that one whose ends agree
// reads both as the reference does.
interface Join {
  from: AnchoredNode
  to: AnchoredNode
  fromStrand: Strand
  toStrand: Strand
  // the reference bp it leaves at and comes back on at
  leaves: number
  arrives: number
  turns: boolean
  // the pieces' own bp, and the links, by index
  bp: number
  links: number[]
}

function joinOf(
  from: AnchoredNode,
  fromStrand: Strand,
  to: AnchoredNode,
  toStrand: Strand,
  bp: number,
  links: number[],
): Join {
  const reads = readsAsReference(from, fromStrand)
  const turns = reads !== readsAsReference(to, toStrand)
  return !turns && !reads
    ? joinOf(to, against(toStrand), from, against(fromStrand), bp, links)
    : {
        from,
        to,
        fromStrand,
        toStrand,
        leaves: footBp(from, fromStrand, true),
        arrives: footBp(to, toStrand, false),
        turns,
        bp,
        links,
      }
}

const lowOf = ({ leaves, arrives }: Join) => Math.min(leaves, arrives)
const highOf = ({ leaves, arrives }: Join) => Math.max(leaves, arrives)
const spanOf = (j: Join) => highOf(j) - lowOf(j)

const directJoins = (graph: Graph, byId: ReadonlyMap<string, GraphNode>) =>
  graph.edges.flatMap((edge, k) => {
    const from = byId.get(edge.from)
    const to = byId.get(edge.to)
    return from &&
      to &&
      isBackbone(from) &&
      isBackbone(to) &&
      from.stable.refName === to.stable.refName
      ? [joinOf(from, edge.fromStrand ?? '+', to, edge.toStrand ?? '+', 0, [k])]
      : []
  })

// A link as it is read leaving a node on one strand
interface Way {
  link: number
  to: string
  strand: Strand
}

function waysOut(graph: Graph) {
  const leaving = new Map<string, Way[]>()
  const add = (id: string, strand: Strand, way: Way) => {
    pushTo(leaving, `${id}\t${strand}`, way)
  }
  graph.edges.forEach(({ from, to, fromStrand = '+', toStrand = '+' }, k) => {
    add(from, fromStrand, { link: k, to, strand: toStrand })
    add(to, against(toStrand), {
      link: k,
      to: from,
      strand: against(fromStrand),
    })
  })
  return (id: string, strand: Strand): readonly Way[] =>
    leaving.get(`${id}\t${strand}`) ?? []
}

// How many pieces that other alleles share a join may cross to the reference
const MAX_SHARED_PIECES = 6

// The joins through runs of pieces that each have one link at either end, so
// that taking a run out loses no other way. A run can meet the reference
// through a piece another allele shares, as the 4.8 kb at arabidopsis
// Chr1:26.76 Mb does through a 1 bp substitution: the join is with the nearest
// reference past it, and that piece stays
function piecedJoins(
  graph: Graph,
  byId: ReadonlyMap<string, GraphNode>,
  belowBp: number,
) {
  const out = waysOut(graph)
  const pieceAt = (id: string) => {
    const node = byId.get(id)
    return node && !isBackbone(node) && !node.placeholder && !node.moved
      ? node
      : undefined
  }
  const single = (id: string) =>
    pieceAt(id) && out(id, '+').length === 1 && out(id, '-').length === 1
  const seen = new Set<string>()
  // from a piece on: the run's other pieces that way and its links, the last of
  // them the way out of it
  const along = (id: string, strand: Strand) => {
    let way = out(id, strand)[0]!
    const links = [way.link]
    let bp = 0
    while (single(way.to) && !seen.has(way.to)) {
      seen.add(way.to)
      bp += byId.get(way.to)!.length
      way = out(way.to, way.strand)[0]!
      links.push(way.link)
    }
    return { way, links, bp }
  }
  // the reference a way comes to over the fewest bp of shared pieces
  const landing = (way: Way) => {
    let ways = [{ ...way, bp: 0 }]
    const met = new Set<string>()
    let best: { node: AnchoredNode; strand: Strand; bp: number } | undefined
    for (let n = 0; n <= MAX_SHARED_PIECES && ways.length > 0; n++) {
      ways = ways.flatMap(({ to, strand, bp }) => {
        const node = byId.get(to)
        if (node && isBackbone(node)) {
          if (!best || bp < best.bp) {
            best = { node, strand, bp }
          }
          return []
        }
        const key = `${to}\t${strand}`
        const piece = pieceAt(to)
        const past = bp + (piece?.length ?? 0)
        if (!piece || met.has(key) || past >= (best?.bp ?? belowBp)) {
          return []
        }
        met.add(key)
        return out(to, strand).map(next => ({ ...next, bp: past }))
      })
    }
    return best
  }
  const joins: Join[] = []
  for (const { id, length } of graph.nodes) {
    if (seen.has(id) || !single(id)) {
      continue
    }
    seen.add(id)
    const on = along(id, '+')
    const back = along(id, '-')
    const own = length + on.bp + back.bp
    const to = own < belowBp ? landing(on.way) : undefined
    const from = to && landing(back.way)
    const bp = own + (to?.bp ?? 0) + (from?.bp ?? 0)
    if (
      to &&
      from &&
      bp < belowBp &&
      to.node.stable.refName === from.node.stable.refName
    ) {
      joins.push(
        joinOf(from.node, against(from.strand), to.node, to.strand, bp, [
          ...back.links,
          ...on.links,
        ]),
      )
    }
  }
  return joins
}

// How far apart two links may meet the reference and be at one breakpoint, by
// the bp of the two blocks together
const breakpointBp = (span: number) => Math.max(200, span / 100)

// Each pair of neighbouring blocks some walk reads in swapped order: a link back
// over both, a link over the first and a link over the second
function swaps(joins: readonly Join[], together: (three: Join[]) => boolean) {
  const straight = joins.filter(j => !j.turns)
  const over = straight
    .filter(j => j.arrives > j.leaves)
    .sort((a, b) => a.leaves - b.leaves)
  const found = new Map<Join, SwappedBlocks>()
  for (const back of straight) {
    const start = back.arrives
    const end = back.leaves
    const near = breakpointBp(end - start)
    if (end - start <= 2 * near) {
      continue
    }
    const { refName } = back.from.stable
    const at = (a: number, b: number) => Math.abs(a - b) <= near
    const from = (bp: number) =>
      partitionPoint(over.length, i => over[i]!.leaves < bp)
    const inside = over
      .slice(from(start - near), from(end))
      .filter(
        j =>
          j.from.stable.refName === refName &&
          j.bp <= near &&
          spanOf(j) > near &&
          spanOf(j) < end - start - near,
      )
    const seconds = inside.filter(j => at(j.arrives, end))
    for (const first of inside.filter(j => at(j.leaves, start))) {
      const second = seconds.find(
        j => at(j.leaves, first.arrives) && together([back, first, j]),
      )
      if (second && !found.has(first) && !found.has(second)) {
        const blocks = { refName, start, middle: first.arrives, end }
        found.set(first, blocks)
        found.set(second, blocks)
      }
    }
  }
  return found
}

// A join's pieces are part of an inversion's breakpoint, and no insertion to
// draw, where they are at most this share of the reference it turns over
const TURNED_PIECE_SHARE = 1 / 4
// and where a link the other way, into the stretch or out of it, turns over
// at least this share of what the two turn over together. On the four hosted
// Minigraph-Cactus graphs some haplotype reads the stretch backwards at 175 of
// 183 such joins, and at about half of those with no link the other way
const TURNED_BOTH_WAYS_SHARE = 1 / 2

// The turning joins of `pieced` that are one end of an inversion whose other
// end is there too, by its own link or through a piece as well
function inversionEnds(pieced: readonly Join[], direct: readonly Join[]) {
  const into = (j: Join) => readsAsReference(j.from, j.fromStrand)
  const ends = pieced.filter(
    j => j.turns && j.bp <= spanOf(j) * TURNED_PIECE_SHARE,
  )
  const turning = [...ends, ...direct.filter(j => j.turns)]
  return ends.filter(j =>
    turning.some(
      o =>
        into(o) !== into(j) &&
        o.from.stable.refName === j.from.stable.refName &&
        Math.min(highOf(o), highOf(j)) - Math.max(lowOf(o), lowOf(j)) >=
          TURNED_BOTH_WAYS_SHARE *
            (Math.max(highOf(o), highOf(j)) - Math.min(lowOf(o), lowOf(j))),
    ),
  )
}

/**
 * A cut without walks, before its small alleles are folded, with each
 * rearrangement whose breakpoint holds a small piece off the reference stated
 * by its links alone. A piece an inversion's walk crosses on the way in or out,
 * under `belowBp` and a quarter of the reference turned over, is taken out and
 * its two links made one, which a drawing reads as the inversion, where the
 * inversion's other end is there too. So are the
 * pieces at two swapped blocks' breakpoints, and the links over each block say
 * so (`GraphEdge.swapped`)
 *
 * With no walks, that one walk takes all three of a swap's links is read off
 * their meeting at three breakpoints. In the twelve coarse tiers hosted on
 * 2026-12-22, links do so once with blocks of 10 kb or more, at arabidopsis
 * Chr1:20.27-21.03 Mb, where ten haplotypes read the blocks swapped
 */
export function statedByLinks(graph: Graph, belowBp: number): Graph {
  const byId = new Map(graph.nodes.map(n => [n.id, n]))
  const small = piecedJoins(graph, byId, belowBp)
  const whole = directJoins(graph, byId)
  const swapped = swaps([...whole, ...small], () => true)
  const joined = [
    ...small.filter(j => swapped.has(j)),
    ...inversionEnds(small, whole),
  ]
  if (joined.length === 0 && swapped.size === 0) {
    return graph
  }
  const { dropped, pieces } = takenOut(
    graph,
    byId,
    joined.flatMap(j => j.links),
  )
  const direct = new Map(
    [...swapped].flatMap(([j, blocks]) =>
      j.bp === 0 && j.links.length === 1 ? [[j.links[0]!, blocks]] : [],
    ),
  )
  const kept = graph.edges.flatMap((edge, k): GraphEdge[] => {
    const blocks = direct.get(k)
    return dropped.has(k)
      ? []
      : blocks
        ? [{ ...edge, swapped: blocks }]
        : [edge]
  })
  const held = new Set(kept.map(linkKey))
  const made = joined.flatMap((j): GraphEdge[] => {
    const blocks = swapped.get(j)
    const edge = {
      from: j.from.id,
      to: j.to.id,
      fromStrand: j.fromStrand,
      toStrand: j.toStrand,
      ...(blocks ? { swapped: blocks } : {}),
    }
    // two alleles of one breakpoint make one link
    const key = linkKey(edge)
    if (held.has(key)) {
      return []
    }
    held.add(key)
    return [edge]
  })
  return {
    ...graph,
    nodes: graph.nodes.filter(n => !pieces.has(n.id)),
    edges: [...kept, ...made],
  }
}

// The links of the joins made one, with the pieces off the reference those leave
// with no link at one end or either, and such pieces' other links
function takenOut(
  graph: Graph,
  byId: ReadonlyMap<string, GraphNode>,
  links: readonly number[],
) {
  const out = waysOut(graph)
  const dropped = new Set(links)
  const pieces = new Set<string>()
  const queue = [...links]
  for (let k = queue.pop(); k !== undefined; k = queue.pop()) {
    const { from, to } = graph.edges[k]!
    for (const id of [from, to]) {
      const both = [out(id, '+'), out(id, '-')]
      if (
        !pieces.has(id) &&
        !isBackbone(byId.get(id)!) &&
        both.some(
          ways => ways.length > 0 && ways.every(w => dropped.has(w.link)),
        )
      ) {
        pieces.add(id)
        for (const { link } of both.flat()) {
          if (!dropped.has(link)) {
            dropped.add(link)
            queue.push(link)
          }
        }
      }
    }
  }
  return { dropped, pieces }
}

// One name for a link and for the same link read the other way
function linkKey({ from, to, fromStrand, toStrand }: GraphEdge) {
  const one = `${from}${fromStrand ?? '+'}>${to}${toStrand ?? '+'}`
  const other = `${to}${against(toStrand)}>${from}${against(fromStrand)}`
  return one < other ? one : other
}

/**
 * A graph with walks, its links over each of two swapped blocks marked so
 * (`GraphEdge.swapped`) where one walk takes them both and the link back
 */
export function withWalkedSwaps(graph: Graph): Graph {
  if (!graph.paths?.length) {
    return graph
  }
  const byId = new Map(graph.nodes.map(n => [n.id, n]))
  const joins = directJoins(graph, byId)
  if (!joins.some(j => !j.turns && j.arrives < j.leaves)) {
    return graph
  }
  const walks = (j: Join) => graph.edges[j.links[0]!]!.pathIds ?? []
  const marked = new Map(
    [
      ...swaps(joins, ([first, ...rest]) =>
        walks(first!).some(id => rest.every(j => walks(j).includes(id))),
      ),
    ].map(([j, blocks]) => [j.links[0]!, blocks]),
  )
  return marked.size > 0
    ? {
        ...graph,
        edges: graph.edges.map((edge, k) => {
          const blocks = marked.get(k)
          return blocks ? { ...edge, swapped: blocks } : edge
        }),
      }
    : graph
}

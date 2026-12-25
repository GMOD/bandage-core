import { bpLabel } from '@jbrowse/graph-fold'

import { footBp, isBackbone, readsAsReference } from './anchoredNodes'
import { haplotypesNamed, linkHaplotypes } from './nodeWidths'
import { haplotypeOf } from './pathAnchoring'
import { rereadSites } from './rereadSites'
import { breakpointBp, turnedBetween } from './turnedStretches'
import { groupBy, pushTo } from './util/groups'
import { partitionPoint } from './util/partitionPoint'

import type { AnchoredNode } from './anchoredNodes'
import type { RereadSites } from './rereadSites'
import type { ThreadEvent } from './threadFold'
import type {
  Graph,
  GraphEdge,
  GraphNode,
  GraphPath,
  SwappedBlocks,
} from './types'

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

// Whether two reference ends are one breakpoint, as the two 4 bp apart that a
// 1 bp piece at rice chr6:26.44 Mb leads to are
const oneEnd = (
  a: { node: AnchoredNode; strand: Strand },
  b: { node: AnchoredNode; strand: Strand },
) =>
  a.node.stable.refName === b.node.stable.refName &&
  readsAsReference(a.node, a.strand) === readsAsReference(b.node, b.strand) &&
  Math.abs(footBp(a.node, a.strand, false) - footBp(b.node, b.strand, false)) <=
    breakpointBp(0)

// How many pieces other alleles share a join may cross on its way to the
// reference: past so many it is a tangle, which is left as it is
const MAX_SHARED_PIECES = 12

// The joins through runs of pieces that each have one link at either end. A run
// can meet the reference through pieces other alleles share, as the 4.8 kb at
// arabidopsis Chr1:26.76 Mb does through a 1 bp substitution. It is a join only
// where every way on from it, through such pieces under `belowBp`, comes to the
// one breakpoint, so that a link between the join's two ends stands for all
// its ways and taking the run out loses none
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
  // the one reference end a way comes to, over the fewest bp of shared pieces
  const landing = (way: Way) => {
    let found: { node: AnchoredNode; strand: Strand; bp: number } | undefined
    const reached = new Map<string, number>()
    const ways = [{ ...way, bp: 0 }]
    for (let next = ways.pop(); next; next = ways.pop()) {
      const { to, strand, bp } = next
      const node = byId.get(to)
      if (node && isBackbone(node)) {
        if (found && !oneEnd(found, { node, strand })) {
          return undefined
        }
        if (!found || bp < found.bp) {
          found = { node, strand, bp }
        }
        continue
      }
      const piece = pieceAt(to)
      const past = bp + (piece?.length ?? 0)
      const on = out(to, strand)
      if (!piece || past >= belowBp || on.length === 0) {
        return undefined
      }
      const key = `${to}\t${strand}`
      const before = reached.get(key)
      if (before === undefined || past < before) {
        reached.set(key, past)
        if (reached.size > MAX_SHARED_PIECES) {
          return undefined
        }
        for (const step of on) {
          ways.push({ ...step, bp: past })
        }
      }
    }
    return found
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

// How many times `breakpointBp` a block is at least, so that where its ends fall is
// little of it
const BLOCK_BREAKPOINTS = 10

// Two blocks some walks read in swapped order, and those seen to
interface Swap {
  blocks: SwappedBlocks
  walks: Set<GraphPath>
}

// A swap a link over one of its blocks is taken for, and the walks seen to take
// that link reading blocks in swapped order, these or another swap's
interface SwappedLink {
  swap: Swap
  walks: Set<GraphPath>
}

// The links of each swap: those over a block, each with its swap, and those
// back over both. `walksOf` gives the walks that read the blocks so by three
// links, or none where the graph has no walks to ask
function swapsOf(
  joins: readonly Join[],
  walksOf: (
    links: { back: Join; first: Join; second: Join },
    blocks: SwappedBlocks,
  ) => readonly GraphPath[] | undefined,
) {
  const straight = joins.filter(j => !j.turns)
  const forward = straight
    .filter(j => j.arrives > j.leaves)
    .sort((a, b) => a.leaves - b.leaves)
  const swaps: Swap[] = []
  const over = new Map<Join, SwappedLink>()
  const back = new Set<Join>()
  for (const link of straight) {
    const start = link.arrives
    const end = link.leaves
    const near = breakpointBp(end - start)
    if (end - start < 2 * BLOCK_BREAKPOINTS * near || link.bp > near) {
      continue
    }
    const { refName } = link.from.stable
    const at = (a: number, b: number) => Math.abs(a - b) <= near
    const from = (bp: number) =>
      partitionPoint(forward.length, i => forward[i]!.leaves < bp)
    const inside = forward
      .slice(from(start - near), from(end))
      .filter(
        j =>
          j.from.stable.refName === refName &&
          j.bp <= near &&
          spanOf(j) >= BLOCK_BREAKPOINTS * near,
      )
    const seconds = inside.filter(j => at(j.arrives, end))
    for (const first of inside.filter(j => at(j.leaves, start))) {
      for (const second of seconds) {
        const blocks = { refName, start, middle: first.arrives, end }
        const walks =
          at(second.leaves, first.arrives) &&
          walksOf({ back: link, first, second }, blocks)
        if (walks) {
          // another breakpoint of a swap found already is of that swap, but
          // each link counts its own walks: others on it may lack its block
          let swap = swaps.find(
            s =>
              s.blocks.refName === refName &&
              at(s.blocks.start, start) &&
              at(s.blocks.middle, blocks.middle) &&
              at(s.blocks.end, end),
          )
          if (!swap) {
            swap = { blocks, walks: new Set() }
            swaps.push(swap)
          }
          for (const j of [first, second]) {
            const on = over.get(j) ?? { swap, walks: new Set<GraphPath>() }
            for (const walk of walks) {
              on.walks.add(walk)
              swap.walks.add(walk)
            }
            over.set(j, on)
          }
          back.add(link)
        }
      }
    }
  }
  return { over, back }
}

// A join's pieces are part of an inversion's breakpoint, and no insertion to
// draw, where they are at most this share of the reference it turns over
const TURNED_PIECE_SHARE = 1 / 4
// The turning joins of `pieced` that are one end of an inversion whose other
// end is there too, by its own link or through a piece as well
function inversionEnds(pieced: readonly Join[], direct: readonly Join[]) {
  const into = (j: Join) => readsAsReference(j.from, j.fromStrand)
  const ends = pieced.filter(
    j => j.turns && j.bp <= spanOf(j) * TURNED_PIECE_SHARE,
  )
  const span = (j: Join) => ({ lo: lowOf(j), hi: highOf(j) })
  // the links that turn the other way, by where they start, for those that can
  // reach a join to be found without reading them all
  const side = (j: Join, way: boolean) => `${j.from.stable.refName}\t${way}`
  const turning = groupBy([...ends, ...direct.filter(j => j.turns)], j =>
    side(j, into(j)),
  )
  const longest = new Map<string, number>()
  for (const [key, joins] of turning) {
    joins.sort((a, b) => lowOf(a) - lowOf(b))
    longest.set(
      key,
      joins.reduce((most, j) => Math.max(most, spanOf(j)), 0),
    )
  }
  return ends.filter(j => {
    const key = side(j, !into(j))
    const others = turning.get(key) ?? []
    const before = (bp: number) =>
      partitionPoint(others.length, i => lowOf(others[i]!) < bp)
    return others
      .slice(before(lowOf(j) - (longest.get(key) ?? 0)), before(highOf(j)))
      .some(o =>
        into(j)
          ? turnedBetween(span(j), span(o))
          : turnedBetween(span(o), span(j)),
      )
  })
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
 *
 * `rereads` is the cut's reread sites (rereadSites), found before a piece is
 * taken out, which can be all a site has off the reference, and named in the
 * graph returned: the links of each still there and the links made of its own
 */
export function statedByLinks(
  graph: Graph,
  belowBp: number,
): { graph: Graph; rereads: RereadSites } {
  const rereads = rereadSites(graph)
  const byId = new Map(graph.nodes.map(n => [n.id, n]))
  const small = piecedJoins(graph, byId, belowBp)
  const whole = directJoins(graph, byId)
  const { over: swapped, back } = swapsOf([...whole, ...small], () => [])
  const joined = [
    ...small.filter(j => swapped.has(j) || back.has(j)),
    ...inversionEnds(small, whole),
  ]
  if (joined.length === 0 && swapped.size === 0) {
    return { graph, rereads }
  }
  const { dropped, pieces } = takenOut(
    graph,
    byId,
    joined.flatMap(j => j.links),
  )
  const direct = new Map(
    whole.flatMap(j => {
      const swap = swapped.get(j)
      return swap ? [[j.links[0]!, swap.swap.blocks] as const] : []
    }),
  )
  const reread = new Set<string>()
  const kept = graph.edges.flatMap((edge, k): GraphEdge[] => {
    const blocks = direct.get(k)
    if (!dropped.has(k) && rereads.edges.has(k)) {
      reread.add(linkKey(edge))
    }
    return dropped.has(k)
      ? []
      : blocks
        ? [{ ...edge, swapped: blocks }]
        : [edge]
  })
  const held = new Set(kept.map(linkKey))
  const made = joined.flatMap((j): GraphEdge[] => {
    const blocks = swapped.get(j)?.swap.blocks
    const edge = {
      from: j.from.id,
      to: j.to.id,
      fromStrand: j.fromStrand,
      toStrand: j.toStrand,
      ...(blocks ? { swapped: blocks } : {}),
    }
    // two alleles of one breakpoint make one link
    const key = linkKey(edge)
    if (j.links.some(k => rereads.edges.has(k))) {
      reread.add(key)
    }
    if (held.has(key)) {
      return []
    }
    held.add(key)
    return [edge]
  })
  const edges = [...kept, ...made]
  return {
    graph: {
      ...graph,
      nodes: graph.nodes.filter(n => !pieces.has(n.id)),
      edges,
    },
    rereads: {
      nodes: rereads.nodes,
      edges: new Set(
        edges.flatMap((edge, k) => (reread.has(linkKey(edge)) ? [k] : [])),
      ),
    },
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

// The share of a block a walk reads, and reads no more than once over, to have it
const READ_SHARE = 0.9

// Whether a walk's steps, in this order, take the link over the first block, read
// the second whole, take the link back, read the first whole and take the link
// over the second: each block once, and nothing else of the two between
function readsSwapped(
  ids: readonly string[],
  { back, first, second }: { back: Join; first: Join; second: Join },
  { refName, start, middle, end }: SwappedBlocks,
  byId: ReadonlyMap<string, GraphNode>,
) {
  const take = (j: Join, from: number) => {
    for (let i = from; i + 1 < ids.length; i++) {
      if (ids[i] === j.from.id && ids[i + 1] === j.to.id) {
        return i
      }
    }
    return -1
  }
  const reads = (from: number, to: number, lo: number, hi: number) => {
    let own = 0
    let all = 0
    for (let i = from; i <= to; i++) {
      const node = byId.get(ids[i]!)
      if (node && isBackbone(node) && node.stable.refName === refName) {
        const a = node.stable.start
        const b = a + node.length
        own += Math.max(0, Math.min(b, hi) - Math.max(a, lo))
        all += Math.max(0, Math.min(b, end) - Math.max(a, start))
      }
    }
    return own >= (hi - lo) * READ_SHARE && all * READ_SHARE <= hi - lo
  }
  for (let i = take(first, 0); i >= 0; i = take(first, i + 1)) {
    const j = take(back, i + 1)
    const k = j < 0 ? -1 : take(second, j + 1)
    if (k < 0) {
      return false
    }
    if (reads(i + 1, j, middle, end) && reads(j + 1, k, start, middle)) {
      return true
    }
  }
  return false
}

// `swapped` as it stands on `edge`: `shared` where more haplotypes take the link
// than read the blocks swapped by it
function swappedOn(
  edge: GraphEdge,
  { shared: _, ...swapped }: SwappedBlocks,
  graph: Graph,
): SwappedBlocks {
  return (linkHaplotypes(edge, graph) ?? 0) > (swapped.haplotypes ?? 0)
    ? { ...swapped, shared: true }
    : swapped
}

/**
 * A graph marked by `withWalkedSwaps` whose links have been joined since, each
 * mark `shared` or not by the haplotypes on its link now
 */
export const withSwapsShared = (graph: Graph): Graph =>
  graph.edges.some(edge => edge.swapped)
    ? {
        ...graph,
        edges: graph.edges.map(edge =>
          edge.swapped
            ? { ...edge, swapped: swappedOn(edge, edge.swapped, graph) }
            : edge,
        ),
      }
    : graph

/**
 * A graph with walks, its links over each of two blocks marked
 * (`GraphEdge.swapped`) where some walk reads the two in swapped order, each
 * whole and once, with how many haplotypes do. Others may take one of those
 * links and lack the block: such a link is `shared`, and still a deletion's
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
  const pathsNamed = groupBy(graph.paths, path => path.name)
  const walksOn = new Map<Join, ReadonlySet<string>>()
  const namesOf = (j: Join) => {
    const held =
      walksOn.get(j) ?? new Set(graph.edges[j.links[0]!]!.pathIds ?? [])
    walksOn.set(j, held)
    return held
  }
  const { over } = swapsOf(joins, (links, blocks) => {
    const walks = [...namesOf(links.back)]
      .filter(
        name =>
          namesOf(links.first).has(name) && namesOf(links.second).has(name),
      )
      .flatMap(name => pathsNamed.get(name) ?? [])
      .filter(
        ({ nodeIds }) =>
          readsSwapped(nodeIds, links, blocks, byId) ||
          readsSwapped(nodeIds.toReversed(), links, blocks, byId),
      )
    return walks.length > 0 ? walks : undefined
  })
  if (over.size === 0) {
    return graph
  }
  const haplotypesOf = (walks: ReadonlySet<GraphPath>) =>
    graph.threadFold
      ? // each once, where threads of two of its walks both read them so
        new Set(
          [...walks].flatMap(({ name, members }) =>
            (members ?? [name]).map(haplotypeOf),
          ),
        ).size
      : haplotypesNamed(
          [...walks].map(path => path.name),
          graph,
        )
  const marked = new Map(
    [...over].map(([j, { swap, walks }]) => {
      const counted = {
        ...swap.blocks,
        haplotypes: haplotypesOf(walks),
        swapping: haplotypesOf(swap.walks),
      }
      return [j.links[0]!, swappedOn(graph.edges[j.links[0]!]!, counted, graph)]
    }),
  )
  return {
    ...graph,
    edges: graph.edges.map((edge, k) => {
      const swapped = marked.get(k)
      return swapped ? { ...edge, swapped } : edge
    }),
  }
}

const haplotypesText = (n: number, of: number | undefined) =>
  of === undefined
    ? `${n} haplotype${n === 1 ? '' : 's'}`
    : `${n} of ${of} haplotypes`

/**
 * A fold's events with each deletion that is one of two swapped blocks in the
 * drawing worded so: `278 kb swapped with the 486 kb after it, 10 of 26
 * haplotypes`. Where other haplotypes do lack the block, the deletion counts
 * those alone and the swap follows: `deletion 278 kb, 8 of 26 haplotypes;
 * swapped with the 486 kb after it, 1 haplotype`
 */
export function withSwapsWorded(
  events: ThreadEvent[],
  { edges }: Pick<Graph, 'edges'>,
): ThreadEvent[] {
  const swaps = new Map(
    edges.flatMap(({ from, to, swapped }) =>
      swapped ? [[`${from}\t${to}`, swapped] as const] : [],
    ),
  )
  return swaps.size === 0
    ? events
    : events.map(event => {
        const swapped =
          event.kind === 'deletion' && event.from && event.to
            ? (swaps.get(`${event.from}\t${event.to}`) ??
              swaps.get(`${event.to}\t${event.from}`))
            : undefined
        if (!swapped) {
          return event
        }
        const { start, middle, end, haplotypes = 0 } = swapped
        const first = event.refStart < (start + middle) / 2
        const own = bpLabel(event.refEnd - event.refStart)
        const other = bpLabel(first ? end - middle : middle - start)
        const place = `swapped with the ${other} ${first ? 'after' : 'before'} it`
        const lacking = event.lacking ?? event.haplotypes - haplotypes
        return {
          ...event,
          label:
            lacking > 0
              ? `deletion ${own}, ${haplotypesText(lacking, event.crossing)}; ${place}, ${haplotypesText(haplotypes, undefined)}`
              : `${own} ${place}, ${haplotypesText(haplotypes, event.crossing)}`,
        }
      })
}

import { walksAgainstReference } from './againstReference'
import { footBp, isLoadedBackbone, readsAsReference } from './anchoredNodes'
import { panSNHaplotype } from './pansn'
import { pathOrigin } from './pathAnchoring'
import { groupBy, pushAll } from './util/groups'
import { partitionPoint } from './util/partitionPoint'
import { weakMemo } from './util/weakMemo'

import type { WalkedGraph } from './againstReference'
import type { AnchoredNode } from './anchoredNodes'
import type { Graph, GraphEdge, GraphNode } from './types'

interface LaneTurn {
  lo: number
  hi: number
  into: boolean
  event?: number
  refName?: string
}

// How much of what two links span together both of them span
const shareOf = (a: LaneTurn, b: LaneTurn) =>
  (Math.min(a.hi, b.hi) - Math.max(a.lo, b.lo)) /
  (Math.max(a.hi, b.hi) - Math.min(a.lo, b.lo))

// The share of what a link in and a link out span that one inversion between
// them reads both ways: a link in joins two ends of the reference and a link out
// two starts, so what the link in reaches past the link out at either side is
// read forward and backwards
const readTwice = (into: LaneTurn, out: LaneTurn) =>
  Math.max(into.lo - out.lo, into.hi - out.hi) /
  (Math.max(into.hi, out.hi) - Math.min(into.lo, out.lo))

// and how much of it two links of one inversion have at most. More is a block
// read backwards somewhere else, as Boxer Tasha has dog chr11:9.80-10.86 Mb
// before 8.65-9.80 Mb, where what the two links share is the block not turned
const TURNED_TWICE_SHARE = 1 / 10

// The pairs a fold's inversion events name
function eventPartners<T extends LaneTurn>(turns: readonly T[]) {
  const partnerOf = new Map<T, T>()
  const byEvent = new Map<number, T[]>()
  for (const turn of turns) {
    if (turn.event !== undefined) {
      const of = byEvent.get(turn.event)
      if (of) {
        of.push(turn)
      } else {
        byEvent.set(turn.event, [turn])
      }
    }
  }
  for (const of of byEvent.values()) {
    const into = of.find(t => t.into)
    const out = of.find(t => !t.into)
    if (into && out) {
      partnerOf.set(into, out)
      partnerOf.set(out, into)
    }
  }
  return partnerOf
}

// Whether a fold's events name two links for two inversions
const namedApart = (a: LaneTurn, b: LaneTurn) =>
  a.event !== undefined && b.event !== undefined && a.event !== b.event

// The link into a stretch and the link out of it share one lane over what
// both span, which is the stretch read backwards. A fold's inversion event
// names its two links; others pair by how much of their spans they share,
// the closest first, so of two inversions that overlap each keeps its own
// links. `fits` says which pairs may be one inversion; two links an event names
// each are not where the events differ
function pairTurns<T extends LaneTurn>(
  turns: readonly T[],
  partnerOf: Map<T, T>,
  fits: (shared: number, into: T, out: T) => boolean,
) {
  const candidates: { into: T; out: T; share: number }[] = []
  for (const into of turns) {
    if (!into.into || partnerOf.has(into)) {
      continue
    }
    for (const out of turns) {
      if (out.into || partnerOf.has(out)) {
        continue
      }
      const shared = Math.min(into.hi, out.hi) - Math.max(into.lo, out.lo)
      if (!namedApart(into, out) && fits(shared, into, out)) {
        candidates.push({ into, out, share: shareOf(into, out) })
      }
    }
  }
  candidates.sort((a, b) => b.share - a.share)
  for (const { into, out } of candidates) {
    if (!partnerOf.has(into) && !partnerOf.has(out)) {
      partnerOf.set(into, out)
      partnerOf.set(out, into)
    }
  }
}

// Whether two pairs turn over one stretch but for where each breakpoint falls,
// one inversion whose walks leave the reference a few bases apart, as
// In(3R)Payne's do at fly chr3R:16.43-24.75 Mb. Two a fold reports apart are two
const SAME_TURN_SHARE = 0.95
function sameTurn<
  T extends { lo: number; hi: number; event?: number; refName?: string },
>(one: readonly T[], other: readonly T[]) {
  const all = [...one, ...other]
  const shared =
    all.reduce((least, t) => Math.min(least, t.hi), Infinity) -
    all.reduce((most, t) => Math.max(most, t.lo), -Infinity)
  const whole =
    all.reduce((most, t) => Math.max(most, t.hi), -Infinity) -
    all.reduce((least, t) => Math.min(least, t.lo), Infinity)
  return (
    all.every(t => t.event === undefined && t.refName === all[0]!.refName) &&
    shared >= whole * SAME_TURN_SHARE
  )
}

// The stretch a lane's rail stands over: what its first pair of links both span.
// Another link of the inversion, as one that leaves 160 kb of it out at
// arabidopsis Chr4:1.61-2.78 Mb, narrows it for no one else
export function laneStretch<T extends LaneTurn>(lane: readonly T[]) {
  const pair = lane.slice(0, 2)
  return {
    from: pair.reduce((a, b) => (b.lo > a.lo ? b : a)),
    to: pair.reduce((a, b) => (b.hi < a.hi ? b : a)),
  }
}

// The links of each lane, its pair first: a link in and a link out that share
// most of what they span, and with it every other link that turns over most of
// the same stretch, as where an inversion's link out goes on to two nodes a bp
// apart (chr21:40.03 Mb on the hosted HPRC graph: one link in, two out). Two
// that share most of the shorter's span alone pair first where one inversion
// beside a deletion takes both, as rice chr4:14.94-15.14 Mb, whose walks lack
// 14.61-14.94 and 15.14-15.33. Where it would read some of them twice they pair
// last: a link in of arabidopsis Chr5:12.44-12.99 Mb took the link out of a
// 28 kb inversion inside it. A link a fold names for
// another inversion than the lane's keeps apart. One stretch read backwards
// is one lane, however many links turn it, and a link with no partner has a
// lane of its own.
export function turnLanes<T extends LaneTurn>(turns: readonly T[]) {
  const partnerOf = eventPartners(turns)
  const lanes: T[][] = []
  const seen = new Set<T>()
  const lanePairs = () => {
    for (const turn of turns) {
      const partner = partnerOf.get(turn)
      if (partner && !seen.has(turn)) {
        seen.add(turn)
        seen.add(partner)
        const pair = [turn, partner]
        const same = lanes.find(lane => sameTurn(lane, pair))
        if (same) {
          same.push(turn, partner)
        } else {
          lanes.push(pair)
        }
      }
    }
  }
  const joinsLane = (turn: T) => {
    let best: T[] | undefined
    // most of both: an inversion nested in the stretch is another
    let bestShare = 0.5
    for (const lane of lanes) {
      const { from, to } = laneStretch(lane)
      const share = shareOf(turn, { ...turn, lo: from.lo, hi: to.hi })
      if (share > bestShare && !lane.some(t => namedApart(t, turn))) {
        best = lane
        bestShare = share
      }
    }
    best?.push(turn)
    return best !== undefined
  }
  const left = () => turns.filter(t => !seen.has(t))
  // most of the shorter of the two: the other may also skip reference
  const mostOfShorter = (shared: number, into: T, out: T) =>
    2 * shared > Math.min(into.hi - into.lo, out.hi - out.lo)
  pairTurns(turns, partnerOf, (_, into, out) => shareOf(into, out) >= 0.5)
  pairTurns(
    turns,
    partnerOf,
    (shared, into, out) =>
      mostOfShorter(shared, into, out) &&
      readTwice(into, out) <= TURNED_TWICE_SHARE,
  )
  lanePairs()
  for (const turn of left()) {
    if (joinsLane(turn)) {
      seen.add(turn)
    }
  }
  pairTurns(left(), partnerOf, mostOfShorter)
  lanePairs()
  for (const turn of left()) {
    if (!joinsLane(turn)) {
      lanes.push([turn])
    }
  }
  return lanes
}

// The reference two links of an inversion agree is read backwards. The link in
// joins two ends of reference nodes and the link out two starts. The walk that
// takes both starts back from one of those ends and stops at one of those
// starts, and which of each is not always told by the links alone: of a b c d,
// a walk reading a c- b d and one reading a b- c- c d take the same two. What
// is given is the reference every such walk reads backwards, there c. A second
// end or start counts past `TURNED_TWICE_SHARE` of the whole, since two
// breakpoints of one inversion can lie apart, or nearer where a link passes over
// what lies between, as one does where a small block is read elsewhere.
//
// The two are one inversion's where they turn over most of what the shorter of
// them does, as at rice chr4:14.94-15.14 Mb, whose walks also lack what lies
// either side. A block moved as well takes more to say: they turn over at least
// this share of what they turn over together, or meet at one breakpoint
const TURNED_BOTH_WAYS_SHARE = 1 / 2

// How far apart two links may meet the reference and be at one breakpoint, by
// the bp of what lies between their others
export const breakpointBp = (span: number) => Math.max(200, span / 100)

interface Span {
  lo: number
  hi: number
}

export function turnedBetween(
  way: Span,
  out: Span,
  // whether a link passes over this much reference, to within `near`
  passedOver: (over: Span, near: number) => boolean = () => false,
) {
  const whole = Math.max(way.hi, out.hi) - Math.min(way.lo, out.lo)
  const both = Math.min(way.hi, out.hi) - Math.max(way.lo, out.lo)
  const near = breakpointBp(whole)
  const second = (lo: number, hi: number) =>
    hi - lo > TURNED_TWICE_SHARE * whole ||
    (hi - lo > near && passedOver({ lo, hi }, near))
  const start = second(out.hi, way.hi) ? out.hi : out.lo
  const end = second(out.lo, way.lo) ? way.lo : way.hi
  // past one end alone, the other link may also skip reference beside it
  const oneInversion =
    start === out.lo && end === way.hi
      ? 2 * both > Math.min(way.hi - way.lo, out.hi - out.lo)
      : both >= TURNED_BOTH_WAYS_SHARE * whole ||
        (both > near &&
          (Math.abs(way.lo - out.lo) <= near ||
            Math.abs(way.hi - out.hi) <= near))
  return oneInversion && end > start ? { start, end } : undefined
}

export interface TurnedStretch {
  refName: string
  start: number
  end: number
  startUnstated?: true
  // the links that turn it, by index into graph.edges
  links: number[]
  // of those, the ones that also skip reference beside the stretch, and what,
  // up to the stretch's start or on from its end
  skips: { ei: number; start: number; end: number }[]
  // what a link the drawing's edge cut states of it (GraphEdge.turned)
  haplotypes?: number
  unmeasured?: true
}

// A link that turns strand on the reference, or that joins a stretch a fold
// reports turned to a piece off the reference at its breakpoint
interface Turn extends Span {
  ei: number
  into: boolean
  event?: number
  node: AnchoredNode
  // it joins a piece, so where its walk is on the reference past that is not said
  pieced?: true
}

function turnsOf(graph: WalkedGraph) {
  const byId = new Map(graph.nodes.map(n => [n.id, n]))
  return graph.edges.flatMap((edge, ei): Turn[] => {
    const from = byId.get(edge.from)
    const to = byId.get(edge.to)
    const { inversion } = edge
    if (!isLoadedBackbone(from) || !isLoadedBackbone(to)) {
      const node = isLoadedBackbone(from) ? from : to
      return inversion && isLoadedBackbone(node)
        ? [
            {
              ei,
              lo: inversion.start,
              hi: inversion.end,
              into: inversion.into,
              event: inversion.event,
              node,
              pieced: true,
            },
          ]
        : []
    }
    const leaves = footBp(from, edge.fromStrand, true)
    const arrives = footBp(to, edge.toStrand, false)
    const into = !readsAsReference(to, edge.toStrand)
    // one that turns round on a single base is a hairpin
    return from.stable.refName === to.stable.refName &&
      readsAsReference(from, edge.fromStrand) === into &&
      leaves !== arrives
      ? [
          {
            ei,
            lo: Math.min(leaves, arrives),
            hi: Math.max(leaves, arrives),
            into,
            event: inversion?.event,
            node: from,
          },
        ]
      : []
  })
}

// The share of a stretch a haplotype reads the other way from what is around it,
// for walks to say the stretch is turned
const READ_TURNED_SHARE = 0.8

// and how much of it lies between the first and the last base one reads so, for the
// stretch's length to be the inversion's. Two links can take in what their walks
// lack beside it: 22 dogs read chr15:17,132,956-17,148,770 backwards after a piece
// in place of the 9.7 kb before it, and the links turn over the 25.5 kb
const WHOLE_SHARE = 0.9

// How little of a span a haplotype reads to lack it. One whose contig stops there
// reads part of it: Boxer Tasha's reads 42% of dog chr11:8.65-9.80 Mb, after
// 9.80-10.86 backwards
const LACKED_SHARE = 1 / 5

// A haplotype as a fold's `walkedBy` names it, `#0` left out
const shownName = (haplotype: string) =>
  haplotype.endsWith('#0') ? haplotype.slice(0, -2) : haplotype

function readersOf(graph: WalkedGraph, node: GraphNode): Iterable<string> {
  const visits = graph.pathVisits
  const slot = visits?.slot(node.name) ?? -1
  return graph.threadFold
    ? (node.walkedBy ?? [])
    : new Set(
        visits && slot >= 0
          ? Array.from(
              visits.path.subarray(
                visits.offsets[slot],
                visits.offsets[slot + 1],
              ),
              path => {
                const walk = visits.paths[path]!
                return shownName(panSNHaplotype(walk) ?? pathOrigin(walk).name)
              },
            )
          : [],
      )
}

// The bp of a span each haplotype reads backwards, in any pass of it, and the bp
// it reads forwards alone
interface Read {
  back: number
  forward: number
}

const NOT_READ: Read = { back: 0, forward: 0 }

// How the haplotypes of a graph with walks read one reference sequence, or none
// where the graph does not say which way its walks read
function walkReader(graph: WalkedGraph, refName: string) {
  if (
    !graph.paths?.length ||
    !(graph.threadFold
      ? graph.nodes.some(n => n.walkedAgainstBy)
      : graph.pathVisits)
  ) {
    return undefined
  }
  const against = walksAgainstReference(graph)
  const nodes = graph.nodes
    .filter(isLoadedBackbone)
    .filter(n => n.stable.refName === refName)
    .sort((a, b) => a.stable.start - b.stable.start)
    .map(n => ({
      start: n.stable.start,
      end: n.stable.start + n.length,
      readers: [...readersOf(graph, n)],
      back: new Set((against.get(n.id) ?? []).map(walk => shownName(walk))),
    }))
  // a stretch is asked for by each link that ends at it
  const known = new Map<string, Map<string, Read>>()
  const over = ({ lo, hi }: Span) => {
    const key = `${lo} ${hi}`
    const held = known.get(key)
    if (held) {
      return held
    }
    const read = new Map<string, Read>()
    known.set(key, read)
    for (
      let i = partitionPoint(nodes.length, k => nodes[k]!.end <= lo);
      i < nodes.length && nodes[i]!.start < hi;
      i++
    ) {
      const { start, end, readers, back } = nodes[i]!
      const bp = Math.min(end, hi) - Math.max(start, lo)
      for (const haplotype of readers) {
        let had = read.get(haplotype)
        if (!had) {
          had = { back: 0, forward: 0 }
          read.set(haplotype, had)
        }
        if (back.has(haplotype)) {
          had.back += bp
        } else {
          had.forward += bp
        }
      }
    }
    return read
  }
  const everywhere = over({ lo: -Infinity, hi: Infinity })
  // The haplotypes that read at least `share` of a span the other way from most
  // of what else they read here: backwards in a contig that runs as the
  // reference does, and apart from those, forwards in one stored against it
  const turners = (span: Span, share: number) => {
    const least = share * (span.hi - span.lo)
    const backwards: string[] = []
    const forwards: string[] = []
    for (const [haplotype, inside] of over(span)) {
      const all = everywhere.get(haplotype)!
      const around = all.forward - inside.forward - (all.back - inside.back)
      if (inside.back >= least && around >= 0) {
        backwards.push(haplotype)
      } else if (inside.forward >= least && around < 0) {
        forwards.push(haplotype)
      }
    }
    return { backwards, forwards }
  }
  return {
    // of spans a lane's links could turn, in the order they are likely, the first
    // some haplotype reads backwards, most of it before half of it, else the first
    // one reads forwards in a contig that runs the other way. That last is last,
    // since a contig that starts before an inversion and stops in it reads what is
    // before it so too, and never of a fold's inversion it can't count, `uncounted`
    turned(spans: readonly Span[], uncounted?: Span) {
      const linked = spans.filter(({ lo, hi }) => hi > lo)
      const wide = uncounted ? [uncounted, ...linked] : linked
      return (
        wide.find(s => turners(s, READ_TURNED_SHARE).backwards.length > 0) ??
        wide.find(s => turners(s, 1 / 2).backwards.length > 0) ??
        linked.find(s => turners(s, READ_TURNED_SHARE).forwards.length > 0)
      )
    },
    // whether one that turns a span reads it so from one end of it to the other
    whole(span: Span) {
      const { backwards, forwards } = turners(span, 1 / 2)
      const across = (haplotype: string, turned: boolean) => {
        const read = nodes.filter(
          ({ start, end, readers, back }) =>
            end > span.lo &&
            start < span.hi &&
            back.has(haplotype) === turned &&
            readers.includes(haplotype),
        )
        const [first, last] = [read[0], read.at(-1)]
        return (
          !!first &&
          !!last &&
          Math.min(last.end, span.hi) - Math.max(first.start, span.lo) >=
            WHOLE_SHARE * (span.hi - span.lo)
        )
      }
      return (
        backwards.some(haplotype => across(haplotype, true)) ||
        forwards.some(haplotype => across(haplotype, false))
      )
    },
    // whether one that turns a stretch lacks another span: one that reads it
    // elsewhere does not
    lacks(stretch: Span, span: Span) {
      const { backwards, forwards } = turners(stretch, 1 / 2)
      const read = over(span)
      return [...backwards, ...forwards].some(haplotype => {
        const { back, forward } = read.get(haplotype) ?? NOT_READ
        return back + forward < LACKED_SHARE * (span.hi - span.lo)
      })
    },
  }
}

// The links that pass over reference from one node of it to a later one
function skipsOver(graph: WalkedGraph, refName: string) {
  const byId = new Map(graph.nodes.map(n => [n.id, n]))
  return graph.edges.flatMap(({ from, to, fromStrand, toStrand }): Span[] => {
    const a = byId.get(from)
    const b = byId.get(to)
    if (
      !isLoadedBackbone(a) ||
      !isLoadedBackbone(b) ||
      a.stable.refName !== refName ||
      b.stable.refName !== refName ||
      readsAsReference(a, fromStrand) !== readsAsReference(b, toStrand)
    ) {
      return []
    }
    const feet = [footBp(a, fromStrand, true), footBp(b, toStrand, false)]
    const [lo, hi] = readsAsReference(a, fromStrand)
      ? [feet[0]!, feet[1]!]
      : [feet[1]!, feet[0]!]
    return hi > lo ? [{ lo, hi }] : []
  })
}

const cache = weakMemo<WalkedGraph, TurnedStretch[]>()

// Whether a fold can't say which haplotypes walk the reference's nodes
const walkersUnknown = ({ nodes }: WalkedGraph) =>
  nodes.some(node => node.countsDrawn)

const spanned = (span: Span | undefined) =>
  span && { start: span.lo, end: span.hi }

// A stretch's skips, each run on or cut back to meet the stretch it is drawn
// with, and none where that one covers it
const skipsBeside = (
  { start, skips }: TurnedStretch,
  onto: { start: number; end: number },
) =>
  skips
    .map(skip =>
      skip.end <= start
        ? { ...skip, end: onto.start }
        : { ...skip, start: onto.end },
    )
    .filter(skip => skip.end > skip.start)

// Stretches alike to within `SAME_TURN_SHARE` are one arrow, over the first of
// them: a fold reports an inversion for each of its breakpoints, as four at dog
// chr15:17.13-17.15 Mb a few bases apart
function mergeAlike(stretches: readonly TurnedStretch[]) {
  const merged: TurnedStretch[] = []
  for (const s of stretches) {
    const same = merged.find(
      m =>
        m.refName === s.refName &&
        Math.min(m.end, s.end) - Math.max(m.start, s.start) >=
          SAME_TURN_SHARE *
            (Math.max(m.end, s.end) - Math.min(m.start, s.start)),
    )
    if (same) {
      pushAll(same.links, s.links)
      pushAll(same.skips, skipsBeside(s, same))
    } else {
      merged.push({ ...s, links: [...s.links], skips: [...s.skips] })
    }
  }
  return merged
}

// The stretches links were given before a fold (`withTurns`)
function statedStretches(graph: WalkedGraph, turns: readonly Turn[]) {
  const given = turns.flatMap(({ ei, node }) => {
    const { turned } = graph.edges[ei]!
    return turned ? [{ ei, node, turned }] : []
  })
  const lanes = groupBy(
    given,
    ({ node, turned }) =>
      `${node.stable.refName}:${turned.start}-${turned.end}`,
  )
  return [...lanes.values()].map((links): TurnedStretch => {
    const { node, turned } = links[0]!
    return {
      refName: node.stable.refName,
      start: turned.start,
      end: turned.end,
      ...(node.stable.startUnstated ? { startUnstated: true as const } : {}),
      links: links.map(l => l.ei),
      skips: links.flatMap(({ ei, turned: { skips } }) =>
        skips ? [{ ei, ...skips }] : [],
      ),
      ...(turned.haplotypes === undefined
        ? {}
        : { haplotypes: turned.haplotypes }),
      ...(turned.unmeasured ? { unmeasured: true as const } : {}),
    }
  })
}

/**
 * The stretches of the reference some haplotype reads backwards, each with the
 * links that turn it. With walks, a stretch is an inversion a fold reports and
 * counts haplotypes across, or one the links could turn that some haplotype
 * reads the other way from what is around it (`walkReader`). Without, it is what
 * a link in and a link out agree on (`turnedBetween`), and a link that turns
 * strand alone names none: of 76 such of 10 kb or more on four hosted
 * Minigraph-Cactus graphs, 18 turn over reference less than a quarter of which
 * any haplotype reads backwards, or more than a quarter of which the one that
 * reads most of it so also reads forwards
 */
export function turnedStretches(graph: WalkedGraph): readonly TurnedStretch[] {
  return cache(graph, [], () => {
    const all = turnsOf(graph)
    const unread = walkersUnknown(graph)
    const byRef = groupBy(
      all.filter(t => !graph.edges[t.ei]!.turned),
      t => t.node.stable.refName,
    )
    return mergeAlike([
      ...statedStretches(graph, all),
      ...[...byRef].flatMap(([refName, turns]) => {
        let skipped: Span[] | undefined
        const walks = walkReader(graph, refName)
        const passedOver = ({ lo, hi }: Span, near: number) =>
          (skipped ??= skipsOver(graph, refName)).some(
            s => Math.abs(s.lo - lo) <= near && Math.abs(s.hi - hi) <= near,
          )
        return turnLanes(turns).flatMap((lane): TurnedStretch[] => {
          const named = lane.find(t => t.event !== undefined)
          const event = named && graph.edges[named.ei]!.inversion
          const direct = lane.filter(t => !t.pieced)
          const way = direct.find(t => t.into)
          const out = direct.find(t => !t.into)
          const between = way && out && turnedBetween(way, out, passedOver)
          // a fold's inversion with haplotypes counted across it is the walks'
          // own word. One it can't count runs past a record's end, and is asked
          // of the walks as the links' are
          // Where a fold can't say who walks the reference, no other turn has a
          // stretch, as nothing says how much is read backwards, and none has skips
          const stretch =
            event && (event.of !== undefined || !(walks || unread))
              ? event
              : walks
                ? spanned(
                    walks.turned(
                      [
                        ...(between
                          ? [{ lo: between.start, hi: between.end }]
                          : []),
                        ...(way && out
                          ? [
                              { lo: out.lo, hi: way.hi },
                              { lo: out.hi, hi: way.hi },
                              { lo: out.lo, hi: way.lo },
                            ]
                          : []),
                        ...direct,
                      ],
                      event && { lo: event.start, hi: event.end },
                    ),
                  )
                : unread
                  ? undefined
                  : between
          if (!stretch) {
            return []
          }
          const { start, end } = stretch
          // what lies between a link's far foot and the stretch is skipped where
          // a haplotype that turns the stretch lacks it, or with no walks where
          // the link at the other end meets the stretch there: of a b c d, a walk
          // reading a c- b d has b past c
          const skips = (unread ? [] : direct).flatMap(
            ({ ei, lo, hi, into }) => {
              const over = into ? { lo, hi: start } : { lo: end, hi }
              return over.hi > over.lo &&
                (walks
                  ? walks.lacks({ lo: start, hi: end }, over)
                  : direct.some(
                      t =>
                        t.into !== into &&
                        (into ? t.lo === start : t.hi === end),
                    ))
                ? [{ ei, start: over.lo, end: over.hi }]
                : []
            },
          )
          return [
            {
              refName,
              start,
              end,
              ...(lane[0]!.node.stable.startUnstated
                ? { startUnstated: true as const }
                : {}),
              links: lane.map(t => t.ei),
              skips,
            },
          ]
        })
      }),
    ])
  })
}

const lengthsCache = weakMemo<WalkedGraph, ReadonlyMap<number, number>>()

/**
 * By each link that turns a stretch of the reference, the bp of the stretch, but
 * for one that no haplotype reads backwards from end to end where walks say so. None
 * where a fold can't say who walks the reference, and so can't tell which those are
 */
export function stretchLengths(graph: WalkedGraph) {
  return lengthsCache(graph, [], () => {
    const stretched = walkersUnknown(graph) ? [] : turnedStretches(graph)
    const byRef = groupBy(stretched, s => s.refName)
    return new Map(
      [...byRef].flatMap(([refName, stretches]) => {
        const walks = walkReader(graph, refName)
        return stretches
          .filter(({ start, end, haplotypes, unmeasured }) =>
            haplotypes === undefined
              ? (walks?.whole({ lo: start, hi: end }) ?? true)
              : !unmeasured,
          )
          .flatMap(({ start, end, links }) =>
            links.map(link => [link, end - start] as const),
          )
      }),
    )
  })
}

const readersCache = weakMemo<WalkedGraph, ReadonlyMap<number, number>>()

/**
 * By each link that turns a stretch of the reference, how many haplotypes read
 * at least half of the stretch backwards, as their contigs are stored
 */
export function backwardsReaders(graph: WalkedGraph) {
  return readersCache(graph, [], () => {
    const against = walksAgainstReference(graph)
    const nodes = graph.nodes.filter(isLoadedBackbone)
    return new Map(
      turnedStretches(graph).flatMap(({ haplotypes, ...stretch }) => {
        const { refName, start, end, links } = stretch
        if (haplotypes !== undefined) {
          return links.map(link => [link, haplotypes] as const)
        }
        const backwards = new Map<string, number>()
        for (const { id, stable, length } of nodes) {
          const bp =
            Math.min(end, stable.start + length) - Math.max(start, stable.start)
          if (stable.refName === refName && bp > 0) {
            for (const haplotype of against.get(id) ?? []) {
              backwards.set(haplotype, (backwards.get(haplotype) ?? 0) + bp)
            }
          }
        }
        const most = [...backwards.values()].filter(bp => 2 * bp >= end - start)
        return links.map(link => [link, most.length] as const)
      }),
    )
  })
}

/**
 * `graph` with each link that turns a stretch saying which, for a fold of it
 * that may keep one of an inversion's two links and not the other
 */
export function withTurns(graph: Graph): Graph {
  const turned = new Map(
    turnedStretches(graph).flatMap(({ start, end, links, skips }) =>
      links.map(ei => {
        const skip = skips.find(s => s.ei === ei)
        return [
          ei,
          {
            start,
            end,
            ...(skip ? { skips: { start: skip.start, end: skip.end } } : {}),
          },
        ] as const
      }),
    ),
  )
  return turned.size === 0
    ? graph
    : {
        ...graph,
        edges: graph.edges.map((edge, ei) => {
          const stretch = turned.get(ei)
          return stretch ? { ...edge, turned: stretch } : edge
        }),
      }
}

/**
 * The stretch of the reference a link turns, which its rail is drawn over and a
 * hover states. None for a link that turns strand where nothing says how much
 * of the reference is read backwards, which a hover names by its ends alone
 *
 * @category Drawing to a canvas
 */
export const turnedStretch = (graph: WalkedGraph, edge: GraphEdge) =>
  turnedStretches(graph).find(({ links }) =>
    links.some(ei => graph.edges[ei] === edge),
  )

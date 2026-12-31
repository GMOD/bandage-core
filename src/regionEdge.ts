import {
  backboneContigCount,
  footBp,
  isBackbone,
  overlapsWindow,
  readsAsReference,
} from './anchoredNodes'
import { departureAt, departureKind } from './gfa/departures'
import { haplotypeOf } from './nodeWidths'
import { panSNContig, panSNHaplotype } from './pansn'
import { isReferenceWalk, pathOrigin, pathWalk } from './pathAnchoring'
import { saysNothing } from './referenceGaps'
import { stepVisits } from './stepVisits'
import {
  backwardsReaders,
  stretchLengths,
  turnedStretches,
} from './turnedStretches'
import { ownStrand, strandSides } from './util/geometry'
import { addTo, pushAll, pushTo } from './util/groups'

import type { AnchoredNode } from './anchoredNodes'
import type { Departure } from './gfa/departures'
import type { DepartureTable } from './gfa/graphTables'
import type { WalkRunsTables } from './gfa/walkRuns'
import type { ReferenceGaps } from './referenceGaps'
import type { Graph, GraphEdge, GraphNode, GraphPath } from './types'

interface Span {
  start: number
  end: number
}

type Region = Span & { refName?: string }

// What a graph is drawn of, by reference sequence: with walks, what the
// reference's own walk covers, which is what every haplotype was read over. A
// read of a window goes on past it along a haplotype that turns out of it, and
// the reference drawn there is as thin as the few read there. Without walks,
// the region asked for
function drawnSpans(graph: Graph, region: Region | undefined) {
  const spans = new Map<string, Span>()
  if (graph.paths?.length) {
    const stepped = new Set(
      graph.paths
        .filter(path =>
          isReferenceWalk(graph, pathWalk(graph.pathVisits, path)),
        )
        .flatMap(path => path.nodeIds),
    )
    for (const node of graph.nodes) {
      if (isBackbone(node) && stepped.has(node.id)) {
        const { refName, start } = node.stable
        const held = spans.get(refName)
        spans.set(refName, {
          start: Math.min(held?.start ?? Infinity, start),
          end: Math.max(held?.end ?? -Infinity, start + node.length),
        })
      }
    }
  } else if (region) {
    const backbone = graph.nodes.filter(isBackbone)
    const one = backboneContigCount(graph) === 1
    for (const node of backbone) {
      const { refName } = node.stable
      if (
        overlapsWindow(node, region) &&
        (one || [refName, panSNContig(refName)].includes(region.refName ?? ''))
      ) {
        spans.set(refName, { start: region.start, end: region.end })
      }
    }
  }
  return spans
}

// A skip with one foot past the edge: the reference between its two feet, and
// the node and side its foot inside is on
interface PastEdge extends Span {
  foot: AnchoredNode
  towards: 'start' | 'end'
  walks: Set<string>
  passes: number
}

const exitId = ({ start, end }: Span) => `skip:${start}-${end}+`

// The skip as a node of 0 bp, which openSkips draws as a line that rises from
// its foot and never comes down, and its link to the foot
function openSkip(skip: PastEdge, walked: boolean) {
  const { start, end, foot, towards, walks, passes } = skip
  const id = exitId(skip)
  const strand = foot.stable.strand ?? '+'
  const out = towards === 'end'
  const node: GraphNode = {
    id,
    name: id.slice(0, -1),
    length: 0,
    depth: walked ? passes : foot.depth,
    stable: undefined,
    replaces: { start, end },
    continuesPastRead: towards,
  }
  const edge: GraphEdge = {
    from: out ? foot.id : id,
    to: out ? id : foot.id,
    fromStrand: out ? strand : '+',
    toStrand: out ? '+' : strand,
    ...(walked ? { pathIds: [...walks], passes } : {}),
  }
  return { node, edge }
}

// A skip with both feet past the edge, over all that is drawn
interface SkipOver extends Span {
  passes: number
  haplotypes: string[]
}

// The skip as a node of 0 bp no link meets, open at both ends
const skipOver = ({ start, end, passes, haplotypes }: SkipOver): GraphNode => ({
  id: exitId({ start, end }),
  name: exitId({ start, end }).slice(0, -1),
  length: 0,
  depth: passes,
  stable: undefined,
  replaces: { start, end },
  continuesPastRead: 'both',
  ...(haplotypes.length > 0 ? { walkedBy: haplotypes } : {}),
})

// Whether a haplotype's own sequence between two places on the reference is
// what a fold under `belowBp` leaves out: none, or less than it draws. With both
// places in view, a fold to threads draws such a walk as the skip from one to
// the other, and one carrying `belowBp` or more as the allele it is. With
// nothing folded, only a walk with no sequence of its own between them skips
const leftOut = (ownBp: number, belowBp: number) =>
  ownBp === 0 || ownBp < belowBp

// A departure that is a skip and nothing more, as a walk file states it: a jump
// forward over reference, by a haplotype whose own sequence between its ends
// is what a fold under `belowBp` leaves out (leftOut), all of it sequence the
// graph holds. What the graph lacks is not known to be skipped, a gap in the
// assembly standing for what is not known: at human chr21:15.36 Mb HG00253#2
// stood over "skips 1.27 Mb", all of it sequence the graph does not hold
const skipsOnly = (
  d: Parameters<typeof departureKind>[0] & Pick<Departure, 'missingBp'>,
  belowBp: number,
) => departureKind(d) === 'forward' && !d.missingBp && leftOut(d.ownBp, belowBp)

// A skip over all that is drawn, by the haplotypes a walk file says take it
interface StatedOver extends Span {
  haplotypes: Set<string>
}

/**
 * What is read of a walk file over `span`, the reference drawn, by either route
 * to a fold, a cut's tables or its runs: the haplotypes with a step there, and
 * the departures over it
 */
export interface ReadOver {
  span: Span
  haplotypes: ReadonlySet<string>
  departures: WalkRunsTables['departing']
}

// a cut's, of the sequence its departures are stated on
function cutOver(
  graph: Graph,
  spans: ReadonlyMap<string, Span>,
): ReadOver | undefined {
  const { departures } = graph
  const reference = graph.nodes.find(isBackbone)?.stable.refName
  const span = reference === undefined ? undefined : spans.get(reference)
  return departures && span
    ? {
        span,
        departures,
        haplotypes: new Set(
          (graph.paths ?? [])
            .filter(path => path.nodeIds.length > 0)
            .map(haplotypeOf),
        ),
      }
    : undefined
}

// The skips over all of `span` a walk file states (skipsOnly), by their feet,
// each with the haplotypes that take it: those the read holds no step of, as
// one that reads any of it lacks less. A fold under `belowBp` draws no skip
// shorter than that, and none of reference that is N for half of it or more,
// `gaps`, of which nothing is said (saysNothing): at human chr1:223.56 Mb 463
// haplotypes stood over "skips 50 kb", all of it N in GRCh38
function statedOver(
  { span, haplotypes, departures: table }: ReadOver,
  belowBp = 0,
  gaps: ReferenceGaps = [],
) {
  const skips = new Map<string, StatedOver>()
  table.names.forEach((name, k) => {
    const d = {
      ownBp: table.ownBp[k]!,
      missingBp: table.missingBp[k]!,
      leavePos: table.leavePos[k]!,
      leaveReversed: table.leaveReversed[k] === 1,
      rejoinPos: table.rejoinPos[k]!,
      rejoinReversed: table.rejoinReversed[k] === 1,
    }
    const haplotype = panSNHaplotype(name) ?? pathOrigin(name).name
    const start = Math.min(d.leavePos, d.rejoinPos)
    const end = Math.max(d.leavePos, d.rejoinPos)
    if (
      skipsOnly(d, belowBp) &&
      start <= span.start &&
      end >= span.end &&
      end - start >= belowBp &&
      !haplotypes.has(haplotype) &&
      !saysNothing(gaps, start, end, d.ownBp, belowBp)
    ) {
      const key = exitId({ start, end })
      const held = skips.get(key) ?? { start, end, haplotypes: new Set() }
      // a haplotype that takes it by two of its contigs is one haplotype
      held.haplotypes.add(haplotype)
      skips.set(key, held)
    }
  })
  return [...skips.values()]
}

/**
 * `drawn`, a fold to threads of what `read` was read with, with the skips over
 * all of it, which no thread takes: a haplotype that has none of the read has no
 * walk in it. Those whose ends lie within `belowBp`, the fold's threshold, are
 * one, as they are wherever a fold draws them, with the ends most haplotypes
 * have. `gaps` are the runs of N in the reference, which the fold was given
 */
export function withStatedSkips(
  drawn: Graph,
  read: ReadOver,
  belowBp: number,
  gaps: ReferenceGaps = [],
) {
  const merged: StatedOver[] = []
  for (const skip of statedOver(read, belowBp, gaps).toSorted(
    (a, b) =>
      b.haplotypes.size - a.haplotypes.size ||
      a.start - b.start ||
      a.end - b.end,
  )) {
    const same = merged.find(
      m =>
        Math.abs(m.start - skip.start) < belowBp &&
        Math.abs(m.end - skip.end) < belowBp,
    )
    if (same) {
      for (const haplotype of skip.haplotypes) {
        same.haplotypes.add(haplotype)
      }
    } else {
      merged.push(skip)
    }
  }
  return merged.length > 0
    ? {
        ...drawn,
        nodes: [
          ...drawn.nodes,
          ...merged.map(({ haplotypes, ...ends }) =>
            skipOver({
              ...ends,
              passes: haplotypes.size,
              haplotypes: [...haplotypes],
            }),
          ),
        ],
      }
    : drawn
}

/** withStatedSkips of a fold of the cut `read` */
export function withSkipsOver(
  drawn: Graph,
  read: Graph,
  belowBp: number,
  gaps: ReferenceGaps = [],
) {
  const over = cutOver(read, drawnSpans(read, undefined))
  return over ? withStatedSkips(drawn, over, belowBp, gaps) : drawn
}

// whether a place on the reference is past the edge, or clear of it inside
type Where = (refName: string, bp: number) => boolean

// The skips a walk-file cut states (skipsOnly) whose other foot was not read,
// by their feet, the cut holding no step of their own: no link of the graph is
// one. The cut is drawn with nothing folded
function statedSkips(
  graph: Graph,
  inside: Where,
  out: Where,
  add: (refName: string, span: Span, inner: number, walk: string) => void,
) {
  const table = graph.departures
  const reference = graph.nodes.find(isBackbone)?.stable.refName
  if (!table || reference === undefined) {
    return
  }
  table.names.forEach((name, k) => {
    const d = departureAt(table, k)
    const ownSteps = table.offsets[k + 1]! - table.offsets[k]!
    if (skipsOnly(d, 0) && ownSteps === 0) {
      const span = {
        start: Math.min(d.leavePos, d.rejoinPos),
        end: Math.max(d.leavePos, d.rejoinPos),
      }
      if (inside(reference, span.start) && out(reference, span.end)) {
        add(reference, span, span.start, name)
      } else if (inside(reference, span.end) && out(reference, span.start)) {
        add(reference, span, span.end, name)
      }
    }
  })
}

interface Edge {
  spans: ReadonlyMap<string, Span>
  past: ReadonlySet<string>
  inside: Where
  out: Where
}

type AddSkip = (
  refName: string,
  span: Span,
  inner: number,
  walks: readonly string[],
  passes: number,
) => void

type AddOver = (span: Span, passes: number, haplotypes: string[]) => void

// What becomes of each link with an end past the edge: `dropped`, with the skip
// it is added or the end of its allele left open, or kept to the stubs it leads
// to
function linksAtEdge(
  graph: Graph,
  { spans, past, inside, out }: Edge,
  skips: ReadonlyMap<string, PastEdge>,
  addSkip: AddSkip,
  addOver: AddOver,
) {
  const byId = new Map(graph.nodes.map(node => [node.id, node]))
  const dropped = new Set<number>()
  const stubs = new Set<string>()
  const goesOn = new Map<string, 'start' | 'end' | 'both'>()
  const landsPast = new Map<string, number[]>()
  const turnedOut = new Set<number>()
  graph.edges.forEach((edge, ei) => {
    const from = byId.get(edge.from)
    const to = byId.get(edge.to)
    if (!from || !to) {
      return
    }
    const feet = [
      isBackbone(from)
        ? { node: from, bp: footBp(from, edge.fromStrand, true) }
        : undefined,
      isBackbone(to)
        ? { node: to, bp: footBp(to, edge.toStrand, false) }
        : undefined,
    ]
    const leaves = feet.map(
      foot =>
        !!foot &&
        (past.has(foot.node.id) || out(foot.node.stable.refName, foot.bp)),
    )
    const [one, other] = feet
    if (!leaves[0] && !leaves[1]) {
      return
    }
    if (!one || !other) {
      dropped.add(ei)
      const allele = one ? to : from
      const sides = strandSides(edge)
      const side = one ? sides.to : sides.from
      const own =
        ownStrand(allele.id) === '+' ? side : side === 'end' ? 'start' : 'end'
      const held = goesOn.get(allele.id)
      goesOn.set(allele.id, held && held !== own ? 'both' : own)
      pushTo(landsPast, allele.id, (one ?? other)!.bp)
      return
    }
    const { refName } = one.node.stable
    const start = Math.min(one.bp, other.bp)
    const end = Math.max(one.bp, other.bp)
    const span = spans.get(refName)
    const whole = !!span && start <= span.start && end >= span.end
    const inner = leaves[0] ? other : one
    // where the reference runs on from one node into the next, past the edge. It
    // goes with the nodes it joins, and where a turn's stub is kept it holds the
    // stub to the drawing: laid out as a piece of its own, that lay below it, and
    // a view inside an inversion had no arrow
    if (
      start === end &&
      refName === other.node.stable.refName &&
      readsAsReference(one.node, edge.fromStrand) ===
        readsAsReference(other.node, edge.toStrand)
    ) {
      return
    }
    if (
      refName !== other.node.stable.refName ||
      !(whole || (leaves[0] !== leaves[1] && inside(refName, inner.bp)))
    ) {
      dropped.add(ei)
      return
    }
    const along = readsAsReference(one.node, edge.fromStrand)
    const turns = along !== readsAsReference(other.node, edge.toStrand)
    const forward = along ? other.bp > one.bp : other.bp < one.bp
    if (whole && !turns && forward) {
      dropped.add(ei)
      addOver({ start, end }, edge.passes ?? edge.pathIds?.length ?? 1, [])
      return
    }
    if (!turns && forward) {
      dropped.add(ei)
      // a skip the cut also states is one skip, with the walks it states
      if (!skips.has(exitId({ start, end }))) {
        addSkip(
          refName,
          { start, end },
          inner.bp,
          edge.pathIds ?? [],
          edge.passes ?? edge.pathIds?.length ?? 0,
        )
      }
      return
    }
    // a turn or a jump back: its nodes past the edge stay as stubs, which is
    // where its link leads
    for (const { node } of [one, other]) {
      if (past.has(node.id)) {
        stubs.add(node.id)
      }
    }
    if (turns) {
      turnedOut.add(ei)
    }
  })
  return { dropped, stubs, goesOn, landsPast, turnedOut }
}

/**
 * The graph drawn no further than the reference was read for every haplotype,
 * or, with no walks, than the region asked for
 *
 * A reference node past the edge is left out, and one across it is cut back
 * to it (`unclipped` says where it lies in full). What leaves by the edge
 * ends open there: a skip as a line that never comes down (openSkips), and one
 * over the whole of it as a line from end to end, an
 * allele with the tip that says its sequence goes on, and an inversion with a
 * rail that runs on past the drawing, over a stub `stubBp` long of the node its
 * link meets. An allele under `smallBp`, too small to draw, that stands in for
 * more of the reference than that is the skip it leaves. A walk is in as many records as it has stretches inside
 */
export function cutAtRegion(
  graph: Graph,
  region?: Region,
  { stubBp = 1, smallBp = 0 }: { stubBp?: number; smallBp?: number } = {},
): Graph {
  const spans = graph.clippedTo
    ? new Map<string, Span>()
    : drawnSpans(graph, region)
  const out: Where = (refName, bp) => {
    const span = spans.get(refName)
    return !!span && (bp < span.start || bp > span.end)
  }
  // clear of the edge itself, where nothing of the drawing is skipped
  const inside: Where = (refName, bp) => {
    const span = spans.get(refName)
    return !!span && bp > span.start && bp < span.end
  }
  const past = new Set<string>()
  let across = false
  for (const node of graph.nodes) {
    const span = isBackbone(node) && spans.get(node.stable.refName)
    if (isBackbone(node) && span) {
      const end = node.stable.start + node.length
      if (end <= span.start || node.stable.start >= span.end) {
        past.add(node.id)
      }
      across ||= node.stable.start < span.start || end > span.end
    }
  }

  const skips = new Map<string, PastEdge>()
  const footAt = new Map<string, AnchoredNode>()
  for (const node of graph.nodes) {
    if (isBackbone(node) && !past.has(node.id)) {
      const { refName, start } = node.stable
      footAt.set(`${refName} starts ${start}`, node)
      footAt.set(`${refName} ends ${start + node.length}`, node)
    }
  }
  const addSkip: AddSkip = (refName, span, inner, walks, passes) => {
    const towards = inner === span.start ? 'end' : 'start'
    const foot = footAt.get(
      `${refName} ${towards === 'end' ? 'ends' : 'starts'} ${inner}`,
    )
    if (foot) {
      const key = exitId(span)
      const held = skips.get(key) ?? {
        ...span,
        foot,
        towards,
        walks: new Set<string>(),
        passes: 0,
      }
      held.passes += passes
      for (const walk of walks) {
        held.walks.add(walk)
      }
      skips.set(key, held)
    }
  }
  statedSkips(graph, inside, out, (refName, span, inner, walk) => {
    addSkip(refName, span, inner, [walk], 1)
  })
  // the alleles drawn as the skips they are
  const left = new Set<string>()
  const over = new Map<string, SkipOver>()
  const addOver: AddOver = (span, passes, haplotypes) => {
    const key = exitId(span)
    const held = over.get(key) ?? { ...span, passes: 0, haplotypes: [] }
    held.passes += passes
    pushAll(held.haplotypes, haplotypes)
    over.set(key, held)
  }
  // with nothing folded, as a cut with walks is drawn here
  const read = cutOver(graph, spans)
  for (const { haplotypes, ...ends } of read ? statedOver(read) : []) {
    addOver(ends, haplotypes.size, [...haplotypes])
  }
  if (!across && skips.size === 0 && over.size === 0) {
    return graph
  }

  const { dropped, stubs, goesOn, landsPast, turnedOut } = linksAtEdge(
    graph,
    { spans, past, inside, out },
    skips,
    addSkip,
    addOver,
  )

  // with no walks to follow through it, an allele under `smallBp` in place of
  // more of the reference, up to past the edge, is drawn as the skip it is
  if (!graph.paths?.length) {
    for (const { allele, refName, inner, far, towards } of smallPastEdge(
      graph,
      { smallBp, inside, out },
    )) {
      const span = { start: Math.min(inner, far), end: Math.max(inner, far) }
      if ((towards === 'end') === far > inner) {
        addSkip(refName, span, inner, [], 1)
        left.add(allele)
      }
    }
  }

  const kept = keptNodes(graph, past, stubs, inside, out)
  for (const allele of left) {
    kept.delete(allele)
  }
  const turned = turnsStated(graph, turnedOut)
  const opened = [...skips.values()].map(skip =>
    openSkip(skip, !!graph.paths?.length),
  )
  const overAll = [...over.values()].map(skipOver)
  const cutBack = (node: GraphNode): GraphNode => {
    if (!isBackbone(node)) {
      return node
    }
    const span = spans.get(node.stable.refName)
    const from = node.stable.start
    const to = from + node.length
    const [start, end] = !span
      ? [from, to]
      : !past.has(node.id)
        ? [Math.max(from, span.start), Math.min(to, span.end)]
        : to <= span.start
          ? [Math.max(from, to - stubBp), to]
          : [from, Math.min(to, from + stubBp)]
    return start === from && end === to
      ? node
      : {
          ...node,
          length: end - start,
          stable: { ...node.stable, start },
          unclipped: node.unclipped ?? { start: from, length: node.length },
          ...(past.has(node.id) ? { pastEdge: true as const } : {}),
        }
  }
  const nodes = [
    ...graph.nodes.flatMap(node => {
      const side = goesOn.get(node.id)
      return !kept.has(node.id)
        ? []
        : !side
          ? [cutBack(node)]
          : [
              {
                ...node,
                continuesPastRead: side,
                landsPast: landsPast.get(node.id),
              },
            ]
    }),
    ...opened.map(({ node }) => node),
    ...overAll,
  ]
  const edges = [
    ...graph.edges.flatMap((edge, ei) => {
      const stated = turned.get(ei)
      return dropped.has(ei) || !kept.has(edge.from) || !kept.has(edge.to)
        ? []
        : [stated ? { ...edge, turned: stated } : edge]
    }),
    ...opened.map(({ edge }) => edge),
  ]
  const spanOf = spans.values().next().value!
  return {
    ...graph,
    nodes,
    edges,
    clippedTo: { start: spanOf.start, end: spanOf.end },
    ...(graph.paths
      ? {
          paths: recordsInside(
            graph,
            kept,
            past,
            skips,
            node => cutBack(node).length,
          ),
        }
      : {}),
    ...(graph.departures
      ? { departures: stepsRenumbered(graph.departures, graph.nodes, nodes) }
      : {}),
    ...(graph.gaps
      ? {
          gaps: graph.gaps.map(gap => ({
            ...gap,
            segments: gap.segments.map(segment => ({
              ...segment,
              nodes: segment.nodes.filter(id => kept.has(id)),
              reversed: segment.reversed.filter((_, i) =>
                kept.has(segment.nodes[i]!),
              ),
            })),
          })),
        }
      : {}),
  }
}

// Each allele of one node under a size, with one link to the reference inside
// and one past the edge: where the two land, and which way along the reference
// it leaves by the first
function smallPastEdge(
  graph: Graph,
  { smallBp, inside, out }: { smallBp: number; inside: Where; out: Where },
) {
  const byId = new Map(graph.nodes.map(node => [node.id, node]))
  const feet = new Map<
    string,
    { refName: string; bp: number; towards: 'start' | 'end' }[]
  >()
  const tied = new Set<string>()
  const lands = (
    allele: string,
    node: GraphNode,
    strand: GraphEdge['fromStrand'],
    leaving: boolean,
  ) => {
    if (isBackbone(node)) {
      pushTo(feet, allele, {
        refName: node.stable.refName,
        bp: footBp(node, strand, leaving),
        towards: readsAsReference(node, strand) === leaving ? 'end' : 'start',
      })
    } else {
      tied.add(allele)
    }
  }
  for (const { from: a, to: b, fromStrand, toStrand } of graph.edges) {
    const from = byId.get(a)
    const to = byId.get(b)
    if (from && to && !isBackbone(from)) {
      lands(a, to, toStrand, false)
    }
    if (from && to && !isBackbone(to)) {
      lands(b, from, fromStrand, true)
    }
  }
  return graph.nodes.flatMap(node => {
    const met = feet.get(node.id) ?? []
    const inner = met.find(foot => inside(foot.refName, foot.bp))
    const far = met.find(foot => out(foot.refName, foot.bp))
    return node.length < smallBp &&
      !node.placeholder &&
      !tied.has(node.id) &&
      met.length === 2 &&
      inner &&
      far &&
      inner.refName === far.refName &&
      inner.towards !== far.towards &&
      node.length < Math.abs(far.bp - inner.bp)
      ? [
          {
            allele: node.id,
            refName: inner.refName,
            inner: inner.bp,
            far: far.bp,
            towards: inner.towards,
          },
        ]
      : []
  })
}

// The nodes inside, the stubs, and what off the reference is joined to them. A
// component that meets the reference past the edge and nowhere clear of it is of
// the reference that is not drawn
function keptNodes(
  graph: Graph,
  past: ReadonlySet<string>,
  stubs: ReadonlySet<string>,
  inside: Where,
  out: Where,
) {
  const byId = new Map(graph.nodes.map(node => [node.id, node]))
  const near = new Map<string, Set<string>>()
  const met = new Set<string>()
  const cutFrom = new Set<string>()
  const meets = (allele: string, { stable }: AnchoredNode, bp: number) => {
    if (out(stable.refName, bp)) {
      cutFrom.add(allele)
    } else if (inside(stable.refName, bp)) {
      met.add(allele)
    }
  }
  for (const { from: a, to: b, fromStrand, toStrand } of graph.edges) {
    const from = byId.get(a)
    const to = byId.get(b)
    if (from && to) {
      const leaves = isBackbone(from)
      const arrives = isBackbone(to)
      if (!leaves && !arrives) {
        addTo(near, a, b)
        addTo(near, b, a)
      } else if (leaves && !arrives) {
        meets(b, from, footBp(from, fromStrand, true))
      } else if (arrives && !leaves) {
        meets(a, to, footBp(to, toStrand, false))
      }
    }
  }
  const reached = (seeds: ReadonlySet<string>) => {
    const seen = new Set(seeds)
    const queue = [...seeds]
    for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
      for (const next of near.get(id) ?? []) {
        if (!seen.has(next)) {
          seen.add(next)
          queue.push(next)
        }
      }
    }
    return seen
  }
  const holds = reached(met)
  const outside = reached(cutFrom)
  return new Set(
    graph.nodes
      .filter(({ id }) =>
        past.has(id) ? stubs.has(id) : holds.has(id) || !outside.has(id),
      )
      .map(node => node.id),
  )
}

// What each link of a stretch turned past the edge says of it, read off the
// graph whole: the drawing holds neither its far end nor all who read it
function turnsStated(graph: Graph, out: ReadonlySet<number>) {
  const stated = new Map<number, NonNullable<GraphEdge['turned']>>()
  if (out.size > 0) {
    const readers = graph.paths?.length ? backwardsReaders(graph) : undefined
    const lengths = stretchLengths(graph)
    for (const { start, end, links, skips } of turnedStretches(graph)) {
      if (links.some(ei => out.has(ei))) {
        for (const ei of links) {
          const skip = skips.find(s => s.ei === ei)
          const haplotypes = readers?.get(ei)
          stated.set(ei, {
            start,
            end,
            ...(skip ? { skips: { start: skip.start, end: skip.end } } : {}),
            ...(haplotypes === undefined ? {} : { haplotypes }),
            ...(lengths.has(ei) ? {} : { unmeasured: true as const }),
          })
        }
      }
    }
  }
  return stated
}

// Each walk as the records of it inside, a stretch past the edge between two
// of them, each run on into the skip it leaves or comes back by. `drawnBp` is
// how much of a node is drawn: a stub is less of it than the walk steps
function recordsInside(
  graph: Graph,
  kept: ReadonlySet<string>,
  past: ReadonlySet<string>,
  skips: ReadonlyMap<string, PastEdge>,
  drawnBp: (node: GraphNode) => number,
) {
  const paths = graph.paths ?? []
  const byId = new Map(graph.nodes.map(node => [node.id, node]))
  const lengthOf = (id: string) => byId.get(id)?.length ?? 0
  const cutOff = (id: string) => {
    const node = byId.get(id)
    return node ? node.length - drawnBp(node) : 0
  }
  const footOf = new Map<string, string>()
  for (const [id, { walks, foot, towards }] of skips) {
    for (const walk of walks) {
      footOf.set(`${walk} ${foot.id} ${towards}`, id)
    }
  }
  const visits = graph.pathVisits
  const at = visits && stepVisits(visits, paths, id => byId.get(id)?.name)
  return paths.flatMap((path, p): GraphPath[] => {
    const { nodeIds, refStarts, trimmedBefore, trimmedAfter } = path
    // the skip a record runs on into from step `i`, after it or before it
    const skipBeside = (i: number, after: boolean) => {
      const node = byId.get(nodeIds[i]!)
      const visit = at?.[p]?.[i] ?? -1
      const strand =
        visits && visit >= 0 ? visits.strand(visit) : ownStrand(nodeIds[i]!)
      return node && isBackbone(node)
        ? footOf.get(
            `${pathWalk(visits, path)} ${node.id} ${readsAsReference(node, strand) === after ? 'end' : 'start'}`,
          )
        : undefined
    }
    const stretches: { first: number; last: number }[] = []
    nodeIds.forEach((id, i) => {
      const last = stretches.at(-1)
      if (kept.has(id) && last?.last === i - 1) {
        last.last = i
      } else if (kept.has(id)) {
        stretches.push({ first: i, last: i })
      }
    })
    // one of stubs alone is a pass of what is not drawn
    const records = stretches
      .filter(({ first, last }) =>
        nodeIds.slice(first, last + 1).some(id => !past.has(id)),
      )
      .map(({ first, last }) => ({
        first,
        last,
        before: skipBeside(first, false),
        after: skipBeside(last, true),
      }))
    const untouched =
      nodeIds.every(id => kept.has(id) && cutOff(id) === 0) &&
      records.every(({ before, after }) => !before && !after)
    if (untouched || records.length === 0) {
      return [
        untouched
          ? path
          : {
              ...path,
              nodeIds: [],
              ...(refStarts ? { refStarts: new Float64Array(0) } : {}),
            },
      ]
    }
    const origin = path.start ?? pathOrigin(path.name).start
    const bpBefore = [0]
    for (const id of nodeIds) {
      bpBefore.push(bpBefore.at(-1)! + lengthOf(id))
    }
    const total = bpBefore.at(-1)!
    return records.map(({ first, last, before, after }, k) => {
      const ids = [
        ...(before ? [before] : []),
        ...nodeIds.slice(first, last + 1),
        ...(after ? [after] : []),
      ]
      // a record of more than a stub, so its two ends are two steps
      const from = bpBefore[first]! + cutOff(nodeIds[first]!)
      const to = bpBefore[last + 1]! - cutOff(nodeIds[last]!)
      const start = origin + (path.readsFromEnd ? total - to : from)
      const previous = k > 0 ? bpBefore[records[k - 1]!.last + 1]! : undefined
      const next = records[k + 1] && bpBefore[records[k + 1]!.first]!
      return {
        ...path,
        nodeIds: ids,
        start,
        ...(path.end === undefined ? {} : { end: start + to - from }),
        ...(trimmedBefore === undefined
          ? {}
          : { trimmedBefore: from - (previous ?? -trimmedBefore) }),
        ...(trimmedAfter === undefined
          ? {}
          : { trimmedAfter: (next ?? total + trimmedAfter) - to }),
        ...(refStarts
          ? {
              refStarts: withSkipSteps(
                refStarts.subarray(first, last + 1),
                !!before,
                ids.length,
              ),
            }
          : {}),
      }
    })
  })
}

// where a record's steps lie on the reference, a skip's at neither end
function withSkipSteps(steps: Float64Array, before: boolean, count: number) {
  const out = new Float64Array(count).fill(Number.NaN)
  out.set(steps, before ? 1 : 0)
  return out
}

function stepsRenumbered(
  table: DepartureTable,
  before: readonly GraphNode[],
  after: readonly GraphNode[],
): DepartureTable {
  const indexAfter = new Map(after.map((node, i) => [node.id, i]))
  return {
    ...table,
    steps: Int32Array.from(
      table.steps,
      index => indexAfter.get(before[index]?.id ?? '') ?? -1,
    ),
  }
}

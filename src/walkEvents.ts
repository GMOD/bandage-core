import { isBackbone } from './anchoredNodes'
import { deletionEdges } from './deletionEdges'
import { groupDigits } from './graphLabels'
import { regionLabel } from './hoverText'
import { referenceChanges } from './levelOfDetail'
import { panSNContig } from './pansn'
import { partitionPoint } from './util/partitionPoint'

import type { Graph, GraphEdge, GraphNode } from './types'

/**
 * A row of a gfa-to-tabix events file (its docs/events-format.md): a place
 * haplotypes leave a reference sequence and rejoin it, the way round with
 * the lesser `leavePos`, as @gmod/gfa-tabix's `getEvents` gives it.
 * Breakpoints are boundaries between bases, as a BED `start` and `end` are
 *
 * @category Figures
 */
export interface WalkEventRow {
  readonly leavePos: number
  readonly leaveStrand: '+' | '-'
  readonly rejoinPos: number
  readonly rejoinStrand: '+' | '-'
  readonly ownBp: number
  readonly missingBp: number
  readonly haps: readonly number[]
  readonly times?: readonly number[]
}

/**
 * A reference sequence's rows from an events file: `refName` is the walk
 * file's name for it, which the graph's backbone nodes state, `cover` its
 * runs of tiles with the haplotypes stepping the reference, and `holes` the
 * stretches no line of the reference covers
 *
 * @category Figures
 */
export interface WalkEvents {
  refName: string
  events: readonly WalkEventRow[]
  cover: readonly {
    readonly start: number
    readonly end: number
    readonly haps: readonly number[]
  }[]
  holes?: readonly { start: number; end: number }[]
}

/**
 * What a walk-event mark draws: the events rows with one pair of ends on
 * `refName`, all `+ +`, drawn as one link from `leavePos` to `rejoinPos`
 * where their own sequence is under the bound, else as one node of their own
 * sequence. `haplotypes` counts each haplotype once, however many of the rows
 * or times it takes; `ownBp` is the least and most own sequence of the rows
 *
 * @category Figures
 */
export interface WalkEventMark {
  refName: string
  leavePos: number
  rejoinPos: number
  kind: 'link' | 'node'
  haplotypes: number
  ownBp: { least: number; most: number }
  rows: readonly WalkEventRow[]
}

/**
 * The px of the view a change is drawn from on a cut of a coarse tier: about
 * the bp the drawing folds the tier's own sites under there, 371 to 456 kb
 * across six 10 Mb views of the hosted HPRC tier, so a change of the walks is
 * drawn where an allele of the tier of its size would be
 *
 * @category Figures
 */
export const WALK_EVENT_PX = 60

/**
 * The least size walkEventMarks draws at a view of `bpPerPx`
 *
 * @category Figures
 */
export const walkEventBoundBp = (bpPerPx: number) =>
  Math.round(WALK_EVENT_PX * bpPerPx)

export interface WalkEventOptions {
  // the least size a row is drawn at, the view's bound: an events row's size
  // is the larger of its own sequence and the reference between its ends
  boundBp: number
  // the stretch of the reference both ends must lie in
  start?: number
  end?: number
  // stretches of the reference where the drawing already shows a change: no
  // mark is drawn over one
  taken?: readonly { start: number; end: number }[]
  // the bp of one px of the view: withWalkEvents draws an end that close to
  // a node's end, or to another end, at it
  snapBp?: number
}

const bpBetween = (holes: WalkEvents['holes'], start: number, end: number) =>
  (holes ?? []).reduce(
    (sum, hole) =>
      sum + Math.max(0, Math.min(end, hole.end) - Math.max(start, hole.start)),
    0,
  )

// The bp of [start, end) no cover row with a haplotype runs over
function uncoveredBp(cover: WalkEvents['cover'], start: number, end: number) {
  let covered = 0
  for (const row of cover) {
    if (row.haps.length > 0 && row.start < end && row.end > start) {
      covered += Math.min(end, row.end) - Math.max(start, row.start)
    }
  }
  return end - start - covered
}

const sizeOf = (row: WalkEventRow, holes: WalkEvents['holes']) =>
  Math.max(
    row.ownBp - row.missingBp,
    row.rejoinPos -
      row.leavePos -
      bpBetween(holes, row.leavePos, row.rejoinPos),
  )

// The haplotypes of a row that step no reference node in a tile wholly
// between its ends, as the cover rows say: one that does holds the reference
// there too, on another line or a second pass, so does not skip it. At
// chr14:105.59-106.13 Mb HG00733#1's row skips 540 kb, and HPRC's raw VCF
// calls the haplotype REF at 10,760 sites inside, from its other contig
function skippers(cover: WalkEvents['cover'], row: WalkEventRow) {
  const inside = new Set<number>()
  for (const tiles of cover) {
    if (tiles.start >= row.leavePos && tiles.end <= row.rejoinPos) {
      for (const h of tiles.haps) {
        inside.add(h)
      }
    }
  }
  if (inside.size === 0) {
    return row
  }
  const haps: number[] = []
  const times: number[] = []
  row.haps.forEach((h, i) => {
    if (!inside.has(h)) {
      haps.push(h)
      times.push(row.times?.[i] ?? 1)
    }
  })
  return { ...row, haps, ...(row.times ? { times } : {}) }
}

/**
 * The most marks drawn where their spans overlap: past it none of them is.
 * Where breakpoints differ from haplotype to haplotype, as in IGH, IGL and
 * the LCR22s, rows with the same ends are each one or a few haplotypes, and
 * their marks lay dozens of arcs over one stretch that no reader can follow.
 * HPRC's raw VCF holds no record over the spans of IGH's 29 marks at chr14
 * 97-107 Mb, nor of the 13 at chr22 18.19-18.87 Mb
 *
 * @category Figures
 */
export const WALK_EVENT_CLUSTER = 4

/**
 * The marks a coarse cut draws from a sequence's events: each `+ +` row of
 * `boundBp` or more, with no sequence the graph lacks (`missingBp` 0), less
 * than half of the reference between its ends uncovered by the walks (no
 * cover row with a haplotype over it), and both ends between `start` and
 * `end`, for its haplotypes that step no reference between its ends (a cover
 * row wholly inside), and over no stretch `taken`, where the drawing already
 * shows a change. Rows with the same ends share one mark, a link where
 * their own sequence is under `boundBp` and a node where it is not; rows of
 * both kinds at one pair of ends are two marks. Where more than
 * WALK_EVENT_CLUSTER marks overlap, none of them is drawn. A strand switch, a
 * jump back (`- -`), sequence the graph lacks and a change across unaligned
 * reference are left out: each needs a drawing of its own
 *
 * @category Figures
 */
export function walkEventMarks(
  events: WalkEvents,
  { boundBp, start = -Infinity, end = Infinity, taken = [] }: WalkEventOptions,
): WalkEventMark[] {
  const groups = new Map<string, WalkEventRow[]>()
  for (const given of events.events) {
    const span = given.rejoinPos - given.leavePos
    const row =
      given.leaveStrand === '+' &&
      given.rejoinStrand === '+' &&
      given.missingBp === 0 &&
      span >= 0 &&
      given.leavePos >= start &&
      given.rejoinPos <= end &&
      sizeOf(given, events.holes) >= boundBp &&
      2 * uncoveredBp(events.cover, given.leavePos, given.rejoinPos) <
        Math.max(span, 1)
        ? skippers(events.cover, given)
        : undefined
    if (
      row &&
      row.haps.length > 0 &&
      !taken.some(t => t.start <= row.rejoinPos && t.end >= row.leavePos)
    ) {
      const kind = row.ownBp >= boundBp ? 'node' : 'link'
      const key = `${row.leavePos}:${row.rejoinPos}:${kind}`
      const rows = groups.get(key) ?? []
      rows.push(row)
      groups.set(key, rows)
    }
  }
  const sorted = [...groups.values()].sort(
    ([a], [b]) =>
      a!.leavePos - b!.leavePos ||
      a!.rejoinPos - b!.rejoinPos ||
      a!.ownBp - b!.ownBp,
  )
  const marks = sorted.map(rows => {
    const [first] = rows
    const haplotypes = new Set(rows.flatMap(row => row.haps))
    let least = Infinity
    let most = -Infinity
    for (const row of rows) {
      least = Math.min(least, row.ownBp)
      most = Math.max(most, row.ownBp)
    }
    return {
      refName: events.refName,
      leavePos: first!.leavePos,
      rejoinPos: first!.rejoinPos,
      kind: first!.ownBp >= boundBp ? ('node' as const) : ('link' as const),
      haplotypes: haplotypes.size,
      ownBp: { least, most },
      rows,
    }
  })
  return uncrowded(marks)
}

// The marks of each run of overlapping spans that holds no more than
// WALK_EVENT_CLUSTER of them
function uncrowded(marks: WalkEventMark[]) {
  const kept: WalkEventMark[] = []
  let run: WalkEventMark[] = []
  let reach = -Infinity
  const close = () => {
    if (run.length <= WALK_EVENT_CLUSTER) {
      for (const mark of run) {
        kept.push(mark)
      }
    }
    run = []
    reach = -Infinity
  }
  for (const mark of marks) {
    if (run.length > 0 && mark.leavePos >= reach) {
      close()
    }
    run.push(mark)
    reach = Math.max(reach, mark.rejoinPos)
  }
  close()
  return kept
}

// The own bp a node mark is drawn as long as: its rows' median, each row
// weighted by its haplotypes
function drawnOwnBp(mark: WalkEventMark) {
  const sorted = mark.rows
    .map(row => [row.ownBp, row.haps.length] as const)
    .sort((a, b) => a[0] - b[0])
  const total = sorted.reduce((sum, [, n]) => sum + n, 0)
  let acc = 0
  for (const [bp, n] of sorted) {
    acc += n
    if (2 * acc >= total) {
      return bp
    }
  }
  return mark.ownBp.most
}

interface Piece {
  id: string
  start: number
  end: number
}

// Where a piece of a backbone node clipToWindow cut back lies in full: the
// piece at a clipped end reaches as far as the node does, and a piece the
// clip left whole has none
function piecesClipped(
  unclipped: { start: number; length: number },
  start: number,
  end: number,
  piece: Piece,
) {
  const from = piece.start === start ? unclipped.start : piece.start
  const to = piece.end === end ? unclipped.start + unclipped.length : piece.end
  return from === piece.start && to === piece.end
    ? undefined
    : { start: from, length: to - from }
}

// The id of a reference node's piece from `start` on, its first keeping the
// node's own
const pieceId = (node: GraphNode, start: number) =>
  start === node.stable!.start ? node.id : `${node.id}@${start}`

// The share of the marks' bound from which a change of the tier itself may be
// drawn: the drawing folds the tier's sites under 52 to 61 px of the view
// across six 10 Mb views of the hosted HPRC tier, against the marks' 60
const SHOWN_SHARE = 5 / 6

/**
 * Where the drawing of a cut already shows a change of the reference that
 * `boundBp` would draw a mark over: each skip and each component off the
 * reference of the bound's SHOWN_SHARE or more, as the fold measures it, and
 * each one the drawing never folds (a site a route can read part of twice, a
 * component no fold takes), by the reference its links meet on `refName`
 *
 * @category Figures
 */
export function drawnChanges(graph: Graph, refName: string, boundBp: number) {
  const deletions = new Map(
    deletionEdges(graph).map(d => [d.edgeIndex, d.bypassed] as const),
  )
  return referenceChanges(graph, deletions).filter(
    change =>
      change.refNames.includes(refName) &&
      (!change.foldable || change.bp >= SHOWN_SHARE * boundBp),
  )
}

// Where each end of the marks is drawn: at a backbone node's end within
// `snapBp` of it, else, among ends within `snapBp` of each other, at the one
// most haplotypes take, so no piece of the reference is cut shorter than a px
function snappedEnds(
  marks: readonly WalkEventMark[],
  boundaries: readonly number[],
  snapBp: number,
) {
  const weight = new Map<number, number>()
  for (const mark of marks) {
    for (const pos of new Set([mark.leavePos, mark.rejoinPos])) {
      weight.set(pos, (weight.get(pos) ?? 0) + mark.haplotypes)
    }
  }
  const at = new Map<number, number>()
  const loose: number[] = []
  for (const pos of [...weight.keys()].sort((a, b) => a - b)) {
    const i = partitionPoint(boundaries.length, k => boundaries[k]! < pos)
    const near = [boundaries[i - 1], boundaries[i]]
      .filter((b): b is number => b !== undefined && Math.abs(b - pos) < snapBp)
      .sort((a, b) => Math.abs(a - pos) - Math.abs(b - pos))[0]
    if (near === undefined) {
      loose.push(pos)
    } else {
      at.set(pos, near)
    }
  }
  let run: number[] = []
  const close = () => {
    let best = run[0]!
    for (const pos of run) {
      if (weight.get(pos)! > weight.get(best)!) {
        best = pos
      }
    }
    for (const pos of run) {
      at.set(pos, best)
    }
    run = []
  }
  for (const pos of loose) {
    if (run.length > 0 && pos - run[0]! >= snapBp) {
      close()
    }
    run.push(pos)
  }
  if (run.length > 0) {
    close()
  }
  return at
}

/**
 * `graph`, a cut of a coarse tier, with the marks walkEventMarks gives for
 * `events` drawn on it, none over a change the drawing already shows
 * (drawnChanges, where `taken` names none): each backbone node an end falls
 * inside is cut there into pieces joined end to end, and each mark is a link
 * from the piece ending at its leave to the piece starting where it rejoins,
 * or a node of its own sequence between them. An end within `snapBp` of a
 * node's end, or of another end, is drawn there, the mark keeping its own
 * breakpoints. A mark whose end lies on no backbone node of `events.refName`
 * is not drawn; a node clipToWindow cut back keeps where it lies in full on
 * the pieces at its clipped ends. Its nodes and links carry `walkEvent`.
 * Where no mark is drawn the graph is returned as it was
 *
 * @category Figures
 */
export function withWalkEvents(
  graph: Graph,
  events: WalkEvents,
  options: WalkEventOptions,
): Graph {
  const backbone = graph.nodes
    .filter(
      node =>
        isBackbone(node) &&
        !node.placeholder &&
        node.stable.refName === events.refName,
    )
    .sort((a, b) => a.stable!.start - b.stable!.start)
  // the backbone node holding a breakpoint, and whether it must be cut there:
  // a breakpoint at a node's end needs the node after it to start there, and
  // one at its start the node before it to end there
  const nodeAt = (pos: number, side: 'leave' | 'rejoin') => {
    for (const node of backbone) {
      const s = node.stable!.start
      const e = s + node.length
      if (s < pos && pos < e) {
        return node
      }
      if (side === 'leave' ? e === pos : s === pos) {
        return node
      }
    }
    return undefined
  }
  const chosen = walkEventMarks(events, {
    ...options,
    taken:
      options.taken ?? drawnChanges(graph, events.refName, options.boundBp),
  })
  const boundaries = [
    ...new Set(
      backbone.flatMap(node => [
        node.stable!.start,
        node.stable!.start + node.length,
      ]),
    ),
  ].sort((a, b) => a - b)
  const snapped = snappedEnds(chosen, boundaries, options.snapBp ?? 0)
  const drawn = chosen.flatMap(mark => {
    const leave = snapped.get(mark.leavePos)!
    const rejoin = snapped.get(mark.rejoinPos)!
    return rejoin >= leave &&
      (mark.kind === 'node' || rejoin > leave) &&
      nodeAt(leave, 'leave') !== undefined &&
      nodeAt(rejoin, 'rejoin') !== undefined
      ? [{ mark, leave, rejoin }]
      : []
  })
  if (drawn.length === 0) {
    return graph
  }
  const cuts = new Map<string, Set<number>>()
  for (const { leave, rejoin } of drawn) {
    for (const pos of [leave, rejoin]) {
      for (const side of ['leave', 'rejoin'] as const) {
        const node = nodeAt(pos, side)
        const s = node?.stable!.start ?? pos
        if (node && s < pos && pos < s + node.length) {
          const at = cuts.get(node.id) ?? new Set()
          at.add(pos)
          cuts.set(node.id, at)
        }
      }
    }
  }
  const pieces = new Map<string, Piece[]>()
  const nodes: GraphNode[] = []
  const reference: GraphEdge[] = []
  for (const node of graph.nodes) {
    const at = cuts.get(node.id)
    if (!at) {
      nodes.push(node)
      continue
    }
    const s = node.stable!.start
    const bounds = [s, ...[...at].sort((a, b) => a - b), s + node.length]
    const cut: Piece[] = []
    for (let i = 0; i + 1 < bounds.length; i++) {
      const piece = {
        id: pieceId(node, bounds[i]!),
        start: bounds[i]!,
        end: bounds[i + 1]!,
      }
      cut.push(piece)
      const { unclipped, ...whole } = node
      const piecesUnclipped =
        unclipped && piecesClipped(unclipped, s, s + node.length, piece)
      nodes.push({
        ...whole,
        id: piece.id,
        length: piece.end - piece.start,
        stable: { ...node.stable!, start: piece.start },
        ...(piecesUnclipped ? { unclipped: piecesUnclipped } : {}),
        cutFrom: { id: node.id, start: s },
      })
      const before = cut.at(-2)
      if (before) {
        reference.push({
          from: before.id,
          fromStrand: '+',
          to: piece.id,
          toStrand: '+',
        })
      }
    }
    pieces.set(node.id, cut)
  }
  // a link at a cut node meets the piece holding the end it reads
  const endPiece = (
    id: string,
    strand: '+' | '-' | undefined,
    atEnd: boolean,
  ) => {
    const cut = pieces.get(id)
    return !cut ? id : (strand === '-') !== atEnd ? cut.at(-1)!.id : cut[0]!.id
  }
  const edges = graph.edges.map(edge =>
    pieces.has(edge.from) || pieces.has(edge.to)
      ? {
          ...edge,
          from: endPiece(edge.from, edge.fromStrand, true),
          to: endPiece(edge.to, edge.toStrand, false),
        }
      : edge,
  )
  // the piece of the backbone ending at `pos`, or starting there
  const pieceAt = (pos: number, side: 'leave' | 'rejoin') => {
    const node = nodeAt(pos, side)!
    const cut = pieces.get(node.id)
    return !cut
      ? node.id
      : cut.find(p => (side === 'leave' ? p.end === pos : p.start === pos))!.id
  }
  const byId = new Map(nodes.map(node => [node.id, node]))
  for (const { mark, leave, rejoin } of drawn) {
    const from = pieceAt(leave, 'leave')
    const to = pieceAt(rejoin, 'rejoin')
    if (mark.kind === 'link') {
      edges.push({
        from,
        fromStrand: '+',
        to,
        toStrand: '+',
        walkEvent: mark,
      })
    } else {
      const id = `walk-event:${mark.refName}:${mark.leavePos}-${mark.rejoinPos}`
      nodes.push({
        id,
        name: id,
        length: drawnOwnBp(mark),
        // as deep as the reference it leaves, as a tier's own allele is
        depth: byId.get(from)?.depth ?? 1,
        walkEvent: mark,
      })
      edges.push(
        { from, fromStrand: '+', to: id, toStrand: '+', walkEvent: mark },
        { from: id, fromStrand: '+', to, toStrand: '+', walkEvent: mark },
      )
    }
  }
  return {
    ...graph,
    nodes,
    edges: [...edges, ...reference],
    walkEventsOn: graph,
  }
}

const haplotypesText = (n: number) =>
  `${groupDigits(n)} haplotype${n === 1 ? '' : 's'}`

const bpRange = ({ least, most }: { least: number; most: number }) =>
  least === most
    ? `${groupDigits(least)} bp`
    : `${groupDigits(least)} to ${groupDigits(most)} bp`

// where a hover says a walk-event mark is read from
const SOURCE_LINE = 'from the walk files'

/**
 * What a hover over a walk-event mark says: how many haplotypes take it, how
 * much sequence of their own they have there and what of `reference` it
 * stands in place of, where, as their breakpoints are, and that it is read
 * from the walk files
 *
 * @category Figures
 */
export function walkEventLines(mark: WalkEventMark, reference: string) {
  const span = mark.rejoinPos - mark.leavePos
  const where = regionLabel({
    refName: panSNContig(mark.refName),
    start: mark.leavePos,
    end: mark.rejoinPos,
  })
  const own = mark.ownBp.most > 0 ? bpRange(mark.ownBp) : undefined
  return span === 0
    ? [
        `${haplotypesText(mark.haplotypes)} with ${own} of their own`,
        `between ${groupDigits(mark.leavePos)} and ${groupDigits(mark.leavePos + 1)} of ${reference}`,
        SOURCE_LINE,
      ]
    : [
        own
          ? `${haplotypesText(mark.haplotypes)} with ${own} of their own`
          : `${haplotypesText(mark.haplotypes)} skip it`,
        `in place of ${groupDigits(span)} bp of ${reference}, ${where}`,
        SOURCE_LINE,
      ]
}

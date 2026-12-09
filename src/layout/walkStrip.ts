import { el, elOf } from '../el'
import { haplotypeNamed } from '../grammar/unmatched.ts'
import { LABEL_CHAR_PX } from '../overlayLabels'
import { pathOrigin, stepsAlongContig } from '../pathAnchoring'
import { partitionPoint } from '../util/partitionPoint'
import {
  barEnd,
  boxesGenes,
  genesOnRow,
  placeRowGenes,
  rowPitch,
  rowSpan,
} from './walkRowDraw'
import { READOUT_ROOM, longestBar } from './walkRowLayout'
import { sharedRowOrder } from './walkRowLinks'
import { alongRow, contigAlong, filterSamples, walkRows } from './walkRows'

import type { GeneModel } from '../genes/genePins'
import type { GraphSpec } from '../grammar/spec'
import type { LayoutMode } from '../layoutModes'
import type { Graph, GraphNode } from '../types'
import type { GeneGaps, RowGene, WalkRowsFrame } from './walkRowDraw'
import type { WalkRow, WalkRows } from './walkRows'

export { LABELLED_ROW_PX } from './walkRowDraw'

// Walk rows as a strip under a node layout, linked to it: a node's visits as
// ticks on each bar, and the node under a point on a bar. Rows are small
// multiples of one mapping, x the walk's own bp and colour whether it runs on
// the reference's path, so the strip shows every row and sizes them to fit,
// down to a dense overview, rather than asking which to show.

// Whether the strip of walk rows sits under the drawing: asked for by the
// spec's rows.show, under a layout that draws nodes, not while a tube map or
// walk rows are already on screen, for a graph with walks, and not while a
// bubble is popped — the popped graph is a few segments of one bubble, which
// no walk reads as a row. A hosted view has no room under the drawing for it.
export function walkStripApplies(o: {
  rows: GraphSpec['rows']
  mode: Pick<LayoutMode, 'drawsNodes'>
  // a tube map or walk rows already drawing in place of nodes
  drawsPicture?: boolean
  popped?: boolean
  walks: number
  // the view is embedded in a host rather than standing alone
  host?: boolean
}) {
  return (
    o.rows?.show === true &&
    o.mode.drawsNodes &&
    !o.drawsPicture &&
    !o.popped &&
    !o.host &&
    o.walks > 1
  )
}

interface StripSpec {
  rows?: GraphSpec['rows']
  data?: { haplotypes?: readonly string[] }
  walks?: readonly { name: string }[]
}

// rows.kept's samples or sample#haplotypes in its order, `lifted` standing
// for the lifted walks' haplotypes, and else data.haplotypes'
function keptRows(spec: StripSpec) {
  const kept = spec.rows?.kept ?? []
  const lifted = (spec.walks ?? []).map(walk => haplotypeNamed(walk.name))
  return kept.length > 0
    ? kept.flatMap(name =>
        name === 'lifted' ? lifted : [haplotypeNamed(name)],
      )
    : spec.data?.haplotypes?.map(haplotypeNamed)
}

// rows.sort shared: each row under the one it shares the most sequence with
function sharedOrder<R extends WalkRow>(reference: R, rows: readonly R[]) {
  const all = [reference, ...rows]
  return sharedRowOrder(all).flatMap(i => (i > 0 ? [all[i]!] : []))
}

// The strip a spec's rows.show asks for, read off the graph: the rows
// rows.kept keeps, in rows.sort's order, the reference row boxing `genes`
export function specWalkStrip(
  graph: Graph,
  spec: StripSpec,
  region: { start: number; end: number } | undefined,
  genes: GeneModel[],
) {
  const rowSpec = spec.rows
  const compared =
    rowSpec?.ribbons?.show === true ||
    rowSpec?.blocks?.show === true ||
    rowSpec?.sort === 'shared'
  const bars = rowSpec?.show
    ? walkRows(graph, region, undefined, compared ? { visits: true } : {})
    : undefined
  const kept = bars && filterSamples(bars.rows, keptRows(spec))
  const rows = bars &&
    kept && {
      ...bars,
      rows:
        rowSpec?.sort === 'shared' ? sharedOrder(bars.reference, kept) : kept,
    }
  const rowGenes =
    rows && genes.length > 0
      ? placeRowGenes(
          [rows.reference],
          new Map([[rows.reference.name, genesOnRow(rows.reference, genes)]]),
        )
      : undefined
  return (
    rows && {
      rows,
      rowGenes,
      rowGeneGaps: rowGenes && { untracked: rows.rows.length, unread: 0 },
    }
  )
}

// Whether a GBZ cut must follow every snarl a walk leaves the window by, so
// the walks come back whole: walk rows measure them, and so does the strip.
//
// Read before the layout exists, so it asks what the chosen mode and the
// settings say rather than what is drawn. It stays coarser than
// `walkStripApplies` for that reason, and because changing the answer re-cuts:
// the strip switch left on under a tube map keeps the cut it already has
// rather than fetching the window again on the way back to a node layout.
// Measured on six HPRC windows (KIV-2, C4, CFH, MHC class II, MICB), the
// heavier cut returned exactly the same graph as the lighter one — the 1 kb
// of context around a window already carries the snarls that straddle it — so
// what this saves is the re-cut, not the nodes.
export function cutsWholeWalks(
  mode: Pick<LayoutMode, 'wholeWalks'>,
  o: { rows: GraphSpec['rows']; host?: boolean },
) {
  return mode.wholeWalks || (o.rows?.show === true && !o.host)
}

const PAD_PX = 6
// the most height the strip takes, its rows shrinking to fit
export const WALK_STRIP_CEILING_PX = 260
const LABEL_FONT_PX = 11
const MIN_ROW_PX = 3
const MARK_INK = '#111'
const TICK_PX = 3

export interface StripMark {
  row: string
  start: number
  bp: number
}

// Where each row's walk passes `node`, as offsets along its bar: once per
// visit, so a walk through a collapsed repeat gets a tick per pass
export function stripMarks(graph: Graph, rows: WalkRow[], node: GraphNode) {
  const visits = graph.pathVisits?.get(node.name) ?? []
  const marks: StripMark[] = []
  for (const row of rows) {
    const along = row.along
    if (!along) {
      continue
    }
    const path = pathOrigin(row.name).name
    for (const v of visits) {
      if (v.path !== path) {
        continue
      }
      const { start, end } = alongRow(along, v.start, v.start + node.length)
      if (end > 0 && start < barEnd(row)) {
        marks.push({ row: row.name, start, bp: end - start })
      }
    }
  }
  return marks
}

interface Spans {
  ids: string[]
  starts: number[]
  ends: number[]
}

const spanCache = new WeakMap<Graph, Map<string, Spans | undefined>>()

// A walk's node steps at their contig positions, in contig order; undefined
// where a piece states no start
function spansOf(graph: Graph, name: string) {
  let byName = spanCache.get(graph)
  if (!byName) {
    byName = new Map()
    spanCache.set(graph, byName)
  }
  if (byName.has(name)) {
    return byName.get(name)
  }
  const lengthOf = new Map(graph.nodes.map(n => [n.id, n.length]))
  const origin = pathOrigin(name).name
  const pieces = (graph.paths ?? []).filter(
    p => pathOrigin(p.name).name === origin,
  )
  let spans: Spans | undefined
  if (pieces.every(p => p.start !== undefined)) {
    spans = { ids: [], starts: [], ends: [] }
    for (const piece of [...pieces].sort((a, b) => a.start! - b.start!)) {
      const length = (id: string) => lengthOf.get(id) ?? 0
      for (const { id, start } of stepsAlongContig(
        piece,
        length,
        piece.start!,
      )) {
        spans.ids.push(id)
        spans.starts.push(start)
        spans.ends.push(start + length(id))
      }
    }
  }
  byName.set(name, spans)
  return spans
}

// The node under a point on a row's bar, `offset` bp from its left end: of the
// nodes within half a pixel either side, the longest, so a pointer at 100 bp a
// pixel still lands on something that draws
export function segmentAt(
  graph: Graph,
  row: WalkRow,
  offset: number,
  pxPerBp: number,
) {
  const frame = row.along
  const spans = frame && spansOf(graph, row.name)
  const along = frame ? contigAlong(frame, offset) : -1
  if (!frame || !spans || along < 0 || along > row.bp) {
    return undefined
  }
  const at = frame.start + along
  const tol = 0.5 / pxPerBp
  const bar = rowSpan(frame, row.bp)
  const from = Math.max(at - tol, bar.start)
  const to = Math.min(at + tol, bar.end)
  const lo = partitionPoint(spans.starts.length, i => spans.ends[i]! <= from)
  let best: string | undefined
  let bestLen = -1
  let bestHolds = false
  for (let i = lo; i < spans.starts.length && spans.starts[i]! < to; i++) {
    const len = spans.ends[i]! - spans.starts[i]!
    const holds = spans.starts[i]! <= at && at < spans.ends[i]!
    if (len > bestLen || (len === bestLen && holds && !bestHolds)) {
      bestLen = len
      best = spans.ids[i]
      bestHolds = holds
    }
  }
  return best
}

export interface StripFrame extends WalkRowsFrame {
  rowPx: number
  barPx: number
  readouts: boolean
  // whether rows are tall enough to carry their labels, and to box genes
  labelled: boolean
  boxesGenes: boolean
}

// The strip's frame: every row, the reference's first, at the pitch that fits
// `maxHeight`, from the walk-rows layout's own down to MIN_ROW_PX, and x fitted
// so the longest bar and its readout fill the width past the label column,
// which by default fits the longest label
export function walkStripFrame(
  bars: WalkRows,
  o: { width: number; maxHeight?: number; labelPx?: number },
): StripFrame {
  const maxHeight = o.maxHeight ?? WALK_STRIP_CEILING_PX
  const labelPx =
    o.labelPx ??
    bars.rows.reduce(
      (most, r) => Math.max(most, r.label.length),
      bars.reference.label.length,
    ) *
      LABEL_CHAR_PX +
      16
  const count = bars.rows.length + 1
  const { rowPx, barPx, labelled, readouts } = rowPitch(
    count,
    maxHeight - 2 * PAD_PX,
    MIN_ROW_PX,
  )
  const longest = Math.max(longestBar(bars), 1)
  const left = labelled ? labelPx : PAD_PX
  const usable = Math.max(1, o.width - left - PAD_PX)
  const scaleX = usable / (longest * (readouts ? READOUT_ROOM : 1))
  return {
    scaleX,
    scaleY: 1,
    translateX: left - bars.origin * scaleX,
    translateY: PAD_PX + rowPx / 2,
    width: o.width,
    height: count * rowPx + 2 * PAD_PX,
    rowPx,
    barPx,
    readouts,
    labelled,
    boxesGenes: boxesGenes(rowPx, barPx),
  }
}

// The row under a pane point of the strip, as its index among the reference
// row and the rows below it, and its bar offset, where the point is on its bar
export function stripRowAt(
  bars: WalkRows,
  frame: StripFrame,
  x: number,
  y: number,
) {
  const i = Math.round((y - frame.translateY) / frame.rowPx)
  const row = [bars.reference, ...bars.rows][i]
  const offset = (x - frame.translateX) / frame.scaleX - bars.origin
  return row && i >= 0 && offset >= 0 && offset <= barEnd(row)
    ? { index: i, row, offset }
    : undefined
}

// A node's visits as ticks above and below each bar, leaving its colour seen
export function walkMarksTree(
  bars: WalkRows,
  frame: StripFrame,
  marks: StripMark[],
) {
  const index = new Map(
    [bars.reference, ...bars.rows].map((row, i) => [row.name, i]),
  )
  const X = (offset: number) =>
    (bars.origin + offset) * frame.scaleX + frame.translateX
  return elOf(
    'g',
    { 'data-testid': 'graph-walk-marks' },
    marks.flatMap(m => {
      const i = index.get(m.row)
      if (i === undefined) {
        return []
      }
      const y = i * frame.rowPx + frame.translateY
      const x = X(m.start)
      const w = Math.max(2, m.bp * frame.scaleX)
      const tick = (top: number) =>
        el('rect', { x, y: top, width: w, height: TICK_PX, fill: MARK_INK })
      return [
        tick(y - frame.barPx / 2 - TICK_PX - 1),
        tick(y + frame.barPx / 2 + 1),
      ]
    }),
  )
}

// Each row's name in the label column, where rows are tall enough to carry
// one; `bold` names the walks lifted into the drawing
export function walkStripLabelsTree(
  bars: WalkRows,
  frame: StripFrame,
  bold: ReadonlySet<string> = new Set(),
) {
  return elOf(
    'g',
    { 'font-family': 'sans-serif', 'font-size': LABEL_FONT_PX, fill: '#333' },
    (frame.labelled ? [bars.reference, ...bars.rows] : []).map((row, i) =>
      el(
        'text',
        {
          x: 6,
          y: i * frame.rowPx + frame.translateY + 4,
          'font-weight': bold.has(row.name) ? 600 : undefined,
        },
        row.label,
      ),
    ),
  )
}

// What the key says of the strip's genes, where it has any: rows too close to
// box them leave them out
export function stripGeneGaps(
  frame: StripFrame,
  rowGenes: Map<string, RowGene[]> | undefined,
  gaps: GeneGaps | undefined,
): GeneGaps | undefined {
  if (!rowGenes?.size) {
    return undefined
  }
  return frame.boxesGenes
    ? gaps
    : { untracked: 0, unread: 0, ...gaps, crowded: true }
}

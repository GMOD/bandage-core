import { groupBy } from '../util/groups'
import { partitionPoint } from '../util/partitionPoint'
import { spreadApart } from '../util/spreadApart'
import { boxesIn, tubeSpan } from './axis'

import type { GeneModel } from '../genes/genePins'
import type { Box, ReferenceBoxes } from './axis'
import type { TubeMapFrame } from './draw'

// A gene over the tube map, in tube x, mapped through the reference's boxes
// (axis.ts)
export interface TubeMapGene {
  gene: GeneModel
  x0: number
  x1: number
  exons: { x0: number; x1: number }[]
  // the reference reads every box under it right to left, and so its strand
  reversed?: true
}

const isReversed = (boxes: readonly Box[]) =>
  boxes.length > 0 && boxes.every(box => box.reversed)

/**
 * Genes in a tube map's x
 *
 * A gene takes the boxes of the refName it equals, as in genePins
 *
 * @category Genes and variants
 */
export function tubeMapGenes(
  byRefName: ReferenceBoxes,
  genes: readonly GeneModel[],
): TubeMapGene[] {
  const out: TubeMapGene[] = []
  for (const gene of genes) {
    const boxes = byRefName.get(gene.refName)
    const first = boxes?.[0]
    const last = boxes?.at(-1)
    if (!boxes || !first || !last) {
      continue
    }
    const start = Math.max(gene.start, first.bp0)
    const end = Math.min(gene.end, last.bp1)
    if (end <= start) {
      continue
    }
    out.push({
      gene,
      ...tubeSpan(boxes, start, end),
      ...(isReversed(boxesIn(boxes, start, end)) ? { reversed: true } : {}),
      exons: gene.exons
        .filter(e => e.end > start && e.start < end)
        .map(e =>
          tubeSpan(boxes, Math.max(e.start, start), Math.min(e.end, end)),
        ),
    })
  }
  return out
}

export const GENE_ROW_PX = 22
const MAX_GENE_ROWS = 4
const EXON_PX = 8
const NAME_FONT = '11px sans-serif'
const NAME_GAP_PX = 8
// how far past its gene's end a name may start
const NAME_REACH_PX = 10

// The rows the genes need at least: as many as overlap at one point, which
// holds at every zoom. A name wider than its gene can want more, and slides
// along the top row.
export function tubeMapGeneRows(genes: readonly TubeMapGene[]) {
  const edges = genes
    .flatMap(g => [
      { x: g.x0, step: 1 },
      { x: g.x1, step: -1 },
    ])
    .sort((a, b) => a.x - b.x || a.step - b.step)
  let depth = 0
  let most = 0
  for (const { step } of edges) {
    depth += step
    most = Math.max(most, depth)
  }
  return Math.min(MAX_GENE_ROWS, most)
}

interface PlacedGene {
  gene: TubeMapGene
  row: number
  s0: number
  s1: number
  label: string
  width: number
  mid: number
}

// Where each name of a row goes: over its gene, or as near it as keeps the names
// apart. Where they do not all fit, the longest genes are named first, which a
// pan does not change, and a name that would put one off its gene is left out.
function placedNames(row: readonly PlacedGene[], pane: number) {
  const all = namesApart(
    row.toSorted((a, b) => a.mid - b.mid),
    pane,
  )
  if (all) {
    return all
  }
  let named: PlacedName[] = []
  let ends = nameEnds(named, pane)
  for (const gene of row.toSorted((a, b) => tubeLength(b) - tubeLength(a))) {
    const i = partitionPoint(named.length, k => named[k]!.gene.mid < gene.mid)
    const { lo, hi } = nameReach(gene, pane)
    // most of a crowded row stops here, without placing the names again
    const fits =
      Math.max(lo, ends.left[i]! + gene.width / 2) <=
      Math.min(hi, ends.right[i]! - gene.width / 2)
    const placed =
      fits && namesApart(named.map(n => n.gene).toSpliced(i, 0, gene), pane)
    if (placed) {
      named = placed
      ends = nameEnds(named, pane)
    }
  }
  return named
}

// In tube x, as rounding makes genes of one length differ on screen, and differ
// again on a pan
const tubeLength = ({ gene }: PlacedGene) => gene.x1 - gene.x0

interface PlacedName {
  gene: PlacedGene
  at: number
}

// How far left and right the middle of a gene's name may go: near the part of
// the gene that is on the pane
const nameReach = ({ s0, s1, width }: PlacedGene, pane: number) => ({
  lo: Math.max(s0, 0) - width / 2 - NAME_REACH_PX,
  hi: Math.min(s1, pane) + width / 2 + NAME_REACH_PX,
})

// For a name put in before each `named` or after the last: where it may start
// with every name left of it as far left as it goes, and where it may end with
// every name right of it as far right
function nameEnds(named: readonly PlacedName[], pane: number) {
  const left = [0]
  for (const { gene } of named) {
    const at = Math.max(nameReach(gene, pane).lo, left.at(-1)! + gene.width / 2)
    left.push(at + gene.width / 2 + NAME_GAP_PX)
  }
  const right = [pane]
  for (const { gene } of named.toReversed()) {
    const at = Math.min(
      nameReach(gene, pane).hi,
      right.at(-1)! - gene.width / 2,
    )
    right.push(at - gene.width / 2 - NAME_GAP_PX)
  }
  return { left, right: right.reverse() }
}

// `row`, in order, with each name's place, all of it on the pane, or nothing
// where one leaves its gene or they do not fit
function namesApart(
  row: readonly PlacedGene[],
  pane: number,
): PlacedName[] | undefined {
  const first = (row[0]?.width ?? 0) / 2
  const last = pane - (row.at(-1)?.width ?? 0) / 2
  const at = spreadApart(
    row.map(g => g.mid),
    row.map((g, i) =>
      i === 0 ? 0 : (row[i - 1]!.width + g.width) / 2 + NAME_GAP_PX,
    ),
    first,
    last,
  )
  const near = row.every((g, i) => {
    const { lo, hi } = nameReach(g, pane)
    return at[i]! >= lo && at[i]! <= hi
  })
  return near && (at.at(-1) ?? 0) <= last + 1e-6
    ? row.map((gene, i) => ({ gene, at: at[i]! }))
    : undefined
}

/**
 * Draws `tubeMapGenes` on a canvas in rows above the tubes
 *
 * Rows of genes above the tubes, bottom row nearest them, packed so neither
 * glyphs nor names overlap. Packed per frame, since the reference axis warps x
 * by zoom. The rows go up to `top`; past that, genes share the top row, where a
 * name slides off another's, and is left out where it would leave its gene.
 *
 * @category Genes and variants
 */
export function drawTubeMapGenes(
  ctx: CanvasRenderingContext2D,
  genes: readonly TubeMapGene[],
  frame: TubeMapFrame,
  bottom: number,
  top = 0,
) {
  const { x, width, darkMode } = frame
  const rows = Math.max(1, Math.floor((bottom - top) / GENE_ROW_PX))
  const rowEnds: number[] = []
  const ink = darkMode ? '#e0e0e6' : '#1c1c22'
  ctx.font = NAME_FONT
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = ink
  ctx.strokeStyle = ink
  ctx.lineWidth = 1
  const placed: PlacedGene[] = []
  const shown = genes
    .map(gene => ({ gene, s0: x(gene.x0), s1: x(gene.x1) }))
    .filter(({ s0, s1 }) => s1 >= 0 && s0 <= width)
    .sort((a, b) => a.s0 - b.s0)
  for (const { gene, s0, s1 } of shown) {
    const strand = gene.reversed ? -gene.gene.strand : gene.gene.strand
    const arrow = strand > 0 ? ' →' : strand < 0 ? '← ' : ''
    const label =
      strand < 0 ? `${arrow}${gene.gene.name}` : `${gene.gene.name}${arrow}`
    const mid = (Math.max(s0, 0) + Math.min(s1, width)) / 2
    const labelWidth = ctx.measureText(label).width
    const left = Math.min(s0, mid - labelWidth / 2)
    const right = Math.max(s1, mid + labelWidth / 2)
    let row = rowEnds.findIndex(end => end + NAME_GAP_PX <= left)
    if (row === -1) {
      row = Math.min(rowEnds.length, rows - 1)
    }
    rowEnds[row] = Math.max(rowEnds[row] ?? -Infinity, right)
    placed.push({ gene, row, s0, s1, label, width: labelWidth, mid })
  }
  const glyphY = (row: number) => bottom - row * GENE_ROW_PX - EXON_PX / 2
  for (const { gene, row, s0, s1 } of placed) {
    const y = glyphY(row)
    ctx.beginPath()
    ctx.moveTo(s0, y + 0.5)
    ctx.lineTo(s1, y + 0.5)
    ctx.stroke()
    for (const e of gene.exons) {
      const e0 = x(e.x0)
      ctx.fillRect(e0, y - EXON_PX / 2, Math.max(1, x(e.x1) - e0), EXON_PX)
    }
  }
  for (const [row, inRow] of groupBy(placed, g => g.row)) {
    for (const { gene, at } of placedNames(inRow, width)) {
      ctx.fillText(gene.label, at, glyphY(row) - EXON_PX / 2 - 2)
    }
  }
}

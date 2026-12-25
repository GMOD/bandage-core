import { LENGTH_ONLY_TEXT, notReadYetText } from '@gmod/gfa-tabix/text'

import { GAP_CAUSE_TEXT, OUTSIDE_TEXT, ownGapText } from './gfa/departures'
import { formatBp, groupDigits } from './graphLabels'
import { panSNHaplotype } from './pansn'

import type { KeyMedium } from './abridgedKey'
import type { LiftedWalk } from './walkHighlight'

// A 0-based half-open range as a glance reads it: its ends in the unit its
// end reads in, "chr13:110.1-114.4 Mb (4.3 Mb)". Under 1 kb the bases are the
// point, and the ends are written in full, 1-based and closed as
// `formatLocus` writes them
export function rangeText(
  contig: string | undefined,
  start: number,
  end: number,
) {
  const s = Math.round(start)
  const e = Math.round(end)
  const span = e - s
  return `${contig ? `${contig}:` : ''}${
    span < 1000 ? `${groupDigits(s + 1)}-${groupDigits(e)}` : shortEnds(s, e)
  } (${formatBp(span)})`
}

// The fewest decimals that put each end, and the distance between them, within
// a twentieth of the length written beside them: "15.43-15.44 Mb (10 kb)", and
// "103.8-114.4 Mb (10.6 Mb)", where "104-114" would read as 10 Mb
function shortEnds(start: number, end: number) {
  const [unit, name] = end >= 1e6 ? [1e6, 'Mb'] : [1e3, 'kb']
  const near = (end - start) / 20
  const at = (decimals: number): string => {
    const s = (start / unit).toFixed(decimals)
    const e = (end / unit).toFixed(decimals)
    const startOff = Number(s) * unit - start
    const endOff = Number(e) * unit - end
    return [startOff, endOff, endOff - startOff].every(
      bp => Math.abs(bp) <= near,
    )
      ? `${s}-${e}`
      : at(decimals + 1)
  }
  return `${at(0)} ${name}`
}

const amount = (bp: number, text: string) => `${formatBp(bp)} ${text}`

// The bp of a lifted walk its drawing leaves out, by why: not read yet, not
// in the graph, its own sequence elsewhere, read and kept out, and away from
// the window
function leftOutBp(walk: LiftedWalk) {
  // what the walk spans on its contig, which its pieces may not all show
  const spanned = walk.extent ? walk.extent.end - walk.extent.start : walk.bp
  const { assemblyGapBp = 0 } = walk
  const unstated =
    spanned - walk.bp - walk.missingBp - assemblyGapBp - walk.ownBp
  return {
    unloaded: walk.unloadedBp,
    missing: walk.missingBp,
    assembly: assemblyGapBp,
    own: walk.ownBp,
    unread: walk.readBp === undefined ? 0 : unstated - walk.readBp,
    outside: walk.readBp ?? unstated,
  }
}

type LeftOut = ReturnType<typeof leftOutBp>

const leftOutSum = (a: LeftOut, b: LeftOut): LeftOut => ({
  unloaded: a.unloaded + b.unloaded,
  missing: a.missing + b.missing,
  assembly: a.assembly + b.assembly,
  own: a.own + b.own,
  unread: a.unread + b.unread,
  outside: a.outside + b.outside,
})

function gapsText(bp: LeftOut, walk: LiftedWalk, medium: KeyMedium) {
  const gaps = [
    [
      bp.unloaded,
      medium === 'print'
        ? amount(bp.unloaded, LENGTH_ONLY_TEXT)
        : notReadYetText(bp.unloaded),
    ],
    [bp.missing, amount(bp.missing, GAP_CAUSE_TEXT.missing)],
    [bp.assembly, amount(bp.assembly, GAP_CAUSE_TEXT.assembly)],
    [
      bp.own,
      amount(
        bp.own,
        ownGapText(
          walk.referencePath &&
            (panSNHaplotype(walk.referencePath) ?? walk.referencePath),
          walk.revisited,
        ),
      ),
    ],
    [bp.unread, amount(bp.unread, GAP_CAUSE_TEXT.unread)],
    [bp.outside, amount(bp.outside, OUTSIDE_TEXT)],
  ] as const
  return gaps
    .filter(([n]) => n > 0)
    .map(([, text]) => `, ${text}`)
    .join('')
}

// A stretch of a walk's contig, as `contig:start-end (length)`
const stretchText = ({
  contig,
  start,
  end,
}: {
  contig: string
  start: number
  end: number
}) => rangeText(contig, start, end)

/**
 * The text of a highlighted haplotype's key: its coordinates, its length
 * compared with the reference, and the sequence not drawn
 *
 * A lifted walk's key in words, for a legend row or a facet panel's title: the
 * bp of its steps not loaded and what its pieces leave out, and for a lane that
 * shades, the stretch its scale runs over as `contig:start-end unit (length)`, to
 * write under a short bar of that scale. Where a region is stated that is the
 * walk's stretch across the region. The walk's whole stretch is `hover` where the
 * scale's is another, or the lane is flat.
 *
 * @category Haplotypes
 */
export function walkKey(
  walk: LiftedWalk,
  reference?: { name?: string; start: number; end: number },
  medium: KeyMedium = 'app',
) {
  const { field } = walk.encoding
  const own = walk.range ? stretchText(walk.range) : undefined
  const ramped = walk.contigScale ?? walk.rampRange
  const scale =
    field === 'progress'
      ? ramped
        ? stretchText(ramped)
        : own
      : field === 'reference' && reference
        ? rangeText(reference.name, reference.start, reference.end)
        : undefined
  return {
    gaps: gapsText(leftOutBp(walk), walk, medium),
    shades: field !== 'walk',
    scale,
    hover: scale === own ? undefined : own,
  }
}

/**
 * The key in words of the pieces of one walk lifted alone, which shade on one
 * scale (walkPieces.ts) and take one row: what they leave out together, how
 * many pieces there are, and the stretch of the contig the scale runs over
 *
 * @category Haplotypes
 */
export function piecesKey(
  pieces: readonly [LiftedWalk, ...LiftedWalk[]],
  medium: KeyMedium = 'app',
) {
  const [first] = pieces
  return {
    gaps: gapsText(pieces.map(leftOutBp).reduce(leftOutSum), first, medium),
    pieces: `${pieces.length} pieces here`,
    scale: first.contigScale ? stretchText(first.contigScale) : undefined,
  }
}

// Whether a walk visits a node, and where the node sits on the walk's own
// contig at its first visit, from how far along the walk it is: nothing where
// a piece of the walk states no span its own steps fill, or its nodes are not
// drawn at its own lengths
export function walkPosition(walk: LiftedWalk, nodeId: string, length: number) {
  const progress = walk.progress.get(nodeId)
  const { range, extent } = walk
  const start =
    progress === undefined || !extent || !walk.ownLengths || !walk.spansStated
      ? undefined
      : Math.round(
          extent.start + progress * (extent.end - extent.start) - length / 2,
        )
  return {
    onWalk: progress !== undefined,
    at:
      range && start !== undefined
        ? `${range.contig}:${groupDigits(start + 1)}-${groupDigits(start + length)}`
        : undefined,
  }
}

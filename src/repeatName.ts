export interface RepeatName {
  family: string
  className: string
  bp: number
  of: number
}

/**
 * One RepeatMasker alignment on a contig: its family and class and the
 * 0-based half-open stretch it aligns over
 */
export interface RepeatAlignment {
  family: string
  className: string
  start: number
  end: number
}

// A RepeatMasker .out line: whitespace fields 5 and 6 the 1-based inclusive
// start and end on the contig, 9 the family and 10 the class
function outLineAlignment(line: string): RepeatAlignment | undefined {
  const fields = line.trim().split(/\s+/)
  const start = Number(fields[5]) - 1
  const end = Number(fields[6])
  const family = fields[9] ?? ''
  const className = fields[10] ?? ''
  return Number.isInteger(start) &&
    Number.isInteger(end) &&
    start >= 0 &&
    start < end &&
    family !== '' &&
    className !== ''
    ? { family, className, start, end }
    : undefined
}

/**
 * The alignments the .out lines of bigBed features' descriptions state,
 * comma separated within a feature; undefined where any line does not read
 * as one
 */
export function outLineAlignments(
  features: readonly { description: string }[],
) {
  const alignments = features.flatMap(feature =>
    feature.description.split(',').map(outLineAlignment),
  )
  return alignments.every(alignment => alignment !== undefined)
    ? alignments
    : undefined
}

// The bases of [start, end) that one or more of `spans` cover
function coveredBp(
  spans: readonly { start: number; end: number }[],
  start: number,
  end: number,
) {
  const clipped = spans
    .map(span => ({
      start: Math.max(span.start, start),
      end: Math.min(span.end, end),
    }))
    .filter(span => span.end > span.start)
    .sort((a, b) => a.start - b.start)
  let bp = 0
  let reached = start
  for (const span of clipped) {
    if (span.end > reached) {
      bp += span.end - Math.max(span.start, reached)
      reached = span.end
    }
  }
  return bp
}

/**
 * The RepeatMasker family whose alignments cover more than half of the
 * contig stretch [start, end), with its class and the bases it covers of
 * the stretch's; undefined where no family does or where two do
 */
export function repeatName(
  alignments: readonly RepeatAlignment[],
  start: number,
  end: number,
) {
  const byFamily = new Map<string, RepeatAlignment[]>()
  for (const alignment of alignments) {
    byFamily.set(
      alignment.family,
      (byFamily.get(alignment.family) ?? []).concat(alignment),
    )
  }
  const of = end - start
  const named = [...byFamily].flatMap(([family, spans]): RepeatName[] => {
    const bp = coveredBp(spans, start, end)
    return 2 * bp > of
      ? [{ family, className: spans[0]?.className ?? '', bp, of }]
      : []
  })
  return of > 0 && named.length === 1 ? named[0] : undefined
}

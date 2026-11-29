export interface RepeatName {
  family: string
  className: string
  bp: number
  of: number
}

interface AlignedLine {
  family: string
  className: string
  start: number
  end: number
}

// The RepeatMasker .out lines a bigBed feature's description holds, comma
// separated: whitespace fields 5 and 6 the 1-based inclusive start and end on
// the contig, 9 the family and 10 the class; undefined for a line that does
// not read so
function alignedLines(description: string) {
  return description.split(',').map((line): AlignedLine | undefined => {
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
  })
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
 * The RepeatMasker family whose aligned bases cover more than half of the
 * contig stretch [start, end), read from each feature's description and never
 * from its extent, with its class and the bases it covers of the stretch's;
 * undefined where no family does, where two do, or where a description does
 * not read as RepeatMasker lines
 */
export function repeatName(
  features: readonly { description: string }[],
  start: number,
  end: number,
) {
  const lines = features.flatMap(feature => alignedLines(feature.description))
  const byFamily = new Map<string, AlignedLine[]>()
  for (const line of lines) {
    if (line) {
      byFamily.set(line.family, (byFamily.get(line.family) ?? []).concat(line))
    }
  }
  const of = end - start
  const named = [...byFamily.values()]
    .map((spans): RepeatName => ({
      family: spans[0]!.family,
      className: spans[0]!.className,
      bp: coveredBp(spans, start, end),
      of,
    }))
    .filter(name => 2 * name.bp > of)
  return of > 0 && named.length === 1 && lines.every(line => line !== undefined)
    ? named[0]
    : undefined
}

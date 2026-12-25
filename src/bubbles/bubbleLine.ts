// One row of `gfatools bubble` output. Column order is fixed by gfatools
// main.c (main_bubble): stable sequence, span, then the bubble's shape, three
// `-1` placeholders, the segments it spans, and the two extreme alleles.
//
//   1  stable sequence name        8  longest allele length
//   2  start                       9  -1
//   3  end                        10  -1
//   4  segments in the bubble     11  -1
//   5  paths through it           12  comma-separated segment ids
//   6  1 if it involves an inversion  13  shortest allele sequence, or *
//   7  shortest allele length     14  longest allele sequence, or *
//
// `gfa-to-tabix bubbles` writes these too, and in column 9 how many alleles hold
// a gap in an assembly, which columns 7 and 8 leave out: their length is not known.
// Those two are `.` where no allele's is, and in an rGFA's bubble with a gap inside,
// where column 9 has how many segments hold one.
export interface MinigraphBubble {
  refName: string
  start: number
  end: number
  segmentCount: number
  pathCount: number
  inversion: boolean
  // undefined, both, where no allele's length is known
  shortestAlleleLength: number | undefined
  longestAlleleLength: number | undefined
  segments: string
  shortestAllele: string | undefined
  longestAllele: string | undefined
  // how many alleles the two lengths leave out, for a gap in their assembly, or
  // with no length known, how many alleles or segments have one
  unknownAlleles?: number
  // Set on a bubble derived from the graph itself (bubblesFromGraph.ts) whose
  // reference route leaves the cut, so its lengths are a floor, not a fact.
  partial?: boolean
  // Every distinct route the walks take through a derived bubble, with the
  // walks that take it. Only a graph with walks can state this.
  routes?: BubbleRoute[]
  // `source>sink`, set on a superbubble (superbubbles.ts): siblings off the
  // reference share their parent's span, so the span cannot tell them apart,
  // and the two round a ring of the same two nodes read one each way
  key?: string
  // it has no interval of its own on the reference, its ends being off it or
  // it running round from the later to the earlier, so start and end are the
  // span of the bubble it was found in
  offReference?: true
  // the bubble the whole drawing is, listed so its name still shows; opening
  // it would draw the same graph
  covering?: true
  unloaded?: true
}

export interface BubbleRoute {
  // the node ids between the bubble's two ends, in walk order
  steps: string[]
  bp: number
  walks: string[]
}

// gfatools writes `*` for a zero-length allele (a pure insertion has no
// shorter side), which is the GFA spec's "no sequence here" rather than a
// sequence to show.
function sequence(field: string | undefined) {
  return field === undefined || field === '*' ? undefined : field
}

function length(field: string | undefined) {
  return field === '.' ? undefined : +field!
}

export function parseBubbleLine(line: string): MinigraphBubble {
  const cols = line.split('\t')
  const unknown = +cols[8]!
  return {
    refName: cols[0]!,
    start: +cols[1]!,
    end: +cols[2]!,
    segmentCount: +cols[3]!,
    pathCount: +cols[4]!,
    inversion: cols[5] === '1',
    shortestAlleleLength: length(cols[6]),
    longestAlleleLength: length(cols[7]),
    segments: cols[11]!,
    shortestAllele: sequence(cols[12]),
    longestAllele: sequence(cols[13]),
    ...(unknown > 0 ? { unknownAlleles: unknown } : {}),
  }
}

// A bubble is its span on the reference, whichever array it was read into,
// unless it carries a key
export function sameBubble(a: MinigraphBubble, b: MinigraphBubble) {
  return a.key !== undefined || b.key !== undefined
    ? a.key === b.key
    : a.refName === b.refName && a.start === b.start && a.end === b.end
}

export function bubbleKey(b: MinigraphBubble) {
  return b.key ?? `${b.refName}:${b.start}-${b.end}`
}

// How far apart the two extreme alleles are, which is the concrete thing a
// bubble says: this stretch is between min and max bases long depending on the
// haplotype.
export function bubbleLabel(bubble: MinigraphBubble) {
  const {
    shortestAlleleLength: min,
    longestAlleleLength: max,
    unknownAlleles,
  } = bubble
  if (min === undefined || max === undefined) {
    return 'unknown length'
  }
  const known =
    min === max
      ? `${max.toLocaleString()} bp`
      : `${min.toLocaleString()}-${max.toLocaleString()} bp`
  return unknownAlleles ? `${known} or unknown length` : known
}

// gfatools counts paths into an int32 and clamps at its maximum rather than
// overflowing, so this exact value is a "more than I can count" sentinel and not
// a measurement. 406 of HPRC release 2's 130,510 bubbles hit it.
export const SATURATED_PATH_COUNT = 2147483647

// The rest of the shape, for the description line. `pathCount` is the number of
// ways through the bubble, which is combinatorial rather than a count of
// observed haplotypes: one HLA class II bubble reports over 510 million across
// its 91 segments. Hence "up to", and hence the label above leading with
// lengths.
export function bubbleDescription(bubble: MinigraphBubble) {
  const {
    pathCount,
    segmentCount,
    inversion,
    unknownAlleles,
    longestAlleleLength,
  } = bubble
  // with no length known the number can be of segments, so it isn't given
  const gapped = longestAlleleLength === undefined ? '' : `${unknownAlleles} `
  return [
    `${segmentCount} segments`,
    pathCount === SATURATED_PATH_COUNT
      ? 'more paths than gfatools counts'
      : `up to ${pathCount.toLocaleString()} paths`,
    ...(unknownAlleles ? [`${gapped}with a gap in an assembly`] : []),
    ...(inversion ? ['inversion'] : []),
  ].join(', ')
}

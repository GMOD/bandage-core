// How one haplotype's walk differs from the reference's: the steps the two
// share in the same order are a chain, and what lies between two links of it is
// a change, with the reference it leaves out and the sequence it has instead.
// Every base of the walk is on the chain or in a change, so a haplotype's
// changes add up to its length

export interface Span {
  start: number
  end: number
}

// A walk's steps in columns, since a region's walks take millions: each one's
// node, by its number, whether it is read reversed, and where it starts along
// the haplotype's own sequence as read with the reference, which counts down
// where its contig runs against it
export interface OwnSteps {
  node: Int32Array
  reversed: Uint8Array
  at: Float64Array
}

// The reference's walk in columns: a block a step, in its order
export interface Reference extends Span {
  // the length of each node of the graph
  lengths: Float64Array
  // where each block starts
  at: Float64Array
  reversed: Uint8Array
  // a node's first block, -1 for one the reference does not step, and the next
  // block that is the same node, -1 for none
  firstBlock: Int32Array
  nextBlock: Int32Array
  node: Int32Array
}

// A base of the reference and the haplotype's own there
export interface Tie {
  ref: number
  own: number
}

export interface Change extends Span {
  inversion: boolean
  insertedBp: number
  deletedBp: number
  // the reference it leaves out, in parts where a little is kept between them
  deletedSpans: Span[]
  // the inserted sequence, along the haplotype's own
  own: Span
  // the reference the inserted sequence is, where it is any
  copiedFrom: Span[]
  // whether nearly all of it is reference the haplotype has besides
  repeats: boolean
  // how much of it no node of the graph is, so that nothing says what it is
  missingBp: number
}

// A stretch of the reference the haplotype has, in one piece but for differences
// of a few bases, and where along its own sequence each end of it is, the end
// first where it is turned round
export interface Kept extends Span {
  from: number
  to: number
}

// The differences within one such stretch are shorter than this
const DRIFT_BP = 20

// The links of a chain as such stretches, each a step of the walk that is on the
// reference
function keptOf(links: readonly Kept[]) {
  const out: Kept[] = []
  for (const link of links.toSorted((a, b) => a.start - b.start)) {
    const last = out.at(-1)
    const isTurned = link.from > link.to
    const apart = isTurned
      ? (last?.to ?? 0) - link.from
      : link.from - (last?.to ?? 0)
    if (
      last &&
      last.from > last.to === isTurned &&
      apart >= 0 &&
      Math.max(apart, link.start - last.end) < DRIFT_BP
    ) {
      last.end = link.end
      last.to = link.to
    } else {
      out.push({ ...link })
    }
  }
  return out
}

// Between two links: the steps from `from` to before `to`, the blocks from `lo`
// to before `hi`, and the bases either side
interface Gap {
  from: number
  to: number
  lo: number
  hi: number
  left: Tie
  right: Tie
}

type Stretch = Pick<Gap, 'from' | 'to' | 'lo' | 'hi'>

// A change before its inserted sequence is looked into: the steps and blocks of
// each of its parts, and whether it lies inside an inversion
interface Found extends Omit<
  Change,
  'deletedSpans' | 'copiedFrom' | 'repeats' | 'missingBp'
> {
  parts: (Stretch & Span)[]
  inside: boolean
}

// The steps that are blocks of the reference in its own order, or in the
// opposite one read `against` it, with the most bp between them, as the step
// and the block of each. The first of two equal ones, so haplotypes with one
// structure are read alike
function longestChain(
  { node, reversed }: OwnSteps,
  { from, to, lo, hi }: Stretch,
  { lengths, reversed: turned, firstBlock, nextBlock }: Reference,
  against: boolean,
) {
  const size = hi - lo
  const steps: number[] = []
  const blocks: number[] = []
  const totals: number[] = []
  const previous: number[] = []
  // a Fenwick tree of the best link so far that ends before each block
  const best = new Int32Array(size + 1).fill(-1)
  let last = -1
  let lastRank = -1
  let lastTotal = 0
  for (let step = from; step < to; step++) {
    const n = node[step]!
    const known = steps.length
    for (let block = firstBlock[n]!; block >= 0; block = nextBlock[block]!) {
      if (
        block >= lo &&
        block < hi &&
        (turned[block] !== reversed[step]) === against
      ) {
        const rank = against ? hi - 1 - block : block - lo
        let before = -1
        let total = 0
        if (rank > lastRank) {
          before = last
          total = lastTotal
        } else {
          for (let i = rank; i > 0; i -= i & -i) {
            const link = best[i]!
            if (link >= 0 && link < known && totals[link]! > total) {
              before = link
              total = totals[link]!
            }
          }
        }
        steps.push(step)
        blocks.push(block)
        previous.push(before)
        totals.push(total + lengths[n]!)
      }
    }
    // after every block of the step is read, which is one step and no chain
    for (let link = known; link < steps.length; link++) {
      const rank = against ? hi - 1 - blocks[link]! : blocks[link]! - lo
      const total = totals[link]!
      for (let i = rank + 1; i <= size; i += i & -i) {
        const held = best[i]!
        if (held < 0 || total > totals[held]!) {
          best[i] = link
        }
      }
      if (total > lastTotal) {
        last = link
        lastRank = rank
        lastTotal = total
      }
    }
  }
  const chain: number[] = []
  for (let link = last; link >= 0; link = previous[link]!) {
    chain.push(link)
  }
  chain.reverse()
  return {
    bp: lastTotal,
    steps: chain.map(link => steps[link]!),
    blocks: chain.map(link => blocks[link]!),
  }
}

// The share of the stretch between a turned chain's ends that it covers for
// that stretch to be one inversion
const TURNED_SHARE = 1 / 2
// The share of an insertion that is reference sequence for it to be a copy
const COPIED_SHARE = 4 / 5
// Two changes are one where the reference kept between them is at most this
// share of the smaller, and less than the threshold
const KEPT_SHARE = 1 / 5

function union(spans: readonly Span[]) {
  const out: Span[] = []
  for (const { start, end } of spans.toSorted((a, b) => a.start - b.start)) {
    const last = out.at(-1)
    if (last && start <= last.end) {
      last.end = Math.max(last.end, end)
    } else {
      out.push({ start, end })
    }
  }
  return out
}

const plain = (
  { from, to, lo, hi, left, right }: Gap,
  inside = false,
): Found => ({
  start: left.ref,
  end: right.ref,
  inversion: false,
  insertedBp: right.own - left.own,
  deletedBp: right.ref - left.ref,
  own: { start: left.own, end: right.own },
  parts: [{ from, to, lo, hi, start: left.ref, end: right.ref }],
  inside,
})

// What a gap is: an inversion where most of a stretch of its reference is
// there read the other way, with what it lacks or has more of inside and what
// lies either side of it, else one change
function explained(
  steps: OwnSteps,
  gap: Gap,
  reference: Reference,
  belowBp: number,
  links: Kept[],
): Found[] {
  const { lengths, at, node, firstBlock, reversed } = reference
  let turnedBp = 0
  for (let step = gap.from; step < gap.to; step++) {
    const n = steps.node[step]!
    const block = firstBlock[n]!
    turnedBp +=
      block >= 0 && reversed[block] !== steps.reversed[step] ? lengths[n]! : 0
  }
  if (turnedBp < belowBp) {
    return [plain(gap)]
  }
  const chain = longestChain(steps, gap, reference, true)
  const ends = (k: number) => {
    const step = chain.steps.at(k)!
    const block = chain.blocks.at(k)!
    return {
      step,
      block,
      opens: steps.at[step]!,
      closes: steps.at[step]! + lengths[steps.node[step]!]!,
      start: at[block]!,
      end: at[block]! + lengths[node[block]!]!,
    }
  }
  const first = chain.bp < belowBp ? undefined : ends(0)
  const last = chain.bp < belowBp ? undefined : ends(-1)
  if (!first || !last || chain.bp < TURNED_SHARE * (first.end - last.start)) {
    return [plain(gap)]
  }
  const inner: Found[] = []
  for (let k = 0; k < chain.steps.length; k++) {
    const { start, end, opens, closes } = ends(k)
    links.push({ start, end, from: closes, to: opens })
  }
  for (let k = chain.steps.length - 1; k > 0; k--) {
    const link = ends(k)
    const after = ends(k - 1)
    if (link.end !== after.start || after.closes !== link.opens) {
      inner.push(
        plain(
          {
            from: after.step + 1,
            to: link.step,
            lo: link.block + 1,
            hi: after.block,
            left: { ref: link.end, own: after.closes },
            right: { ref: after.start, own: link.opens },
          },
          true,
        ),
      )
    }
  }
  return [
    ...explained(
      steps,
      {
        ...gap,
        to: first.step,
        hi: last.block,
        right: { ref: last.start, own: first.opens },
      },
      reference,
      belowBp,
      links,
    ),
    {
      start: last.start,
      end: first.end,
      inversion: true,
      insertedBp: 0,
      deletedBp: 0,
      own: { start: first.opens, end: last.closes },
      parts: [],
      inside: false,
    },
    ...inner,
    ...explained(
      steps,
      {
        ...gap,
        from: last.step + 1,
        lo: first.block + 1,
        left: { ref: first.end, own: last.closes },
      },
      reference,
      belowBp,
      links,
    ),
  ]
}

// The change of `found` that `next` is one with, or -1
function oneWith(found: readonly Found[], next: Found, belowBp: number) {
  const sizeOf = (c: Found) => c.insertedBp + c.deletedBp
  for (let i = found.length - 1; i >= 0; i--) {
    const last = found[i]!
    const kept = next.start - last.end
    if (
      last.inversion ||
      last.inside ||
      next.inversion ||
      next.inside ||
      kept >= belowBp
    ) {
      return -1
    }
    if (
      kept >= 0 &&
      kept <= KEPT_SHARE * Math.min(sizeOf(last), sizeOf(next))
    ) {
      return i
    }
  }
  return -1
}

// `found` with `next`, one with what it is one with, past the small differences
// between, which a base or two changed in what is kept between the halves of a
// replacement make
function pushChange(found: Found[], next: Found, belowBp: number) {
  let whole = next
  for (
    let at = oneWith(found, whole, belowBp);
    at >= 0;
    at = oneWith(found, whole, belowBp)
  ) {
    const parts = [...found.splice(at), whole]
    whole = {
      start: parts[0]!.start,
      end: whole.end,
      inversion: false,
      insertedBp: parts.reduce((sum, part) => sum + part.insertedBp, 0),
      deletedBp: parts.reduce((sum, part) => sum + part.deletedBp, 0),
      own: { start: parts[0]!.own.start, end: whole.own.end },
      parts: parts.flatMap(part => part.parts),
      inside: false,
    }
  }
  found.push(whole)
}

// A change of several parts as one gap, where that is an inversion: a base or
// two read forward in the middle of one parts it into two replacements
function readWhole(
  change: Found,
  steps: OwnSteps,
  reference: Reference,
  belowBp: number,
  links: Kept[],
) {
  const { parts, start, end, own } = change
  const whole =
    parts.length < 2
      ? []
      : explained(
          steps,
          {
            from: parts[0]!.from,
            to: parts.at(-1)!.to,
            lo: parts[0]!.lo,
            hi: parts.at(-1)!.hi,
            left: { ref: start, own: own.start },
            right: { ref: end, own: own.end },
          },
          reference,
          belowBp,
          links,
        )
  return whole.some(({ inversion }) => inversion) ? whole : [change]
}

/**
 * The changes of `belowBp` or more between a haplotype's walk and the
 * reference's from `left` to `right`, where the haplotype is on it, in the
 * reference's order, and the stretches of the reference the walk has
 */
export function walkChanges(
  steps: OwnSteps,
  reference: Reference,
  left: Tie,
  right: Tie,
  belowBp: number,
): { changes: Change[]; kept: Kept[] } {
  const { lengths, at, node, firstBlock } = reference
  const whole: Gap = {
    from: 0,
    to: steps.node.length,
    lo: 0,
    hi: node.length,
    left,
    right,
  }
  const chain = longestChain(steps, whole, reference, false)
  const found: Found[] = []
  const links: Kept[] = []
  const between = (gap: Gap) => {
    if (gap.left.ref !== gap.right.ref || gap.left.own !== gap.right.own) {
      for (const change of explained(steps, gap, reference, belowBp, links)) {
        pushChange(found, change, belowBp)
      }
    }
  }
  let { from, lo } = whole
  let ref = left.ref
  let own = left.own
  chain.steps.forEach((step, k) => {
    const block = chain.blocks[k]!
    const length = lengths[node[block]!]!
    const opens = steps.at[step]!
    const start = at[block]!
    if (opens !== own || start !== ref) {
      between({
        from,
        to: step,
        lo,
        hi: block,
        left: { ref, own },
        right: { ref: start, own: opens },
      })
    }
    from = step + 1
    lo = block + 1
    ref = start + length
    own = opens + length
    links.push({ start, end: ref, from: opens, to: own })
  })
  between({ ...whole, from, lo, left: { ref, own } })

  let walked: Map<number, number> | undefined
  const timesWalked = (n: number) => {
    if (!walked) {
      walked = new Map()
      for (const stepped of steps.node) {
        walked.set(stepped, (walked.get(stepped) ?? 0) + 1)
      }
    }
    return walked.get(n)!
  }
  const changes = found
    .flatMap(change => readWhole(change, steps, reference, belowBp, links))
    .filter(
      change =>
        change.inversion ||
        change.insertedBp >= belowBp ||
        change.deletedBp >= belowBp,
    )
    .map(({ parts, inside: _, ...change }) => {
      const here = new Map<number, number>()
      const spans: Span[] = []
      let missingBp = change.insertedBp
      for (const part of parts) {
        for (let step = part.from; step < part.to; step++) {
          const n = steps.node[step]!
          missingBp -= lengths[n]!
          const block = firstBlock[n]!
          if (block >= 0) {
            here.set(n, (here.get(n) ?? 0) + 1)
            spans.push({ start: at[block]!, end: at[block]! + lengths[n]! })
          }
        }
      }
      let besidesBp = 0
      for (const [n, times] of here) {
        besidesBp += timesWalked(n) > times ? times * lengths[n]! : 0
      }
      return {
        ...change,
        deletedSpans: change.inversion
          ? []
          : union(parts.filter(part => part.end > part.start)),
        copiedFrom: union(spans),
        missingBp: Math.max(0, missingBp),
        repeats:
          change.insertedBp > 0 &&
          besidesBp >= COPIED_SHARE * change.insertedBp,
      }
    })
  return { changes, kept: keptOf(links) }
}

import { groupBy, pushAll } from '../util/groups'
import {
  HARDLY,
  WHOLLY,
  codingBp,
  codingOf,
  exonsOf,
  overlapBp,
  shareIn,
} from './geneSpans'

import type { GeneModel } from '../genes/genePins'
import type { ContigSpan, ContigStep } from './structures'
import type { Span } from './walkChanges'

// What a haplotype has put in, and the genes annotated on its contig
export interface PutIn {
  stretch: ContigSpan
  here: readonly GeneModel[]
}

// The part of an exon on one node, in the node's own direction, and whether the
// gene reads against that
interface Part {
  node: number
  from: number
  to: number
  against: boolean
  isCoding: boolean
}

interface Copy {
  gene: GeneModel
  parts: Part[]
  bp: number
  // how many have it on the very same nodes
  haplotypes: number
}

const sizeOf = ({ start, end }: Span) => end - start

// The first step that ends past a base of the contig
function firstPast(steps: readonly ContigStep[], base: number) {
  let low = 0
  let high = steps.length
  while (low < high) {
    const mid = (low + high) >> 1
    if (steps[mid]!.end > base) {
      high = mid
    } else {
      low = mid + 1
    }
  }
  return low
}

// `steps` in the order of the contig
function partsOf(
  gene: GeneModel,
  spans: readonly Span[],
  steps: readonly ContigStep[],
  isCoding: boolean,
) {
  const parts: Part[] = []
  for (const span of spans) {
    for (
      let i = firstPast(steps, span.start);
      i < steps.length && steps[i]!.start < span.end;
      i++
    ) {
      const step = steps[i]!
      const start = Math.max(span.start, step.start)
      const end = Math.min(span.end, step.end)
      parts.push({
        node: step.node,
        from: step.reversed ? step.end - end : start - step.start,
        to: step.reversed ? step.end - start : end - step.start,
        against: gene.strand < 0 !== step.reversed,
        isCoding,
      })
    }
  }
  return parts
}

const bpOf = (parts: readonly Part[]) =>
  parts.reduce((sum, { from, to }) => sum + to - from, 0)

const inOrder = ({ steps = [] }: ContigSpan) =>
  steps.toSorted((a, b) => a.start - b.start)

// How many times a stretch goes through nearly all that a gene annotated in it
// codes, or 1 where it goes through no node twice
export function passesOf(gene: GeneModel, stretch: ContigSpan) {
  const times = groupBy(stretch.steps ?? [], ({ node }) => node)
  if (times.size === (stretch.steps?.length ?? 0)) {
    return 1
  }
  const parts = partsOf(gene, codingOf(gene), inOrder(stretch), true)
  const most = parts
    .map(({ node, from, to }) => ({
      bp: to - from,
      n: times.get(node)!.length,
    }))
    .sort((a, b) => a.n - b.n)
  // what may be missing is of the nodes gone through the fewest times
  let left = (1 - WHOLLY) * bpOf(parts)
  return most.find(({ bp }) => (left -= bp) < 0)?.n ?? 1
}

// Where a haplotype has a copy annotated on another: on the same nodes, of which
// it has nearly all that code. One with a node twice may have the gene twice, and
// does not say which is it
function placeOn(
  { gene, parts, bp }: Copy,
  stretch: ContigSpan,
  stepsAt: ReadonlyMap<number, readonly ContigStep[]>,
): GeneModel | undefined {
  let missing = 0
  const placed: { span: Span; strand: number; isCoding: boolean }[] = []
  for (const { node, from, to, against, isCoding } of parts) {
    const [step, again] = stepsAt.get(node) ?? []
    if (again) {
      return undefined
    }
    if (step) {
      placed.push({
        span: step.reversed
          ? { start: step.end - to, end: step.end - from }
          : { start: step.start + from, end: step.start + to },
        strand: against === step.reversed ? 1 : -1,
        isCoding,
      })
    } else if (isCoding) {
      missing += to - from
      if (missing > (1 - WHOLLY) * bp) {
        return undefined
      }
    }
  }
  const [first] = placed
  const spans = placed.map(({ span }) => span).sort((a, b) => a.start - b.start)
  const start = spans[0]?.start ?? 0
  const end = spans.reduce((most, span) => Math.max(most, span.end), start)
  return first &&
    placed.every(({ strand }) => strand === first.strand) &&
    // its exons no further apart than they are there
    shareIn({ start: 0, end: end - start }, [
      { start: 0, end: sizeOf(gene) },
    ]) >= WHOLLY
    ? {
        name: gene.name,
        refName: stretch.contig,
        start,
        end,
        strand: first.strand,
        exons: spans,
        coding: placed.filter(p => p.isCoding).map(({ span }) => span),
      }
    : undefined
}

// Whether two are one gene at one place: BOLA2-SMG1P6 runs over BOLA2, and is
// another
const isOver = (a: GeneModel, b: GeneModel) =>
  a.strand * b.strand >= 0 &&
  overlapBp(a, b) >= Math.max(sizeOf(a), sizeOf(b)) / 2

const mostOf = (names: readonly string[]) =>
  [...groupBy(names, name => name).values()].reduce(
    (most, all) => (all.length > most.length ? all : most),
    [],
  )[0]

/**
 * The genes that haplotypes have in sequence their variants put in and are not
 * annotated with: those that most of the others going through the same nodes
 * there have annotated on them. 104 of the 264 with 102 kb more at BOLA2B have
 * no BOLA2 annotated in it, and the 160 that do have it on the same nodes. Where
 * half of them or fewer have it, but more than a slip, the others are `doubted`:
 * 104 have one ARHGEF5's nodes, and by whether each was annotated were said to
 * have two or one
 */
export function missedGenes(putIn: readonly PutIn[]) {
  const annotated = putIn.map(({ stretch, here }) => ({
    stretch,
    here: here.filter(g => overlapBp(g, stretch) > 0),
    steps: inOrder(stretch),
  }))
  // each once, however many haplotypes have it on the same nodes
  const copies = new Map<string, Copy>()
  for (const { stretch, here, steps } of annotated) {
    for (const gene of here.filter(g => shareIn(g, [stretch]) >= WHOLLY)) {
      const coding = partsOf(gene, codingOf(gene), steps, true)
      const bp = bpOf(coding)
      if (bp >= WHOLLY * codingBp(gene)) {
        const key = coding
          .map(
            ({ node, from, to, against }) => `${node} ${from} ${to} ${against}`,
          )
          .join()
        const held = copies.get(key)
        copies.set(
          key,
          held
            ? { ...held, haplotypes: held.haplotypes + 1 }
            : {
                gene,
                parts: [
                  ...coding,
                  ...partsOf(gene, exonsOf(gene), steps, false),
                ],
                bp,
                haplotypes: 1,
              },
        )
      }
    }
  }
  const wanted = new Set(
    [...copies.values()].flatMap(({ parts }) => parts.map(({ node }) => node)),
  )
  const all = annotated.map(({ stretch, here, steps }) => ({
    stretch,
    here,
    stepsAt: groupBy(
      steps.filter(({ node }) => wanted.has(node)),
      ({ node }) => node,
    ),
  }))
  const through = groupBy(
    all.flatMap(({ stepsAt }, i) =>
      [...stepsAt.keys()].map(node => ({ node, i })),
    ),
    ({ node }) => node,
  )
  // those that can have nearly all of a copy: with a node of the largest of its
  // parts, that are more than may be missing
  const mayHave = ({ parts, bp }: Copy) => {
    const found = new Set<number>()
    let seen = 0
    for (const { node, from, to } of parts
      .filter(({ isCoding }) => isCoding)
      .sort((a, b) => b.to - b.from - (a.to - a.from))) {
      for (const { i } of through.get(node)!) {
        found.add(i)
      }
      seen += to - from
      if (seen > (1 - WHOLLY) * bp) {
        break
      }
    }
    return [...found].sort((a, b) => a - b).map(i => all[i]!)
  }
  const missed = new Map<string, GeneModel[]>()
  const doubted = new Map<string, Set<string>>()
  // those at a place a commoner copy has been to, from which they differ by a few
  // bases
  const read = new Set<GeneModel>()
  for (const copy of [...copies.values()].sort(
    (a, b) => b.haplotypes - a.haplotypes,
  )) {
    if (read.has(copy.gene)) {
      continue
    }
    const found = mayHave(copy).flatMap(({ stretch, here, stepsAt }) => {
      const place = placeOn(copy, stretch, stepsAt)
      return place
        ? [{ stretch, here, place, over: here.filter(g => isOver(g, place)) }]
        : []
    })
    for (const gene of found.flatMap(({ over }) => over)) {
      read.add(gene)
    }
    const said = found.filter(({ over }) => over.length > 0)
    const name = mostOf(said.flatMap(({ over }) => over.map(g => g.name)))
    if (name !== undefined && 2 * said.length > found.length) {
      for (const { stretch, place, over } of found) {
        const theirs = missed.get(stretch.haplotype) ?? []
        missed.set(stretch.haplotype, theirs)
        if (over.length === 0 && !theirs.some(g => isOver(g, place))) {
          pushAll(theirs, [{ ...place, name }])
        }
      }
    } else if (name !== undefined && said.length > HARDLY * found.length) {
      for (const { stretch, here, place } of found) {
        // on either strand: one annotated against the others is not missed
        if (!here.some(g => g.name === name && overlapBp(g, place) > 0)) {
          const theirs = doubted.get(stretch.haplotype) ?? new Set()
          doubted.set(stretch.haplotype, theirs.add(name))
        }
      }
    }
  }
  return { missed, doubted }
}

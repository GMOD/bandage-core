import { parseGfa, pathRange, segmentName } from '@gmod/gfa'

import { departureTable } from './departures'
import {
  REVISITED_TAG,
  WHOLE_BUBBLES_TAG,
  graphFromTables,
  revisitedCount,
  statedRevisited,
} from './graphTables'

import type { GfaTables } from './graphTables'
import type { Gfa, TagColumn } from '@gmod/gfa'

const SEGMENT_TAGS = [
  'SN',
  'SO',
  'SR',
  'dp',
  'DP',
  'RC',
  'FC',
  'KC',
  'AF',
  'SM',
  'mv',
  'nl',
] as const

const numberAt = (column: TagColumn | undefined, row: number) =>
  column?.type === 'number' ? column.values[row]! : Number.NaN

const stringAt = (column: TagColumn | undefined, row: number) =>
  column?.type === 'string' ? column.values[column.codes[row]!] : undefined

const positive = (value: number) => (value > 0 ? value : undefined)

const stated = (column: Float64Array) =>
  column.some(value => !Number.isNaN(value))

const marked = (column: Uint8Array) => column.includes(1)

// DP is a depth either way it is written; RC, FC and KC are read, fragment
// and k-mer counts, so their depth is the count over the length
function statedDepth(tags: Gfa['segments']['tags'], row: number, bp: number) {
  const count =
    positive(numberAt(tags.RC, row)) ??
    positive(numberAt(tags.FC, row)) ??
    positive(numberAt(tags.KC, row))
  return (
    positive(numberAt(tags.dp, row)) ??
    positive(numberAt(tags.DP, row)) ??
    (count !== undefined && bp > 0 ? count / bp : Number.NaN)
  )
}

// Carriage a tabix cut's S lines state as `SM:Z:K12.1,Sakai.1`, which the
// path walk replaces wherever the graph has paths
function carriedSamples(sm: string | undefined) {
  const samples = (sm ?? '')
    .split(',')
    .map(sample => sample.trim())
    .filter(Boolean)
  return samples.length > 0 ? samples : undefined
}

// Declared segments first, in the order of their S lines, then the ones only
// a link or a path names
function segmentOrder({ declared, declarations }: Gfa['segments']) {
  const order = new Int32Array(declared.length)
  order.set(declarations)
  const declaredCount = declarations.length
  let next = declaredCount
  declared.forEach((isDeclared, i) => {
    if (!isDeclared) {
      order[next++] = i
    }
  })
  const renumbered = new Int32Array(declared.length)
  order.forEach((old, i) => {
    renumbered[old] = i
  })
  return { order, renumbered, declaredCount }
}

function nodeTables(gfa: Gfa, order: Int32Array, declaredCount: number) {
  const { lengths: segmentLengths, tags } = gfa.segments
  const lengths = new Int32Array(declaredCount)
  const refs = new Int32Array(declaredCount).fill(-1)
  const starts = new Float64Array(declaredCount)
  const ranks = new Int32Array(declaredCount)
  const depths = new Float64Array(declaredCount)
  const frequencies = new Float64Array(declaredCount)
  const samples = new Array<string[] | undefined>(declaredCount)
  const moved = new Uint8Array(declaredCount)
  const placeholders = new Uint8Array(declaredCount)
  const refNames: string[] = []
  const refIndex = new Map<string, number>()
  for (let i = 0; i < declaredCount; i++) {
    const row = order[i]!
    const bp = segmentLengths[row]!
    lengths[i] = bp
    const refName = stringAt(tags.SN, row)
    const start = numberAt(tags.SO, row)
    const rank = numberAt(tags.SR, row)
    if (refName !== undefined && !Number.isNaN(start) && !Number.isNaN(rank)) {
      const ref = refIndex.get(refName) ?? refNames.length
      if (ref === refNames.length) {
        refNames.push(refName)
        refIndex.set(refName, ref)
      }
      refs[i] = ref
      starts[i] = start
      ranks[i] = rank
    }
    depths[i] = statedDepth(tags, row, bp)
    frequencies[i] = numberAt(tags.AF, row)
    samples[i] = carriedSamples(stringAt(tags.SM, row))
    moved[i] = numberAt(tags.mv, row) === 1 ? 1 : 0
    placeholders[i] = numberAt(tags.nl, row) === 1 ? 1 : 0
  }
  return {
    lengths,
    refs,
    starts,
    ranks,
    refNames,
    ...(stated(depths) ? { depths } : {}),
    ...(stated(frequencies) ? { frequencies } : {}),
    ...(samples.some(Boolean) ? { samples } : {}),
    ...(marked(moved) ? { moved } : {}),
    ...(marked(placeholders) ? { placeholders } : {}),
  }
}

// A P line's name states a range over the bp its path spans, each overlap once
// (`shared`), as a W line's columns do
function walkTables(
  gfa: Gfa,
  renumbered: Int32Array,
  shared: Float64Array | undefined,
) {
  const { paths, segments } = gfa
  const total = paths.steps.reduce((sum, steps) => sum + steps.length, 0)
  const steps = new Int32Array(total)
  const reversed = new Uint8Array(total)
  const offsets = new Int32Array(paths.count + 1)
  const names: string[] = []
  const starts = new Float64Array(paths.count)
  const ends = new Float64Array(paths.count)
  const pLines = new Uint8Array(paths.count)
  for (let p = 0; p < paths.count; p++) {
    const pathSteps = paths.steps[p]!
    const first = offsets[p]!
    let bp = -(shared?.[p] ?? 0)
    for (let s = 0; s < pathSteps.length; s++) {
      steps[first + s] = renumbered[pathSteps[s]!]!
      bp += segments.lengths[pathSteps[s]!]!
    }
    reversed.set(paths.reversed[p]!, first)
    offsets[p + 1] = first + pathSteps.length
    const walk = paths.kinds[p] === 1
    const statedStart = paths.starts[p]!
    const range = walk ? undefined : pathRange(paths.names[p]!, bp)
    const start = walk
      ? Number.isNaN(statedStart)
        ? 0
        : statedStart
      : range && 'path' in range
        ? range.start
        : 0
    names.push(paths.names[p]!)
    starts[p] = start
    ends[p] = !walk
      ? start + bp
      : Number.isNaN(statedStart)
        ? -1
        : Number.isNaN(paths.ends[p]!)
          ? start + bp
          : paths.ends[p]!
    pLines[p] = walk ? 0 : 1
  }
  return {
    names,
    starts,
    ends,
    offsets,
    steps,
    reversed,
    ...(pLines.includes(1) ? { pLines } : {}),
  }
}

// The bp each path's steps share with the step before, and how many paths
// cross such a link and the most bp one shares; undefined where none does. A
// link stated twice has the overlap of its first L line, the one drawn
// (graphTables.ts distinctLinks)
function overlapsWalked({ links, paths, segments }: Gfa) {
  const crossing = (from: number, to: number, strands: number) => {
    const leaves = 2 * from + (strands & 1)
    const enters = 2 * to + (strands & 2 ? 0 : 1)
    return (
      Math.min(leaves, enters) * 2 * segments.count + Math.max(leaves, enters)
    )
  }
  const overlaps = new Map<number, number>()
  if (links.overlaps.some(bp => bp > 0)) {
    links.overlaps.forEach((bp, i) => {
      const key = crossing(links.from[i]!, links.to[i]!, links.strands[i]!)
      if (!overlaps.has(key)) {
        overlaps.set(key, bp)
      }
    })
  }
  const shared = new Float64Array(paths.count)
  let walks = 0
  let largestBp = 0
  if (overlaps.size > 0) {
    paths.steps.forEach((steps, p) => {
      const reversed = paths.reversed[p]!
      for (let s = 1; s < steps.length; s++) {
        const strands = (reversed[s - 1] ? 1 : 0) | (reversed[s] ? 2 : 0)
        const key = crossing(steps[s - 1]!, steps[s]!, strands)
        const bp = overlaps.get(key) ?? 0
        shared[p]! += bp
        largestBp = Math.max(largestBp, bp)
      }
      walks += shared[p]! > 0 ? 1 : 0
    })
  }
  return walks > 0 ? { shared, walkOverlaps: { walks, largestBp } } : undefined
}

/**
 * The tables a GFA stands for, read by
 * [@gmod/gfa](https://github.com/GMOD/gfa-js): the shape a walk file's region
 * comes in, plus each segment's stated depth, `AF`, `SM` and `mv`
 *
 * The tables a GFA stands for, read by @gmod/gfa: every record of every GFA a
 * view draws, its S, L, P and W lines, GFA2's S and E lines, and the S tags a
 * drawing reads (SN/SO/SR, a stated depth, AF, SM, mv and nl).
 * `graphFromTables` turns them into the Graph.
 *
 * @category Loading a graph
 */
export function gfaTables(source: string | Uint8Array): GfaTables {
  const gfa = parseGfa(source, { segmentTags: SEGMENT_TAGS })
  const { order, renumbered, declaredCount } = segmentOrder(gfa.segments)
  const nodes = nodeTables(gfa, order, declaredCount)
  const overlaps = overlapsWalked(gfa)
  const walks = walkTables(gfa, renumbered, overlaps?.shared)
  const links = gfa.links
  const rankZero = new Set<string>()
  nodes.refs.forEach((ref, i) => {
    if (ref >= 0 && nodes.ranks[i] === 0) {
      rankZero.add(nodes.refNames[ref]!)
    }
  })
  const revisited = gfa.header[REVISITED_TAG]
  return {
    nodes: {
      names: Array.from(order, row => segmentName(gfa, row)),
      ...nodes,
    },
    links: {
      from: Int32Array.from(links.from, i => renumbered[i]!),
      to: Int32Array.from(links.to, i => renumbered[i]!),
      strands: links.strands.slice(),
    },
    walks,
    departures: departureTable(),
    ...(gfa.header[WHOLE_BUBBLES_TAG] === 1 ? { wholeBubbles: true } : {}),
    ...(overlaps ? { walkOverlaps: overlaps.walkOverlaps } : {}),
    revisited: statedRevisited(revisited, () =>
      revisitedCount(
        walks.names.map((name, p) => ({
          name,
          segments: walks.steps.subarray(
            walks.offsets[p],
            walks.offsets[p + 1],
          ),
        })),
        rankZero,
      ),
    ),
  }
}

/**
 * The `Graph` a GFA stands for, as text or bytes, before `loadGraph` anchors
 * and checks it
 *
 * @category Loading a graph
 */
export function gfaGraph(source: string | Uint8Array, name?: string) {
  return graphFromTables(gfaTables(source), name)
}

import { REFERENCE_RANK } from '../anchoredNodes'
import { panSNContig, panSNFields, panSNSample } from '../pansn'
import { pathOrigin, pathRecord, stateStrands } from '../pathAnchoring'
import { PathVisits } from '../pathVisits'
import { ownStepRuns, stretchSegments } from './departures'
import {
  FORWARD,
  REVERSED,
  orientSegments,
  respelled,
  respelledStrands,
} from './segmentOrientation'
import { cutEnds } from './walkRuns'

import type {
  Graph,
  GraphEdge,
  GraphNode,
  GraphPath,
  PathOrigin,
  PathVisit,
} from '../types'

/**
 * A graph as typed arrays, the shape a worker can hand across postMessage
 * without copying: what a GFA of S lines tagged LN/SN/SO/SR, L lines and W
 * lines states, with every link end and walk step an index into the node
 * table, and the departures from the reference over the cut, which no GFA
 * line states. `graphFromTables` builds the Graph that converting that GFA
 * builds, and `graphTablesGFA` writes the GFA.
 *
 * @jbrowse/graph-walks 7's `WalkGraph.tables` returns this shape, which
 * typecheck/graphWalks.ts holds equal to its `GraphTables`. `departures` is
 * required, so tables from a reader that states none fail to compile rather
 * than draw no departure; a source with none passes `departureTable()`.
 */
export interface GraphTables {
  nodes: {
    // Names past `lengths.length` belong to segments a link or walk names and
    // no S line declares: they have no node, as in a GFA.
    names: string[]
    lengths: Int32Array
    // where each segment sits, SN as an index into `refNames`, -1 for none
    refs: Int32Array
    starts: Float64Array
    ranks: Int32Array
    refNames: string[]
    // how many times the reference's paths pass each node, 0 for a node
    // placed off the reference; absent from tables another source builds
    passes?: Int32Array
    // 1 where the reference steps the node reversed at `starts`, whether or
    // not a reference walk of the tables reaches it, 0 where forward and for
    // a node placed off the reference; absent from tables another source
    // builds, where a node's strand is its reference walk's step on it
    reversed?: Uint8Array
    placeholders?: Uint8Array
  }
  links: {
    from: Int32Array
    to: Int32Array
    // 1 when the link leaves `from` reversed, 2 when it enters `to` reversed
    strands: Uint8Array
  }
  walks: {
    // sample#haplotype#contig
    names: string[]
    starts: Float64Array
    ends: Float64Array
    // walk i is steps offsets[i] up to offsets[i + 1]
    offsets: Int32Array
    steps: Int32Array
    reversed: Uint8Array
    // where each step lies on the reference, at the pass its row names of a
    // node the reference passes more than once, NaN for a step off it; absent
    // from tables another source builds, which state no pass
    refStarts?: Float64Array
    // bp of each walk a walk-file cut read but kept out, before and after it;
    // absent where the source states none, so a walk's ends say nothing
    trimmedBefore?: Float64Array
    trimmedAfter?: Float64Array
    // the steps of a walk's pieces the cut did not load, each piece on the
    // first walk holding it; NaN for a walk with none
    abridgedSteps?: Float64Array
  }
  // every departure from the reference over the cut, each once
  departures: DepartureTable
  // how many nodes the reference's paths pass more than once, the walk file
  // header's `revisited`, NaN where the source cannot state it: above 0, a
  // run off the reference may be a copy of sequence it passes elsewhere
  revisited: number
  // what lies between each walk's fragments, past its ends and in its
  // departures outside them, as graph-walks' ADR 0001 states it; absent from
  // tables another source builds
  gaps?: GapTable
}

/**
 * The tables a GFA file stands for: GraphTables, which a cut's reader also
 * writes, and what only a file's own lines state. Each node's stated depth
 * (NaN for none), AF (NaN for none), SM's samples, and 1 where mv marks it
 * moved; and 1 for a walk a P line states, whose name keeps the range it
 * states its start by. `wholeBubbles` where the header says the cut holds
 * every bubble under its window whole.
 */
export type GfaTables = GraphTables & {
  // the header's WHOLE_BUBBLES_TAG, which an anchored cut states
  wholeBubbles?: boolean
  // which walks cross overlapping links, as Graph.walkOverlaps
  walkOverlaps?: Graph['walkOverlaps']
  nodes: {
    depths?: Float64Array
    frequencies?: Float64Array
    samples?: (string[] | undefined)[]
    moved?: Uint8Array
  }
  walks: { pLines?: Uint8Array }
}

// The reference walk's name, stripped of the range suffix odgi leaves on a P
// record's name: `referencePath`, else the walk a rank 0 segment's tag names,
// else the first walk, where gbz-base and walk-file cuts write it
export function referenceOf(
  names: string[],
  referencePath: string | undefined,
  rankZero: Set<string>,
) {
  return referencePath !== undefined && names.includes(referencePath)
    ? referencePath
    : (names.find(n => rankZero.has(n)) ?? names[0])
}

// How many segments the reference's walks pass more than once, as a walk
// file's header counts them, of a graph whole: its reference is the one
// `referenceOf` picks with no `referencePath`. NaN with no walk to be it.
export function revisitedCount<T>(
  walks: { name: string; segments: Iterable<T> }[],
  rankZero: Set<string>,
) {
  const names = walks.map(w => pathOrigin(w.name).name)
  const reference = referenceOf(names, undefined, rankZero)
  const passes = new Map<T, number>()
  let revisited = 0
  walks.forEach((w, p) => {
    if (names[p] === reference) {
      for (const segment of w.segments) {
        const n = (passes.get(segment) ?? 0) + 1
        passes.set(segment, n)
        if (n === 2) {
          revisited++
        }
      }
    }
  })
  return reference === undefined ? Number.NaN : revisited
}

// A stretch of a walk's contig per row: `walks` the walk the stretch follows,
// or precedes for a row's start, -1 for a departure outside the row; `edges`
// 0 between two fragments, 1 a row's start, 2 its end, 3 a departure outside
// it; its segments at `segmentOffsets[g]` up to `segmentOffsets[g + 1]`, each
// of a GAP_KINDS kind, a `steps` segment's steps as node indices at
// `stepOffsets[k]` up to `stepOffsets[k + 1]`
export interface GapTable {
  names: string[]
  walks: Int32Array
  edges: Uint8Array
  starts: Float64Array
  ends: Float64Array
  segmentOffsets: Int32Array
  segments: {
    kinds: Uint8Array
    bp: Float64Array
    missingBp: Float64Array
    // the part of missingBp that is N in the path's contig, where stated
    nBp?: Float64Array
    before: Float64Array
    after: Float64Array
    stepOffsets: Int32Array
    steps: Int32Array
    reversed: Uint8Array
  }
}

// A Departure per row (gfa/departures.ts), each strand and `fromSteps` 1 for
// true, its own steps the cut holds as node indices at `offsets[k]` to
// `offsets[k + 1]` of `steps`, and `abridgedSteps` the steps of the pieces
// not loaded among them that no walk counts, NaN where none
export interface DepartureTable {
  names: string[]
  hapStarts: Float64Array
  ownBp: Float64Array
  missingBp: Float64Array
  // the part of missingBp that is N in the path's contig, where stated
  nBp?: Float64Array
  leavePos: Float64Array
  leaveReversed: Uint8Array
  leavePasses: Int32Array
  rejoinPos: Float64Array
  rejoinReversed: Uint8Array
  rejoinPasses: Int32Array
  fromSteps: Uint8Array
  offsets: Int32Array
  steps: Int32Array
  reversed: Uint8Array
  abridgedSteps?: Float64Array
  // how many of a departure's steps follow its leave step before they break,
  // -1 where they run unbroken from the leave step to the rejoin step
  breakAt?: Int32Array
}

export const NOT_LOADED_TAG = 'nl:i:1'

// The header tag a GFA written from tables states their `revisited` in,
// which a reader takes over a count of the text's own walks: a cut's walks
// are no count of the reference's passes past it. `rv:i:3` is a count and
// `rv:Z:*` a source that states none
export const REVISITED_TAG = 'rv'

// The header tag @gmod/gfa-tabix's anchored cut states, `wb:i:1`: it holds
// every bubble under its window whole, so an allele end no link meets is a
// dead end of the graph and not one running out of the cut, save on a
// segment it tags `mv:i:1`, whose links to the rest of its moved component it
// lacks. A cut that hops along links, as a contig layout's does, can stop
// partway through an allele and states none
export const WHOLE_BUBBLES_TAG = 'wb'

export const revisitedTag = (revisited: number) =>
  Number.isNaN(revisited)
    ? `${REVISITED_TAG}:Z:*`
    : `${REVISITED_TAG}:i:${revisited}`

// The `revisited` a header's parsed tag states, NaN for a value that is no
// count, or with no tag the count of the text's own walks
export const statedRevisited = (
  tag: string | number | undefined,
  count: () => number,
) =>
  tag === undefined
    ? count()
    : typeof tag === 'number' && tag >= 0
      ? tag
      : Number.NaN

// A P line states a walk's start only as a range on its name
function pLineName(name: string, start: number, end: number) {
  return start === 0 || !(end >= start) ? name : `${name}:${start}-${end}`
}

/**
 * The name of the GraphPath a walk record of `name` from `start` to `end` is:
 * a PanSN walk's `sample#haplotype#contig`, else a P line's name with its
 * range
 */
export function walkPathName(name: string, start: number, end: number) {
  const fields = panSNFields(name)
  return fields
    ? `${fields.sample}#${fields.haplotype}#${fields.contig}`
    : pLineName(name, start, end)
}

/** The GraphPath `graphFromTables` builds of walk `p`, less its steps */
export function tablePath(
  w: GfaTables['walks'],
  p: number,
): Omit<GraphPath, 'nodeIds'> & { start: number } {
  const walkName = w.names[p]!
  const fields = w.pLines?.[p] ? undefined : panSNFields(walkName)
  const start = w.starts[p]!
  const steps = w.abridgedSteps?.[p] ?? Number.NaN
  const abridged = Number.isNaN(steps) ? {} : { abridgedSteps: steps }
  const trimmedBefore = w.trimmedBefore?.[p]
  const trimmedAfter = w.trimmedAfter?.[p]
  const end = w.ends[p]!
  const stated = end >= start ? { end } : {}
  const name = w.pLines?.[p] ? walkName : walkPathName(walkName, start, end)
  return fields
    ? {
        name,
        start,
        ...stated,
        ...fields,
        ...(trimmedBefore === undefined ? {} : { trimmedBefore }),
        ...(trimmedAfter === undefined ? {} : { trimmedAfter }),
        ...abridged,
      }
    : { name, start, ...stated, contig: panSNContig(walkOrigin(w, p)) }
}

// The path a walk lies on: a P line's name less the range it states its start
// by, read as gfa-to-tabix reads it, else the walk's name less a cut's range
export function walkOrigin(w: GfaTables['walks'], p: number) {
  const name = w.names[p]!
  return w.pLines?.[p]
    ? pathRecord(name, w.ends[p]! - w.starts[p]!).name
    : pathOrigin(name).name
}

// Each list's names, in the order the crossings came, each once
function namesByList(
  lists: Int32Array,
  names: Int32Array,
  listCount: number,
  pathNames: string[],
) {
  const starts = new Int32Array(listCount + 1)
  for (const list of lists) {
    starts[list + 1]!++
  }
  for (let i = 0; i < listCount; i++) {
    starts[i + 1]! += starts[i]!
  }
  const fill = starts.slice(0, listCount)
  const grouped = new Int32Array(lists.length)
  lists.forEach((list, i) => {
    grouped[fill[list]!++] = names[i]!
  })
  const listed = new Int32Array(pathNames.length).fill(-1)
  return Array.from({ length: listCount }, (_, list) => {
    const out: string[] = []
    for (let i = starts[list]!; i < starts[list + 1]!; i++) {
      const k = grouped[i]!
      if (listed[k] !== list) {
        listed[k] = list
        out.push(pathNames[k]!)
      }
    }
    return out
  })
}

// How the file's first walk with steps reads each segment it steps on, FORWARD
// or REVERSED at its first step there, and 0 for any other: the backbone of a
// file whose segments state no place. The first walk is the reference unless a
// caller names one (chooseReferencePath), and it is the backbone here whichever
// is named, so a node's id depends on the file alone and drawings on two
// references share a layout.
function firstWalkReadings(
  w: GfaTables['walks'],
  declared: number,
  count: number,
) {
  const readings = new Uint8Array(count)
  const first = w.names.findIndex((_, p) => w.offsets[p + 1]! > w.offsets[p]!)
  const origin = first < 0 ? undefined : walkOrigin(w, first)
  for (let p = Math.max(first, 0); p < w.names.length; p++) {
    if (walkOrigin(w, p) === origin) {
      for (let s = w.offsets[p]!; s < w.offsets[p + 1]!; s++) {
        const node = w.steps[s]!
        if (node < declared && readings[node] === 0) {
          readings[node] = w.reversed[s] ? REVERSED : FORWARD
        }
      }
    }
  }
  return readings
}

/**
 * Each segment's drawn orientation (segmentOrientation.ts). Counts each
 * segment's walk steps into `traversals` when given one.
 */
function tableOrientation(
  { nodes: n, links: l, walks: w }: Omit<GfaTables, 'departures' | 'revisited'>,
  traversals?: Int32Array,
) {
  const referenceReversals = new Int32Array(n.names.length)
  for (let p = 0; p < w.names.length; p++) {
    const ref = n.refNames.indexOf(walkOrigin(w, p))
    if (ref >= 0) {
      for (let s = w.offsets[p]!; s < w.offsets[p + 1]!; s++) {
        const node = w.steps[s]!
        if (n.refs[node] === ref) {
          referenceReversals[node]! += w.reversed[s] ? 1 : -1
        }
      }
    }
  }
  const placed = n.refs.some(ref => ref >= 0)
  const backbone = placed
    ? new Uint8Array(n.names.length)
    : firstWalkReadings(w, n.lengths.length, n.names.length)
  if (placed) {
    for (let i = 0; i < n.lengths.length; i++) {
      backbone[i] =
        n.refs[i]! >= 0 && n.ranks[i] === REFERENCE_RANK
          ? referenceReversals[i]! > 0
            ? REVERSED
            : FORWARD
          : 0
    }
  }
  const reversals = new Int32Array(n.names.length)
  const stepCount = w.offsets[w.names.length] ?? 0
  for (let s = 0; s < stepCount; s++) {
    const node = w.steps[s]!
    reversals[node]! += w.reversed[s] ? 1 : -1
    if (traversals) {
      traversals[node]!++
    }
  }
  return orientSegments(n.names, backbone, l, reversals)
}

// The links between declared segments, with each one's first statement only,
// either way round (as linkKey.ts keys them). A link is the two node ends it
// joins, whichever way round it is spelled: the end it leaves its first node
// by and the end it enters its second by
function distinctLinks({
  nodes,
  links: l,
}: Pick<GraphTables, 'nodes' | 'links'>) {
  const declared = nodes.lengths.length
  const ends = 2 * nodes.names.length
  const linked = new Set<number>()
  const kept: number[] = []
  for (let i = 0; i < l.from.length; i++) {
    const strands = l.strands[i]!
    const leaves = 2 * l.from[i]! + (strands & 1)
    const enters = 2 * l.to[i]! + (strands & 2 ? 0 : 1)
    const key = Math.min(leaves, enters) * ends + Math.max(leaves, enters)
    if (l.from[i]! < declared && l.to[i]! < declared && !linked.has(key)) {
      linked.add(key)
      kept.push(i)
    }
  }
  return kept.length === l.from.length
    ? l
    : {
        from: Int32Array.from(kept, i => l.from[i]!),
        to: Int32Array.from(kept, i => l.to[i]!),
        strands: Uint8Array.from(kept, i => l.strands[i]!),
      }
}

const nodeIdsOf = (names: string[], orient: Uint8Array) =>
  names.map((segment, i) => `${segment}${orient[i] === REVERSED ? '-' : '+'}`)

/**
 * Each segment's Graph node id: its name and its one drawn orientation.
 */
export function tableNodeIds(
  tables: Omit<GraphTables, 'departures' | 'revisited'>,
) {
  return nodeIdsOf(
    tables.nodes.names,
    tableOrientation({
      ...tables,
      links: distinctLinks(tables),
    }),
  )
}

/**
 * The Graph the tables stand for, the same Graph whether they come from a cut
 * or from a GFA (gfaTables.ts), built by index: a step costs a few array reads
 * and its visit. GFA has no line for a departure, a trimmed walk's bp or the
 * strand the reference steps a node on where no walk reaches it, so only tables
 * from a cut carry `departures`, each walk's trimmed bp and such a node's
 * strand in `nodes.reversed`. Departures count into node depth, as each node's
 * `departureVisits`, and into the walks on links each walk's departures' own
 * steps no fragment of it holds (departures.ts ownStepRuns).
 */
export function graphFromTables(
  {
    nodes: n,
    links,
    walks: w,
    departures,
    revisited,
    gaps,
    wholeBubbles,
    walkOverlaps,
  }: GfaTables,
  name = 'Imported GFA',
): Graph {
  const count = n.names.length
  const l = distinctLinks({ nodes: n, links })
  const declared = n.lengths.length
  const drawnWalks: number[] = []
  for (let p = 0; p < w.names.length; p++) {
    if (w.offsets[p + 1]! > w.offsets[p]!) {
      drawnWalks.push(p)
    }
  }
  const traversals = new Int32Array(count)
  const orient = tableOrientation({ nodes: n, links: l, walks: w }, traversals)
  const ids = nodeIdsOf(n.names, orient)
  const departed = ownStepRuns({ nodes: n, walks: w, departures })
  const rankZero = new Set<string>()
  for (let i = 0; i < n.lengths.length; i++) {
    if (n.ranks[i] === REFERENCE_RANK && n.refs[i]! >= 0) {
      rankZero.add(n.refNames[n.refs[i]!]!)
    }
  }
  const endsOn = w.refStarts && w.names.find(walk => rankZero.has(walk))
  const ends = endsOn
    ? cutEnds({ nodes: n, links, walks: w, departures, revisited }, endsOn)
    : []
  const departureVisits = new Array<PathVisit[] | undefined>(count)
  let departedSteps = 0
  for (const { walk, steps, held, starts, reversed } of departed) {
    const path = tablePath(w, walk).name
    const sample = panSNSample(path)
    steps.forEach((node, i) => {
      if (!held[i]) {
        const visit: PathVisit = {
          path,
          sample,
          start: starts[i]!,
          strand: reversed[i] ? '-' : '+',
        }
        const visits = departureVisits[node]
        if (visits) {
          visits.push(visit)
        } else {
          departureVisits[node] = [visit]
        }
      }
    })
    departedSteps += steps.length
  }

  const nodes: GraphNode[] = []
  let depthStated = false
  for (let i = 0; i < declared; i++) {
    const ref = n.refs[i]!
    const visits = departureVisits[i]
    const strand =
      n.reversed && n.ranks[i] === REFERENCE_RANK
        ? n.reversed[i] === 1
          ? '-'
          : '+'
        : undefined
    const statedDepth = n.depths?.[i] ?? Number.NaN
    const frequency = n.frequencies?.[i] ?? Number.NaN
    depthStated ||= !Number.isNaN(statedDepth)
    nodes.push({
      id: ids[i]!,
      name: n.names[i]!,
      length: n.lengths[i]!,
      depth: Number.isNaN(statedDepth)
        ? drawnWalks.length > 0
          ? traversals[i]! + (visits?.length ?? 0)
          : 1
        : statedDepth,
      ...(frequency >= 0 ? { frequency } : {}),
      stable:
        ref < 0
          ? undefined
          : {
              refName: n.refNames[ref]!,
              start: n.starts[i]!,
              rank: n.ranks[i]!,
              ...(strand ? { strand } : {}),
            },
      samples: n.samples?.[i],
      ...(n.moved?.[i] === 1 ? { moved: true as const } : {}),
      ...(n.placeholders?.[i] === 1 ? { placeholder: true as const } : {}),
      ...(visits ? { departureVisits: visits } : {}),
    })
  }

  // Each link under both its spellings, `L a sa b sb` from a and `L b ~sb a
  // ~sa` from b, kept per segment as [neighbour, strands, link, ...], so a
  // step finds the one link it takes whichever way its walk reads it
  const edges: GraphEdge[] = []
  const neighbours = new Array<number[] | undefined>(count)
  const addSide = (a: number, b: number, strands: number, link: number) => {
    const near = neighbours[a]
    if (near) {
      near.push(b, strands, link)
    } else {
      neighbours[a] = [b, strands, link]
    }
  }
  for (let i = 0; i < l.from.length; i++) {
    const flip = respelled(n.names, orient, l, i)
    const a = flip ? l.to[i]! : l.from[i]!
    const b = flip ? l.from[i]! : l.to[i]!
    const strands = flip ? respelledStrands(l.strands[i]!) : l.strands[i]!
    edges.push({
      from: ids[a]!,
      to: ids[b]!,
      fromStrand: strands & 1 ? '-' : '+',
      toStrand: strands & 2 ? '-' : '+',
    })
    addSide(a, b, strands, i)
    addSide(b, a, respelledStrands(strands), i)
  }
  // the same, flattened for the walk steps to look up
  const adjacency = new Int32Array(count + 1)
  for (let a = 0; a < count; a++) {
    adjacency[a + 1] = adjacency[a]! + (neighbours[a]?.length ?? 0) / 3
  }
  const adjacentNode = new Int32Array(adjacency[count]!)
  const adjacentStrands = new Uint8Array(adjacency[count]!)
  const adjacentLink = new Int32Array(adjacency[count]!)
  for (let a = 0; a < count; a++) {
    const near = neighbours[a] ?? []
    for (let j = 0; j < near.length; j += 3) {
      const at = adjacency[a]! + j / 3
      adjacentNode[at] = near[j]!
      adjacentStrands[at] = near[j + 1]!
      adjacentLink[at] = near[j + 2]!
    }
  }
  const linkOf = (
    a: number,
    b: number,
    aReversed: number | boolean | undefined,
    bReversed: number | boolean | undefined,
  ) => {
    const strands = (aReversed ? 1 : 0) | (bReversed ? 2 : 0)
    for (let j = adjacency[a]!; j < adjacency[a + 1]!; j++) {
      if (adjacentNode[j] === b && adjacentStrands[j] === strands) {
        return adjacentLink[j]!
      }
    }
    return -1
  }

  // Each link holds a walk's name once, in the order walks first take it.
  // A crossing is recorded flat, a fragment of a haplotype naming it again,
  // and grouped by link with repeats dropped once at the end: an array per
  // link grown at each crossing, searched for the name, was most of AMY1's
  // load, 1,816 fragments of 233 samples.
  const nameIndex = new Map<string, number>()
  const pathNames: string[] = []
  // a walk or a departure's run crosses at most a link per step
  const crossedLink = new Int32Array(
    (w.offsets[w.names.length] ?? 0) + departedSteps,
  )
  const crossedName = new Int32Array(crossedLink.length)
  let crossings = 0
  const lastWalk = new Int32Array(edges.length).fill(-1)
  const linkPasses = new Int32Array(edges.length)
  const paths: GraphPath[] = []
  const anchorPaths: PathOrigin[] = []
  // each segment's visits, a block sized by its traversals that is placed at
  // its first visit and filled in walk order
  const totalSteps = w.offsets[w.names.length] ?? 0
  const visitPath = new Int32Array(totalSteps)
  const visitStart = new Float64Array(totalSteps)
  const visitReversed = new Uint8Array(totalSteps)
  const fill = new Int32Array(count).fill(-1)
  const visitOrder: number[] = []
  const blocks = [0]
  const pathSamples: string[] = []
  // a P line's name carries its range, which the visits drop as pathOrigin does
  const edgeNameIndex = new Map<string, number>()
  const edgeNames: string[] = []
  for (const p of drawnWalks) {
    const head = tablePath(w, p)
    const { start, name: pathName } = head
    const visitName =
      head.sample !== undefined
        ? pathName
        : w.pLines?.[p]
          ? walkOrigin(w, p)
          : w.names[p]!
    let named = nameIndex.get(visitName)
    if (named === undefined) {
      named = pathNames.length
      nameIndex.set(visitName, named)
      pathNames.push(visitName)
      pathSamples.push(panSNSample(visitName))
    }
    let edgeNamed = edgeNameIndex.get(pathName)
    if (edgeNamed === undefined) {
      edgeNamed = edgeNames.length
      edgeNameIndex.set(pathName, edgeNamed)
      edgeNames.push(pathName)
    }
    const visitSample = pathSamples[named]!
    const first = w.offsets[p]!
    const nodeIds = new Array<string>(w.offsets[p + 1]! - first)
    let pos = start
    let prev = -1
    for (let s = first; s < w.offsets[p + 1]!; s++) {
      const node = w.steps[s]!
      nodeIds[s - first] = ids[node]!
      if (fill[node] === -1) {
        fill[node] = blocks.at(-1)!
        blocks.push(fill[node] + traversals[node]!)
        visitOrder.push(node)
      }
      const at = fill[node]!++
      visitPath[at] = named
      visitStart[at] = pos
      visitReversed[at] = w.reversed[s]!
      pos += node < declared ? n.lengths[node]! : 0
      if (prev >= 0) {
        const link = linkOf(prev, node, w.reversed[s - 1], w.reversed[s])
        if (link >= 0) {
          linkPasses[link]!++
        }
        if (link >= 0 && lastWalk[link] !== p) {
          lastWalk[link] = p
          crossedLink[crossings] = link
          crossedName[crossings++] = edgeNamed
        }
      }
      prev = node
    }
    const refStarts = w.refStarts?.subarray(first, w.offsets[p + 1])
    const pathEnds = ends[p]
    paths.push({
      ...head,
      nodeIds,
      ...(refStarts ? { refStarts } : {}),
      ...(pathEnds ? { ends: pathEnds } : {}),
    })
    anchorPaths.push({
      name: visitName,
      sample: visitSample,
      start,
      length: pos - start,
      ...(head.end === undefined ? { startUnstated: true } : {}),
    })
  }
  for (const { walk, steps, held, reversed } of departed) {
    const edgeNamed = edgeNameIndex.get(tablePath(w, walk).name)!
    for (let i = 1; i < steps.length; i++) {
      const link =
        held[i - 1] && held[i]
          ? -1
          : linkOf(steps[i - 1]!, steps[i]!, reversed[i - 1], reversed[i])
      if (link >= 0) {
        linkPasses[link]!++
        crossedLink[crossings] = link
        crossedName[crossings++] = edgeNamed
      }
    }
  }
  const linkNames = namesByList(
    crossedLink.subarray(0, crossings),
    crossedName,
    edges.length,
    edgeNames,
  )
  edges.forEach((edge, i) => {
    const names = linkNames[i]!
    if (names.length > 0) {
      edge.pathIds = names
      edge.passes = linkPasses[i]
    }
  })

  const pathVisits =
    drawnWalks.length > 0
      ? new PathVisits({
          segments: visitOrder.map(node => n.names[node]!),
          offsets: Int32Array.from(blocks),
          path: visitPath.subarray(0, blocks.at(-1)),
          start: visitStart.subarray(0, blocks.at(-1)),
          reversed: visitReversed.subarray(0, blocks.at(-1)),
          paths: pathNames,
          samples: pathSamples,
        })
      : undefined
  if (pathVisits) {
    stateStrands(nodes, pathVisits)
  }
  return {
    name,
    nodes,
    edges,
    paths: pathVisits ? paths : undefined,
    anchorPaths: pathVisits ? anchorPaths : undefined,
    pathVisits,
    anchoredBy: nodes.some(node => node.stable) ? 'tags' : undefined,
    revisited,
    ...(wholeBubbles ? { wholeBubbles } : {}),
    ...(walkOverlaps ? { walkOverlaps } : {}),
    ...(depthStated ? { depthStated } : {}),
    ...(departures.names.length > 0 ? { departures } : {}),
    ...(gaps && gaps.names.length > 0 ? { gaps: graphGaps(gaps, ids) } : {}),
  }
}

function graphGaps(t: GapTable, ids: ArrayLike<string>) {
  return t.names.map((name, g) => ({
    name,
    edge: t.edges[g]!,
    start: t.starts[g]!,
    end: t.ends[g]!,
    segments: stretchSegments(t, g, i => ids[i]!),
  }))
}

/**
 * Writes a region read from a walk file as GFA
 *
 * The tables as GFA text: a header that states their `revisited` where they
 * have one, S lines in table order, a placeholder's tagged `nl:i:1`, then L
 * lines, then a W line per walk, or a P line for a walk a P line stated,
 * under the name it has, and for one whose name has fewer than three PanSN
 * parts
 *
 * @category Loading a graph
 */
export function graphTablesGFA({
  nodes,
  links,
  walks,
  revisited,
}: Pick<GfaTables, 'nodes' | 'links' | 'walks'> &
  Partial<Pick<GraphTables, 'revisited'>>) {
  const { names } = nodes
  const lines = [
    revisited === undefined
      ? 'H\tVN:Z:1.1'
      : `H\tVN:Z:1.1\t${revisitedTag(revisited)}`,
  ]
  for (let i = 0; i < nodes.lengths.length; i++) {
    const ref = nodes.refs[i]!
    const stable =
      ref < 0
        ? ''
        : `\tSN:Z:${nodes.refNames[ref]}\tSO:i:${nodes.starts[i]}\tSR:i:${nodes.ranks[i]}`
    const placeholder =
      nodes.placeholders?.[i] === 1 ? `\t${NOT_LOADED_TAG}` : ''
    lines.push(
      `S\t${names[i]}\t*\tLN:i:${nodes.lengths[i]}${stable}${placeholder}`,
    )
  }
  for (let i = 0; i < links.from.length; i++) {
    const strands = links.strands[i]!
    lines.push(
      `L\t${names[links.from[i]!]}\t${strands & 1 ? '-' : '+'}\t${names[links.to[i]!]}\t${strands & 2 ? '-' : '+'}\t0M`,
    )
  }
  for (let p = 0; p < walks.names.length; p++) {
    const name = walks.names[p]!
    const stated = walks.pLines?.[p] === 1
    const fields = stated ? undefined : panSNFields(name)
    const start = walks.starts[p]!
    const end = walks.ends[p]!
    const steps = []
    for (let s = walks.offsets[p]!; s < walks.offsets[p + 1]!; s++) {
      steps.push([names[walks.steps[s]!]!, walks.reversed[s]] as const)
    }
    lines.push(
      fields
        ? `W\t${fields.sample}\t${fields.haplotype}\t${fields.contig}\t${end >= start ? `${start}\t${end}` : '*\t*'}\t${steps.map(([id, rev]) => (rev ? '<' : '>') + id).join('')}`
        : `P\t${stated ? name : pLineName(name, start, end)}\t${steps.map(([id, rev]) => id + (rev ? '-' : '+')).join(',')}\t*`,
    )
  }
  return lines.join('\n')
}

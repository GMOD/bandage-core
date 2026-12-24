import { isBackbone } from '../anchoredNodes'
import { pathSteps } from '../layout/tubeMapLayout'
import { referenceWalkName } from '../layout/walkRowRuns'
import { pathOrigin, recordWalk } from '../pathAnchoring'
import { PathVisitsBuilder } from '../pathVisits'
import { stepVisits } from '../stepVisits'
import { compareValues } from '../util/canonicalOrder'
import { ownStrand } from '../util/geometry'
import { pushTo } from '../util/groups'

import type { PathStep } from '../layout/tubeMapLayout'
import type { CopyOf, Graph, GraphEdge, GraphNode, GraphPath } from '../types'

// A walk that reads a segment twice, or reads it backwards where the others
// read it forwards, turns back in a tube map, and a repeat such as C4 or LPA is
// mostly turns. This lines the walks up first, and gives each visit that is out
// of the order the others keep a node of its own, which says what it copies.
//
// The nodes are kept in one line, which the reference starts. Each further walk,
// those sharing most with the reference first, takes the heaviest chain by bp
// of nodes already in the line that it reads in the line's order and on the
// line's strand. Its other visits are put into the line between them.

type Strand = '+' | '-'

const otherStrand = { '+': '-', '-': '+' } as const

// One place in the line: a node read on one strand
interface Slot {
  node: GraphNode
  strand: Strand
  at: number
}

const stepKey = ({ node, strand }: PathStep) => `${node.id}${strand}`

const readBackwards = (steps: readonly PathStep[]) =>
  steps
    .map(({ node, strand }) => ({ node, strand: otherStrand[strand] }))
    .reverse()

// What a copy of `node` read on `strand` copies: where on the reference that
// lies, for a reference node or a copy of one, and whether it is read the other
// way from there, or from `home`, the strand the node was first read on
function sourceOfCopy(node: GraphNode, strand: Strand, home: Strand): CopyOf {
  const forwards = isBackbone(node) ? (node.stable.strand ?? '+') : home
  return {
    names: [node.name],
    ...(isBackbone(node)
      ? {
          refName: node.stable.refName,
          start: node.stable.start,
          end: node.stable.start + node.length,
        }
      : {}),
    ...(strand === forwards ? {} : { reversed: true as const }),
  }
}

class Line {
  slots: Slot[] = []
  private byStep = new Map<string, Slot[]>()
  private copies = new Map<string, number>()
  private home = new Map<string, Strand>()

  constructor(private taken: Set<string>) {}

  // The place a visit first takes is the node itself; each further one is a
  // copy, at `reference` bp where it is the reference that reads it again
  private place(step: PathStep, reference?: { start: number }): Slot {
    const { node, strand } = step
    const copy = (this.copies.get(node.id) ?? 0) + 1
    this.copies.set(node.id, copy)
    const home = this.home.get(node.id) ?? strand
    this.home.set(node.id, home)
    const slot = {
      // named for the strand the line reads it on, so that every walk lined
      // up with it runs left to right
      node:
        copy > 1
          ? this.copied(step, copy, home, reference)
          : ownStrand(node.id) === strand
            ? node
            : { ...node, id: `${node.name}${strand}` },
      strand,
      at: 0,
    }
    pushTo(this.byStep, stepKey(step), slot)
    return slot
  }

  private copied(
    { node, strand }: PathStep,
    copy: number,
    home: Strand,
    reference: { start: number } | undefined,
  ): GraphNode {
    let name = `${node.name}~${copy}`
    while (this.taken.has(name)) {
      name = `${name}~`
    }
    this.taken.add(name)
    return {
      ...node,
      id: `${name}${strand}`,
      name,
      ...(node.stable
        ? {
            stable: reference
              ? { ...node.stable, start: reference.start, strand }
              : { ...node.stable, rank: Math.max(1, node.stable.rank) },
          }
        : {}),
      copyOf: sourceOfCopy(node, strand, home),
    }
  }

  // Puts the reference's own steps in the line, each at its bp
  start(steps: readonly (PathStep & { start: number })[]) {
    this.slots = steps.map((step, at) => ({ ...this.place(step, step), at }))
    this.byStep.clear()
    steps.forEach((step, i) => {
      pushTo(this.byStep, stepKey(step), this.slots[i]!)
    })
  }

  // How a step reads its node against the line's first reading of it: 1 the
  // same way, -1 the other, 0 where the line has none
  private way({ node, strand }: PathStep) {
    const home = this.home.get(node.id)
    return home === undefined ? 0 : home === strand ? 1 : -1
  }

  // The bp of `steps` on nodes the line holds, on either strand
  sharedBp(steps: readonly PathStep[]) {
    return steps.reduce(
      (bp, step) => bp + Math.abs(this.way(step)) * step.node.length,
      0,
    )
  }

  // Whether a walk is stored from its other end. Its two ends say, since an
  // inversion can hold most of a window; where they differ, most of its bp does
  isTurned(steps: readonly PathStep[]) {
    const ways = steps.map(step => this.way(step))
    const ends = (ways.find(way => way) ?? 0) + (ways.findLast(way => way) ?? 0)
    return ends === 0
      ? steps.reduce((bp, { node }, i) => bp + ways[i]! * node.length, 0) < 0
      : ends < 0
  }

  // Each step's place, making places for those off the walk's heaviest chain
  align(steps: readonly PathStep[]): Slot[] {
    const chain = this.heaviestChain(steps)
    const made = new Map<number, Slot[]>()
    let last = -1
    const taken = steps.map((step, i) => {
      const slot = chain.get(i)
      if (slot) {
        last = slot.at
        return slot
      }
      const own = this.place(step)
      pushTo(made, last, own)
      return own
    })
    if (made.size > 0) {
      // a walk that meets the line nowhere goes after all of it
      const before = chain.size > 0 ? (made.get(-1) ?? []) : []
      const after = chain.size > 0 ? [] : (made.get(-1) ?? [])
      this.slots = [
        ...before,
        ...this.slots.flatMap(slot => [slot, ...(made.get(slot.at) ?? [])]),
        ...after,
      ]
      this.slots.forEach((slot, at) => {
        slot.at = at
      })
    }
    return taken
  }

  // The places the walk shares with the line, by step: of the chains of them
  // that run on in both, the one of most bp. The best chain ending before each
  // place is kept in a Fenwick tree of maxima.
  private heaviestChain(steps: readonly PathStep[]) {
    const size = this.slots.length
    const bestScore = new Float64Array(size + 1)
    const bestLink = new Int32Array(size + 1).fill(-1)
    const links: { step: number; slot: Slot; from: number; score: number }[] =
      []
    let top = -1
    steps.forEach((step, i) => {
      const first = links.length
      for (const slot of this.byStep.get(stepKey(step)) ?? []) {
        let score = 0
        let from = -1
        for (let k = slot.at; k > 0; k -= k & -k) {
          if (bestScore[k]! > score) {
            score = bestScore[k]!
            from = bestLink[k]!
          }
        }
        const before = links[from]
        // of chains alike, the one through the most nodes that are no copy, and
        // then the one whose places lie side by side: with neither, a walk that
        // reads the reference's node could be drawn to skip it for another
        // walk's copy of it
        const joined = before?.step === i - 1 && before.slot.at === slot.at - 1
        links.push({
          step: i,
          slot,
          from,
          score:
            score +
            step.node.length +
            (joined ? 0.5 : 0) +
            (slot.node.copyOf ? 0 : 1),
        })
      }
      // a step takes one place, so its places are entered together
      for (let m = first; m < links.length; m++) {
        const { slot, score } = links[m]!
        for (let k = slot.at + 1; k <= size; k += k & -k) {
          if (score > bestScore[k]!) {
            bestScore[k] = score
            bestLink[k] = m
          }
        }
        if (top < 0 || score > links[top]!.score) {
          top = m
        }
      }
    })
    const chain = new Map<number, Slot>()
    for (let link = links[top]; link; link = links[link.from]) {
      chain.set(link.step, link.slot)
    }
    return chain
  }
}

const withStarts = (steps: readonly PathStep[], start: number) => {
  let at = start
  return steps.map(step => {
    const placed = { ...step, start: at }
    at += step.node.length
    return placed
  })
}

// The reference as it is read, each step at its bp: its walks in order of
// where they start, or the nodes that state a place on it where no walk is it
function referenceSteps(
  graph: Graph,
  walks: readonly (readonly PathStep[])[],
  isReference: (path: GraphPath) => boolean,
) {
  const records = (graph.paths ?? []).flatMap((path, p) =>
    isReference(path)
      ? [{ start: path.start ?? pathOrigin(path.name).start, steps: walks[p]! }]
      : [],
  )
  const read = records
    .sort((a, b) => a.start - b.start)
    .flatMap(({ start, steps }) => withStarts(steps, start))
  const backbone = graph.nodes.filter(isBackbone)
  // a tagged graph's coordinates may be of a walk it does not hold, and the walk
  // named for it another haplotype's, on coordinates of its own
  const first = new Map(read.toReversed().map(step => [step.node.id, step]))
  const agrees = backbone.every(
    node => first.get(node.id)?.start === node.stable.start,
  )
  return backbone.length === 0 || agrees
    ? read
    : backbone
        .sort(
          (a, b) =>
            compareValues(a.stable.refName, b.stable.refName) ||
            a.stable.start - b.stable.start,
        )
        .map(node => ({
          node,
          strand: node.stable.strand ?? '+',
          start: node.stable.start,
        }))
}

/**
 * The unroll step: a graph on which no walk turns back. Each visit a walk makes
 * out of the order the others keep, a further copy of a repeat or a stretch
 * read backwards, is a node of its own, whose `copyOf` says what it copies.
 * A graph no walk turns back on, one without walks, and one with reads, which
 * align to nodes and not to copies, are given back as they are.
 *
 * @category Figures
 */
export function unrolled(graph: Graph): Graph {
  const paths = graph.paths ?? []
  if (paths.length === 0 || graph.reads) {
    return graph
  }
  const walks = pathSteps(graph)
  const name = referenceWalkName(graph)
  const isReference = (path: GraphPath) => pathOrigin(path.name).name === name
  const reference = referenceSteps(graph, walks, isReference)
  const line = new Line(new Set(graph.nodes.map(node => node.name)))
  line.start(reference.length > 0 ? reference : withStarts(walks[0]!, 0))

  const shared = walks.map(steps => line.sharedBp(steps))
  const flipped: boolean[] = []
  const order = paths
    .map((path, p) => ({ p, own: isReference(path) }))
    .sort((a, b) => +b.own - +a.own || shared[b.p]! - shared[a.p]! || a.p - b.p)
  const slots: Slot[][] = []
  const known = new Map<string, Slot[]>()
  for (const { p } of order) {
    // against the line as it stands, which may hold a contig the reference
    // does not
    flipped[p] = line.isTurned(walks[p]!)
    const read = flipped[p] ? readBackwards(walks[p]!) : walks[p]!
    const route = read.map(stepKey).join(' ')
    const taken = known.get(route) ?? line.align(read)
    known.set(route, taken)
    slots[p] = taken
  }
  return line.slots.some(slot => slot.node.copyOf)
    ? rebuilt(graph, line.slots, slots, flipped)
    : graph
}

// The copies whose every walk reads their sequence there alone: a stretch
// moved or turned, and not one read again
function movedHere(line: readonly Slot[], slots: readonly (readonly Slot[])[]) {
  const sourceOf = ({ node }: Slot) => node.copyOf?.names[0] ?? node.name
  const again = new Set<string>()
  for (const walk of new Set(slots)) {
    const at = new Map<string, Slot>()
    for (const slot of walk) {
      const other = at.get(sourceOf(slot))
      if (other) {
        again.add(other.node.id)
        again.add(slot.node.id)
      }
      at.set(sourceOf(slot), slot)
    }
  }
  return new Set(
    line.flatMap(({ node }) =>
      node.copyOf && !again.has(node.id) ? [node.id] : [],
    ),
  )
}

// The graph of the line's nodes, with those no walk visits, and the walks'
// own links
function rebuilt(
  graph: Graph,
  line: readonly Slot[],
  slots: readonly (readonly Slot[])[],
  flipped: readonly boolean[],
): Graph {
  const paths = graph.paths ?? []
  const byId = new Map(graph.nodes.map(node => [node.id, node]))
  const visits = graph.pathVisits
  const filed = visits && stepVisits(visits, paths, id => byId.get(id)?.name)
  const pathVisits = new PathVisitsBuilder()
  const edges = new Map<string, GraphEdge>()
  const depth = new Map<string, number>()
  const walked = paths.map((path, p): GraphPath => {
    const steps = flipped[p] ? readBackwards(slots[p]!) : slots[p]!
    const walk = recordWalk(visits, path.name)
    let at = path.start ?? pathOrigin(path.name).start
    steps.forEach(({ node, strand }, i) => {
      depth.set(node.id, (depth.get(node.id) ?? 0) + 1)
      const visit = filed?.[p]?.[i] ?? -1
      pathVisits.add(
        node.name,
        walk,
        path.sample ?? walk,
        visits && visit >= 0 ? visits.start[visit]! : at,
        strand === '-',
      )
      at += node.length
      const next = steps[i + 1]
      if (next) {
        const key = `${node.id}${strand}\t${next.node.id}${next.strand}`
        const turned = `${next.node.id}${otherStrand[next.strand]}\t${node.id}${otherStrand[strand]}`
        const edge = edges.get(key) ?? edges.get(turned)
        if (edge) {
          edge.pathIds!.push(path.name)
        } else {
          edges.set(key, {
            from: node.id,
            to: next.node.id,
            fromStrand: strand,
            toStrand: next.strand,
            pathIds: [path.name],
          })
        }
      }
    })
    return {
      ...path,
      nodeIds: steps.map(step => step.node.id),
      refStarts: undefined,
    }
  })
  const visited = (node: GraphNode) => depth.get(node.id)
  const moved = movedHere(line, slots)
  const given = new Set(graph.nodes.map(node => node.name))
  const lined = new Map(
    line.flatMap(({ node }) =>
      given.has(node.name) ? [[node.name, node] as const] : [],
    ),
  )
  return {
    ...graph,
    nodes: [
      ...graph.nodes.map(node => lined.get(node.name) ?? node),
      ...line.flatMap(({ node }) => (lined.has(node.name) ? [] : [node])),
    ].map(node => ({
      ...node,
      depth: visited(node) ?? node.depth,
      ...(node.copyOf && moved.has(node.id)
        ? { copyOf: { ...node.copyOf, moved: true as const } }
        : {}),
    })),
    edges: [...edges.values()],
    paths: walked,
    pathVisits: pathVisits.build(),
    departures: undefined,
    gaps: undefined,
  }
}

const NEITHER = 'own'

// What kind of sequence a node is to a reader: new, or a copy, read forwards
// or backwards. A fold or a merge joins only nodes of one kind.
export const copyKind = (node: GraphNode) =>
  node.copyOf ? (node.copyOf.reversed ? 'reversed' : 'copied') : NEITHER

// Whether two copies, the second read straight after the first, copy one
// stretch of the reference, but for under `tolerance` bp between them
export function copiesRunOn(a: GraphNode, b: GraphNode, tolerance = 1) {
  const from = a.copyOf?.reversed ? a.copyOf.start : a.copyOf?.end
  const to = b.copyOf?.reversed ? b.copyOf.end : b.copyOf?.start
  return (
    from === undefined || to === undefined || Math.abs(to - from) < tolerance
  )
}

const bpOf = (of: readonly { length: number }[]) =>
  of.reduce((bp, { length }) => bp + length, 0)

// What a node made of several copies, copies: their names, and the stretch of
// the reference that most of their bp lies on, copies under `tolerance` bp
// apart being one stretch
export function joinedCopies(
  nodes: readonly GraphNode[],
  tolerance = 1,
): CopyOf | undefined {
  const copied = nodes.flatMap(({ copyOf, length }) =>
    copyOf ? [{ copyOf, length }] : [],
  )
  const first = copied[0]?.copyOf
  if (!first) {
    return undefined
  }
  const stretches: {
    refName: string
    start: number
    end: number
    bp: number
  }[] = []
  const placed = copied
    .flatMap(({ copyOf: { refName, start, end }, length }) =>
      refName !== undefined && start !== undefined && end !== undefined
        ? [{ refName, start, end, bp: length }]
        : [],
    )
    .sort((a, b) => compareValues(a.refName, b.refName) || a.start - b.start)
  for (const copy of placed) {
    const last = stretches.at(-1)
    if (last?.refName === copy.refName && copy.start - last.end < tolerance) {
      last.end = Math.max(last.end, copy.end)
      last.bp += copy.bp
    } else {
      stretches.push({ ...copy })
    }
  }
  const [most] = stretches.sort((a, b) => b.bp - a.bp)
  return {
    names: copied.flatMap(({ copyOf }) => copyOf.names),
    ...(most
      ? {
          refName: most.refName,
          start: most.start,
          end: most.end,
          ...(stretches.length > 1 ? { partly: true as const } : {}),
        }
      : {}),
    ...(first.reversed ? { reversed: true as const } : {}),
    ...(2 * bpOf(copied.filter(({ copyOf }) => copyOf.moved)) > bpOf(copied)
      ? { moved: true as const }
      : {}),
  }
}

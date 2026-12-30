import { REFERENCE_RANK, isAnchored } from '../anchoredNodes'
import { polylineSlice } from '../layout/mergeRuns'
import { pathOrigin, pathWalk, stepsAlongContig } from '../pathAnchoring'
import { ownStrand, svgPath } from '../util/geometry'
import { groupBy, pushAll, pushTo } from '../util/groups'
import { partitionPoint } from '../util/partitionPoint'

import type { AnchoredNode } from '../anchoredNodes'
import type { Graph, NodeSegment } from '../types'

// A gene as the pins need it: its name, its span on the reference, and the
// exons of all its transcripts merged into one set of intervals.
export interface GeneModel {
  name: string
  refName: string
  start: number
  end: number
  strand: number
  exons: { start: number; end: number }[]
  // what of them is coding sequence, where the file states it
  coding?: { start: number; end: number }[]
  // what genes.encoding.color may name; null where a host reads several values
  fields?: Readonly<Record<string, string | null>>
}

// A gene drawn onto the graph: its exons as stretches of the nodes that carry
// them, in layout units, and one point to pin its name to. A gene lands on the
// nodes whose stable coordinate lies on its sequence: the backbone, and a
// level-of-detail tier's bubble nodes, each a span of the reference. An
// allele's coordinate is on its own assembly, so it shows no exon even where a
// haplotype's own annotation would put one.
export interface GenePin {
  gene: GeneModel
  // an SVG path of the exon stretches, in layout units
  exons: string
  // the same stretches per node, for a drawing sized to each node, as a path
  // and as points
  exonsByNode: { nodeId: string; d: string; stretches: NodeSegment[][] }[]
  // every node the gene lies over, the only ones its name may cover
  nodeIds: ReadonlySet<string>
  // the stretch of each drawn node the gene lies over, as fractions along
  // the node's line, where a name whose pin the pane does not show finds the
  // nearest point of the gene it does
  body: { nodeId: string; from: number; to: number }[]
  // where the name goes: the middle of its drawn exon nearest its midpoint, of
  // those no other gene has an exon over where it has one; with no exon drawn,
  // the point of it nearest its midpoint; on a reference copy with no drawn node of its own, the middle of
  // the drawn node the reference walks most of it over
  at: NodeSegment
  // the middle of each of its drawn exons in the order a name takes them, `at`
  // first, for a pane that does not show that one
  exonsAt?: readonly NodeSegment[]
  // how much of the gene's span the drawing holds, so a label can say when a
  // gene runs off it: on the reference, the drawn backbone's share; on a
  // haplotype's own contig, the share inside its walk's records of that contig
  covered: number
  // of the gene's stretch inside its contig's walk records, the share the
  // drawn nodes anchored on that contig hold. Under half where the reference
  // walks that stretch over nodes it passed before, as through a collapsed
  // repeat's later copies, whose sequence is drawn where the first copy is
  // pinned, and where a haplotype walks it over the reference's nodes, its
  // own being the variants along the way. 1 where no walk of the contig is cut
  anchored: number
  // on a reference copy mostly not held (heldOnOwnNodes), the bp of each node
  // the reference walks its stretch over, drawn or not
  walkedOver?: ReadonlyMap<string, number>
  // whether the gene lies on the reference's own sequence
  onReference: boolean
  // set on a gene its carriers' annotation puts on a site's node (siteGenes.ts),
  // which is named there whatever the reference carries: how many haplotypes take
  // the site, or where not each of the haplotypes read has the gene, how many `of`
  // them do; and `uncounted` where its label is not to say
  onSite?: { haplotypes: number; of?: number; uncounted?: true }
  // how many of the graph's walks step any node the gene lies over
  walks: number
}

// A pass of the walk a node is anchored on through the node: where on the
// walk's contig it starts, and the strand it reads the node on
interface AnchoredPass {
  node: AnchoredNode
  start: number
  strand: '+' | '-' | undefined
}

// Every pass of the walks on one refName in offset order, for finding the
// nodes a gene lies over without reading the rest. `reach` is the longest
// node: a pass over a gene's start begins no further before it than that.
interface RefNameNodes {
  passes: AnchoredPass[]
  reach: number
  reference: boolean
}

// What a graph says of its genes that no layout or drag changes, read once
// per graph: its anchored nodes by refName, where its walks lie on each
// contig, and how many walks step the nodes under each gene span asked about
interface GraphGenes {
  byRefName: Map<string, RefNameNodes>
  lengths: Map<string, number>
  stretches: Map<string, Interval[]>
  walks: Map<string, number>
  walkedOver: Map<string, Map<string, number>>
}

const graphGenesCache = new WeakMap<Graph, GraphGenes>()

function graphGenesOf(graph: Graph) {
  let known = graphGenesCache.get(graph)
  if (!known) {
    const lengths = new Map(graph.nodes.map(n => [n.id, n.length]))
    known = {
      byRefName: anchoredByRefName(graph),
      lengths,
      stretches: walkStretches(graph, lengths),
      walks: new Map(),
      walkedOver: new Map(),
    }
    graphGenesCache.set(graph, known)
  }
  return known
}

const spanKey = (gene: GeneModel) =>
  `${gene.refName}\t${gene.start}\t${gene.end}`

// Each pass the walk a node is anchored on makes through it, where the
// graph keeps its walks' visits, and else the one its anchor states
function passesOf(graph: Graph, node: AnchoredNode) {
  const visits = graph.pathVisits
  const slot = visits?.slot(node.name) ?? -1
  const walk = visits?.pathIndex(node.stable.refName) ?? -1
  const passes: AnchoredPass[] = []
  if (visits && slot >= 0 && walk >= 0) {
    for (let i = visits.offsets[slot]!; i < visits.offsets[slot + 1]!; i++) {
      if (visits.path[i] === walk) {
        passes.push({ node, start: visits.start[i]!, strand: visits.strand(i) })
      }
    }
  }
  return passes.length > 0
    ? passes
    : [{ node, start: node.stable.start, strand: node.stable.strand }]
}

function anchoredByRefName(graph: Graph) {
  const byRefName = new Map<string, RefNameNodes>()
  for (const node of graph.nodes) {
    if (isAnchored(node) && !node.stable.startUnstated && !node.pastEdge) {
      const { refName } = node.stable
      const entry =
        byRefName.get(refName) ??
        byRefName
          .set(refName, { passes: [], reach: 0, reference: false })
          .get(refName)!
      entry.reference ||= node.stable.rank === REFERENCE_RANK
      pushAll(entry.passes, passesOf(graph, node))
      entry.reach = Math.max(entry.reach, node.length)
    }
  }
  for (const { passes } of byRefName.values()) {
    passes.sort((a, b) => a.start - b.start)
  }
  return byRefName
}

interface Interval {
  start: number
  end: number
}

// Where the walks' records lie on each contig, by the contig's name: one
// interval per record, sorted, with those that touch or overlap merged
function walkStretches(graph: Graph, lengths: Map<string, number>) {
  const records = new Map<string, Interval[]>()
  for (const path of graph.paths ?? []) {
    const origin = pathOrigin(path.name)
    const start = path.start ?? origin.start
    const end = path.nodeIds.reduce(
      (sum, id) => sum + (lengths.get(id) ?? 0),
      start,
    )
    pushTo(records, pathWalk(graph.pathVisits, path), { start, end })
  }
  const stretches = new Map<string, Interval[]>()
  for (const [contig, intervals] of records) {
    const merged: Interval[] = []
    for (const { start, end } of intervals.sort((a, b) => a.start - b.start)) {
      const last = merged.at(-1)
      if (last && start <= last.end) {
        last.end = Math.max(last.end, end)
      } else {
        merged.push({ start, end })
      }
    }
    stretches.set(contig, merged)
  }
  return stretches
}

function overlap(stretch: readonly Interval[], { start, end }: Interval) {
  return stretch.reduce(
    (sum, s) =>
      sum + Math.max(0, Math.min(end, s.end) - Math.max(start, s.start)),
    0,
  )
}

// The bp of each node the walk records on a gene's contig step inside its span
function steppedInside(
  graph: Graph,
  lengths: Map<string, number>,
  gene: GeneModel,
) {
  const stepped = new Map<string, number>()
  for (const path of graph.paths ?? []) {
    if (pathWalk(graph.pathVisits, path) === gene.refName) {
      const lengthOf = (id: string) => lengths.get(id) ?? 0
      for (const { id, start } of stepsAlongContig(
        path,
        lengthOf,
        path.start ?? pathOrigin(path.name).start,
      )) {
        const inside =
          Math.min(start + lengthOf(id), gene.end) - Math.max(start, gene.start)
        if (inside > 0) {
          stepped.set(id, (stepped.get(id) ?? 0) + inside)
        }
      }
    }
  }
  return stepped
}

function walkedOverOf(known: GraphGenes, graph: Graph, gene: GeneModel) {
  const key = spanKey(gene)
  let stepped = known.walkedOver.get(key)
  if (!stepped) {
    stepped = steppedInside(graph, known.lengths, gene)
    known.walkedOver.set(key, stepped)
  }
  return stepped
}

function mostWalkedPoint(
  walkedOver: ReadonlyMap<string, number>,
  positions: Record<string, NodeSegment[]>,
) {
  let most = 0
  let point: NodeSegment | undefined
  for (const [id, bp] of walkedOver) {
    const line = positions[id]
    if (line?.length && bp > most) {
      most = bp
      point = polylineSlice(line, 0.5, 0.5)[0]
    }
  }
  return point
}

// The share of a gene's span under which the drawing holds only part of it
export const GENE_WHOLE = 0.98

export const partlyHeld = (pin: { covered: number }) =>
  pin.covered > 0 && pin.covered < GENE_WHOLE

type Exon = GeneModel['exons'][number]

const sharedCache = new WeakMap<readonly GeneModel[], ReadonlySet<Exon>>()

// The exons some other of the genes has an exon over
function sharedExons(genes: readonly GeneModel[]) {
  const known = sharedCache.get(genes)
  if (known) {
    return known
  }
  const shared = new Set<Exon>()
  const byRefName = groupBy(
    genes.flatMap(gene => gene.exons.map(exon => ({ gene, exon }))),
    ({ gene }) => gene.refName,
  )
  for (const placed of byRefName.values()) {
    placed.sort((a, b) => a.exon.start - b.exon.start)
    // the furthest end so far, and the furthest of any gene but that one's
    let far: (typeof placed)[number] | undefined
    let next: (typeof placed)[number] | undefined
    for (const at of placed) {
      const other = far?.gene === at.gene ? next : far
      if (other && other.exon.end > at.exon.start) {
        shared.add(at.exon)
      }
      if (!far || at.exon.end > far.exon.end) {
        next = far?.gene === at.gene ? next : far
        far = at
      } else if (
        at.gene !== far.gene &&
        (!next || at.exon.end > next.exon.end)
      ) {
        next = at
      }
    }
    // and the same from the other side, for the exons each of those is over
    let near: (typeof placed)[number] | undefined
    let after: (typeof placed)[number] | undefined
    for (const at of placed.toReversed()) {
      const other = near?.gene === at.gene ? after : near
      if (other && other.exon.start < at.exon.end) {
        shared.add(at.exon)
      }
      after = near?.gene === at.gene ? after : near
      near = at
    }
  }
  sharedCache.set(genes, shared)
  return shared
}

// The middle of each drawn exon, the nearest to `mid` first, and those another
// gene has an exon over after the rest
function drawnExonMiddles(
  drawnExons: ReadonlyMap<
    Exon,
    { a: number; b: number; pass: AnchoredPass; line: NodeSegment[] }[]
  >,
  shared: ReadonlySet<Exon>,
  mid: number,
  stranded: boolean,
) {
  return [...drawnExons]
    .map(([exon, pieces]) => {
      const middle =
        (pieces.reduce((least, p) => Math.min(least, p.a), Infinity) +
          pieces.reduce((most, p) => Math.max(most, p.b), -Infinity)) /
        2
      const onPiece = (p: (typeof pieces)[number]) =>
        Math.min(Math.max(middle, p.a), p.b)
      const piece = pieces.reduce((nearest, p) =>
        Math.abs(onPiece(p) - middle) < Math.abs(onPiece(nearest) - middle)
          ? p
          : nearest,
      )
      const offset = onPiece(piece) - piece.pass.start
      const [along] = alongLine(piece.pass, offset, offset, stranded)
      return {
        shared: shared.has(exon),
        distance: Math.abs(middle - mid),
        at: polylineSlice(piece.line, along, along)[0],
      }
    })
    .sort(
      (a, b) => Number(a.shared) - Number(b.shared) || a.distance - b.distance,
    )
    .flatMap(({ at }) => at ?? [])
}

// Whether the drawn nodes anchored on a gene hold at least half its stretch
export const heldOnOwnNodes = (pin: { anchored: number }) => pin.anchored >= 0.5

// How many walks step any node of each set, by the set
function walksStepping(graph: Graph, nodeSets: readonly ReadonlySet<string>[]) {
  const stepping = new Map(nodeSets.map(ids => [ids, new Set<string>()]))
  const steppedBy = new Map<string, Set<string>[]>()
  for (const [ids, walks] of stepping) {
    for (const id of ids) {
      pushTo(steppedBy, id, walks)
    }
  }
  for (const path of graph.paths ?? []) {
    const origin = pathOrigin(path.name).name
    for (const id of path.nodeIds) {
      for (const walks of steppedBy.get(id) ?? []) {
        walks.add(origin)
      }
    }
  }
  return new Map([...stepping].map(([ids, walks]) => [ids, walks.size]))
}

function alongLine(
  { node, strand }: AnchoredPass,
  from: number,
  to: number,
  stranded: boolean,
) {
  const a = node.length ? from / node.length : 0
  const b = node.length ? to / node.length : 0
  return stranded && ownStrand(node.id) !== (strand ?? '+')
    ? ([1 - b, 1 - a] as const)
    : ([a, b] as const)
}

/**
 * Where each gene lies on the laid-out nodes. `stranded` is the layout's own
 * `stranded`, which a force layout sets
 *
 * A gene lands on the backbone refName it equals. An assembly's `chr6` lands on
 * none, so a host renames its genes onto the graph's `GRCh38#0#chr6` with
 * featuresOnBackbone once it knows the backbone lies on that assembly.
 *
 * @category Genes and variants
 */
export function genePins(
  graph: Graph,
  genes: GeneModel[],
  positions: Record<string, NodeSegment[]>,
  stranded = false,
): GenePin[] {
  // A node drag recomputes the pins each frame and reads no walk's steps
  const known = graphGenesOf(graph)
  const shared = sharedExons(genes)
  const uncounted = new Map<string, Set<string>>()
  const pins: Omit<GenePin, 'walks' | 'anchored'>[] = []
  for (const gene of genes) {
    const onRefName = known.byRefName.get(gene.refName)
    if (!onRefName) {
      continue
    }
    const parts: string[] = []
    const exonsByNode: GenePin['exonsByNode'] = []
    const nodeIds = new Set<string>()
    const body: GenePin['body'] = []
    let at: NodeSegment | undefined
    let atDistance = Infinity
    const drawnExons = new Map<
      Exon,
      { a: number; b: number; pass: AnchoredPass; line: NodeSegment[] }[]
    >()
    let covered = 0
    const key = spanKey(gene)
    const under = known.walks.has(key) ? undefined : new Set<string>()
    const mid = (gene.start + gene.end) / 2
    const { passes, reach, reference } = onRefName
    for (
      let i = partitionPoint(
        passes.length,
        k => passes[k]!.start < gene.start - reach,
      );
      i < passes.length && passes[i]!.start < gene.end;
      i++
    ) {
      const pass = passes[i]!
      const { node } = pass
      const nodeStart = pass.start
      const nodeEnd = nodeStart + node.length
      if (nodeEnd <= gene.start) {
        continue
      }
      under?.add(node.id)
      const line = positions[node.id]
      if (!line?.length) {
        continue
      }
      nodeIds.add(node.id)
      const onNode = alongLine(
        pass,
        Math.max(nodeStart, gene.start) - nodeStart,
        Math.min(nodeEnd, gene.end) - nodeStart,
        stranded,
      )
      body.push({ nodeId: node.id, from: onNode[0], to: onNode[1] })
      covered += Math.min(nodeEnd, gene.end) - Math.max(nodeStart, gene.start)
      const nodeParts: string[] = []
      const stretches: NodeSegment[][] = []
      for (const exon of gene.exons) {
        const a = Math.max(exon.start, nodeStart)
        const b = Math.min(exon.end, nodeEnd)
        if (b <= a) {
          continue
        }
        const [from, to] = alongLine(
          pass,
          a - nodeStart,
          b - nodeStart,
          stranded,
        )
        pushTo(drawnExons, exon, { a, b, pass, line })
        const stretch = polylineSlice(line, from, to)
        if (stretch.length === 1) {
          stretch.push({ ...stretch[0]! })
        }
        nodeParts.push(svgPath(stretch))
        stretches.push(stretch)
      }
      if (nodeParts.length > 0) {
        for (const part of nodeParts) {
          parts.push(part)
        }
        const passed = exonsByNode.find(e => e.nodeId === node.id)
        if (passed) {
          passed.d += nodeParts.join('')
          pushAll(passed.stretches, stretches)
        } else {
          exonsByNode.push({
            nodeId: node.id,
            d: nodeParts.join(''),
            stretches,
          })
        }
      }
      const pinBp = Math.min(Math.max(mid, nodeStart), nodeEnd)
      const distance = Math.abs(pinBp - mid)
      if (distance < atDistance) {
        atDistance = distance
        const [along] = alongLine(
          pass,
          pinBp - nodeStart,
          pinBp - nodeStart,
          stranded,
        )
        at = polylineSlice(line, along, along)[0]
      }
    }
    const exonsAt = drawnExonMiddles(drawnExons, shared, mid, stranded)
    at = exonsAt[0] ?? at
    at ??= reference
      ? mostWalkedPoint(walkedOverOf(known, graph, gene), positions)
      : undefined
    if (at) {
      if (under) {
        uncounted.set(key, under)
      }
      pins.push({
        gene,
        exons: parts.join(''),
        exonsByNode,
        nodeIds,
        body,
        at,
        ...(exonsAt.length > 0 ? { exonsAt } : {}),
        covered: covered / (gene.end - gene.start),
        onReference: reference,
      })
    }
  }
  if (uncounted.size > 0) {
    const counted = walksStepping(graph, [...uncounted.values()])
    for (const [key, ids] of uncounted) {
      known.walks.set(key, counted.get(ids) ?? 0)
    }
  }
  return pins.map(pin => {
    const stretch = known.stretches.get(pin.gene.refName)
    const walked = stretch ? overlap(stretch, pin.gene) : 0
    const length = pin.gene.end - pin.gene.start
    const anchored =
      walked > 0 ? Math.min(1, (pin.covered * length) / walked) : 1
    const covered = stretch && !pin.onReference ? walked / length : pin.covered
    return {
      ...pin,
      covered,
      anchored,
      ...(pin.onReference && !heldOnOwnNodes({ anchored })
        ? { walkedOver: walkedOverOf(known, graph, pin.gene) }
        : {}),
      walks: known.walks.get(spanKey(pin.gene)) ?? 0,
    }
  })
}

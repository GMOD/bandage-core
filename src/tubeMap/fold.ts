import { isBackbone } from '../anchoredNodes'
import { BOX_MODES } from '../grammar/spec'
import { FIGURE_WIDTH_PX } from '../layout/fitAssumptions'
import { pathSteps } from '../layout/tubeMapLayout'
import { recordWalk } from '../pathAnchoring'
import { PathVisitsBuilder } from '../pathVisits'
import { partitionPoint } from '../util/partitionPoint'

import type { AnchoredNode } from '../anchoredNodes'
import type { GraphSpec } from '../grammar/spec'
import type { PathStep } from '../layout/tubeMapLayout'
import type { Graph, GraphEdge, GraphNode, GraphPath } from '../types'

// A tube map of a human window is mostly SNP bubbles: MICB's 22 kb cut draws
// 475 columns for 238 bubbles, one of them 50 bp or more. This folds every
// variant under `threshold` into the reference, as svSTM does (van den Brandt et
// al., EuroVis 2025), so the reference between two structural variants is one
// node and each walk keeps what it carries there as deviations at their bp.
//
// Cut from each walk's own runs over the reference, not from the bubbles:
// derived bubbles are chain level, so a kept superbubble keeps every SNP inside
// it raw, and a one-node inversion never forms one.

type Strand = '+' | '-'

// A variant a walk carries inside a merged node: it leaves the reference at
// `start`, rejoins it at `end`, and carries `bp` of its own in between
export interface Deviation {
  start: number
  end: number
  bp: number
  inverted?: true
}

type CutCause =
  | 'variant'
  | 'backward'
  | 'inversion'
  | 'walk-end'
  | 'overlap'
  | 'reference-gap'

export interface TubeMapFold {
  graph: Graph
  // folded node id to the original node ids it stands for
  members: Map<string, string[]>
  // original node id to the folded node that draws it
  foldedInto: Map<string, string>
  // by path name, the variants folded into the merged nodes it visits
  deviations: Map<string, Deviation[]>
  cuts: Map<number, CutCause>
  // the bp it folded under
  threshold: number
}

// A stretch of reference a walk reads contiguously, in reference order
// whichever way it reads it
interface Run {
  start: number
  end: number
  inverted: boolean
}

interface Gap {
  a: number
  b: number
  detour: PathStep[]
  bp: number
}

// A walk as runs over the reference and the detours between them. A detour
// before the first run or after the last has no reference on that side.
interface Walk {
  path: GraphPath
  runs: Run[]
  // gaps[i] lies between runs[i - 1] and runs[i]; gaps[runs.length] trails
  gaps: Gap[]
}

const openGap = (): Gap => ({ a: -Infinity, b: Infinity, detour: [], bp: 0 })

function readWalk(path: GraphPath, steps: readonly PathStep[]): Walk {
  const runs: Run[] = []
  const gaps: Gap[] = [openGap()]
  for (const { node, strand } of steps) {
    const gap = gaps.at(-1)!
    const last = runs.at(-1)
    if (isBackbone(node)) {
      const start = node.stable.start
      const end = start + node.length
      const inverted = strand !== (node.stable.strand ?? '+')
      const joins = last !== undefined && gap.detour.length === 0
      if (joins && !last.inverted && !inverted && last.end === start) {
        last.end = end
      } else if (joins && last.inverted && inverted && last.start === end) {
        last.start = start
      } else {
        runs.push({ start, end, inverted })
        gaps.push(openGap())
      }
    } else {
      gap.detour.push({ node, strand })
      gap.bp += node.length
    }
  }
  runs.forEach((run, i) => {
    gaps[i]!.b = run.start
    gaps[i + 1]!.a = run.end
  })
  return { path, runs, gaps }
}

function isSmall(gap: Gap, threshold: number) {
  return (
    Number.isFinite(gap.a) &&
    Number.isFinite(gap.b) &&
    gap.b >= gap.a &&
    Math.max(gap.b - gap.a, gap.bp) < threshold
  )
}

function strictlyInside(cuts: readonly number[], a: number, b: number) {
  const i = partitionPoint(cuts.length, j => cuts[j]! <= a)
  return i < cuts.length && cuts[i]! < b
}

// Both sides of a hole in the reference, which a walk that seems to step over
// it has not stepped over any reference
function referenceGaps(backbone: readonly AnchoredNode[]) {
  const cuts = new Map<number, CutCause>()
  for (let i = 1; i < backbone.length; i++) {
    const prev = backbone[i - 1]!
    const node = backbone[i]!
    const end = prev.stable.start + prev.length
    if (end !== node.stable.start) {
      cuts.set(end, 'reference-gap')
      cuts.set(node.stable.start, 'reference-gap')
    }
  }
  return cuts
}

// Where the reference is cut. A small variant that straddles another walk's cut
// would skip a whole merged node, so it is cut too, until nothing changes.
function findCuts(
  walks: readonly Walk[],
  threshold: number,
  cuts: Map<number, CutCause>,
) {
  const cut = (bp: number, cause: CutCause) => {
    if (Number.isFinite(bp) && !cuts.has(bp)) {
      cuts.set(bp, cause)
    }
  }
  for (const { runs, gaps } of walks) {
    const first = runs[0]
    const last = runs.at(-1)
    if (first && last) {
      cut(first.start, 'walk-end')
      cut(last.end, 'walk-end')
    }
    for (const run of runs) {
      if (run.inverted && run.end - run.start >= threshold) {
        cut(run.start, 'inversion')
        cut(run.end, 'inversion')
      }
    }
    for (const gap of gaps) {
      if (gap.b < gap.a) {
        cut(gap.a, 'backward')
        cut(gap.b, 'backward')
      } else if (!isSmall(gap, threshold)) {
        cut(gap.a, 'variant')
        cut(gap.b, 'variant')
      }
    }
  }
  const spans = walks.flatMap(({ runs, gaps }) => [
    ...gaps.filter(g => isSmall(g, threshold)).map(g => [g.a, g.b] as const),
    ...runs
      .filter(r => r.inverted && r.end - r.start < threshold)
      .map(r => [r.start, r.end] as const),
  ])
  for (let changed = true; changed;) {
    changed = false
    const sorted = [...cuts.keys()].sort((x, y) => x - y)
    for (const [a, b] of spans) {
      if (strictlyInside(sorted, a, b)) {
        changed ||= !cuts.has(a) || !cuts.has(b)
        cut(a, 'overlap')
        cut(b, 'overlap')
      }
    }
  }
  return cuts
}

interface Merged {
  node: GraphNode
  members: AnchoredNode[]
}

function mergeReference(
  backbone: readonly AnchoredNode[],
  cuts: Map<number, CutCause>,
) {
  const merged: Merged[] = []
  let group: AnchoredNode[] = []
  const close = () => {
    const first = group[0]
    const last = group.at(-1)
    if (first && last) {
      const bp0 = first.stable.start
      const bp1 = last.stable.start + last.length
      const name = `${bp0}-${bp1}`
      merged.push({
        node: {
          id: `${name}+`,
          name,
          length: bp1 - bp0,
          depth: 0,
          stable: {
            ...first.stable,
            start: bp0,
            rank: 0,
            strand: '+',
          },
        },
        members: group,
      })
    }
    group = []
  }
  for (const node of backbone) {
    if (cuts.has(node.stable.start)) {
      close()
    }
    group.push(node)
  }
  close()
  return merged
}

// The last of `items`, sorted by `key`, whose key is at most `x`; 0 if none
export function lastAtMost<T>(
  items: readonly T[],
  key: (item: T) => number,
  x: number,
) {
  return Math.max(0, partitionPoint(items.length, i => key(items[i]!) <= x) - 1)
}

interface Route {
  founder: readonly PathStep[]
  node: GraphNode
  least: number
  most: number
  memberIds: Set<string>
}

// Whether `detour` reads as `founder` with variants under `threshold`, judged
// as the fold judges a walk against the reference: the steps both take, in
// order and on the same strand, are shared, and each stretch between two
// shared steps (or a shared step and either end) is under `threshold` in bp
// on both sides, what `founder` reads there and what `detour` reads instead
function sameDetour(
  founder: readonly PathStep[],
  detour: readonly PathStep[],
  threshold: number,
) {
  const at = new Map<string, number[]>()
  const before = [0]
  founder.forEach(({ node, strand }, i) => {
    const key = node.id + strand
    const seen = at.get(key)
    if (seen) {
      seen.push(i)
    } else {
      at.set(key, [i])
    }
    before.push(before[i]! + node.length)
  })
  const skipped = (from: number, to: number) => before[to]! - before[from]!
  let cursor = 0
  let own = 0
  let small = true
  for (const { node, strand } of detour) {
    const next = at.get(node.id + strand)?.find(i => i >= cursor)
    if (next !== undefined && skipped(cursor, next) < threshold) {
      small &&= own < threshold
      cursor = next + 1
      own = 0
    } else {
      own += node.length
    }
  }
  return small && Math.max(skipped(cursor, founder.length), own) < threshold
}

export function foldTubeMap(
  graph: Graph,
  threshold: number,
): TubeMapFold | undefined {
  const backbone = graph.nodes
    .filter(isBackbone)
    .sort((a, b) => a.stable.start - b.stable.start)
  const paths = graph.paths ?? []
  if (backbone.length === 0 || paths.length === 0) {
    return undefined
  }
  const stepsOf = pathSteps(graph)
  const walks = paths.map((p, i) => readWalk(p, stepsOf[i]!))
  const cuts = findCuts(walks, threshold, referenceGaps(backbone))
  const sortedCuts = [...cuts.keys()].sort((x, y) => x - y)
  const merged = mergeReference(backbone, cuts)
  const mergedAt = (bp: number) =>
    lastAtMost(merged, m => m.node.stable!.start, bp)

  const members = new Map<string, string[]>()
  const foldedInto = new Map<string, string>()
  for (const m of merged) {
    members.set(
      m.node.id,
      m.members.map(n => n.id),
    )
    for (const n of m.members) {
      foldedInto.set(n.id, m.node.id)
    }
  }

  // One node per detour a structural gap takes, shared by the walks whose
  // detours between the same two points differ only by stretches under the
  // threshold (sameDetour)
  const routes: Route[] = []
  const routesAt = new Map<string, Route[]>()
  const routeFor = (gap: Gap) => {
    const placeholder = gap.detour.some(s => s.node.placeholder)
    const site = `${gap.a}\t${gap.b}\t${placeholder}`
    const atSite = routesAt.get(site) ?? []
    routesAt.set(site, atSite)
    const found = atSite.find(r => sameDetour(r.founder, gap.detour, threshold))
    const route: Route = found ?? {
      founder: gap.detour,
      node: {
        id: `r${routes.length}+`,
        name: `r${routes.length}`,
        length: gap.bp,
        depth: 0,
        stable: {
          ...backbone[0]!.stable,
          start:
            [gap.a, gap.b].find(Number.isFinite) ?? backbone[0]!.stable.start,
          rank: 1,
          strand: '+',
        },
        ...(placeholder ? { placeholder: true as const } : {}),
      },
      least: gap.bp,
      most: gap.bp,
      memberIds: new Set<string>(),
    }
    if (!found) {
      routes.push(route)
      atSite.push(route)
      members.set(route.node.id, [])
    }
    route.least = Math.min(route.least, gap.bp)
    route.most = Math.max(route.most, gap.bp)
    route.node.length = route.most
    if (route.least < route.most) {
      route.node.lengthSpan = { least: route.least, most: route.most }
    }
    for (const s of gap.detour) {
      if (!route.memberIds.has(s.node.id)) {
        route.memberIds.add(s.node.id)
        members.get(route.node.id)!.push(s.node.id)
      }
      if (!foldedInto.has(s.node.id)) {
        foldedInto.set(s.node.id, route.node.id)
      }
    }
    return route.node
  }

  const deviations = new Map<string, Deviation[]>()
  const foldedPaths: GraphPath[] = []
  const pathVisits = new PathVisitsBuilder()
  const edges = new Map<string, GraphEdge>()
  const depth = new Map<string, number>()

  for (const { path, runs, gaps } of walks) {
    const steps: PathStep[] = []
    const ownBp = new Map<number, number>()
    const devs: Deviation[] = []
    // a structural gap ends the stretch a merged node may be continued over
    let continuing = false
    const append = (node: GraphNode, strand: Strand) => {
      const last = steps.at(-1)
      if (!(continuing && last?.node === node && last.strand === strand)) {
        steps.push({ node, strand })
      }
      continuing = true
    }
    const structural = (gap: Gap) => {
      continuing = false
      if (gap.detour.length > 0) {
        append(routeFor(gap), '+')
        ownBp.set(steps.length - 1, gap.bp)
        continuing = false
      }
    }
    const fold = (gap: Gap) => {
      if (gap.bp > 0 || gap.b > gap.a) {
        devs.push({ start: gap.a, end: gap.b, bp: gap.bp })
      }
      const home = merged[mergedAt(gap.b > gap.a ? gap.a : gap.a - 1)]!
      for (const s of gap.detour) {
        if (!foldedInto.has(s.node.id)) {
          foldedInto.set(s.node.id, home.node.id)
          members.get(home.node.id)!.push(s.node.id)
        }
      }
    }
    runs.forEach((run, i) => {
      const gap = gaps[i]!
      const skipsMergedNode =
        gap.b > gap.a && cuts.has(gap.a) && cuts.has(gap.b)
      if (
        isSmall(gap, threshold) &&
        !skipsMergedNode &&
        !strictlyInside(sortedCuts, gap.a, gap.b)
      ) {
        fold(gap)
      } else {
        structural(gap)
      }
      const i0 = mergedAt(run.start)
      const i1 = mergedAt(run.end - 1)
      const small = run.end - run.start < threshold
      if (run.inverted && !small) {
        continuing = false
        for (let j = i1; j >= i0; j--) {
          append(merged[j]!.node, '-')
        }
        continuing = false
      } else {
        if (run.inverted) {
          devs.push({
            start: run.start,
            end: run.end,
            bp: run.end - run.start,
            inverted: true,
          })
        }
        for (let j = i0; j <= i1; j++) {
          append(merged[j]!.node, '+')
        }
      }
    })
    structural(gaps.at(-1)!)

    const visitName = recordWalk(graph.pathVisits, path.name)
    let pos = 0
    steps.forEach(({ node, strand }, i) => {
      depth.set(node.id, (depth.get(node.id) ?? 0) + 1)
      pathVisits.add(
        node.name,
        visitName,
        path.sample ?? visitName,
        pos,
        strand === '-',
      )
      pos += ownBp.get(i) ?? node.length
      const next = steps[i + 1]
      if (next) {
        const key = `${node.id}${strand}\t${next.node.id}${next.strand}`
        const edge = edges.get(key)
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
    foldedPaths.push({
      ...path,
      nodeIds: steps.map(s => s.node.id),
      refStarts: undefined,
    })
    deviations.set(path.name, devs)
  }

  const nodes = [...merged.map(m => m.node), ...routes.map(r => r.node)]
    .filter(n => depth.has(n.id))
    .map(n => ({ ...n, depth: depth.get(n.id)! }))
  return {
    graph: {
      ...graph,
      nodes,
      edges: [...edges.values()],
      paths: foldedPaths,
      pathVisits: pathVisits.build(),
      reads: undefined,
    },
    members,
    foldedInto,
    deviations,
    cuts,
    threshold,
  }
}

// The px a tube map node needs: under `auto` a tube map folds the fewest
// variants that leave each node this wide
export const TUBE_MAP_COLUMN_PX = 16

// The thresholds in bp `auto` tries for a tube map, smallest first: indels
// of a few bp, then of tens, then all but structural variants, then all but
// the large ones
export const TUBE_MAP_FOLD_BP = [3, 10, 50, 1000] as const

/**
 * A tube map's fold under `auto`: none where its nodes each get
 * `TUBE_MAP_COLUMN_PX` of `widthPx`, else the smallest of `TUBE_MAP_FOLD_BP`
 * whose nodes do, or the largest. The nodes counted are those left once the
 * reference between the walks' variants is one node, as a fold under 1 bp
 * makes it: a cut chopped at every site of a whole cohort keeps as few nodes
 * as the walks it draws vary at. It counts nodes, not the layout's columns,
 * which would need a layout per threshold tried; a site's alleles share a
 * column, so it folds a little sooner than the columns need. A tube map has
 * no zoom for `auto` to follow, so it folds by what `widthPx` can show, as a
 * zoom does for threads; a spec passes its `width`.
 *
 * @category Figures
 */
export function autoTubeMapFold(graph: Graph, widthPx: number) {
  const fits = (fold: TubeMapFold | undefined) =>
    !fold || fold.graph.nodes.length * TUBE_MAP_COLUMN_PX <= widthPx
  if (fits(foldTubeMap(graph, 1))) {
    return undefined
  }
  let fold: TubeMapFold | undefined
  for (const bp of TUBE_MAP_FOLD_BP) {
    fold = foldTubeMap(graph, bp)
    if (fits(fold)) {
      break
    }
  }
  return fold
}

// The fold a spec's transform asks of a tube map: its fold step, under a
// tube-map layout mode, at a threshold in bp, or under `auto` as the figure's
// width can show (autoTubeMapFold). A graph with reads aligned draws each
// read's own steps unfolded.
export function specTubeMapFold(graph: Graph, spec: GraphSpec) {
  const step = spec.transform?.find(s => s.type === 'fold')
  if (
    step?.type !== 'fold' ||
    !BOX_MODES.some(mode => mode === spec.layout?.mode) ||
    graph.reads
  ) {
    return undefined
  }
  return step.threshold === 'auto'
    ? autoTubeMapFold(graph, spec.width ?? FIGURE_WIDTH_PX)
    : step.threshold > 0
      ? foldTubeMap(graph, step.threshold)
      : undefined
}

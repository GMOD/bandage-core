import {
  drawnAlongStable,
  isBackbone,
  isLoadedBackbone,
  isWindowExit,
  readsAsReference,
} from './anchoredNodes'
import { landingPlaces, revisitedSkips } from './deletionEdges'
import { departureTails } from './gfa/departures'
import { NODE_PX } from './grammar/channels'
import { KEPT_ARCH, isLeastCapsule } from './layout/keptArches'
import { measuredLine } from './layout/mergeRuns'
import { haplotypesByNode } from './nodeWidths'
import { isPicked } from './pickedFold'
import { rereadSites } from './rereadSites'
import { polylinePx } from './util/geometry'
import { pushAll, pushTo } from './util/groups'
import { partitionPoint } from './util/partitionPoint'
import { weakMemo } from './util/weakMemo'
import { MAX_ZOOM } from './zoomLimits'

import type { AnchoredNode } from './anchoredNodes'
import type { Landing } from './deletionEdges'
import type { RenderBatch } from './renderer/types'
import type {
  Graph,
  GraphNode,
  HiddenSite,
  LayoutResult,
  NodeSegment,
} from './types'
import type { EdgeCurves, LaneBand } from './util/edgeCurves'
import type { AxisScale } from './util/geometry'

export const SMALL_SITE_PX = 3
export const LOOP_DIAMETER_TUBES = 2
export const SMALL_SITE_TUBES = LOOP_DIAMETER_TUBES * Math.PI

export const smallSitePx = (tubePx: number) =>
  Math.max(SMALL_SITE_PX, SMALL_SITE_TUBES * tubePx)

export type SmallSites = 'hidden' | 'nodes'

interface Point {
  x: number
  y: number
}

interface Foot {
  edge: number
  atEnd: boolean
}

interface Unit {
  nodes: string[]
  edges: number[]
  feet: Foot[]
  attachments: number[]
  refNames: Set<string>
  walks: number[]
  bp: number
  skip: number | undefined
  // a site a route can read part of twice (rereadSites), which no size holds
  rereads?: boolean
  // a walk-event mark (withWalkEvents), drawn at the size its host chose
  walkEvent?: boolean
}

export interface Site {
  nodes: string[]
  edges: number[]
  refName: string
  start: number
  end: number
  bp: number
  px?: number
  x: number
  y: number
  count: number
  total: number
}

// a walked skip whose span on screen holds no arch: it draws as its plain
// link, and the key counts it with the folded sites
export interface ShortSkip {
  x: number
  y: number
  bp: number
}

// An allele too small to draw in place of reference that is not, each of its
// two links to the reference routed by a force layout: its nodes are left out
// and the two links draw as one skip of that reference, `edges[0]` leaving
// `from` and `edges[1]` rejoining at `to`
export interface SkipAllele {
  nodes: string[]
  edges: [number, number]
  from: string
  to: string
  refName: string
  start: number
  end: number
  bp: number
}

// A kept site drawn larger than its scale, at the mean of its feet: as a
// KEPT_CAPSULE, by its px along, or an arch without
export interface Enlarged {
  x: number
  y: number
  capsulePx?: number
}

export interface Fold {
  sites: Site[]
  // where each site a cut's fold kept (Graph.variantFold) is drawn larger
  // than its scale
  enlarged?: readonly Enlarged[]
  // each skip allele by its links, those between its nodes too
  skipAlleles: ReadonlyMap<number, SkipAllele>
  shortSkips: ReadonlyMap<number, ShortSkip>
  nodes: ReadonlySet<string>
  edges: ReadonlySet<number>
  siteOf: ReadonlyMap<string, Site>
  pxPerBp: number
  smallPx: number
  // the lifted walks' lanes the links were curved clear of
  lanes?: LaneBand
  // LayoutResult.courses, by which a hit test's links are curved too
  courses?: LayoutResult['courses']
  // on a thread fold, the fold's threshold, which every folded site is under
  belowBp?: number
  // the reference nodes lying between a folded site's attachments
  within: ReadonlyMap<string, Site>
  // the reference through each run of folded sites that overlap or touch:
  // its nodes there, and its own links from one end of the run to the other
  through: ReadonlyMap<string, Run>
  bridges: ReadonlyMap<number, Bridge>
  // the run each folded site belongs to
  runOf: ReadonlyMap<Site, Run>
}

// where a run lies on the reference, and the drawn reference nodes ending
// where it starts and starting where it ends
export interface Run {
  start: number
  end: number
  from: string[]
  to: string[]
}

export interface Bridge {
  run: Run
  at: number
}

// The nodes a batch draws no stroke of their own for: those its fold leaves
// out, and the reference nodes inside a folded site that, with walks lifted,
// only the lanes crossing it draw
export function nodesNotDrawn(
  batch: Pick<RenderBatch, 'collapsed' | 'laneOnly'>,
) {
  const out = new Set(batch.collapsed?.nodes)
  for (const id of batch.laneOnly?.nodes ?? []) {
    out.add(id)
  }
  return out
}

export const NO_FOLD: Fold = {
  sites: [],
  enlarged: [],
  skipAlleles: new Map(),
  shortSkips: new Map(),
  nodes: new Set(),
  edges: new Set(),
  siteOf: new Map(),
  pxPerBp: 0,
  smallPx: SMALL_SITE_PX,
  within: new Map(),
  through: new Map(),
  bridges: new Map(),
  runOf: new Map(),
}

interface ReferenceLink {
  edge: number
  at: number
}

interface ReferenceSpan {
  id: string
  start: number
  end: number
}

interface ReferenceSequence {
  spans: ReferenceSpan[]
  links: ReferenceLink[]
  endingAt: Map<number, string[]>
  startingAt: Map<number, string[]>
}

const leavesAt = (node: AnchoredNode, strand: '+' | '-' | undefined) =>
  node.stable.start + (readsAsReference(node, strand) ? node.length : 0)

const arrivesAt = (node: AnchoredNode, strand: '+' | '-' | undefined) =>
  node.stable.start + (readsAsReference(node, strand) ? 0 : node.length)

const endTouched = (
  node: AnchoredNode,
  strand: '+' | '-' | undefined,
  leaving: boolean,
) => (leaving === readsAsReference(node, strand) ? 'end' : 'start')

function unitsOf(
  graph: Graph,
  deletions: ReadonlyMap<number, string[]> | undefined,
  hiddenEdges: ReadonlySet<number> | undefined,
) {
  const nodeById = new Map(graph.nodes.map(n => [n.id, n]))
  const { total, byNode, walkNamed } = haplotypesByNode(graph)
  const rereads = rereadSites(graph)
  const parent = new Map<string, string>()
  for (const node of graph.nodes) {
    if (!isBackbone(node)) {
      parent.set(node.id, node.id)
    }
  }
  const find = (id: string) => {
    let root = id
    let up = parent.get(root)
    while (up !== undefined && up !== root) {
      root = up
      up = parent.get(root)
    }
    let at = id
    while (at !== root) {
      const next = parent.get(at) ?? root
      parent.set(at, root)
      at = next
    }
    return root
  }
  const off = (id: string) => parent.has(id)
  for (const { from, to } of graph.edges) {
    if (off(from) && off(to)) {
      parent.set(find(from), find(to))
    }
  }
  const components = new Map<
    string,
    Unit & { tied: boolean; ends: Set<'start' | 'end'> }
  >()
  const componentOf = (id: string) => {
    const root = find(id)
    const known = components.get(root)
    const component = known ?? {
      nodes: [],
      edges: [],
      feet: [],
      attachments: [],
      ends: new Set<'start' | 'end'>(),
      refNames: new Set<string>(),
      walks: [],
      bp: 0,
      skip: undefined,
      tied: false,
    }
    if (!known) {
      components.set(root, component)
    }
    return component
  }
  for (const node of graph.nodes) {
    if (off(node.id)) {
      const component = componentOf(node.id)
      component.nodes.push(node.id)
      component.bp += node.length
      // a site with a foot past the drawing's edge is as large as it is whole
      if (isWindowExit(node) && node.replaces) {
        component.attachments.push(node.replaces.start, node.replaces.end)
      }
      pushAll(component.attachments, node.landsPast ?? [])
    }
  }
  // where the reference walks a node more than once, a skip or a site lies at
  // the visits its links join, and not at the node's first
  const skipped = deletions?.size ? revisitedSkips(graph) : undefined
  const placesOf = landingPlaces(graph)
  const landed: { inside: string; landing: Landing }[] = []
  const skips: Unit[] = []
  const skipBp = new Map<number, number>()
  const referenceLinks = new Map<string, ReferenceLink[]>()
  graph.edges.forEach(({ from, to, fromStrand, toStrand, pathIds }, edge) => {
    const inside = off(from) ? from : off(to) ? to : undefined
    const outsideId = off(from) ? to : from
    const outside = nodeById.get(outsideId)
    const fromNode = nodeById.get(from)
    const toNode = nodeById.get(to)
    if (inside !== undefined) {
      const component = componentOf(inside)
      component.edges.push(edge)
      if (!off(outsideId)) {
        if (isLoadedBackbone(outside)) {
          component.feet.push({ edge, atEnd: outsideId === to })
          component.refNames.add(outside.stable.refName)
          const leaving = outsideId === from
          const strand = leaving ? fromStrand : toStrand
          const at = leaving
            ? leavesAt(outside, strand)
            : arrivesAt(outside, strand)
          component.attachments.push(at)
          landed.push({
            inside,
            landing: { node: outside, strand, leaving, at },
          })
          component.ends.add(
            outsideId === from
              ? endTouched(outside, fromStrand, true)
              : endTouched(outside, toStrand, false),
          )
        } else {
          component.tied = true
        }
      }
    } else if (
      isLoadedBackbone(fromNode) &&
      isLoadedBackbone(toNode) &&
      fromNode.stable.refName === toNode.stable.refName &&
      leavesAt(fromNode, fromStrand) === arrivesAt(toNode, toStrand)
    ) {
      const held = referenceLinks.get(fromNode.stable.refName) ?? []
      held.push({ edge, at: leavesAt(fromNode, fromStrand) })
      referenceLinks.set(fromNode.stable.refName, held)
    } else if (
      deletions?.has(edge) &&
      !hiddenEdges?.has(edge) &&
      fromNode &&
      toNode &&
      isBackbone(fromNode) &&
      isBackbone(toNode)
    ) {
      const skip = skipped?.get(edge)
      const attachments = skip
        ? [skip.leaves, skip.arrives]
        : [leavesAt(fromNode, fromStrand), arrivesAt(toNode, toStrand)]
      skipBp.set(edge, spread(attachments))
      const walks = new Set<number>()
      for (const name of pathIds ?? []) {
        const walk = walkNamed(name)
        if (walk !== undefined) {
          walks.add(walk)
        }
      }
      if (
        (walks.size > 0 || total === 0) &&
        !fromNode.placeholder &&
        !toNode.placeholder
      ) {
        skips.push({
          nodes: [],
          edges: [edge],
          feet: [
            { edge, atEnd: false },
            { edge, atEnd: true },
          ],
          attachments,
          refNames: new Set([fromNode.stable.refName, toNode.stable.refName]),
          walks: [...walks],
          bp: spread(attachments),
          skip: edge,
          walkEvent: !!graph.edges[edge]!.walkEvent,
        })
      }
    }
  })
  const units: Unit[] = [...skips]
  // the components no fold can take, which every zoom draws
  const unfoldable: Unit[] = []
  const tails = departureTails(graph)
  const landings = new Map<string, Landing[]>()
  for (const { inside, landing } of landed) {
    pushTo(landings, find(inside), landing)
  }
  for (const [root, { tied, ends, ...component }] of components) {
    component.attachments =
      placesOf(landings.get(root) ?? []) ?? component.attachments
    const walks = new Set<number>()
    for (const id of component.nodes) {
      for (const walk of byNode.get(id) ?? []) {
        walks.add(walk)
      }
    }
    const tail = component.nodes.some(id => tails.has(id))
    if (
      !tied &&
      (ends.size === 2 || component.feet.length === 1) &&
      (!tail || component.nodes.every(id => nodeById.get(id)?.placeholder)) &&
      (walks.size > 0 || total === 0)
    ) {
      units.push({
        ...component,
        bp: component.bp + spread(component.attachments),
        walks: [...walks],
        rereads: component.nodes.some(id => rereads.nodes.has(id)),
        walkEvent: component.nodes.some(id => !!nodeById.get(id)?.walkEvent),
      })
    } else {
      unfoldable.push({ ...component, walks: [...walks] })
    }
  }
  const backbone = graph.nodes.filter(isLoadedBackbone)
  const references = new Map<string, ReferenceSequence>()
  const referenceOf = (refName: string) => {
    const known = references.get(refName)
    const reference = known ?? {
      spans: [],
      links: [],
      endingAt: new Map<number, string[]>(),
      startingAt: new Map<number, string[]>(),
    }
    if (!known) {
      references.set(refName, reference)
    }
    return reference
  }
  for (const node of backbone) {
    const { refName, start } = node.stable
    const reference = referenceOf(refName)
    const end = start + node.length
    reference.spans.push({ id: node.id, start, end })
    pushTo(reference.endingAt, end, node.id)
    pushTo(reference.startingAt, start, node.id)
  }
  for (const [refName, links] of referenceLinks) {
    referenceOf(refName).links = links
  }
  for (const reference of references.values()) {
    reference.spans.sort((a, b) => a.start - b.start)
    reference.links.sort((a, b) => a.at - b.at)
  }
  const keyOf = (unit: Unit) => unit.nodes[0] ?? `#${unit.skip}`
  const sorted = units
    .map(unit => ({ unit, start: least(unit.attachments), key: keyOf(unit) }))
    .sort((a, b) =>
      a.start !== b.start
        ? a.start - b.start
        : a.key < b.key
          ? -1
          : a.key > b.key
            ? 1
            : 0,
    )
    .map(({ unit }) => unit)
  return {
    units: sorted,
    unfoldable,
    skipBp,
    total,
    backbone: backbone.map(n => n.id),
    backboneBp: backbone.reduce((sum, n) => sum + n.length, 0),
    references,
  }
}

function spansInside(
  spans: readonly ReferenceSpan[],
  start: number,
  end: number,
) {
  const inside: ReferenceSpan[] = []
  for (
    let i = partitionPoint(spans.length, k => spans[k]!.start < start);
    i < spans.length && spans[i]!.start < end;
    i++
  ) {
    const span = spans[i]!
    if (span.end <= end && span.end > span.start) {
      inside.push(span)
    }
  }
  return inside
}

function within(
  sites: readonly Site[],
  references: Map<string, ReferenceSequence>,
) {
  const inside = new Map<string, Site>()
  for (const site of sites) {
    const spans = references.get(site.refName)?.spans ?? []
    for (const span of spansInside(spans, site.start, site.end)) {
      inside.set(span.id, site)
    }
  }
  return inside
}

// Folded sites whose spans on the reference overlap or touch make one run,
// and the reference through it is drawn as one: its nodes between the run's
// outer attachments and its own links from one to the other
function through(
  sites: readonly Site[],
  references: Map<string, ReferenceSequence>,
) {
  const nodes = new Map<string, Run>()
  const bridges = new Map<number, Bridge>()
  const runOf = new Map<Site, Run>()
  const byStart = sites.toSorted((a, b) =>
    a.refName !== b.refName
      ? a.refName < b.refName
        ? -1
        : 1
      : a.start - b.start,
  )
  let k = 0
  while (k < byStart.length) {
    const { refName } = byStart[k]!
    const { start } = byStart[k]!
    let { end } = byStart[k]!
    const first = k
    k++
    while (
      k < byStart.length &&
      byStart[k]!.refName === refName &&
      byStart[k]!.start <= end
    ) {
      end = Math.max(end, byStart[k]!.end)
      k++
    }
    const reference = references.get(refName)
    if (reference) {
      const inside = spansInside(reference.spans, start, end)
      const run = {
        start,
        end,
        from: reference.endingAt.get(start) ?? [],
        to: reference.startingAt.get(end) ?? [],
      }
      for (const span of inside) {
        nodes.set(span.id, run)
      }
      for (const site of byStart.slice(first, k)) {
        runOf.set(site, run)
      }
      const { links } = reference
      for (
        let i = partitionPoint(links.length, j => links[j]!.at < start);
        i < links.length && links[i]!.at <= end;
        i++
      ) {
        bridges.set(links[i]!.edge, { run, at: links[i]!.at })
      }
    }
  }
  return { nodes, bridges, runOf }
}

const least = (values: readonly number[]) =>
  values.reduce((a, b) => Math.min(a, b), Infinity)

const most = (values: readonly number[]) =>
  values.reduce((a, b) => Math.max(a, b), -Infinity)

const spread = (values: readonly number[]) =>
  values.length > 0 ? most(values) - least(values) : 0

const unitsCache = weakMemo<Graph, ReturnType<typeof unitsOf>>()

/**
 * Where a graph's drawing shows a change of the reference, by the reference
 * its links meet: each skip and each component of nodes off the reference,
 * with its nodes, none for a skip, its bp as the fold measures it, own
 * sequence and span together, and whether the drawing folds it under a size
 * (`foldable`) or draws it at any zoom, as a site a route can read part of
 * twice or a component no fold takes. `deletions` are the skips by link, as deletionDrawing keys them
 */
export function referenceChanges(
  graph: Graph,
  deletions: ReadonlyMap<number, string[]>,
) {
  const { units, unfoldable } = unitsFor(graph, deletions, undefined)
  return [
    ...units.map(unit => ({ unit, foldable: !unit.rereads })),
    ...unfoldable.map(unit => ({ unit, foldable: false })),
  ].flatMap(({ unit, foldable }) =>
    unit.attachments.length > 0 && !unit.walkEvent
      ? [
          {
            nodes: unit.nodes,
            refNames: [...unit.refNames],
            start: least(unit.attachments),
            end: most(unit.attachments),
            bp: unit.bp,
            foldable,
          },
        ]
      : [],
  )
}

function footPoint(curves: EdgeCurves, { edge, atEnd }: Foot) {
  const line = curves.get(edge)
  const first = line?.[0]
  const last = line?.at(-1)
  return !first || !last
    ? undefined
    : atEnd
      ? { x: last.x1, y: last.y1 }
      : { x: first.x0, y: first.y0 }
}

const mean = (points: readonly Point[]) => ({
  x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
  y: points.reduce((sum, p) => sum + p.y, 0) / points.length,
})

function referencePxPerBp(
  backbone: readonly string[],
  backboneBp: number,
  positions: Record<string, NodeSegment[]>,
  axis: AxisScale,
) {
  const px = backbone.reduce(
    (sum, id) =>
      sum + polylinePx(positions[id] ?? [], axis.scaleX, axis.scaleY),
    0,
  )
  return backboneBp > 0 ? px / backboneBp : 0
}

const pxPerBpCache = weakMemo<Record<string, NodeSegment[]>, number>()

// The reference's px a bp at an axis, the measure a site small in bp is
// folded by
export function referencePxPerBpAt(
  nodes: readonly GraphNode[],
  positions: Record<string, NodeSegment[]>,
  axis: AxisScale,
  version = 0,
) {
  return pxPerBpCache(
    positions,
    [nodes, axis.scaleX, axis.scaleY, version],
    () => {
      const backbone = nodes.filter(isLoadedBackbone)
      return referencePxPerBp(
        backbone.map(node => node.id),
        backbone.reduce((sum, node) => sum + node.length, 0),
        positions,
        axis,
      )
    },
  )
}

const deepestAxis = (axis: AxisScale): AxisScale => ({
  ...axis,
  scaleX: MAX_ZOOM,
  scaleY: axis.pixelRows ? axis.scaleY : MAX_ZOOM,
})

// The px a site of `bp` folds under: `smallPx` where the deepest zoom draws
// it that long, and SMALL_SITE_PX where no zoom does
export const foldLinePx = (
  bp: number,
  deepestPxPerBp: number,
  smallPx: number,
) => (bp * deepestPxPerBp >= smallPx ? smallPx : SMALL_SITE_PX)

/**
 * Whether a variant of `bp` bases is hidden at `pxPerBp` for being under the size
 * the drawing hides under, which is the one the key states
 */
export const foldsUnder = (
  bp: number,
  pxPerBp: number,
  deepestPxPerBp: number,
  smallPx: number,
) => {
  const px = foldLinePx(bp, deepestPxPerBp, smallPx)
  return bp * pxPerBp < px && bp * deepestPxPerBp >= px
}

const deepestPxPerBpCache = weakMemo<Record<string, NodeSegment[]>, number>()

// The reference's px a bp at the deepest zoom of an axis, held apart from its
// px a bp at the axis so that neither replaces the other
export function deepestReferencePxPerBpAt(
  nodes: readonly GraphNode[],
  positions: Record<string, NodeSegment[]>,
  axis: AxisScale,
  version = 0,
) {
  const deepest = deepestAxis(axis)
  return deepestPxPerBpCache(
    positions,
    [nodes, deepest.scaleX, deepest.scaleY, version],
    () => {
      const backbone = nodes.filter(isLoadedBackbone)
      return referencePxPerBp(
        backbone.map(node => node.id),
        backbone.reduce((sum, node) => sum + node.length, 0),
        positions,
        deepest,
      )
    },
  )
}

const unitsFor = (
  graph: Graph,
  deletions: ReadonlyMap<number, string[]> | undefined,
  hiddenEdges: ReadonlySet<number> | undefined,
) =>
  unitsCache(graph, [deletions, hiddenEdges], () =>
    unitsOf(graph, deletions, hiddenEdges),
  )

/**
 * The nodes the render-time collapse folds into the reference at `pxPerBp`,
 * before any layout: each site it can fold (a unit of the drawing's fold, on
 * one sequence, that no route rereads) whose bp, its own and the reference
 * between its landings, draws under smallSitePx of the default tube. A site
 * tied to another, or landing more than twice, is no unit and is never
 * folded, as the drawing's fold reads it
 */
export function collapsedNodesAt(graph: Graph, pxPerBp: number) {
  const out = new Set<string>()
  for (const unit of unitsFor(graph, undefined, undefined).units) {
    if (
      unit.nodes.length > 0 &&
      !unit.rereads &&
      unit.refNames.size === 1 &&
      unit.bp > 0 &&
      unit.bp * pxPerBp < smallSitePx(NODE_PX)
    ) {
      for (const id of unit.nodes) {
        out.add(id)
      }
    }
  }
  return out
}

// The bp of reference each skip the drawing shows skips, whatever the scale
export const skipBpOf = (
  graph: Graph,
  deletions: ReadonlyMap<number, string[]> | undefined,
  hiddenEdges: ReadonlySet<number> | undefined,
) => unitsFor(graph, deletions, hiddenEdges).skipBp

function foldOf(
  graph: Graph,
  positions: Record<string, NodeSegment[]>,
  axis: AxisScale,
  curves: EdgeCurves,
  deletions: ReadonlyMap<number, string[]> | undefined,
  hiddenEdges: ReadonlySet<number> | undefined,
  smallPx: number,
  routes: Readonly<Record<number, unknown>> | undefined,
  keptSites: LayoutResult['kept'],
  leftOut: LayoutResult['leftOut'],
): Fold {
  const { units, total, backbone, backboneBp, references } = unitsFor(
    graph,
    deletions,
    hiddenEdges,
  )
  const pxPerBp = referencePxPerBp(backbone, backboneBp, positions, axis)
  const deepestPxPerBp = referencePxPerBp(
    backbone,
    backboneBp,
    positions,
    deepestAxis(axis),
  )
  const nodes = new Set<string>()
  const edges = new Set<number>()
  const siteOf = new Map<string, Site>()
  const sites: Site[] = []
  const enlarged: Enlarged[] = []
  const keptArches = new Set(keptSites?.arches)
  const joined = new Map<number, SkipAllele>()
  for (const unit of units) {
    const feet = unit.feet.flatMap(foot => {
      const point = footPoint(curves, foot)
      return point ? [point] : []
    })
    // small by its bp at the reference's px a bp, whatever length it is drawn;
    // on a thread fold, by the fold's own threshold, so one number says what
    // is drawn
    const [refName] = unit.refNames
    const px = foldLinePx(unit.bp, deepestPxPerBp, smallPx)
    // a site a route can read part of twice is drawn whatever its bp, since a
    // route there can run longer than any size the key would state; so is
    // every site a picked cut kept (isPicked), which chose it to be drawn,
    // and the layout draws it at least a loop's size (layoutScaling)
    const under =
      !unit.rereads &&
      !unit.walkEvent &&
      foldsUnder(unit.bp, pxPerBp, deepestPxPerBp, smallPx)
    const small = graph.threadFold
      ? unit.bp < graph.threadFold.belowBp
      : under && !isPicked(graph)
    // what the layout drew a kept site as (LayoutResult.kept): a capsule, an
    // arch whose nodes the drawing leaves out, or, a skip of the reference,
    // an arch wider than it spans
    const keptSpanBp = spread(unit.attachments)
    const capsulePx = unit.nodes.reduce<number | undefined>(
      (found, id) => found ?? keptSites?.capsules[id],
      undefined,
    )
    const kept =
      capsulePx !== undefined
        ? ('capsule' as const)
        : unit.nodes.length > 0
          ? unit.nodes.every(id => keptArches.has(id))
            ? ('arch' as const)
            : undefined
          : isPicked(graph) && !graph.threadFold
            ? ('arch' as const)
            : undefined
    if (kept && feet.length > 0) {
      if (capsulePx === undefined) {
        if (keptSpanBp * pxPerBp < KEPT_ARCH.basePx) {
          enlarged.push(mean(feet))
        }
      } else if (isLeastCapsule(capsulePx)) {
        // one longer than the least of its size is drawn to scale
        enlarged.push({ ...mean(feet), capsulePx })
      }
    }
    if (
      refName !== undefined &&
      unit.refNames.size === 1 &&
      unit.bp > 0 &&
      feet.length === unit.feet.length &&
      unit.nodes.every(id => positions[id]?.length) &&
      small
    ) {
      const site: Site = {
        nodes: unit.nodes,
        edges: unit.edges,
        refName,
        start: least(unit.attachments),
        end: most(unit.attachments),
        bp: unit.bp,
        ...(graph.threadFold ? {} : { px }),
        ...mean(feet),
        count: unit.walks.length,
        total,
      }
      sites.push(site)
      for (const id of unit.nodes) {
        nodes.add(id)
        siteOf.set(id, site)
      }
      for (const edge of unit.edges) {
        edges.add(edge)
      }
    } else {
      const [first, second] = unit.feet
      const [from, to] = unit.attachments
      const spanBp = spread(unit.attachments)
      const alleleBp = unit.bp - spanBp
      const line = foldLinePx(alleleBp, deepestPxPerBp, smallPx)
      const own = new Set(unit.nodes)
      if (kept === 'capsule') {
        // a capsule's links among its own nodes lie inside it
        for (const k of unit.edges) {
          const { from: a, to: b } = graph.edges[k]!
          if (own.has(a) && own.has(b)) {
            edges.add(k)
          }
        }
      }
      const outside = (foot: Foot) => {
        const edge = graph.edges[foot.edge]!
        return own.has(edge.from) ? edge.to : edge.from
      }
      if (
        routes &&
        !graph.threadFold &&
        !unit.rereads &&
        !unit.walkEvent &&
        refName !== undefined &&
        unit.refNames.size === 1 &&
        unit.nodes.length > 0 &&
        first &&
        second &&
        unit.feet.length === 2 &&
        feet.length === 2 &&
        from !== undefined &&
        to !== undefined &&
        routes[first.edge] !== undefined &&
        routes[second.edge] !== undefined &&
        unit.edges.every(edge => !hiddenEdges?.has(edge)) &&
        unit.nodes.every(
          id =>
            positions[id]?.length &&
            unit.edges.filter(edge => {
              const link = graph.edges[edge]!
              return link.from === id || link.to === id
            }).length === 2,
        ) &&
        // a site a cut's fold kept whose allele is under half the reference
        // it bypasses is a deletion, and is drawn as one at any scale, the
        // layout having routed its feet as a kept skip's arch
        (kept === 'arch' ||
          (kept === undefined &&
            alleleBp * pxPerBp < line &&
            alleleBp * deepestPxPerBp >= line &&
            spanBp * pxPerBp >= foldLinePx(spanBp, deepestPxPerBp, smallPx)))
      ) {
        const [opening, closing] =
          from <= to ? [first, second] : [second, first]
        const skip: SkipAllele = {
          nodes: unit.nodes,
          edges: [opening.edge, closing.edge],
          from: outside(opening),
          to: outside(closing),
          refName,
          start: least(unit.attachments),
          end: most(unit.attachments),
          bp: spanBp,
        }
        for (const id of unit.nodes) {
          nodes.add(id)
        }
        for (const edge of unit.edges) {
          joined.set(edge, skip)
        }
      } else if (kept === 'arch' && unit.nodes.length > 0) {
        // any other kept site under half the reference it bypasses is a
        // deletion: the layout set its nodes at the top of an arch over it
        // (keptCapsules), and its links draw the arch without them
        for (const id of unit.nodes) {
          nodes.add(id)
        }
      }
    }
  }
  // counted with the rest, but not on the reference: a lifted walk's lane goes
  // through one along the insertion, by its links as they are laid
  const walked = leftOut?.length ? haplotypesByNode(graph) : undefined
  const inside = (leftOut ?? []).map(({ stands, ...site }) => {
    // a way with no node of its own is its link
    const walks = new Set(
      site.nodes.length > 0
        ? site.nodes.flatMap(id => [...(walked?.byNode.get(id) ?? [])])
        : site.edges.flatMap(ei =>
            (graph.edges[ei]?.pathIds ?? []).map(walked!.walkNamed),
          ),
    )
    const { x, y } = positions[stands.node]!.at(stands.side === 'end' ? -1 : 0)!
    for (const id of site.nodes) {
      nodes.add(id)
    }
    for (const edge of site.edges) {
      edges.add(edge)
    }
    // the size it was left out under, or while a zoom waits for its own layout
    // one that holds it, so what the key says is hidden is
    const px = Math.max(
      foldLinePx(site.bp, deepestPxPerBp, smallPx),
      (site.bp + 1) * pxPerBp,
    )
    return { ...site, px, x, y, count: walks.size, total }
  })
  const reference = through(sites, references)
  return {
    sites: [...sites, ...inside],
    enlarged,
    skipAlleles: joined,
    shortSkips: NO_FOLD.shortSkips,
    nodes,
    edges,
    siteOf,
    pxPerBp,
    smallPx,
    ...(graph.threadFold ? { belowBp: graph.threadFold.belowBp } : {}),
    within: within(sites, references),
    through: reference.nodes,
    bridges: reference.bridges,
    runOf: reference.runOf,
  }
}

const foldCache = weakMemo<EdgeCurves, Fold>()

// The bp every folded site and short skip is under, and every site and skip
// at or over is drawn at
export const foldedUnderBp = ({
  sites,
  pxPerBp,
  smallPx,
  shortSkips,
  belowBp,
}: Pick<Fold, 'sites' | 'pxPerBp' | 'smallPx' | 'shortSkips' | 'belowBp'>) =>
  Array.from(shortSkips.values()).reduce(
    (under, { bp }) => Math.max(under, bp + 1),
    sites.length === 0
      ? 0
      : (belowBp ??
          (pxPerBp > 0
            ? Math.ceil(
                sites.reduce(
                  (line, site) => Math.max(line, site.px ?? smallPx),
                  0,
                ) / pxPerBp,
              )
            : 0)),
  )

// The sites too small to draw at this scale: a pure function of the graph,
// its layout and the axis, held against the curves derived for that axis
export function foldedSites(
  graph: Graph,
  positions: Record<string, NodeSegment[]>,
  axis: AxisScale,
  curves: EdgeCurves,
  deletions: ReadonlyMap<number, string[]> | undefined,
  hiddenEdges: ReadonlySet<number> | undefined,
  smallPx: number,
  // a force layout's routes, where an allele too small to draw in place of
  // reference that is not draws as a skip of that reference: one whose two
  // links to the reference the layout routed, as it does a forward
  // replacement's (paddedFeet)
  routes?: Readonly<Record<number, unknown>>,
  // what the layout drew each kept site as (LayoutResult.kept)
  kept?: LayoutResult['kept'],
  // the small variants of insertions the layout was made without
  leftOut?: LayoutResult['leftOut'],
) {
  return foldCache(
    curves,
    [graph, positions, deletions, hiddenEdges, smallPx, routes, kept, leftOut],
    () =>
      foldOf(
        graph,
        positions,
        axis,
        curves,
        deletions,
        hiddenEdges,
        smallPx,
        routes,
        kept,
        leftOut,
      ),
  )
}

// A site a fold hid before the drawing (Graph.hiddenSites), by its index
// there, placed on the reference the drawing draws: the stretch of each drawn
// reference node's line it lies on, or one point where it has no length
export interface PlacedSite {
  index: number
  common: boolean
  lines: NodeSegment[][]
}

// Each sequence's drawn reference nodes in order of their starts, with the
// furthest end of those up to each, which finds the first a place can lie on
// however the nodes overlap
function drawnReferences(
  graph: Graph,
  positions: Record<string, NodeSegment[]>,
) {
  const byRefName = new Map<string, AnchoredNode[]>()
  for (const node of graph.nodes) {
    if (isLoadedBackbone(node) && positions[node.id]?.length) {
      pushTo(byRefName, node.stable.refName, node)
    }
  }
  const references = new Map<
    string,
    { nodes: AnchoredNode[]; reach: number[] }
  >()
  for (const [refName, nodes] of byRefName) {
    nodes.sort((a, b) => a.stable.start - b.stable.start)
    const reach: number[] = []
    let furthest = -Infinity
    for (const node of nodes) {
      furthest = Math.max(furthest, node.stable.start + node.length)
      reach.push(furthest)
    }
    references.set(refName, { nodes, reach })
  }
  return references
}

function placeSites(
  graph: Graph,
  sites: readonly HiddenSite[],
  positions: Record<string, NodeSegment[]>,
  stranded: boolean,
) {
  const references = drawnReferences(graph, positions)
  const measured = new Map<string, ReturnType<typeof measuredLine>>()
  const lineOf = (id: string) => {
    const line = measured.get(id) ?? measuredLine(positions[id]!)
    measured.set(id, line)
    return line
  }
  const placed: PlacedSite[] = []
  for (const [index, site] of sites.entries()) {
    const { start, end } = site
    const point = start === end
    const lines: NodeSegment[][] = []
    const reference = references.get(site.refName)
    const nodes = reference?.nodes ?? []
    const reach = reference?.reach ?? []
    for (
      let i = partitionPoint(nodes.length, k => reach[k]! < start);
      i < nodes.length && nodes[i]!.stable.start <= end;
      i++
    ) {
      const node = nodes[i]!
      const from = node.stable.start
      const to = from + node.length
      const a = Math.max(start, from)
      const b = Math.min(end, to)
      if (point ? from <= start && start <= to : a < b) {
        // a node's line runs along the reference, save in a stranded layout
        // where the node is drawn against it (GeometryBuilder's ramp pieces)
        const along = !stranded || drawnAlongStable(node)
        const fraction = (bp: number) => {
          const f = node.length > 0 ? (bp - from) / node.length : 0
          return along ? f : 1 - f
        }
        const line = lineOf(node.id)
        lines.push(
          point
            ? [line.pointAt(fraction(start))]
            : along
              ? line.slice(fraction(a), fraction(b))
              : line.slice(fraction(b), fraction(a)),
        )
        if (point) {
          break
        }
      }
    }
    if (lines.length > 0) {
      placed.push({ index, common: !!site.common, lines })
    }
  }
  return placed
}

const placedCache = weakMemo<
  Record<string, NodeSegment[]>,
  readonly PlacedSite[]
>()
const placedGapsCache = weakMemo<
  Record<string, NodeSegment[]>,
  readonly PlacedSite[]
>()

// The sites a fold hid before the drawing, each on the reference it draws: a
// site whose reference the drawing does not draw is left out. `stranded` is
// the layout's own (LayoutResult.stranded), and `version` is bumped where a
// drag moves the positions in place
export function placedHiddenSites(
  graph: Graph,
  positions: Record<string, NodeSegment[]>,
  stranded = false,
  version = 0,
): readonly PlacedSite[] {
  const { hiddenSites = [] } = graph
  return hiddenSites.length > 0
    ? placedCache(positions, [graph, stranded, version], () =>
        placeSites(graph, hiddenSites, positions, stranded),
      )
    : []
}

// The ends of walks at a gap in an assembly (threadFold.gaps), placed as
// placedHiddenSites places the sites a fold hid
export function placedGaps(
  graph: Graph,
  positions: Record<string, NodeSegment[]>,
  stranded = false,
  version = 0,
): readonly PlacedSite[] {
  const gaps = graph.threadFold?.gaps ?? []
  return gaps.length > 0
    ? placedGapsCache(positions, [graph, stranded, version], () =>
        placeSites(graph, gaps, positions, stranded),
      )
    : []
}

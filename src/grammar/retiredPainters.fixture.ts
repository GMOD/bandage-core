// The painters the grammar's compiled scales replaced, kept only as the
// oracle scale.test.ts proves those scales against, value by value: the
// colour schemes, node widths and link widths as core drew them before the
// graph spec.

import { isBackbone } from '../anchoredNodes'
import {
  MIN_SHARE_LANE_PX,
  MIN_WALKS_PX,
  SHARE_LANE_PX,
  UNWALKED_PX,
  haplotypeCount,
  meanDepth,
  mostPasses,
  passesUncounted,
} from '../nodeWidths'
import { PATH_LIGHTNESS, PATH_SATURATION, nameHue } from '../pathColors'
import {
  REFERENCE_RAMP_LIGHTNESS,
  REFERENCE_RAMP_SATURATION,
  rampHueAt,
} from '../referenceRampCss'
import { referenceMidpoints } from '../referenceSpan'
import {
  NOT_LOADED_COLOR,
  REFERENCE_RAMP_ALT_COLOR,
  packAbgr,
  packHsl,
} from '../renderer/colorBits'

import type { Graph, GraphNode } from '../types'

export type ColorScheme =
  | 'auto'
  | 'uniform'
  | 'random'
  | 'rainbow'
  | 'depth'
  | 'node-length'
  | 'stable-rank'
  | 'reference-position'
  | 'grey'

export type ResolvedColorScheme = Exclude<ColorScheme, 'auto'>

export const resolveColorScheme = (
  scheme: ColorScheme,
  graph: Graph | undefined,
): ResolvedColorScheme =>
  scheme !== 'auto'
    ? scheme
    : graph?.anchoredBy
      ? 'reference-position'
      : 'uniform'

export type NodeWidth = 'walks' | 'depth' | 'frequency' | 'uniform'
export type EdgeWidth = 'uniform' | 'walks'

// Evenly-spaced RGB gradient stops (0-255 per channel).
const DEPTH_GRADIENT = [
  [68, 1, 84],
  [59, 82, 139],
  [33, 145, 140],
  [94, 201, 98],
  [253, 231, 37],
] as const

// ranks >= 1, i.e. everything off the reference backbone
const STABLE_RANK_GRADIENT = [
  [237, 137, 44],
  [158, 42, 122],
] as const

const NODE_LENGTH_GRADIENT = [
  [220, 50, 50],
  [50, 120, 220],
] as const

// Sample a piecewise-linear RGB gradient; t is clamped to [0,1].
function sampleGradient(
  stops: readonly (readonly [number, number, number])[],
  t: number,
) {
  const pos = Math.max(0, Math.min(1, t)) * (stops.length - 1)
  const i = Math.min(stops.length - 2, Math.floor(pos))
  const f = pos - i
  const a = stops[i]!
  const b = stops[i + 1]!
  return packAbgr(
    Math.round(a[0] + (b[0] - a[0]) * f),
    Math.round(a[1] + (b[1] - a[1]) * f),
    Math.round(a[2] + (b[2] - a[2]) * f),
    255,
  )
}

// Deterministic color from a string (djb2-style hash → HSL hue), for the
// `random` node scheme. The path ribbons do NOT use this — see pathHueAt.
function hashColor(str: string, alpha: number) {
  return packHsl(nameHue(str), PATH_SATURATION, PATH_LIGHTNESS, alpha)
}

export interface ReferenceRamp {
  start: number
  span: number
  midpoints: Map<string, number>
}

// How far along the ramp a node sits, for a backbone node only: everything
// off the backbone is charcoal, wherever it branches
export function rampFraction(node: GraphNode, ramp: ReferenceRamp) {
  const mid = ramp.midpoints.get(node.id)
  return isBackbone(node) && mid !== undefined
    ? (mid - ramp.start) / ramp.span
    : undefined
}

export interface ColorSchemeRange {
  minDepth: number
  maxDepth: number
  minLength: number
  maxLength: number
  maxRank: number
  nodeCount: number
  referenceRamp?: ReferenceRamp
}

// The domain is stated by the caller — the region the subgraph was cut from —
// rather than measured off the nodes, because a linear view has no way to know
// what the cut reached: segments overrun the region at both edges, so a
// measured domain would shift the hue of every node by an amount the other
// panel cannot compute. With no region (a whole-file import) the drawn extent
// is all there is, and the ramp is then only comparable to itself.
export function computeReferenceRamp(
  graph: Graph,
  domain: { start: number; end: number } | undefined,
): ReferenceRamp {
  const midpoints = referenceMidpoints(graph)
  if (domain && domain.end > domain.start) {
    return {
      start: domain.start,
      span: domain.end - domain.start,
      midpoints,
    }
  }
  let min = Infinity
  let max = -Infinity
  for (const node of graph.nodes) {
    if (isBackbone(node)) {
      min = Math.min(min, node.stable.start)
      max = Math.max(max, node.stable.start + node.length)
    }
  }
  return {
    start: min === Infinity ? 0 : min,
    span: max > min ? max - min : 1,
    midpoints,
  }
}

export function computeColorSchemeRange(
  graph: Graph,
  referenceRamp?: ReferenceRamp,
) {
  let minDepth = Infinity
  let maxDepth = -Infinity
  let minLength = Infinity
  let maxLength = -Infinity
  let maxRank = 0
  for (const n of graph.nodes) {
    if (!n.placeholder) {
      if (n.stable !== undefined && n.stable.rank > maxRank) {
        maxRank = n.stable.rank
      }
      if (n.depth < minDepth) {
        minDepth = n.depth
      }
      if (n.depth > maxDepth) {
        maxDepth = n.depth
      }
      if (n.length < minLength) {
        minLength = n.length
      }
      if (n.length > maxLength) {
        maxLength = n.length
      }
    }
  }
  return {
    minDepth,
    maxDepth,
    minLength,
    maxLength,
    maxRank,
    nodeCount: graph.nodes.length,
    referenceRamp,
  } satisfies ColorSchemeRange
}

export function getNodeColor(
  node: GraphNode,
  nodeIndex: number,
  colorScheme: ResolvedColorScheme,
  range: ColorSchemeRange,
) {
  return node.placeholder
    ? NOT_LOADED_COLOR
    : schemeColor(node, nodeIndex, colorScheme, range)
}

function schemeColor(
  node: GraphNode,
  nodeIndex: number,
  colorScheme: ResolvedColorScheme,
  range: ColorSchemeRange,
) {
  switch (colorScheme) {
    case 'random':
      return hashColor(node.id, 1)

    case 'depth':
      return sampleGradient(
        DEPTH_GRADIENT,
        range.maxDepth > range.minDepth
          ? (node.depth - range.minDepth) / (range.maxDepth - range.minDepth)
          : 0.5,
      )

    case 'node-length':
      return sampleGradient(
        NODE_LENGTH_GRADIENT,
        range.maxLength > range.minLength
          ? (node.length - range.minLength) /
              (range.maxLength - range.minLength)
          : 0.5,
      )

    // rGFA states the backbone rather than leaving it to be inferred: rank 0 is
    // the reference, higher ranks are the sequence that diverges from it. A
    // graph with no SR tags draws every node as unranked.
    case 'stable-rank':
      return node.stable === undefined
        ? packAbgr(160, 160, 160, 255)
        : node.stable.rank === 0
          ? packAbgr(52, 152, 219, 255)
          : sampleGradient(
              STABLE_RANK_GRADIENT,
              range.maxRank > 1
                ? (node.stable.rank - 1) / (range.maxRank - 1)
                : 0,
            )

    // Position on the reference, the one quantity both panels of a
    // graph-over-linear figure can state, so only the backbone takes a hue
    case 'reference-position': {
      const ramp = range.referenceRamp
      if (ramp === undefined) {
        return packAbgr(160, 160, 160, 255)
      }
      const t = rampFraction(node, ramp)
      return t === undefined
        ? REFERENCE_RAMP_ALT_COLOR
        : packHsl(
            rampHueAt(t),
            REFERENCE_RAMP_SATURATION,
            REFERENCE_RAMP_LIGHTNESS,
          )
    }

    case 'grey':
      return packAbgr(160, 160, 160, 255)

    case 'rainbow': {
      const hue = range.nodeCount > 1 ? (nodeIndex / range.nodeCount) * 360 : 0
      return packHsl(hue, 0.75, 0.5)
    }

    default:
      return packAbgr(52, 152, 219, 255)
  }
}

const MIN_FACTOR = 0.3
const MAX_FACTOR = 3
// a hairline, so a 1% allele still draws, and 10% still draws wider
const MIN_FREQUENCY_FACTOR = 0.05
export const walksPx = (passes: number, perPass: number) =>
  passes === 0 ? UNWALKED_PX : Math.max(MIN_WALKS_PX, passes * perPass)

export function drawnNodeWidth(graph: Graph, nodeWidth: NodeWidth) {
  const counted = !!graph.paths?.length && !graph.depthStated
  const countsPasses =
    nodeWidth === 'frequency'
      ? !graph.nodes.some(n => n.frequency !== undefined)
      : nodeWidth !== 'uniform'
  return nodeWidth === 'walks' && !counted
    ? 'depth'
    : counted && countsPasses && passesUncounted(graph)
      ? 'uniform'
      : nodeWidth
}

export function widthNorm(graph: Graph, nodeWidth: NodeWidth) {
  return nodeWidth === 'depth'
    ? meanDepth(graph)
    : nodeWidth === 'frequency'
      ? haplotypeCount(graph)
      : nodeWidth === 'walks'
        ? mostPasses(graph)
        : 0
}

function frequencyFactor(f: number) {
  return Math.min(MAX_FACTOR, Math.max(MIN_FREQUENCY_FACTOR, f))
}

// passes per haplotype, as a width by frequency drew before it counted each
// haplotype once
function frequencyWidthFactor(node: GraphNode, haplotypes: number) {
  const f =
    node.frequency ?? (haplotypes > 0 ? node.depth / haplotypes : undefined)
  return f === undefined ? 1 : frequencyFactor(f)
}

function depthWidthFactor(depth: number, mean: number) {
  if (!(mean > 0) || !(depth >= 0)) {
    return 1
  }
  return Math.min(MAX_FACTOR, Math.max(MIN_FACTOR, Math.sqrt(depth / mean)))
}

// How wide a node is drawn, in screen px. One function for the geometry and
// for the hit test, so the pointer finds a node exactly where its ink is.
// `norm` is widthNorm's, and `nodeWidth` drawnNodeWidth's.
export function nodeWidthPx(
  node: GraphNode,
  contigThickness: number,
  nodeWidth: NodeWidth,
  norm: number,
) {
  return nodeWidth === 'walks' && norm > 0
    ? walksPx(node.depth, contigThickness / norm)
    : contigThickness *
        (nodeWidth === 'depth'
          ? depthWidthFactor(node.depth, norm)
          : nodeWidth === 'frequency'
            ? frequencyWidthFactor(node, norm)
            : 1)
}

export const drawnEdgeWidth = (graph: Graph, edgeWidth: EdgeWidth) =>
  edgeWidth === 'walks' && (!graph.paths?.length || passesUncounted(graph))
    ? 'uniform'
    : edgeWidth

export const linkWidthPx = (
  passes: number,
  perPass: number,
  edgeWidth: EdgeWidth,
  connectorThickness: number,
) =>
  edgeWidth === 'walks' && perPass > 0
    ? walksPx(passes, perPass)
    : connectorThickness

export const shareLaneWidthPx = (count: number, haplotypes: number) =>
  Math.max(MIN_SHARE_LANE_PX, (SHARE_LANE_PX * count) / haplotypes)

import { drawnAlongStable, isBackbone } from '../anchoredNodes'

import type { AnchoredNode } from '../anchoredNodes'
import type { GraphNode, NodeSegment } from '../types'
import type { AxisScale } from '../util/geometry'
import type { NodeStroke, Run } from './types'

// The gap in the paper's colour across the reference where one of its nodes
// meets the next, in css px: under threads.mark 'line' the grey of the
// nodes otherwise runs on as one casing under the walks' lines, where the
// reference strip steps at each node
export const JOINT_GAP_PX = 1
// Joints closer than this on screen are cut once, at the middle one of the
// run, so a stretch of short nodes does not read as a broken backbone
export const JOINT_MERGE_PX = 6

// A joint between two reference nodes the drawing cuts the nodes' ink at:
// its middle in layout units, the unit normal across the reference on
// screen, and half the cut's length in css px, the wider node's half-width
export interface NodeJoint {
  x: number
  y: number
  nx: number
  ny: number
  halfWidth: number
}

// the widest of a node's own strokes, not a walk's line over it, as half a
// width in css px
function bodyHalfWidth(
  id: string,
  strokes: readonly NodeStroke[],
  runs: ReadonlyMap<string, Run>,
) {
  const run = runs.get(id)
  let widest = 0
  if (run) {
    for (let i = run.start; i < run.start + run.count; i++) {
      const s = strokes[i]
      if (s && s.walk === undefined && !s.placeholder) {
        widest = Math.max(widest, s.thickness)
      }
    }
  }
  return widest
}

// The end of a node's line the reference reads first or last
function endOf(
  node: AnchoredNode,
  line: readonly NodeSegment[],
  last: boolean,
) {
  return drawnAlongStable(node) === last ? line.at(-1)! : line[0]!
}

/**
 * Where each reference node meets the next on its contig, the next starting
 * where it ends, both drawn with a body of their own and their ends within
 * their ink of each other on screen, so a cut across there reads as the
 * boundary between them rather than as a gap. Of joints each under
 * JOINT_MERGE_PX on screen from the last, only the middle one is cut.
 * `outOfView` is the body's half-width of each node a window culled, whose
 * joints count toward a run's middle, so a pan never moves the cut
 */
export function nodeJoints(
  nodes: readonly GraphNode[],
  nodePositions: Readonly<Record<string, readonly NodeSegment[]>>,
  strokes: {
    nodeStrokes: readonly NodeStroke[]
    nodeStrokeRuns: ReadonlyMap<string, Run>
  },
  axis: Pick<AxisScale, 'scaleX' | 'scaleY'>,
  skip?: (id: string) => boolean,
  outOfView?: ReadonlyMap<string, number>,
): NodeJoint[] {
  const bodyOf = (id: string) =>
    outOfView?.get(id) ??
    bodyHalfWidth(id, strokes.nodeStrokes, strokes.nodeStrokeRuns)

  const drawn = nodes
    .filter(
      (node): node is AnchoredNode =>
        isBackbone(node) &&
        node.length > 0 &&
        (nodePositions[node.id]?.length ?? 0) > 0 &&
        !skip?.(node.id),
    )
    .sort(
      (a, b) =>
        (a.stable.refName < b.stable.refName
          ? -1
          : a.stable.refName > b.stable.refName
            ? 1
            : 0) || a.stable.start - b.stable.start,
    )
  const joints: NodeJoint[] = []
  // runs of joints each within JOINT_MERGE_PX of the last on screen, on one
  // contig
  const runs: NodeJoint[][] = []
  let last: { joint: NodeJoint; refName: string } | undefined
  for (let i = 1; i < drawn.length; i++) {
    const a = drawn[i - 1]!
    const b = drawn[i]!
    if (
      a.stable.refName !== b.stable.refName ||
      a.stable.start + a.length !== b.stable.start
    ) {
      continue
    }
    const halfA = bodyOf(a.id)
    const halfB = bodyOf(b.id)
    const halfWidth = Math.min(halfA, halfB) > 0 ? Math.max(halfA, halfB) : 0
    const lineA = nodePositions[a.id]!
    const lineB = nodePositions[b.id]!
    const p = endOf(a, lineA, true)
    const q = endOf(b, lineB, false)
    let dx = (q.x - p.x) * axis.scaleX
    let dy = (q.y - p.y) * axis.scaleY
    const apart = Math.hypot(dx, dy)
    if (halfWidth <= 0 || apart > 2 * halfWidth) {
      continue
    }
    if (apart < 1e-6) {
      // the nodes meet at a point: across the end of the first's line
      const inner = drawnAlongStable(a) ? lineA.at(-2) : lineA[1]
      dx = inner ? (p.x - inner.x) * axis.scaleX : 1
      dy = inner ? (p.y - inner.y) * axis.scaleY : 0
    }
    const length = Math.hypot(dx, dy) || 1
    const joint = {
      x: (p.x + q.x) / 2,
      y: (p.y + q.y) / 2,
      nx: -dy / length,
      ny: dx / length,
      halfWidth,
    }
    const near =
      last?.refName === a.stable.refName &&
      Math.hypot(
        (joint.x - last.joint.x) * axis.scaleX,
        (joint.y - last.joint.y) * axis.scaleY,
      ) < JOINT_MERGE_PX
    if (near) {
      runs.at(-1)!.push(joint)
    } else {
      runs.push([joint])
    }
    last = { joint, refName: a.stable.refName }
  }
  for (const run of runs) {
    joints.push(run[Math.floor((run.length - 1) / 2)]!)
  }
  return joints
}

import { countLanes, walkLaneWidthPx } from '../nodeWidths'
import { bandScale, bandWidthPx, threadsPasses } from './walkLanes'

import type { GraphSpec } from '../grammar/spec'
import type { LaneBand } from '../util/edgeCurves'
import type { WalkLift } from '../walkHighlight'

// The bp a spec's fold step merges a difference under, where it states one
function foldThresholdBp(spec: Pick<GraphSpec, 'transform'> | undefined) {
  for (const step of spec?.transform ?? []) {
    if (step.type === 'fold' && typeof step.threshold === 'number') {
      return step.threshold
    }
  }
  return 0
}

/**
 * How wide the lanes of the lifted walks lie side by side, in px, and the links
 * those walks take, or undefined with none lifted. Give it to `baseEdgeCurves`,
 * so a curve worked out apart from the drawing is the one drawn. `thickness` is
 * a node's where nothing else sets it. Under `spec`'s threads.mark 'line' a
 * skip no lifted walk takes arches clear of the lanes too, where it skips at
 * least the spec's fold threshold
 */
export function laneBandOf(
  lift: Pick<WalkLift, 'walks' | 'edgeIndexes'> | undefined,
  thickness: number,
  spec?: Pick<GraphSpec, 'transform' | 'threads'>,
): LaneBand | undefined {
  const walks = lift?.walks ?? []
  const passes = walks.map(w => w.mostPasses)
  const untakenSkipBp =
    spec?.threads?.mark === 'line' ? foldThresholdBp(spec) : undefined
  return lift && walks.length > 0
    ? {
        px: threadsPasses(walks)
          ? bandWidthPx(passes) * bandScale(passes)
          : (countLanes(walks)?.band ??
            walkLaneWidthPx(thickness, walks.length) * walks.length),
        edges: lift.edgeIndexes,
        ...(untakenSkipBp === undefined ? {} : { untakenSkipBp }),
      }
    : undefined
}

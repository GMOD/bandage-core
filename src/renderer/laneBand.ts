import { countLanes, walkLaneWidthPx } from '../nodeWidths'
import { bandScale, bandWidthPx, threadsPasses } from './walkLanes'

import type { LaneBand } from '../util/edgeCurves'
import type { WalkLift } from '../walkHighlight'

/**
 * How wide the lanes of the lifted walks lie side by side, in px, and the links
 * those walks take, or undefined with none lifted. Give it to `baseEdgeCurves`,
 * so a curve worked out apart from the drawing is the one drawn. `thickness` is
 * a node's where nothing else sets it
 */
export function laneBandOf(
  lift: Pick<WalkLift, 'walks' | 'edgeIndexes'> | undefined,
  thickness: number,
): LaneBand | undefined {
  const walks = lift?.walks ?? []
  const passes = walks.map(w => w.mostPasses)
  return lift && walks.length > 0
    ? {
        px: threadsPasses(walks)
          ? bandWidthPx(passes) * bandScale(passes)
          : (countLanes(walks)?.band ??
            walkLaneWidthPx(thickness, walks.length) * walks.length),
        edges: lift.edgeIndexes,
      }
    : undefined
}

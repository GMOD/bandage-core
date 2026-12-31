import { foldedVariants } from './foldVariants'
import { statedByLinks, withWalkedSwaps } from './rearrangements'
import { cutAtRegion, withSkipsOver } from './regionEdge'
import { foldThreads } from './threadFold'
import { withTurns } from './turnedStretches'

import type { FoldPick } from './foldVariants'
import type { FoldStep } from './grammar/spec'
import type { ReferenceGaps } from './referenceGaps'
import type { SiteEncoding } from './siteEncoding'
import type { MovedCopy } from './skippedReference'
import type { ThreadEvent } from './threadFold'
import type { Graph, PathOrigin } from './types'

/**
 * The px of the view under which `foldedCut` folds a cut to `auto`
 *
 * A fold to `auto` folds a variant under this many px of the view: the width
 * `gfa-to-tabix build` gives a backbone node at a coarse tier's handover
 *
 * @category Figures
 */
export const FOLD_PX = 10

export const THREAD_FOLD_MIN_BP = 50

export type { FoldPick } from './foldVariants'

/**
 * The px of the view each column a fold to `auto` picks a site in spans, and
 * the px a reread site's landings span from which it is kept whole
 *
 * @category Figures
 */
export const PICK_COLUMN_PX = 24
export const REREAD_WHOLE_PX = 40

/**
 * The pick of a fold to `auto` under `foldBelowBp`, its columns as wide in bp
 * as PICK_COLUMN_PX px of the view the fold was sized for
 *
 * @category Figures
 */
export const columnPick = (foldBelowBp: number): FoldPick => ({
  columnBp: (foldBelowBp * PICK_COLUMN_PX) / FOLD_PX,
  rereadSpanBp: (foldBelowBp * REREAD_WHOLE_PX) / FOLD_PX,
})

export interface FoldedCut {
  graph: Graph
  foldedBelowBp: number | undefined
  foldRefusal: string | undefined
  threadEvents: ThreadEvent[] | undefined
  unfoldedGraph: Graph | undefined
  cutWalks: PathOrigin[] | undefined
}

export const foldsThreads = (foldBelowBp: number, threads: boolean) =>
  threads && foldBelowBp >= THREAD_FOLD_MIN_BP

/**
 * A cut folded to threads under `bp`, or its small alleles folded into the
 * reference where it has no walks. A fold to `auto` folds under `FOLD_PX` px of
 * the view
 *
 * The fold step: walks folded to threads from THREAD_FOLD_MIN_BP, or drawn
 * whole with graph-fold's reason; a graph without walks folds its small alleles
 * into the reference, clipped to its region, and says in `Graph.variantFold`
 * what it folded under and in `Graph.hiddenSites` where each site it hid lies,
 * over the whole cut, for the drawing to place on the reference it draws
 *
 * The graph is taken for a cut whose alleles may leave it, so an allele with
 * an end no link meets is kept however short, as one running out of the
 * window. A cut whose text says every bubble under its window is whole
 * (`Graph.wholeBubbles`), as an anchored tier's does, folds such an allele by
 * its length like any other, save one holding a segment of a moved component
 * (`GraphNode.moved`), whose links to the rest of it the cut lacks. Either way
 * a small skip that is the only link between two kept pieces stays. On such
 * a cut, `pick` also keeps the largest site in each column of the reference
 * (FoldPick), and `Graph.variantFold` says how wide the columns were
 *
 * @category Figures
 */
export function foldedCut(
  graph: Graph,
  foldBelowBp: number,
  {
    region,
    threads = true,
    sites,
    encoding,
    pick,
    drawn,
    referenceGaps,
    movedCopies,
  }: {
    region?: { start: number; end: number }
    threads?: boolean
    sites?: FoldStep['sites']
    encoding?: SiteEncoding
    pick?: FoldPick
    // how a host draws the cut: the cut's span and the bp its view takes in,
    // as windowScale reads them
    drawn?: { start: number; end: number; viewBp: number }
    // where the reference is N, and who has near by what the graph has them skip, for a
    // fold to threads
    referenceGaps?: ReferenceGaps
    movedCopies?: readonly MovedCopy[]
  } = {},
): FoldedCut {
  const walked = !!graph.paths?.length
  // on a cut that picks, which holds every bubble under it whole, a
  // rearrangement with a small piece at its breakpoint is read as one
  const stated =
    !walked && foldBelowBp > 0 && pick && graph.wholeBubbles
      ? statedByLinks(graph, foldBelowBp)
      : undefined
  const threaded =
    foldsThreads(foldBelowBp, threads) &&
    graph.paths?.some(path => path.nodeIds.length > 0)
      ? foldThreads(graph, foldBelowBp, {
          sites,
          encoding,
          referenceGaps,
          movedCopies,
        })
      : undefined
  const variants =
    !walked && foldBelowBp > 0
      ? foldedVariants(withTurns(stated?.graph ?? graph), foldBelowBp, {
          cut: true,
          wholeBubbles: graph.wholeBubbles,
          // only a cut of an anchored tier, whose text says it holds every
          // bubble under its window whole, picks: a contig-layout tier's cut
          // files a component apart from where it lands, and drew on the
          // hosted tomato and rice tiers as a wall of rings at the line's
          // start
          ...(graph.wholeBubbles ? { pick } : {}),
          ...(stated ? { rereads: stated.rereads } : {}),
        })
      : undefined
  const folded = walked
    ? threaded?.folded
      ? withSkipsOver(threaded.graph, graph, foldBelowBp, referenceGaps)
      : graph
    : (variants?.graph ?? graph)
  return {
    graph:
      variants && folded !== graph
        ? {
            ...(region
              ? cutAtRegion(folded, region, {
                  stubBp: foldBelowBp,
                  smallBp: foldBelowBp,
                })
              : folded),
            variantFold: {
              belowBp: foldBelowBp,
              ...(pick && graph.wholeBubbles
                ? { columnBp: pick.columnBp, ...(drawn ? { drawn } : {}) }
                : {}),
            },
            hiddenSites: variants.hidden,
          }
        : // a fold to threads marks its own
          walked && !threaded?.folded
          ? withWalkedSwaps(cutAtRegion(folded))
          : region && !walked
            ? cutAtRegion(folded, region)
            : folded,
    foldedBelowBp: folded === graph ? undefined : foldBelowBp,
    foldRefusal: threaded?.folded === false ? threaded.reason : undefined,
    threadEvents: threaded?.folded ? threaded.events : undefined,
    unfoldedGraph: threaded?.folded ? graph : undefined,
    cutWalks: undefined,
  }
}

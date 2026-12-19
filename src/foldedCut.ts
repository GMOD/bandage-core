import { foldVariants } from './foldVariants'
import { clipToWindow } from './layout/trimToWindow'
import { foldThreads } from './threadFold'

import type { FoldStep } from './grammar/spec'
import type { SiteEncoding } from './siteEncoding'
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
 * into the reference, clipped to its region
 *
 * `cut` says the graph is a cut whose alleles may leave it, so an allele with
 * an end no link meets is kept however short, as one running out of the
 * window. A caller whose cut holds every bubble under its window whole, as an
 * anchored tier's does, passes `cut: false`, and such an allele folds by its
 * length like any other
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
    cut = true,
  }: {
    region?: { start: number; end: number }
    threads?: boolean
    cut?: boolean
    sites?: FoldStep['sites']
    encoding?: SiteEncoding
  } = {},
): FoldedCut {
  const walked = !!graph.paths?.length
  const threaded =
    foldsThreads(foldBelowBp, threads) &&
    graph.paths?.some(path => path.nodeIds.length > 0)
      ? foldThreads(graph, foldBelowBp, { sites, encoding })
      : undefined
  const folded = walked
    ? (threaded?.graph ?? graph)
    : foldBelowBp > 0
      ? foldVariants(graph, foldBelowBp, { cut })
      : graph
  return {
    graph:
      region && folded !== graph && !walked
        ? clipToWindow(folded, region, foldBelowBp)
        : folded,
    foldedBelowBp: folded === graph ? undefined : foldBelowBp,
    foldRefusal: threaded?.folded === false ? threaded.reason : undefined,
    threadEvents: threaded?.folded ? threaded.events : undefined,
    unfoldedGraph: threaded?.folded ? graph : undefined,
    cutWalks: undefined,
  }
}

import { foldVariants } from './foldVariants'
import { clipToWindow } from './layout/trimToWindow'
import { foldThreads } from './threadFold'

import type { SiteEncoding } from './siteEncoding'
import type { ThreadEvent } from './threadFold'
import type { Graph, PathOrigin, Sites } from './types'

// A fold to `auto` folds a variant under this many px of the view: the width
// `gfa-to-tabix build` gives a backbone node at a coarse tier's handover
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

// The fold step: walks folded to threads from THREAD_FOLD_MIN_BP, or drawn
// whole with graph-fold's reason; a graph without walks folds its small
// alleles into the reference, clipped to its region
export function foldedCut(
  graph: Graph,
  foldBelowBp: number,
  {
    region,
    threads = true,
    sites = 'collapsed',
    openSites = [],
    encoding,
  }: {
    region?: { start: number; end: number }
    threads?: boolean
    sites?: Sites
    openSites?: readonly { leaves: number; rejoins: number }[]
    encoding?: SiteEncoding
  } = {},
): FoldedCut {
  const walked = !!graph.paths?.length
  const threaded =
    foldsThreads(foldBelowBp, threads) &&
    graph.paths?.some(path => path.nodeIds.length > 0)
      ? foldThreads(graph, foldBelowBp, { sites, openSites, encoding })
      : undefined
  const folded = walked
    ? (threaded?.graph ?? graph)
    : foldBelowBp > 0
      ? foldVariants(graph, foldBelowBp, { cut: true })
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

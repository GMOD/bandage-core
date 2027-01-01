import { CUT_PRESETS, RunsRefusedError, ownRuns } from '@gmod/gfa-tabix'

import { THREAD_FOLD_MIN_BP } from './foldedCut'
import { parseRegion } from './gbzCut'
import { GRAPH_DEFAULTS } from './grammar/defaults'
import { unabridgedOf } from './grammar/spec'
import { figureFoldBp } from './graphTransform'
import { panSNSample } from './pansn'
import { siteEncodingOf } from './siteEncoding'
import { foldThreadRuns } from './threadFoldRuns'

import type { GraphSpec } from './grammar/spec'
import type { Graph } from './types'
import type { WalkFile } from '@gmod/gfa-tabix'

/**
 * A region of a walk file read and folded as a spec asks, for `laidOutGraph`
 * to take in place of the region's cut
 *
 * @category Figures
 */
export interface FoldedWalks {
  folded: Graph
}

export const isFoldedWalks = (source: object): source is FoldedWalks =>
  'folded' in source

/**
 * The bp a spec that folds first to threads folds under, over a region of `bp`,
 * or undefined where it does not
 */
export function threadsFoldBp(spec: GraphSpec, bp: number) {
  const [fold] = spec.transform ?? []
  const belowBp =
    fold?.type !== 'fold'
      ? 0
      : fold.threshold === 'auto'
        ? figureFoldBp(bp, spec)
        : fold.threshold
  return belowBp >= THREAD_FOLD_MIN_BP ? belowBp : undefined
}

// threadsFoldBp, where all the spec draws is read off the
// folded graph. Undefined where something is read off the steps under it, which runs
// do not have: another transform, the walk rows, a node's name or what a table or
// data.frequencies says of one, or a cut's own choice of links, nodes or reference
function runsFoldBp(spec: GraphSpec, bp: number) {
  const { data = {}, transform = [], layout, rows, labels } = spec
  const [fold, ...others] = transform
  const mode = layout?.mode ?? GRAPH_DEFAULTS.layout.mode
  const readsSteps =
    mode === 'tubemap' ||
    mode === 'tubemapref' ||
    mode === 'walkrows' ||
    layout?.along !== undefined ||
    rows?.show === true ||
    labels?.nodes !== undefined ||
    data.nodes !== undefined ||
    data.frequencies !== undefined ||
    data.reference !== undefined ||
    data.links !== undefined ||
    data.limits?.nodes !== undefined
  const belowBp =
    others.length > 0 || readsSteps ? undefined : threadsFoldBp(spec, bp)
  return belowBp !== undefined
    ? { belowBp, sites: fold?.type === 'fold' ? fold.sites : undefined }
    : undefined
}

/**
 * The region of a walk file that a spec folds to threads, read as runs and
 * folded, or undefined where the spec or the file needs the region's cut
 *
 * No step of a walk is decoded and no node made of one, so a region of
 * megabases with hundreds of haplotypes is read and folded in seconds, where
 * its cut takes minutes or more memory than there is. The figure is the one the
 * cut gives.
 *
 * @category Figures
 */
export async function foldedWalks(
  walks: WalkFile,
  spec: GraphSpec & { data: { region: string } },
  { maxStretches }: { maxStretches?: number } = {},
) {
  const { data } = spec
  const { refName, start, end } = parseRegion(data.region)
  const fold = runsFoldBp(spec, end - start)
  if (!fold) {
    return undefined
  }
  const { belowBp, sites } = fold
  const { context, ...budgets } = CUT_PRESETS.figure
  try {
    const { abridged, ...runs } = await walks.getRunsForRange(
      refName,
      start,
      end,
      {
        ...budgets,
        context: data.context ?? context,
        contained: true,
        threshold: belowBp,
        haplotypes: data.haplotypes && [...data.haplotypes],
        unabridged: unabridgedOf(data),
      },
    )
    const name = `${panSNSample(runs.refName)} ${data.region}`
    const threads = foldThreadRuns(runs, belowBp, {
      name,
      sites,
      encoding: siteEncodingOf(spec.sites?.encoding),
      ownRuns: ownRuns(runs),
      maxStretches,
    })
    return threads.folded
      ? { source: { folded: threads.graph }, name, abridged }
      : undefined
  } catch (e) {
    if (e instanceof RunsRefusedError) {
      return undefined
    }
    throw e
  }
}

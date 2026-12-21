import { pathOrigin } from './pathAnchoring'

/**
 * The lifted walks' `walks[].label`s, by the sequence each walk is of
 *
 * The lifted walks' labels, each by the sequence its walk is of (pathOrigin's
 * name, a range cut off), so a gene's copy on that sequence and a loop's walk
 * on it are named by it: read one with liftedLabelOf
 *
 * @category Haplotypes
 */
export function liftedLabelsOf(
  walks: readonly { name: string; label?: string }[] = [],
): ReadonlyMap<string, string> {
  return new Map(
    walks.flatMap(w =>
      w.label === undefined ? [] : [[pathOrigin(w.name).name, w.label]],
    ),
  )
}

/**
 * The label liftedLabelsOf gives the walk or sequence `name`, if any
 *
 * @category Haplotypes
 */
export const liftedLabelOf = (
  labels: ReadonlyMap<string, string> | undefined,
  name: string,
) => labels?.get(pathOrigin(name).name)

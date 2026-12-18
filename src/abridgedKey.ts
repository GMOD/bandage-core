import { hollowByHaplotype, hollowWalks } from '@gmod/gfa-tabix'
import {
  LENGTH_ONLY_TEXT,
  hollowCountText,
  hollowKeyText,
} from '@gmod/gfa-tabix/text'

import { panSNHaplotype } from './pansn'

import type { AbridgedCut } from '@gmod/gfa-tabix'

export type KeyedAbridged = Pick<AbridgedCut, 'walks' | 'haplotypes'>

export type KeyMedium = 'app' | 'print'

type AbridgedWalks = Pick<AbridgedCut, 'walks'>

/**
 * Merges a list of hollow walks to one status, as the reader's
 * `hollowByHaplotype` merges a haplotype's, for a list's entry such as a name
 * asked for. The key does not use it
 *
 * @category Haplotypes
 */
export const hollowStatusOf = (abridged: AbridgedWalks | undefined) =>
  abridged
    ? hollowByHaplotype({
        walks: hollowWalks(abridged).map(walk => ({ ...walk, haplotype: '' })),
      })[0]?.status
    : undefined

/**
 * A hollow mark's key row, `length only: sequence not read yet`, from a
 * walk-file cut's `abridged`. The row says why where every hollow walk of the
 * cut has one status: `sequence not read yet` (loadable), `not read, to make
 * room for the others` (crowded), `too large to read here` or `sequence could
 * not be read`. Where the walks differ it says `length only: sequence not
 * read`, which is true of every mark, as the print medium always does.
 * `graphKey`, `walkRowsKey` and a figure's options take `abridged` and write it
 *
 * @category Haplotypes
 */
export function abridgedKeyText(
  abridged?: AbridgedWalks,
  medium: KeyMedium = 'app',
) {
  const statuses = new Set(
    abridged ? hollowWalks(abridged).map(walk => walk.status) : [],
  )
  const [shared = 'loadable'] = statuses
  return hollowKeyText(statuses.size > 1 ? 'print' : medium, shared)
}

/**
 * The key row of a hollow node a thread fold drew for a stretch of a
 * haplotype's contig between two of its walk records that the file holds no
 * step of, which no Load can read
 *
 * @category Haplotypes
 */
export const NOT_IN_FILE_KEY = `${LENGTH_ONLY_TEXT}: sequence not in the file`

/**
 * The count under a hollow mark's key row, `3 of 90 haplotypes`, from a
 * walk-file cut's `abridged`
 *
 * @category Haplotypes
 */
export const abridgedCountText = (abridged: KeyedAbridged | undefined) =>
  abridged && hollowByHaplotype(abridged).length > 0
    ? hollowCountText(abridged)
    : ''

/**
 * The hollow walk of a cut's `abridged` that a walk or haplotype name stands
 * for
 *
 * @category Haplotypes
 */
export function hollowWalkOf(
  abridged: AbridgedWalks | undefined,
  name: string,
) {
  const hollow = abridged ? hollowWalks(abridged) : []
  return (
    hollow.find(walk => walk.name === name) ??
    hollow.find(walk => walk.haplotype === (panSNHaplotype(name) ?? name))
  )
}

export {
  MIN_REGION_BP,
  displacedSince,
  hollowByHaplotype,
  hollowWalks,
  missedWalks,
  readUnabridged,
} from '@gmod/gfa-tabix'
export {
  ALL_ASKED_TEXT,
  ALWAYS_IN_FULL_TEXT,
  CROWDED_ADVICE_TEXT,
  LENGTH_ONLY_HEADER_TEXT,
  LENGTH_ONLY_TEXT,
  ONE_WIDTH_NOTE_TEXT,
  REMOVE_ALL_ASKED_TEXT,
  askedForText,
  bpReadout,
  crowdedHereText,
  docsFirstMentionText,
  hollowCountText,
  hollowDetailsBodyText,
  hollowDetailsTitleText,
  hollowHoverActionText,
  hollowHoverText,
  hollowKeyText,
  hollowMarkText,
  hollowMessageText,
  hollowNoteText,
  hollowTotalText,
  loadAllInFullText,
  loadInFullText,
  loadedInFullText,
  loadingText,
  missedAdviceText,
  missedErrorText,
  missedText,
  notReadYetText,
  offReferenceKeyText,
  regionTooLargeText,
  removeAskedText,
  sequenceUnreadText,
  tooLargeAdviceText,
  tooLargeHereText,
  unmatchedText,
  unreadErrorText,
} from '@gmod/gfa-tabix/text'
export type {
  AbridgedCut,
  AbridgedRegion,
  AbridgedReplay,
  AbridgedWalk,
  FitAdvice,
  HollowStatus,
  HollowStretch,
  Unabridged,
  UnabridgedOnly,
  UnabridgedSameAs,
  WalkStatus,
} from '@gmod/gfa-tabix'
export type { WalkApp } from '@gmod/gfa-tabix/text'

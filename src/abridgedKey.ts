import { hollowByHaplotype, hollowWalks } from '@gmod/gfa-tabix'
import { hollowCountText, hollowKeyText } from '@gmod/gfa-tabix/text'

import { panSNHaplotype } from './pansn'

import type { AbridgedCut } from '@gmod/gfa-tabix'

export type KeyedAbridged = Pick<AbridgedCut, 'walks' | 'haplotypes'>

export type KeyMedium = 'app' | 'print'

type AbridgedWalks = Pick<AbridgedCut, 'walks'>

// One status for every hollow walk of a cut, merged as the reader merges a
// haplotype's walks: its rule, applied to the cut as one group. It is for a
// list's entry, such as a name asked for; the key's row does not word a mix
// by it
export const hollowStatusOf = (abridged: AbridgedWalks | undefined) =>
  abridged
    ? hollowByHaplotype({
        walks: hollowWalks(abridged).map(walk => ({ ...walk, haplotype: '' })),
      })[0]?.status
    : undefined

// The key's hollow row: why the cut's hollow walks are hollow where one
// status holds for them all, and where they differ the sentence that is true
// of every mark, which is the print medium's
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

export const abridgedCountText = (abridged: KeyedAbridged | undefined) =>
  abridged && hollowByHaplotype(abridged).length > 0
    ? hollowCountText(abridged)
    : ''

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

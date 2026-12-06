import { hollowByHaplotype, hollowWalks } from '@gmod/gfa-tabix'
import { hollowCountText, hollowKeyText } from '@gmod/gfa-tabix/text'

import { panSNHaplotype } from './pansn'

import type { AbridgedCut } from '@gmod/gfa-tabix'

export type KeyedAbridged = Pick<AbridgedCut, 'walks' | 'haplotypes'>

export type KeyMedium = 'app' | 'print'

type AbridgedWalks = Pick<AbridgedCut, 'walks'>

export function abridgedKeyText(
  abridged?: AbridgedWalks,
  medium: KeyMedium = 'app',
) {
  const hollow = abridged ? hollowWalks(abridged) : []
  return hollowKeyText(
    medium,
    hollow.length === 0 || hollow.some(walk => walk.status === 'loadable')
      ? 'loadable'
      : hollow.every(walk => walk.status === 'failed')
        ? 'failed'
        : 'tooLarge',
  )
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
  HOLLOW_DETAILS_BODY_TEXT,
  LENGTH_ONLY_HEADER_TEXT,
  LENGTH_ONLY_TEXT,
  ONE_WIDTH_NOTE_TEXT,
  REMOVE_ALL_ASKED_TEXT,
  askedForText,
  bpReadout,
  docsFirstMentionText,
  hollowCountText,
  hollowDetailsTitleText,
  hollowHoverActionText,
  hollowHoverText,
  hollowKeyText,
  hollowMarkText,
  hollowMessageText,
  hollowNoteText,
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

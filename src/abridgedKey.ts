import { hollowCountText, hollowKeyText } from '@gmod/gfa-tabix'

import { panSNHaplotype } from './pansn'

import type { AbridgedCut, HollowWalk } from '@gmod/gfa-tabix'

export type KeyedAbridged = Pick<
  AbridgedCut,
  'hollow' | 'hollowHaplotypes' | 'haplotypes'
>

export type KeyMedium = 'app' | 'print'

export function abridgedKeyText(
  abridged?: Pick<AbridgedCut, 'hollow'>,
  medium: KeyMedium = 'app',
) {
  const hollow = abridged?.hollow ?? []
  return hollowKeyText(
    medium,
    hollow.length === 0 || hollow.some(walk => walk.loadable),
    hollow.length > 0 && hollow.every(walk => walk.reason === 'unread')
      ? 'unread'
      : 'size',
  )
}

export const abridgedCountText = (abridged: KeyedAbridged | undefined) =>
  abridged && abridged.hollowHaplotypes > 0 ? hollowCountText(abridged) : ''

export const hollowWalkOf = (
  hollow: readonly HollowWalk[] | undefined,
  name: string,
) =>
  hollow?.find(walk => walk.name === name) ??
  hollow?.find(walk => walk.haplotype === (panSNHaplotype(name) ?? name))

export {
  ALWAYS_IN_FULL_TEXT,
  HOLLOW_DETAILS_BODY_TEXT,
  LENGTH_ONLY_HEADER_TEXT,
  LENGTH_ONLY_TEXT,
  MIN_REGION_BP,
  ONE_WIDTH_NOTE_TEXT,
  askedForText,
  bpReadout,
  displacedSince,
  docsFirstMentionText,
  hollowCountText,
  hollowDetailsTitleText,
  hollowHaplotypes,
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
  readUnabridged,
  removeAskedText,
  sequenceUnreadText,
  tooLargeHereText,
  unreadErrorText,
} from '@gmod/gfa-tabix'
export type {
  AbridgedCut,
  HollowReason,
  HollowWalk,
  MissedName,
  MissedWalks,
  Unabridged,
  WalkApp,
} from '@gmod/gfa-tabix'

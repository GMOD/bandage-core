import { haplotypeName } from './threadFold'

import type { LiftedWalk } from './walkHighlight'

// The walk a lifted lane is of: the one a host picked on a thread that holds
// it, whose own name is its first member's, else the lane's own
export const shownWalkName = ({
  name,
  picked,
}: Pick<LiftedWalk, 'name' | 'picked'>) =>
  picked?.length === 1 ? picked[0]! : name

// A lifted walk as a reader names it: its walks[].label, else the walks picked
// on its thread, else its own name's label
export const shownWalkLabel = (
  { name, label, picked }: Pick<LiftedWalk, 'name' | 'label' | 'picked'>,
  labelOf: (name: string) => string,
) =>
  label ??
  (picked?.length ? picked.map(haplotypeName).join(', ') : labelOf(name))

// Each lifted walk's shownWalkLabel by its name, a repeat with its ordinal, so
// that tables joined on the label keep two walks of one label apart
export function shownWalkLabels(
  walks: readonly Pick<LiftedWalk, 'name' | 'label' | 'picked'>[],
  labelOf: (name: string) => string,
) {
  const seen = new Map<string, number>()
  return new Map(
    walks.map(walk => {
      const label = shownWalkLabel(walk, labelOf)
      const n = (seen.get(label) ?? 0) + 1
      seen.set(label, n)
      return [walk.name, n > 1 ? `${label} (${n})` : label]
    }),
  )
}

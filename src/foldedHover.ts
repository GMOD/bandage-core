import { walksAgainstReference } from './againstReference'
import { isBackbone } from './anchoredNodes'
import { groupDigits } from './graphLabels'
import { nodeLengthText, readEdgeSides, replacedStretchText } from './hoverText'
import { panSNContig, panSNSample } from './pansn'
import { foldedAwayAmount, haplotypeName } from './threadFold'
import { threadCount } from './threadKey'

import type { Graph, GraphNode } from './types'

// the most lines of threads, and of names, a hover lists
const HOVER_THREADS = 6
const HOVER_NAMES = 8

const haplotypes = (n: number) =>
  `${groupDigits(n)} ${n === 1 ? 'haplotype' : 'haplotypes'}`

// The head of a folded node's hover: its length and where it lies on the
// reference. A reference node at the first or last base the fold read states
// no length and only the end the read did not stop at; a node off the
// reference states the stretch it stands in place of where `stated` gives one
export function foldedNodeTitle(
  graph: Pick<Graph, 'threadFold' | 'nodes'>,
  node: GraphNode,
  stated?: { reference: string; start: number; end: number },
) {
  const length = nodeLengthText(node)
  const open = readEdgeSides(graph, node)
  const where =
    isBackbone(node) &&
    `${panSNSample(node.stable.refName)} ${panSNContig(node.stable.refName)}`
  return isBackbone(node) && where
    ? open.start && open.end
      ? `${where}, continues past both edges`
      : open.start
        ? `${where}, ends at ${groupDigits(node.stable.start + node.length)}; continues past the left edge`
        : open.end
          ? `${where}, starts at ${groupDigits(node.stable.start + 1)}; continues past the right edge`
          : `${length}, ${where}:${groupDigits(node.stable.start + 1)}-${groupDigits(node.stable.start + node.length)}`
    : stated
      ? `${length}, ${replacedStretchText(stated.reference, stated)}`
      : length
}

// The lines under a folded node's head: how many haplotypes walk it, those
// that run through it opposite to the reference, and who they are: each
// thread of several by what its haplotypes differ by under the fold, threads
// that differ alike on one line, the rest by name, and how many more
export function foldedNodeLines(graph: Graph, node: GraphNode) {
  const walkers = new Set(node.walkedBy ?? [])
  const reference = graph.referencePath
    ? haplotypeName(graph.referencePath)
    : 'the reference'
  const against = [
    ...new Set(
      (walksAgainstReference(graph).get(node.id) ?? []).map(haplotypeName),
    ),
  ]
  const threads = (graph.paths ?? []).filter(
    path => path.count !== undefined && path.nodeIds.includes(node.id),
  )
  const grouped = new Map<
    string,
    { count: number; about: boolean; amount: string | undefined }
  >()
  const named: string[] = []
  for (const path of threads) {
    const own = [...new Set((path.members ?? [path.name]).map(haplotypeName))]
    const walking = own.filter(name => walkers.has(name))
    const amount = path.foldedAwayBp
      ? foldedAwayAmount(path.foldedAwayBp)
      : undefined
    if (walking.length > 1 && walking.length === own.length) {
      const key = amount?.replace(/^about /, '') ?? ''
      const seen = grouped.get(key)
      grouped.set(key, {
        count: (seen?.count ?? 0) + walking.length,
        about: (seen?.about ?? false) || !!amount?.startsWith('about '),
        amount: amount?.replace(/^about /, ''),
      })
    } else {
      for (const name of walking) {
        named.push(name)
      }
    }
  }
  const shownGroups = [...grouped.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, HOVER_THREADS)
  const shownLines = shownGroups.map(
    ({ count, about, amount }) =>
      `${threadCount({ count })}: ${amount === undefined ? 'no smaller differences' : `${about ? 'about ' : ''}${amount} of smaller differences not drawn, in each`}`,
  )
  const shownCount = shownGroups.reduce((sum, g) => sum + g.count, 0)
  const opposite = new Set(against)
  const others = [...new Set(named)]
  const names = others.filter(name => !opposite.has(name)).toSorted()
  const shownNames = names.slice(0, HOVER_NAMES)
  const more =
    walkers.size -
    shownCount -
    shownNames.length -
    (others.length - names.length)
  return [
    haplotypes(walkers.size),
    ...(against.length > 0
      ? [
          `${haplotypes(against.length)} ${against.length === 1 ? 'runs' : 'run'} through this opposite to ${reference}: ${against.join(', ')}`,
        ]
      : []),
    ...shownLines,
    ...(shownNames.length > 0 ? [shownNames.join(', ')] : []),
    ...(more > 0
      ? [
          `and ${groupDigits(more)} more ${more === 1 ? 'haplotype' : 'haplotypes'}`,
        ]
      : []),
  ]
}

import { panSNContig } from './pansn'
import { pathOrigin } from './pathAnchoring'

import type { Graph } from './types'

// A fold leaves a walk's records apart across its threshold or more of contig
// the graph lacks, each a thread of its own named as a piece of the walk, and
// a host lifts every thread holding a pick, so a walk picked alone can be
// several lanes. They stand for that one walk, so they shade as one: along
// its contig, on one scale from the first piece's start to the last piece's
// end, so the contig between two pieces moves the colour as far as it runs.

// By thread name, the walks a host picked that the thread holds
// (threadFold.ts threadPicks)
export type Picks = ReadonlyMap<string, readonly string[]>

// The walk a lifted lane stands for: a thread holding one walk a host picked,
// or else one haplotype's records, stands for that walk, and any other lane
// for itself, so a thread several haplotypes share stands for no one walk of
// them unless a pick says which
function laneOrigin(graph: Pick<Graph, 'paths'>, name: string, picks?: Picks) {
  const path = graph.paths?.find(p => p.name === name)
  const picked = picks?.get(name)
  const origins = new Set(
    (picked ?? (path?.count === 1 ? (path.members ?? []) : [])).map(
      member => pathOrigin(member).name,
    ),
  )
  return origins.size === 1 ? [...origins][0]! : pathOrigin(name).name
}

export interface PiecesScale {
  // the walk the lanes stand for, and its contig
  origin: string
  contig: string
  // the stretch of the contig the scale runs over
  start: number
  end: number
  // each lane's own stretch of it, by lane name
  spans: ReadonlyMap<string, { start: number; end: number }>
}

// The one scale the lanes `names` share, where they are two or more pieces of
// one walk and each states where it lies on the walk's contig; none otherwise
export function piecesScale(
  graph: Pick<Graph, 'paths'>,
  names: readonly string[],
  picks?: Picks,
): PiecesScale | undefined {
  const origins = new Set(names.map(name => laneOrigin(graph, name, picks)))
  const [origin] = origins
  if (names.length < 2 || origins.size !== 1 || origin === undefined) {
    return undefined
  }
  const spans = new Map<string, { start: number; end: number }>()
  for (const name of names) {
    const span = graph.paths?.find(p => p.name === name)?.memberSpans?.[origin]
    if (!span) {
      return undefined
    }
    spans.set(name, span)
  }
  const all = [...spans.values()]
  const start = all.reduce((least, s) => Math.min(least, s.start), Infinity)
  const end = all.reduce((most, s) => Math.max(most, s.end), -Infinity)
  return end > start
    ? { origin, contig: panSNContig(origin), start, end, spans }
    : undefined
}

// Whether lanes lifted together shade as a walk lifted alone does: one lane,
// or the pieces of one walk on its contig's one scale
export const liftedAlone = (
  graph: Pick<Graph, 'paths'>,
  names: readonly string[],
  picks?: Picks,
) => names.length === 1 || piecesScale(graph, names, picks) !== undefined

// How far along the shared scale a lane's own progress `t` lies: `t` runs
// over the lane's own stretch of the contig
export function onPiecesScale(
  scale: PiecesScale,
  span: { start: number; end: number },
  t: number,
) {
  return (
    (span.start + t * (span.end - span.start) - scale.start) /
    (scale.end - scale.start)
  )
}

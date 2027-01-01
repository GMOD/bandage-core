import { CUT_PRESETS, WalkFile, missedWalks } from '@gmod/gfa-tabix'
import { missedErrorText, unmatchedText } from '@gmod/gfa-tabix/text'

import { parseRegion } from '../gbzCut'
import { fallbackOf, statedAt } from '../grammar/fallbacks.ts'
import { asksForSomething } from '../grammar/inapplicable.ts'
import { HOST_DRAWN, unabridgedOf } from '../grammar/spec'
import { panSNSample } from '../pansn'

import type { Fallback, FallbackCode } from '../grammar/fallbacks.ts'
import type { Problem } from '../grammar/read'
import type { GraphData, GraphSpec } from '../grammar/spec'
import type { Graph } from '../types'
import type { AbridgedCut } from '@gmod/gfa-tabix'

export const isUrl = (s: string) => /^https?:\/\//.test(s)

// whether the spec states a key, as `walks[2].name`
export const states = (spec: GraphSpec, at: string) =>
  statedAt(spec, at) !== undefined

const WALKS_LISTED = 4

function walksOf(graph: Graph, name: string) {
  const walks = [...new Set((graph.paths ?? []).map(path => path.name))]
  return walks.length > 0
    ? `${name}'s walks, ${walks.slice(0, WALKS_LISTED).join(', ')}${walks.length > WALKS_LISTED ? ', …' : ''}`
    : `${name}'s walks, for it has none`
}

// A line for each stated key the drawing was made without: a default the
// graph took for an unset key is no warning
export function fallbackWarnings(
  fallbacks: readonly Fallback[],
  graph: Graph,
  name: string,
) {
  return fallbacks
    .filter(({ level }) => level !== 'default')
    .map(({ path, code, stated, reason }) =>
      code === 'walk-unmatched' && path.startsWith('walks[')
        ? `${path} ${reason}; ${JSON.stringify(stated)} is none of ${walksOf(graph, name)}`
        : `${path} ${reason}`,
    )
}

// The format data.format names, or else the one its url does: a gbz-base
// database, `hprc`, or a walk file; any other url is GFA text
export function dataFormat({ format, url = '' }: GraphData) {
  return (
    format?.type ??
    (url === 'hprc' || /\.gbz\.db$/i.test(url)
      ? 'gbz'
      : /\.walks\.gz$/i.test(url)
        ? 'walks'
        : 'gfa')
  )
}

export function walkFile(walks: string, index: string | undefined) {
  return new WalkFile(
    isUrl(walks)
      ? index
        ? { walksUrl: walks, idxUrl: index }
        : { walksUrl: walks }
      : index
        ? { walksPath: walks, idxPath: index }
        : { walksPath: walks },
  )
}

// A window of a gfa-to-tabix walk file, `<prefix>.walks.gz` with its `.idx`
// beside it or under `index`, cut as the spec's data asks. `contained` keeps
// each walk within the region, as the runs of a fold to threads are read
export async function readWalkFile(
  data: GraphData & { url: string; region: string },
  resolve: (location: string) => string,
  { contained = false }: { contained?: boolean } = {},
) {
  const { refName, start, end } = parseRegion(data.region)
  const { tables, sample, abridged } = await walkFile(
    resolve(data.url),
    data.index === undefined ? undefined : resolve(data.index),
  ).getGraphForRange(refName, start, end, {
    ...CUT_PRESETS.figure,
    contained,
    context: data.context ?? CUT_PRESETS.figure.context,
    referenceSample: data.reference && panSNSample(data.reference),
    haplotypes: data.haplotypes && [...data.haplotypes],
    unabridged: unabridgedOf(data),
    links: data.links,
    nodeLimit: data.limits?.nodes,
  })
  return { tables, name: `${sample} ${data.region}`, abridged }
}

// Why a figure is not drawn of a cut: a walk data.unabridged asks for stayed
// length only, or a name it gives matches no haplotype
export const unabridgedRefusal = (abridged: AbridgedCut, region: string) =>
  unmatchedText(abridged, 'print', region) ??
  (missedWalks(abridged).length > 0 ? missedErrorText(abridged) : undefined)

const WHOLE = 'a GFA file is read whole'

const TABIX = {
  path: 'data.format.type',
  message:
    "tabix is gfa-to-tabix's node and link index, which GGV's GfaTabixAdapter reads; bandage-figure reads gfa, gbz and walks",
}

export function cliRefusals(spec: GraphSpec): Problem[] {
  const data = spec.data ?? {}
  const format = dataFormat(data)
  const gfa = format === 'gfa'
  const region =
    data.region === undefined ? undefined : parseRegion(data.region)
  const bp = region && region.end - region.start
  const bpLimit = data.limits?.bp
  const checks = [
    {
      path: 'data.url',
      refused: data.url === undefined,
      message: 'is missing, and names the graph bandage-figure reads',
    },
    {
      path: 'data.region',
      refused: !gfa && data.region === undefined,
      message: `is missing, and a ${format === 'gbz' ? 'gbz-base database' : 'walk file'} is read a region at a time`,
    },
    {
      path: 'data.limits.bp',
      refused:
        !gfa && bpLimit !== undefined && bp !== undefined && bp > bpLimit,
      message: `is ${bpLimit} bp, and data.region spans ${bp} bp`,
    },
  ]
  return format === 'tabix'
    ? [TABIX]
    : checks
        .filter(check => check.refused)
        .map(({ path, message }) => ({ path, message }))
}

interface Unused {
  path: string
  code: FallbackCode
  reason: string
}

function unusedBySource(spec: GraphSpec): Unused[] {
  const format = dataFormat(spec.data ?? {})
  const gfa = format === 'gfa'
  const gbz = format === 'gbz'
  const walks = format === 'walks'
  const checks = [
    {
      path: 'data.index',
      unused: gfa,
      reason: `names a gbz-base haplotype index or a walk file's directory, and ${WHOLE}, with none`,
    },
    {
      path: 'data.links',
      unused: !walks,
      reason: `picks the links a walk-file cut keeps, and ${gfa ? `${WHOLE}, with every link` : 'a gbz-base cut takes no choice of links'}`,
    },
    {
      path: 'data.unabridged',
      unused: !walks,
      reason: `names walks a walk-file cut reads in full where the file abridges them, and ${gfa ? WHOLE : 'a gbz-base cut abridges none'}`,
    },
    {
      path: 'data.context',
      unused: gfa,
      reason: `is the graph a cut keeps past the region, and ${WHOLE}`,
    },
    {
      path: 'data.snarls',
      unused: !gbz,
      reason: `picks the snarls a gbz-base cut keeps whole, and ${gfa ? WHOLE : 'a walk-file cut has none'}`,
    },
    {
      path: 'data.haplotypes',
      unused: gfa && !spec.rows?.show,
      reason: `picks the walks a cut keeps, and ${WHOLE}, with every walk; it picks the walk rows rows.show draws`,
    },
    {
      path: 'data.limits.nodes',
      unused: gfa,
      reason: `bounds the nodes a cut reads, and ${WHOLE}`,
    },
    {
      path: 'data.limits.bp',
      unused: gfa,
      reason: `bounds the region a cut reads, and ${WHOLE}`,
    },
  ]
  return checks
    .filter(check => check.unused)
    .map(({ path, reason }) => ({ path, code: 'source-inapplicable', reason }))
}

function unusedByAdapter(spec: GraphSpec): Unused[] {
  const gfa = dataFormat(spec.data ?? {}) === 'gfa'
  const reasons = [
    [
      'data.hops',
      `counts the link hops a cut of a tabix segment index follows past the region, which GGV's GfaTabixAdapter reads, and ${gfa ? WHOLE : 'bandage-figure keeps bp past the region, under data.context'}`,
    ],
    [
      'data.resolution',
      "picks which of a walk file's tiers GGV's adapter reads, and bandage-figure reads the one file data.url names",
    ],
    ['data.samples', 'is a sample table, which bandage-figure does not read'],
  ] as const
  return reasons.map(([path, reason]) => ({
    path,
    code: 'host-drawn',
    reason,
  }))
}

const CLI_READS = new Set([
  'data.url',
  'data.index',
  'data.format.type',
  'data.unabridged',
  'data.unabridged.only',
  'data.context',
  'data.hops',
  'data.snarls',
  'data.links',
  'data.limits.nodes',
  'data.limits.bp',
  'data.resolution',
  'data.samples.url',
  'data.nodes.url',
  'genes.data.url',
  'genes.data.index',
  'genes.data.format.type',
  'genes.data.contigs',
])

// The host-drawn keys bandage-figure neither reads nor draws, each with why
export const HOST_ONLY = Object.entries(HOST_DRAWN).filter(
  ([key]) => !CLI_READS.has(key),
)

function unusedWithoutAHost(spec: GraphSpec): Unused[] {
  const genesRead =
    spec.genes?.data?.url === undefined
      ? 'bandage-figure reads genes from genes.data.url alone, which the spec does not name, so no genes draw'
      : 'bandage-figure reads genes from genes.data.url alone'
  return HOST_ONLY.map(([path, why]) => ({
    path,
    code: 'host-drawn',
    reason: path.startsWith('genes.data.')
      ? `names ${why}, and ${genesRead}`
      : `is a host's to draw (${why}), and bandage-figure draws no pane`,
  }))
}

export function cliFallbacks(spec: GraphSpec) {
  return [
    ...unusedBySource(spec),
    ...unusedByAdapter(spec),
    ...unusedWithoutAHost(spec),
  ]
    .filter(({ path }) => asksForSomething(statedAt(spec, path)))
    .map(({ path, code, reason }) => fallbackOf(spec, path, code, reason))
}

export function checkHonoured(spec: GraphSpec) {
  const refusals = cliRefusals(spec)
  if (refusals.length > 0) {
    throw new Error(
      `the spec asks what bandage-figure cannot honour: ${refusals.map(p => `${p.path} ${p.message}`).join('; ')}`,
    )
  }
}

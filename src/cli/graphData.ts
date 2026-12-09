import { CUT_PRESETS, WalkFile, missedWalks } from '@gmod/gfa-tabix'
import { missedErrorText, unmatchedText } from '@gmod/gfa-tabix/text'

import { parseRegion } from '../gbzCut'
import { NO_WALK_NAMED } from '../grammar/resolve'
import { HOST_DRAWN, unabridgedOf } from '../grammar/spec'
import { panSNSample } from '../pansn'

import type { Problem } from '../grammar/read'
import type { Fallback } from '../grammar/resolve'
import type { GraphData, GraphSpec } from '../grammar/spec'
import type { Graph } from '../types'
import type { AbridgedCut } from '@gmod/gfa-tabix'

export const isUrl = (s: string) => /^https?:\/\//.test(s)

const isPlain = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isList = (value: unknown): value is readonly unknown[] =>
  Array.isArray(value)

const stepInto = (value: unknown, key: string) =>
  isList(value) ? value[Number(key)] : isPlain(value) ? value[key] : undefined

const stated = (spec: GraphSpec, at: string) =>
  at
    .split(/[.[\]]/)
    .filter(key => key !== '')
    .reduce<unknown>(stepInto, spec)

// whether the spec states a key, as `walks[2].name`
export const states = (spec: GraphSpec, at: string) =>
  stated(spec, at) !== undefined

const WALKS_LISTED = 4

function walksOf(graph: Graph, name: string) {
  const walks = [...new Set((graph.paths ?? []).map(path => path.name))]
  return walks.length > 0
    ? `${name}'s walks, ${walks.slice(0, WALKS_LISTED).join(', ')}${walks.length > WALKS_LISTED ? ', …' : ''}`
    : `${name}'s walks, for it has none`
}

// A line for each fallback the resolver took on a key the spec states: one on
// a key left unset only names the default the graph took
export function fallbackWarnings(
  fallbacks: readonly Fallback[],
  spec: GraphSpec,
  graph: Graph,
  name: string,
) {
  return fallbacks
    .filter(({ path }) => states(spec, path))
    .map(({ path, reason }) =>
      reason === NO_WALK_NAMED
        ? `${path} ${reason}; ${JSON.stringify(stated(spec, path))} is none of ${walksOf(graph, name)}`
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

function walkFile(walks: string, index: string | undefined) {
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
// beside it or under `index`, cut as the spec's data asks
export async function readWalkFile(
  data: GraphData & { url: string; region: string },
  resolve: (location: string) => string,
) {
  const { refName, start, end } = parseRegion(data.region)
  const { tables, sample, abridged } = await walkFile(
    resolve(data.url),
    data.index === undefined ? undefined : resolve(data.index),
  ).getGraphForRange(refName, start, end, {
    ...CUT_PRESETS.figure,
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

// The data keys bandage-figure cannot honour for the format it reads, and why
export function cliRefusals(spec: GraphSpec): Problem[] {
  const data = spec.data ?? {}
  const format = dataFormat(data)
  const gfa = format === 'gfa'
  const gbz = format === 'gbz'
  const walks = format === 'walks'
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
      message: `is missing, and a ${gbz ? 'gbz-base database' : 'walk file'} is read a region at a time`,
    },
    {
      path: 'data.index',
      refused: gfa && data.index !== undefined,
      message: `names a gbz-base haplotype index or a walk file's directory, and ${WHOLE}, with none`,
    },
    {
      path: 'data.links',
      refused: !walks && data.links !== undefined,
      message: `picks the links a walk-file cut keeps, and ${gfa ? `${WHOLE}, with every link` : 'a gbz-base cut takes no choice of links'}`,
    },
    {
      path: 'data.unabridged',
      refused: !walks && data.unabridged !== undefined,
      message: `names walks a walk-file cut reads in full where the file abridges them, and ${gfa ? WHOLE : 'a gbz-base cut abridges none'}`,
    },
    {
      path: 'data.context',
      refused: gfa && data.context !== undefined,
      message: `is the graph a cut keeps past the region, and ${WHOLE}`,
    },
    {
      path: 'data.hops',
      refused: data.hops !== undefined,
      message: `counts the link hops a cut of a tabix segment index follows past the region, which GGV's GfaTabixAdapter reads, and ${gfa ? WHOLE : 'bandage-figure keeps bp past the region, under data.context'}`,
    },
    {
      path: 'data.snarls',
      refused: !gbz && data.snarls !== undefined,
      message: `picks the snarls a gbz-base cut keeps whole, and ${gfa ? WHOLE : 'a walk-file cut has none'}`,
    },
    {
      path: 'data.haplotypes',
      refused: gfa && !spec.rows?.show && data.haplotypes !== undefined,
      message: `picks the walks a cut keeps, and ${WHOLE}, with every walk; it picks the walk rows rows.show draws`,
    },
    {
      path: 'data.limits.nodes',
      refused: gfa && data.limits?.nodes !== undefined,
      message: `bounds the nodes a cut reads, and ${WHOLE}`,
    },
    {
      path: 'data.limits.bp',
      refused:
        bpLimit !== undefined && (gfa || (bp !== undefined && bp > bpLimit)),
      message: gfa
        ? `bounds the region a cut reads, and ${WHOLE}`
        : `is ${bpLimit} bp, and data.region spans ${bp} bp`,
    },
    {
      path: 'data.resolution',
      refused: data.resolution !== undefined,
      message:
        "picks which of a walk file's tiers GGV's adapter reads, and bandage-figure reads the one file data.url names",
    },
    {
      path: 'data.samples',
      refused: data.samples !== undefined,
      message: 'is a sample table, which bandage-figure does not read',
    },
  ]
  return format === 'tabix'
    ? [TABIX]
    : checks
        .filter(check => check.refused)
        .map(({ path, message }) => ({ path, message }))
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
export const HOST_REFUSED = Object.entries(HOST_DRAWN).filter(
  ([key]) => !CLI_READS.has(key),
)

// Those of them a spec states, and why each stops the figure
export function hostRefusals(spec: GraphSpec): Problem[] {
  const genesRead =
    spec.genes?.data?.url === undefined
      ? 'bandage-figure reads genes from genes.data.url alone, which the spec does not name, so no genes draw'
      : 'bandage-figure reads genes from genes.data.url alone'
  return HOST_REFUSED.filter(([key]) => states(spec, key)).map(
    ([key, why]) => ({
      path: key,
      message: key.startsWith('genes.data.')
        ? `names ${why}, and ${genesRead}`
        : `is a host's to draw (${why}), and bandage-figure draws no pane`,
    }),
  )
}

export function checkHonoured(spec: GraphSpec) {
  const refusals = [...cliRefusals(spec), ...hostRefusals(spec)]
  if (refusals.length > 0) {
    throw new Error(
      `the spec asks what bandage-figure cannot honour: ${refusals.map(p => `${p.path} ${p.message}`).join('; ')}`,
    )
  }
}

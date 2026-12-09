import { panSNMatchesPrefix, panSNSample } from '../pansn.ts'
import { pathOrigin, walkNamed } from '../pathAnchoring.ts'
import { fallbackOf } from './fallbacks.ts'

import type { Graph } from '../types.ts'
import type { Fallback } from './fallbacks.ts'
import type { GraphSpec } from './spec.ts'

// A row is a haplotype's, so a walk named in full or by a piece names its
// haplotype's row, and a sample every haplotype of it
export const haplotypeNamed = (name: string) =>
  pathOrigin(name).name.split('#').slice(0, 2).join('#')

const pathNames = (graph: Graph) => (graph.paths ?? []).map(path => path.name)

function unmatchedHaplotypes(spec: GraphSpec, graph: Graph) {
  const origins = pathNames(graph).map(name => pathOrigin(name).name)
  const lists = [
    ['data.haplotypes', spec.data?.haplotypes ?? []],
    ['rows.kept', spec.rows?.show === true ? (spec.rows.kept ?? []) : []],
  ] as const
  return lists.flatMap(([path, names]) =>
    names.flatMap((name, i) =>
      name === 'lifted' ||
      origins.some(origin => panSNMatchesPrefix(origin, haplotypeNamed(name)))
        ? []
        : [
            fallbackOf(
              spec,
              `${path}[${i}]`,
              'haplotype-unmatched',
              "names no sample or haplotype of the graph's walks: none drawn for it",
            ),
          ],
    ),
  )
}

const SEGMENTS_LISTED = 3

function unmatchedFrequencies(spec: GraphSpec, graph: Graph): Fallback[] {
  const held = new Set(graph.nodes.map(node => node.name))
  const unheld = Object.entries(spec.data?.frequencies ?? {}).filter(
    ([segment]) => !held.has(segment),
  )
  const listed = unheld.slice(0, SEGMENTS_LISTED).map(([segment]) => segment)
  return unheld.length === 0
    ? []
    : [
        {
          ...fallbackOf(
            spec,
            'data.frequencies',
            'segment-unmatched',
            `names ${unheld.length} segment${unheld.length === 1 ? '' : 's'} the graph does not hold, ${listed.join(', ')}${unheld.length > listed.length ? ', …' : ''}: unused`,
          ),
          stated: Object.fromEntries(unheld),
        },
      ]
}

function unmatchedSites(spec: GraphSpec, graph: Graph) {
  const made = new Set(
    graph.nodes.flatMap(({ site }) =>
      site ? [`${site.leaves}-${site.rejoins}`] : [],
    ),
  )
  return (spec.transform ?? []).flatMap((step, i) =>
    step.type === 'fold' &&
    step.sites !== undefined &&
    step.sites.length > 0 &&
    !graph.paths?.length
      ? [
          fallbackOf(
            spec,
            `transform[${i}].sites`,
            'site-unmatched',
            'leaves open the sites a fold of walks makes, and the graph has no walks: none left open',
          ),
        ]
      : step.type === 'fold' &&
          step.sites !== undefined &&
          step.sites !== 'open' &&
          graph.threadFold
        ? step.sites.flatMap((site, j) =>
            made.has(`${site.leaves}-${site.rejoins}`)
              ? []
              : [
                  fallbackOf(
                    spec,
                    `transform[${i}].sites[${j}]`,
                    'site-unmatched',
                    'spans no site the fold made: none drawn open for it',
                  ),
                ],
          )
        : [],
  )
}

// facet.sort's names as the panels': a walk by the rule every key names one
// by, and under `sample` a sample, or a walk for its sample
export function panelsSorted(
  spec: GraphSpec,
  liftedWalks: readonly string[],
  graph: Graph,
) {
  const bySample = spec.facet?.field === 'sample'
  const panelOf = new Map(
    liftedWalks.flatMap(name =>
      bySample
        ? [[panSNSample(name), panSNSample(name)] as const]
        : [[pathOrigin(name).name, name] as const],
    ),
  )
  const named = (spec.facet?.sort ?? []).map(name => {
    const walk = walkNamed(pathNames(graph), name).walk ?? name
    return {
      name,
      panel:
        panelOf.get(name) ??
        panelOf.get(bySample ? panSNSample(walk) : pathOrigin(walk).name),
    }
  })
  return {
    sort: named.map(({ name, panel }) => panel ?? name),
    fallbacks: named.flatMap(({ panel }, i) =>
      panel === undefined
        ? [
            fallbackOf(
              spec,
              `facet.sort[${i}]`,
              'panel-unmatched',
              `names no panel: the panels are ${[...new Set(panelOf.values())].join(', ')}`,
            ),
          ]
        : [],
    ),
  }
}

export const unmatchedFallbacks = (spec: GraphSpec, graph: Graph) => [
  ...unmatchedHaplotypes(spec, graph),
  ...unmatchedFrequencies(spec, graph),
  ...unmatchedSites(spec, graph),
]

import { NODE_FIELDS, NOMINAL_FIELDS } from './spec.ts'

import type { ColorScale, GraphSpec, NumberScale, ScaleType } from './spec.ts'

interface ScaledChannel {
  path: string
  scale: ColorScale<string> | NumberScale | undefined
  type: ScaleType
}

interface Mapped {
  field?: string
  scale?: ColorScale<string> | NumberScale
}

const typeByField = (field: string | undefined): ScaleType =>
  field !== undefined && NOMINAL_FIELDS.includes(field) ? 'ordinal' : 'linear'

// A column of the node table, whose values are read as names until the
// resolver has seen them
const isColumn = (field: string | undefined) =>
  field !== undefined && !NODE_FIELDS.some(known => known === field)

const orByLog = (field: string | undefined): ScaleType =>
  field === undefined ? 'log' : 'linear'

/**
 * Every channel of a spec that maps a field through a scale, with the scale's
 * type as stated, or as the resolver gives it unset. The reader's checks and
 * the fallbacks for a scale key nothing reads both walk these rows, so a
 * channel has a row here or its scale goes unchecked.
 */
export function scaledChannels(spec: GraphSpec<string>): ScaledChannel[] {
  const nodes = spec.nodes?.encoding
  const links = spec.links?.encoding
  const tubes = spec.tubes?.encoding
  const rows: readonly (readonly [
    path: string,
    channel: Mapped | null | undefined,
    typeUnset: (field: string | undefined) => ScaleType,
  ])[] = [
    [
      'nodes.encoding.color',
      nodes?.color,
      field => (isColumn(field) ? 'ordinal' : typeByField(field)),
    ],
    ['nodes.encoding.strokeWidth', nodes?.strokeWidth, () => 'linear'],
    ['nodes.encoding.width', nodes?.width, orByLog],
    ['nodes.encoding.opacity', nodes?.opacity, () => 'linear'],
    ['links.encoding.color', links?.color, typeByField],
    ['links.encoding.strokeWidth', links?.strokeWidth, () => 'linear'],
    ['links.encoding.opacity', links?.opacity, () => 'linear'],
    [
      'deletions.encoding.strokeWidth',
      spec.deletions?.encoding?.strokeWidth,
      () => 'linear',
    ],
    [
      'threads.encoding.strokeWidth',
      spec.threads?.encoding?.strokeWidth,
      orByLog,
    ],
    [
      'tubes.encoding.color',
      tubes?.color,
      field => (field === 'count' ? 'linear' : 'ordinal'),
    ],
    ['tubes.encoding.strokeWidth', tubes?.strokeWidth, () => 'linear'],
    ['genes.encoding.color', spec.genes?.encoding?.color, () => 'ordinal'],
    ...(spec.walks ?? []).map(
      (walk, i) =>
        [
          `walks[${i}].encoding.color`,
          walk.encoding?.color,
          (field: string | undefined) =>
            field === 'pass' ? 'ordinal' : typeByField(field),
        ] as const,
    ),
  ]
  return rows.map(([path, channel, typeUnset]) => ({
    path,
    scale: channel?.scale,
    type: channel?.scale?.type ?? typeUnset(channel?.field),
  }))
}

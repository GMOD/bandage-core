import {
  compileColorScale,
  cssAbgr,
  hasDomain,
  hashesValues,
} from '../grammar/scale'
import { abgrToCssRgba, onPaper } from '../renderer/colorBits'
import { EXON_COLOR } from './exonOutline'

import type { FieldValue } from '../grammar/scale'
import type {
  ColorScale,
  GeneColumn,
  MarkColorChannel,
  ResolvedGraphSpec,
} from '../grammar/spec'
import type { GeneModel } from './genePins'

/**
 * The colours `genes.encoding.color` gives a drawing's genes
 *
 * @category Genes and variants
 */
export interface GeneColors {
  channel: MarkColorChannel<GeneColumn>
  inkAt: (value: FieldValue) => number
  // undefined for a gene the spec fixes no colour for, which is outlined in gold
  inkOf: (gene: GeneModel) => number | undefined
  // whether a gene's stretch of node is filled, or outlined where a fill would
  // hide what the nodes show
  fills: (gene: GeneModel, onReference: boolean) => boolean
}

// null where the host cannot say which of several values the gene has
export function geneValue(gene: GeneModel, field: GeneColumn) {
  const value = gene.fields?.[field]
  return value === undefined && field === 'gene' ? gene.name : value
}

export function geneChannel(
  channel: MarkColorChannel<GeneColumn>,
): MarkColorChannel<GeneColumn> {
  const { field, scale: stated } = channel
  if (field === undefined) {
    return channel
  }
  const type = stated?.type ?? 'ordinal'
  const scale: ColorScale = {
    ...(type === 'ordinal' && !stated?.range?.length
      ? { scheme: 'random' }
      : {}),
    ...stated,
    type,
  }
  // a listed domain takes its hues as a range, so that a gene outside it stays
  // gold and the key names each
  return {
    ...channel,
    field,
    scale:
      type === 'ordinal' && scale.domain?.length && hashesValues(scale)
        ? {
            ...scale,
            range: scale.domain
              .map(compileColorScale({ scheme: 'random', type }))
              .map(abgrToCssRgba),
          }
        : scale,
  }
}

// Whether a scale's colours would follow the genes a host has loaded: one with
// no domain, but for a hue hashed from each value, a colour each value names and
// a threshold's one class
export const followsGenes = (scale: ColorScale) =>
  !hasDomain(scale) &&
  scale.type !== 'threshold' &&
  scale.type !== 'identity' &&
  !hashesValues(scale)

type Drawn = Pick<ResolvedGraphSpec, 'nodes' | 'paths' | 'threads' | 'genes'>

/**
 * The colours a spec's `genes.encoding.color` gives its genes, or undefined
 * where it fixes none and the outlines are gold
 *
 * `lifted` is whether walks are lifted: under threads.mark 'lane' their lanes
 * stand in for the nodes, so the genes are outlined and the lanes show
 *
 * @category Genes and variants
 */
export function geneColors(
  spec: Drawn,
  lifted: boolean,
): GeneColors | undefined {
  const color = spec.genes?.encoding?.color
  const stated = color && geneChannel(color)
  const nodes = spec.nodes?.encoding
  const byRank = nodes?.color?.field === 'rank'
  const plain =
    (byRank || nodes?.color?.value !== undefined) &&
    (nodes.opacity?.field ?? 'lifted') === 'lifted' &&
    !spec.paths?.show &&
    !(lifted && spec.threads?.mark !== 'line')
  const fills = (onReference: boolean) => plain && (onReference || !byRank)
  if (stated?.value !== undefined) {
    // a see-through fill would show its own dark rim through it
    const ink = onPaper(cssAbgr(stated.value) ?? 0)
    return {
      channel: stated,
      inkAt: () => ink,
      inkOf: () => ink,
      fills: (_, onReference) => fills(onReference),
    }
  }
  const { field, scale = {} } = stated ?? {}
  if (!stated || field === undefined || followsGenes(scale)) {
    return undefined
  }
  const listed =
    scale.type === 'ordinal' &&
    scale.unknown === undefined &&
    !hashesValues(scale)
      ? new Set(scale.domain?.map(String))
      : undefined
  const keyed = listed ? { ...scale, unknown: EXON_COLOR } : scale
  const paint = compileColorScale(keyed)
  const inkAt = (value: FieldValue) => onPaper(paint(value))
  const inkOf = (gene: GeneModel) => {
    const value = geneValue(gene, field)
    return value === null || (value && listed && !listed.has(value))
      ? undefined
      : inkAt(value)
  }
  return {
    channel: {
      field,
      scale: keyed,
      ...(stated.legend ? { legend: stated.legend } : {}),
    },
    inkAt,
    inkOf,
    fills: (gene, onReference) =>
      fills(onReference) && inkOf(gene) !== undefined,
  }
}

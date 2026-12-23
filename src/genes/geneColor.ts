import { cssAbgr, compileColorScale, hasDomain } from '../grammar/scale'
import { maxOf, minOf } from '../util/minMax'

import type { FieldValue } from '../grammar/scale'
import type {
  ColorChannel,
  ColorScale,
  GeneColumn,
  ResolvedGraphSpec,
} from '../grammar/spec'
import type { GeneModel } from './genePins'

/**
 * The colours `genes.encoding.color` gives a drawing's genes
 *
 * @category Genes and variants
 */
export interface GeneColors {
  // the channel, its domain measured on the genes where it states none
  channel: ColorChannel<GeneColumn>
  // whether a gene's stretch of node is filled with its colour, or outlined
  // in it where the nodes' own colours say something a fill would hide
  filled: boolean
  inkAt: (value: FieldValue) => number
  inkOf: (gene: GeneModel) => number
}

// A gene's value for a field: its name, or an attribute its file or host gave
export const geneValue = (gene: GeneModel, field: GeneColumn): FieldValue =>
  field === 'gene' ? gene.name : gene.fields?.[field]

// A gene colour's scale: a class per value and a hue per class unless stated.
// Its domain waits on the genes, which geneColors measures
export function geneChannel(
  channel: ColorChannel<GeneColumn>,
): ColorChannel<GeneColumn> {
  const { field, scale } = channel
  const type = scale?.type ?? 'ordinal'
  return field === undefined
    ? channel
    : {
        ...channel,
        field,
        scale: {
          ...(type === 'ordinal' && !scale?.range?.length
            ? { scheme: 'random' as const }
            : {}),
          ...scale,
          type,
        },
      }
}

function measured(
  scale: ColorScale = {},
  values: readonly FieldValue[],
): Partial<ColorScale> {
  const held = values.filter(value => value !== undefined && value !== '')
  const numbers = held.map(Number).filter(Number.isFinite)
  return hasDomain(scale) || held.length === 0
    ? {}
    : scale.type === 'ordinal'
      ? { domain: [...new Set(held.map(String))].toSorted() }
      : scale.type === 'threshold' ||
          scale.type === 'identity' ||
          numbers.length === 0
        ? {}
        : { domainMin: minOf(numbers), domainMax: maxOf(numbers) }
}

type Drawn = Pick<ResolvedGraphSpec, 'nodes' | 'paths' | 'threads' | 'genes'>

// Whether every reference node is one colour, so a fill over it hides nothing:
// the reference is all of rank 0
const plainReference = ({ nodes, paths }: Drawn) => {
  const color = nodes?.encoding?.color
  return !paths?.show && (color?.value !== undefined || color?.field === 'rank')
}

/**
 * The colours a spec's `genes.encoding.color` gives `genes`, or
 * undefined where it states none and the outlines are gold
 *
 * `lifted` is whether walks are lifted: under threads.mark 'lane' their lanes
 * stand in for the nodes, so the genes are outlined and the lanes show
 *
 * @category Genes and variants
 */
export function geneColors(
  spec: Drawn,
  genes: readonly GeneModel[],
  lifted: boolean,
): GeneColors | undefined {
  const color = spec.genes?.encoding?.color
  const stated = color && geneChannel(color)
  const filled =
    plainReference(spec) && !(lifted && spec.threads?.mark !== 'line')
  if (stated?.value !== undefined) {
    const ink = cssAbgr(stated.value) ?? 0
    const inkAt = () => ink
    return { channel: stated, filled, inkAt, inkOf: inkAt }
  }
  const field = stated?.field
  if (field === undefined) {
    return undefined
  }
  const values = genes.map(gene => geneValue(gene, field))
  const scale = { ...measured(stated?.scale, values), ...stated?.scale }
  const inkAt = compileColorScale(scale)
  return {
    channel: { ...stated, field, scale },
    filled,
    inkAt,
    inkOf: gene => inkAt(geneValue(gene, field)),
  }
}

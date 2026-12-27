import { panSNHaplotype, panSNSample } from '../pansn'
import { pathOrigin } from '../pathAnchoring'
import { compareIds } from '../util/canonicalOrder'
import { liftedLabelOf } from '../walkLabels'
import { heldOnOwnNodes } from './genePins'
import { siteGeneNote } from './siteGenes'

import type { GenePin } from './genePins'

// An identifier standing in where a gene has no symbol: an Ensembl stable id
// (ENSG00000289697, ENSMUSG…, with or without its version, and the _PAR_Y of
// a copy on Y's pseudoautosomal regions), NCBI's LOC and RefSeq accessions
// (LOC105378878, NR_046018), with or without a version, each with or without
// the `gene-` a GFF3 ID puts before it, or the `chr1:101-200` a BED row with
// no name is given
const ACCESSION =
  /^(?:gene-)?(?:ENS[A-Z]*[GT]\d{6,}(?:\.\d+)?(?:_PAR_Y)?|LOC\d+(?:\.\d+)?|[NX][MR]_\d+(?:\.\d+)?|\S+:\d+-\d+)$/

/**
 * Whether a gene name is a symbol, not an identifier such as `ENSG00000198670`
 *
 * @category Genes and variants
 */
export function hasGeneSymbol(name: string) {
  return name.trim() !== '' && !ACCESSION.test(name)
}

// The ones a drawing may name: those with a symbol, or every one where none
// has
export function nameable<T>(items: readonly T[], nameOf: (item: T) => string) {
  const symbolled = items.filter(item => hasGeneSymbol(nameOf(item)))
  return symbolled.length > 0 ? symbolled : items
}

export interface NamedGenePin {
  pin: GenePin
  // the chip's words before any note
  name: string
  // on a site's gene, how many haplotypes take the site (siteGeneNote)
  note?: string
}

const haplotypeOf = (refName: string) =>
  panSNHaplotype(refName) ?? panSNSample(refName)

// whose sequence a copy is on: the lifted walk's label where it states one
const ownerOf = (pin: GenePin, labels?: ReadonlyMap<string, string>) =>
  liftedLabelOf(labels, pin.gene.refName) ?? haplotypeOf(pin.gene.refName)

const whose = (pin: GenePin, labels?: ReadonlyMap<string, string>) =>
  `${pin.gene.name} · ${ownerOf(pin, labels)}`

/**
 * The names of the genes over a node, for its hover
 *
 * The genes over a node, for its hover: every one, named or not, a copy off the
 * reference with its haplotype, and a reference copy on each node the reference
 * walks it over
 *
 * @category Genes and variants
 */
export function genesOverNode(
  pins: readonly GenePin[],
  nodeId: string,
  labels?: ReadonlyMap<string, string>,
) {
  return pins.flatMap(pin =>
    pin.nodeIds.has(nodeId) || pin.walkedOver?.has(nodeId)
      ? [pin.onReference ? pin.gene.name : whose(pin, labels)]
      : [],
  )
}

// Of two copies of a gene off the reference, the one more shown walks step,
// then the one on the contig whose name sorts first, then the one starting
// first on it
function carriedBefore(a: GenePin, b: GenePin) {
  return a.walks !== b.walks
    ? a.walks > b.walks
    : a.gene.refName !== b.gene.refName
      ? a.gene.refName < b.gene.refName
      : a.gene.start < b.gene.start
}

// The named copy over whose nodes the reference walks at least half of a
// copy's stretch, the one holding most of it
function walkedCopy(pin: GenePin, held: readonly GenePin[]) {
  const walkedOver = [...(pin.walkedOver ?? [])]
  const total = walkedOver.reduce((sum, [, bp]) => sum + bp, 0)
  let most = 0
  let copy: GenePin | undefined
  for (const candidate of held) {
    const over = walkedOver.reduce(
      (sum, [id, bp]) => (candidate.nodeIds.has(id) ? sum + bp : sum),
      0,
    )
    if (over > most) {
      most = over
      copy = candidate
    }
  }
  return most * 2 >= total ? copy : undefined
}

// For each named reference copy, the names of the copies the reference walks
// over its nodes
function walkedOverCopies(pins: readonly GenePin[], named: readonly GenePin[]) {
  const held = named.filter(pin => pin.onReference)
  const copies = new Map<GenePin, string[]>()
  for (const pin of pins) {
    const copy =
      pin.onReference && !heldOnOwnNodes(pin) && hasGeneSymbol(pin.gene.name)
        ? walkedCopy(pin, held)
        : undefined
    if (copy) {
      copies.set(copy, [...(copies.get(copy) ?? []), pin.gene.name])
    }
  }
  return copies
}

const NUMBERED = /^(.*\D)\d+$/

// The names of the copies one stretch of nodes holds, as one name: each in
// full, in order, but three or more that differ only in a number at the end
// as how many they are: "C4A, C4B", "SMN1, SMN2", "6 TSPY genes". The order
// is compareIds', which reads a number as one without the locale data a V8
// built without ICU, as R's is, lacks
export function copyNames(names: readonly string[]) {
  const families: { stem?: string; names: string[] }[] = []
  for (const name of [...new Set(names)].toSorted(compareIds)) {
    const stem = NUMBERED.exec(name)?.[1]
    const family = families.at(-1)
    if (stem !== undefined && family?.stem === stem) {
      family.names.push(name)
    } else {
      families.push({ stem, names: [name] })
    }
  }
  return families
    .flatMap(family =>
      family.names.length > 2
        ? [
            `${family.names.length} ${family.stem?.replace(/[-._]+$/, '')} genes`,
          ]
        : family.names,
    )
    .join(', ')
}

/**
 * The pins a drawing labels, each with its label
 *
 * Which genes a drawing names, and how. A copy on the reference whose stretch
 * the drawn nodes anchored on it mostly do not hold has no name of its own: its
 * sequence is drawn where an earlier copy the reference passed is pinned, and
 * its name would sit on the few nodes of its own. It is named in that earlier
 * copy's name, as copyNames words them, where that copy is named. A haplotype's
 * copy it walks mostly over other contigs' nodes is not on its own sequence,
 * its own nodes being the variants along the way: it is named nowhere where the
 * reference carries the gene, and otherwise as a copy no walk is lifted for. A
 * gene with no symbol is named nowhere, unless no gene in the drawing has one.
 * A gene the reference carries, in its own name or an earlier copy's, is named
 * on the reference alone. A copy on a lifted walk's own sequence is named too,
 * with its haplotype. A labelled walk's (`labels`, liftedLabelsOf) copy of a
 * gene the reference names, its case aside, is not named at all, whether or not
 * it is held on its own nodes: the reference's name and the walk's own label on
 * the reference strip say what it is, and its hover names it. A gene only shown
 * haplotypes carry is named once, on the copy chosen by carriedBefore, with its
 * haplotype while any walk is lifted. A gene on a site's node (`onSite`) is
 * named there, whatever else is named so, with how many haplotypes take it, and
 * once where the node holds several copies of it: how many differs by haplotype.
 * Every other copy keeps its exons and its hover, and no name.
 *
 * @category Genes and variants
 */
export function namedGenePins(
  pins: readonly GenePin[],
  liftedWalks: readonly string[] = [],
  labels?: ReadonlyMap<string, string>,
): NamedGenePin[] {
  const lifted = new Set(liftedWalks.map(name => pathOrigin(name).name))
  const onReference = new Set(
    pins.flatMap(pin =>
      pin.onReference && heldOnOwnNodes(pin) ? [pin.gene.name] : [],
    ),
  )
  const named = nameable(
    pins.filter(
      pin =>
        heldOnOwnNodes(pin) ||
        (!pin.onReference && !onReference.has(pin.gene.name)),
    ),
    pin => pin.gene.name,
  )
  const onLift = (pin: GenePin) =>
    !pin.onReference && heldOnOwnNodes(pin) && lifted.has(pin.gene.refName)
  // a labelled walk's copy of a gene the reference names, which the
  // reference's name and the walk's strip label already identify. It is mostly
  // walked over the reference's nodes, as DBA/2J's Myo5a is beside its one
  // insertion, so it is seldom held on its own and would otherwise be named as
  // a copy no walk is lifted for, the reference's name differing in case
  const referenceNames = new Set(
    [...onReference].map(name => name.toLowerCase()),
  )
  const unnamed = (pin: GenePin) =>
    !pin.onReference &&
    liftedLabelOf(labels, pin.gene.refName) !== undefined &&
    referenceNames.has(pin.gene.name.toLowerCase())
  const copies = walkedOverCopies(pins, named)
  const namedElsewhere = new Set(
    named.flatMap(pin =>
      pin.onReference
        ? [pin.gene.name, ...(copies.get(pin) ?? [])]
        : onLift(pin) || unnamed(pin)
          ? [pin.gene.name]
          : [],
    ),
  )
  const offReference = new Map<string, GenePin>()
  for (const pin of named) {
    const { name } = pin.gene
    const best = offReference.get(name)
    if (
      !pin.onReference &&
      !pin.onSite &&
      !namedElsewhere.has(name) &&
      (!best || carriedBefore(pin, best))
    ) {
      offReference.set(name, pin)
    }
  }
  // the first copy of each gene on each site's node
  const onSites = new Map(
    named
      .filter(pin => pin.onSite)
      .toReversed()
      .map(pin => [`${[...pin.nodeIds].join()} ${pin.gene.name}`, pin]),
  )
  const namedOnSite = new Set(onSites.values())
  return named.flatMap(pin =>
    pin.onSite
      ? namedOnSite.has(pin)
        ? [{ pin, name: pin.gene.name, note: siteGeneNote(pin.onSite) }]
        : []
      : pin.onReference
        ? [
            {
              pin,
              name: copyNames([pin.gene.name, ...(copies.get(pin) ?? [])]),
            },
          ]
        : unnamed(pin)
          ? []
          : onLift(pin)
            ? [{ pin, name: whose(pin, labels) }]
            : offReference.get(pin.gene.name) === pin
              ? [
                  {
                    pin,
                    name: lifted.size > 0 ? whose(pin, labels) : pin.gene.name,
                  },
                ]
              : [],
  )
}

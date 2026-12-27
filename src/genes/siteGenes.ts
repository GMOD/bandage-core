import { groupDigits } from '../graphLabels'
import { polylineSlice } from '../layout/mergeRuns'
import { compareIds } from '../util/canonicalOrder'
import { svgPath } from '../util/geometry'
import { pushTo } from '../util/groups'

import type { GraphNode, NodeSegment, SiteCarrier } from '../types'
import type { GeneModel, GenePin } from './genePins'

/** A carrier of a site and its assembly's genes over its own sequence there */
export interface SiteGeneRead<G extends GeneModel = GeneModel> {
  carrier: SiteCarrier
  genes: readonly G[]
}

/** A gene on a site's node: its exons and its middle as shares of the node */
export interface SiteGene<G extends GeneModel = GeneModel> {
  gene: G
  exons: (readonly [number, number])[]
  span: readonly [number, number]
  // the share of the gene the site holds
  held: number
  // set where the annotations read do not agree which copy this is, and the
  // gene is named for each they give, as C4A/B: the name the copies share
  stem?: string
  // set where not each of the carriers read has the gene there: how many do
  partial?: { having: number; read: number }
}

// The least share of a gene a site names it for: CAT puts a 163 bp piece of
// HLA-DRB5's 13 kb on HLA-DRB4's haplotypes, and half of GSTT4 lies in the
// insertion that carries GSTT1
const MOST = 0.75
const WHOLE = 0.98
// Two ends of a gene the site's own ends cut come to about one gene
const ONE_GENE = 1.25

// The name copies of one gene share, where they differ in a letter after a
// number, or in RefSeq's `_2`: AMY1A and AMY1B, C4A and C4B_2
const copyStem = (name: string) =>
  /^(.*\d)[A-Z]$/.exec(name.replace(/_\d+$/, ''))?.[1] ?? name

// C4A and C4B as C4A/B, GSTT2 and GSTT2B as GSTT2/GSTT2B
function joinedNames(names: readonly string[], stem: string) {
  const [first, ...rest] = [...new Set(names)].toSorted(compareIds)
  const lettered = names.every(name => /^[A-Z]$/.test(name.slice(stem.length)))
  return [
    first,
    ...rest.map(name => (lettered ? name.slice(stem.length) : name)),
  ].join('/')
}

// Whether `name` is what copies of a gene share and no gene of the reference's
// own, as C4 and AMY1 are beside C4A and AMY1B: a file that tells the copies apart
// by their bases gives it to one it cannot tell. GSTT2 is a gene beside GSTT2B
const sharedNames = (reference: readonly Pick<GeneModel, 'name'>[]) => {
  const names = new Set(reference.map(({ name }) => name))
  return new Set([...names].map(copyStem).filter(stem => !names.has(stem)))
}

const isCoding = (gene: GeneModel) => (gene.coding?.length ?? 0) > 0

interface Copy<G extends GeneModel> extends SiteGene<G> {
  stem: string
  // the names annotated on it, two where it is cut and its ends differ
  names: string[]
}

function piecesOf<G extends GeneModel>(
  { carrier, genes }: SiteGeneRead<G>,
  codingOnly: boolean,
): Copy<G>[] {
  const { start, bp, reversed } = carrier
  const share = (from: number, to: number) => {
    const a = Math.max(0, (from - start) / bp)
    const b = Math.min(1, (to - start) / bp)
    return reversed ? ([1 - b, 1 - a] as const) : ([a, b] as const)
  }
  const inside = (r: { start: number; end: number }) =>
    r.end > start && r.start < start + bp
  return genes
    .filter(gene => inside(gene) && (!codingOnly || isCoding(gene)))
    .map(gene => ({
      // named for the walk, so its hover says whose exons these are
      gene: { ...gene, refName: carrier.path },
      stem: copyStem(gene.name),
      names: [gene.name],
      exons: gene.exons.filter(inside).map(e => share(e.start, e.end)),
      span: share(gene.start, gene.end),
      held:
        (Math.min(gene.end, start + bp) - Math.max(gene.start, start)) /
        (gene.end - gene.start),
    }))
}

// `names`, less one that is `shared` where another says which copy
const telling = (names: string[], shared: ReadonlySet<string>) => {
  const more = names.filter(name => !shared.has(name))
  return more.length > 0 ? more : names
}

// The genes one carrier has on the site. A copy its two ends cut is one gene,
// as a tandem copy's insertion breaks inside it: C4's holds 90% of C4A and then
// 10% of C4B
function copiesOf<G extends GeneModel>(
  read: SiteGeneRead<G>,
  codingOnly: boolean,
  shared: ReadonlySet<string>,
) {
  const copies: Copy<G>[] = []
  const cut = new Map<string, Copy<G>[]>()
  for (const piece of piecesOf(read, codingOnly)) {
    if (piece.held < WHOLE) {
      pushTo(cut, piece.stem, piece)
    } else {
      copies.push(piece)
    }
  }
  for (const pieces of cut.values()) {
    const held = pieces.reduce((sum, p) => sum + p.held, 0)
    const [most] = pieces.toSorted((a, b) => b.held - a.held)
    if (pieces.length === 2 && most && held <= ONE_GENE) {
      const names = telling([...new Set(pieces.flatMap(p => p.names))], shared)
      copies.push({
        ...most,
        gene: { ...most.gene, name: names[0]! },
        names,
        exons: pieces.flatMap(p => p.exons),
        held: Math.min(1, held),
      })
    } else {
      for (const piece of pieces) {
        copies.push(piece)
      }
    }
  }
  return copies
    .filter(copy => copy.held >= MOST)
    .sort((a, b) => a.span[0] - b.span[0])
}

// The stems each of a site's carriers read has a copy of
function agreedStems<G extends GeneModel>([
  first = [],
  ...others
]: readonly Copy<G>[][]) {
  return new Set(
    first.flatMap(({ stem }) =>
      others.every(copies => copies.some(copy => copy.stem === stem))
        ? [stem]
        : [],
    ),
  )
}

const namesIn = <G extends GeneModel>(copies: readonly Copy<G>[]) =>
  new Set(copies.map(({ gene }) => gene.name))

// The copies of the carrier a site is drawn as: the first of those with the genes
// most have of what not each has, as FCGR3B and FCGR2C are together on 34 of the 82
// on the insertion at chr1:161.613 Mb and none is on 38. Most genes where as many
// have others
function shownCopies<G extends GeneModel>(
  byRead: readonly Copy<G>[][],
  agreed: ReadonlySet<string>,
) {
  const alike = Map.groupBy(byRead, copies =>
    [...namesIn(copies.filter(copy => !agreed.has(copy.stem)))]
      .sort()
      .join(' '),
  )
  const [most] = [...alike]
    .filter(([names]) => names !== '')
    .toSorted(
      ([a, having], [b, others]) =>
        others.length - having.length ||
        b.split(' ').length - a.split(' ').length,
    )
  return most?.[1][0] ?? byRead[0] ?? []
}

// The stems whose copies the annotations do not tell apart: a copy whose two
// ends have different names, or a site where carriers with as many copies as
// each other give them different names
function disputedStems<G extends GeneModel>(
  sites: readonly (readonly Copy<G>[])[][],
) {
  const disputed = new Set<string>()
  for (const byRead of sites) {
    const given = new Map<string, string>()
    for (const copies of byRead) {
      for (const [stem, same] of Map.groupBy(copies, copy => copy.stem)) {
        const names = same.map(copy => copy.names.join('+')).sort()
        const key = `${stem} ${names.length}`
        const before = given.get(key)
        given.set(key, names.join(' '))
        if (
          same.some(copy => copy.names.length > 1) ||
          (before !== undefined && before !== names.join(' '))
        ) {
          disputed.add(stem)
        }
      }
    }
  }
  return disputed
}

/**
 * The genes each site's node carries, from the annotation of some of its
 * carriers, by node
 *
 * They are those of one carrier, at their places in it. A gene each of the
 * carriers read has most of there is given as it is. Of the others, those the
 * most carriers have together are, each with how many of the carriers read have
 * it (`partial`). An annotation that states coding sequence gives its
 * coding genes alone: C4's insertion carries TNXA, CYP21A1P and STK19B beside
 * C4. A gene keeps the name it is annotated with, but where each carrier has it
 * and their annotations do not agree which copy it is, it has each name they give: AMY1A/B/C, and AMY2A
 * beside it. `reference` is the genes annotated on the reference, by which AMY1
 * is known for the name its copies share and not a gene of its own.
 *
 * @category Genes and variants
 */
export function siteGenes<G extends GeneModel>(
  sites: ReadonlyMap<string, readonly SiteGeneRead<G>[]>,
  reference: readonly Pick<GeneModel, 'name'>[] = [],
): Map<string, SiteGene<G>[]> {
  const shared = sharedNames(reference)
  const read = [...sites.values()].flat().flatMap(({ genes }) => genes)
  const codingOnly = read.some(isCoding)
  const copies = [...sites].map(
    ([node, reads]) =>
      [node, reads.map(r => copiesOf(r, codingOnly, shared))] as const,
  )
  const sitesRead = copies.map(([node, byRead]) => {
    const agreed = agreedStems(byRead)
    return { node, byRead, agreed }
  })
  // what each carrier has: a gene some lack is not one they name differently
  const agreedCopies = sitesRead.map(({ byRead, agreed }) =>
    byRead.map(held => held.filter(copy => agreed.has(copy.stem))),
  )
  const disputed = disputedStems(agreedCopies)
  const namesOf = Map.groupBy(
    agreedCopies.flat(2).flatMap(copy => copy.names),
    copyStem,
  )
  return new Map(
    sitesRead.map(({ node, byRead, agreed }) => [
      node,
      shownCopies(byRead, agreed).map(
        ({ gene, stem, exons, span, held }): SiteGene<G> => {
          const place = { exons, span, held }
          return !agreed.has(stem)
            ? {
                gene,
                ...place,
                partial: {
                  having: byRead.filter(c => namesIn(c).has(gene.name)).length,
                  read: byRead.length,
                },
              }
            : disputed.has(stem)
              ? {
                  gene: {
                    ...gene,
                    name: joinedNames(
                      telling(namesOf.get(stem)!, shared),
                      stem,
                    ),
                  },
                  ...place,
                  stem,
                }
              : { gene, ...place }
        },
      ),
    ]),
  )
}

/**
 * The genes of `siteGenes` on their laid-out nodes, as genePins gives the
 * reference's. `counted` false, as a spec's `labels.carriers.show` asks, leaves
 * the number of haplotypes out of their labels.
 *
 * @category Genes and variants
 */
export function siteGenePins(
  nodes: readonly GraphNode[],
  bySite: ReadonlyMap<string, readonly SiteGene[]>,
  positions: Readonly<Record<string, NodeSegment[]>>,
  counted = true,
): GenePin[] {
  return nodes.flatMap(node => {
    const line = positions[node.id]
    return line?.length
      ? (bySite.get(node.id) ?? []).map(held =>
          pinOf(node, held, line, counted),
        )
      : []
  })
}

// `line` is the node's own, from the end the reference reaches first
function pinOf(
  node: GraphNode,
  { gene, exons, span: [from, to], held, partial }: SiteGene,
  line: NodeSegment[],
  counted: boolean,
): GenePin {
  const stretches = exons.map(([a, b]) => {
    const stretch = polylineSlice(line, a, b)
    return stretch.length === 1 ? [stretch[0]!, { ...stretch[0]! }] : stretch
  })
  const d = stretches.map(svgPath).join('')
  const middle = (from + to) / 2
  const walks = node.walkedBy?.length ?? node.carriers?.length ?? 0
  return {
    gene,
    exons: d,
    exonsByNode: stretches.length ? [{ nodeId: node.id, d, stretches }] : [],
    nodeIds: new Set([node.id]),
    body: [{ nodeId: node.id, from, to }],
    at: polylineSlice(line, middle, middle)[0]!,
    covered: held,
    anchored: 1,
    onReference: false,
    onSite: {
      haplotypes: partial?.having ?? walks,
      ...(partial ? { of: partial.read } : {}),
      ...(counted ? {} : { uncounted: true as const }),
    },
    walks,
  }
}

/**
 * What a site's gene is labelled with after its name: how many haplotypes take
 * the site, which the walks state, or where not each of those read has the gene
 * there, how many of them do. In how many it is an extra copy is not said: one that
 * walks the reference's gene may have another in its place, as 3 of the 11 with
 * FCGR3A on the insertion at chr1:161.511 Mb do, and an annotation may miss a copy
 */
export function siteGeneNote({
  haplotypes,
  of,
  uncounted,
}: NonNullable<GenePin['onSite']>) {
  const count = groupDigits(haplotypes)
  return uncounted
    ? ''
    : of === undefined
      ? `, ${count} hap.`
      : `, ${count} of ${groupDigits(of)} hap.`
}

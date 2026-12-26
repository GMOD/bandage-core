import { isBackbone } from '../anchoredNodes'
import { groupDigits } from '../graphLabels'
import { polylineSlice } from '../layout/mergeRuns'
import { compareIds } from '../util/canonicalOrder'
import { svgPath } from '../util/geometry'
import { pushTo } from '../util/groups'
import { maxOf, minOf } from '../util/minMax'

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
  // set where half of the carriers read or fewer have it
  unsure?: true
}

// The least share of a gene a site names it for: CAT puts a 163 bp piece of
// HLA-DRB5's 13 kb on HLA-DRB4's haplotypes, and half of GSTT4 lies in the
// insertion that carries GSTT1
const MOST = 0.75
const WHOLE = 0.98
// Two ends of a gene the site's own ends cut come to about one gene
const ONE_GENE = 1.25
// The least share of a reference gene a haplotype that has it walks: a short C4
// lacks the 6.4 kb of a long one's 20.6
const WALKED = 0.5
// Two genes over more of each other than this are in one place
const SAME_PLACE = 0.5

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

// The share of the shorter of two genes that lies over the other
const overlap = (a: readonly [number, number], b: readonly [number, number]) =>
  (Math.min(a[1], b[1]) - Math.max(a[0], b[0])) /
  Math.min(a[1] - a[0], b[1] - b[0])

// The carriers' copies less those another carrier has a different gene in place
// of: an annotation projected from a reference gives a gene the reference lacks
// the name of one like it, and not the same one on each haplotype. KIR2DS3 on
// the 28 kb insertion at chr19:54.755 Mb is KIR2DL1 on 51 of 98 and KIR2DS4 on 30
const uncontested = <G extends GeneModel>(byRead: readonly Copy<G>[][]) =>
  byRead.map(copies =>
    copies.filter(copy =>
      byRead.every(others =>
        others.every(
          other =>
            other.stem === copy.stem ||
            overlap(other.span, copy.span) <= SAME_PLACE,
        ),
      ),
    ),
  )

// A site's genes, where more than half of the carriers read have most of each,
// at its place in the first of them that has all such genes. Where no gene is in
// so many, those of the carrier with most, as unsure
function agreedCopies<G extends GeneModel>(
  byRead: readonly Copy<G>[][],
): Copy<G>[] {
  const having = new Map<string, number>()
  for (const copies of byRead) {
    for (const stem of new Set(copies.map(c => c.stem))) {
      having.set(stem, (having.get(stem) ?? 0) + 1)
    }
  }
  const agreed = new Set(
    [...having].flatMap(([stem, n]) => (n * 2 > byRead.length ? [stem] : [])),
  )
  const agreedIn = (copies: Copy<G>[]) =>
    new Set(copies.flatMap(c => (agreed.has(c.stem) ? [c.stem] : []))).size
  let shown: Copy<G>[] = []
  for (const copies of byRead) {
    if (agreedIn(copies) > agreedIn(shown)) {
      shown = copies
    }
  }
  return agreed.size > 0
    ? shown.filter(copy => agreed.has(copy.stem))
    : byRead
        .reduce<Copy<G>[]>((a, b) => (b.length > a.length ? b : a), [])
        .map(copy => ({ ...copy, unsure: true as const }))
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
 * A gene is given where more than half of the carriers read have most of it
 * there, and where none is in so many, as `unsure`, those of one of them: an
 * annotation misses copies. None is where the carriers' annotations put
 * different genes in one place. An annotation that states coding sequence gives its
 * coding genes alone: C4's insertion carries TNXA, CYP21A1P and STK19B beside
 * C4. A gene keeps the name it is annotated with, but where the annotations do
 * not agree which copy it is, it has each name they give: AMY1A/B/C, and AMY2A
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
      [
        node,
        uncontested(reads.map(r => copiesOf(r, codingOnly, shared))),
      ] as const,
  )
  const disputed = disputedStems(copies.map(([, byRead]) => byRead))
  const namesOf = Map.groupBy(
    copies.flatMap(([, byRead]) => byRead.flat().flatMap(copy => copy.names)),
    copyStem,
  )
  return new Map(
    copies.map(([node, byRead]) => [
      node,
      agreedCopies(byRead).map(
        ({ gene, stem, exons, span, held, unsure }): SiteGene<G> => ({
          gene: disputed.has(stem)
            ? {
                ...gene,
                name: joinedNames(telling(namesOf.get(stem)!, shared), stem),
              }
            : gene,
          exons,
          span,
          held,
          ...(disputed.has(stem) ? { stem } : {}),
          ...(unsure ? { unsure } : {}),
        }),
      ),
    ]),
  )
}

// How many copies of a gene each haplotype walks on the drawn reference, of the
// `genes` that are copies of it; none where one lies mostly out of the drawing,
// or the nodes do not say which haplotypes walk them
function referenceCopies(
  nodes: readonly GraphNode[],
  genes: readonly GeneModel[],
) {
  const copies = new Map<string, number>()
  for (const gene of genes) {
    const walked = new Map<string, number>()
    let drawn = 0
    for (const node of nodes) {
      const from = node.stable!.start
      const bp =
        node.stable!.refName === gene.refName
          ? Math.min(gene.end, from + node.length) - Math.max(gene.start, from)
          : 0
      if (bp > 0) {
        drawn += bp
        if (!node.walkedBy) {
          return undefined
        }
        for (const haplotype of node.walkedBy) {
          walked.set(haplotype, (walked.get(haplotype) ?? 0) + bp)
        }
      }
    }
    const least = WALKED * (gene.end - gene.start)
    if (drawn < least) {
      return undefined
    }
    for (const [haplotype, bp] of walked) {
      if (bp >= least) {
        copies.set(haplotype, (copies.get(haplotype) ?? 0) + 1)
      }
    }
  }
  return copies
}

type Copies = Pick<NonNullable<GenePin['onSite']>, 'extra' | 'lacks'>

// Of the haplotypes on a site's node, how many have more copies of its gene than
// the reference has, over the drawing, or that the reference lacks it. An
// alignment may put a haplotype's one GSTM1 on an insertion beside the
// reference's, which it then skips. Neither is said where the drawn reference
// ends within the insertion's own length of it, past which such a copy may lie:
// GRCh38's GTF2H2 is 240 kb from the insertion at chr5:70.79 Mb that carries one
function copiesIn(
  nodes: readonly GraphNode[],
  bySite: ReadonlyMap<string, readonly SiteGene[]>,
  reference: readonly GeneModel[] | undefined,
) {
  const backbone = nodes.filter(isBackbone)
  const contigs = new Set(backbone.map(n => n.stable.refName))
  const from = minOf(backbone.map(n => n.stable.start))
  const to = maxOf(backbone.map(n => n.stable.start + n.length))
  const counted = new Map<string, ReadonlyMap<string, number> | undefined>()
  return (node: GraphNode, { gene, stem }: SiteGene): Copies => {
    const { site, walkedBy } = node
    if (
      !reference ||
      !site ||
      !walkedBy ||
      contigs.size !== 1 ||
      from > site.leaves - node.length ||
      to < site.rejoins + node.length
    ) {
      return {}
    }
    // a gene named AMY1 is a copy of the reference's AMY1A, and one named AMY2A
    // is none of its AMY2B
    const family = stem ?? gene.name
    const same = (g: GeneModel, other?: string) =>
      g.name === gene.name || (other ?? copyStem(g.name)) === family
    const onReference = reference.filter(g => contigs.has(g.refName) && same(g))
    if (onReference.length === 0) {
      return { lacks: true }
    }
    if (!counted.has(family)) {
      const copies = referenceCopies(backbone, onReference)
      if (copies) {
        for (const n of nodes) {
          const here = (bySite.get(n.id) ?? []).filter(
            held => !held.unsure && same(held.gene, held.stem),
          ).length
          for (const haplotype of here > 0 ? (n.walkedBy ?? []) : []) {
            copies.set(haplotype, (copies.get(haplotype) ?? 0) + here)
          }
        }
      }
      counted.set(family, copies)
    }
    const copies = counted.get(family)
    return copies
      ? {
          extra: walkedBy.filter(h => (copies.get(h) ?? 0) > onReference.length)
            .length,
        }
      : {}
  }
}

/**
 * The genes of `siteGenes` on their laid-out nodes, as genePins gives the
 * reference's. `reference` is every gene annotated on the drawn reference, by
 * which a gene is said to be an extra copy, or one the reference lacks. Neither
 * is said without it, as where a spec's genes.data.names leaves some out.
 * `counted` false, as a spec's `labels.carriers.show` asks, leaves every number
 * of haplotypes out of their labels.
 *
 * @category Genes and variants
 */
export function siteGenePins(
  nodes: readonly GraphNode[],
  bySite: ReadonlyMap<string, readonly SiteGene[]>,
  positions: Readonly<Record<string, NodeSegment[]>>,
  reference?: readonly GeneModel[],
  counted = true,
): GenePin[] {
  const copiesOn = copiesIn(nodes, bySite, reference)
  return nodes.flatMap(node => {
    const line = positions[node.id]
    return line?.length
      ? (bySite.get(node.id) ?? []).map(held =>
          pinOf(
            node,
            held,
            line,
            held.unsure ? {} : copiesOn(node, held),
            counted,
          ),
        )
      : []
  })
}

// `line` is the node's own, from the end the reference reaches first
function pinOf(
  node: GraphNode,
  { gene, exons, span: [from, to], held, unsure }: SiteGene,
  line: NodeSegment[],
  copies: Copies,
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
      haplotypes: walks,
      ...copies,
      ...(unsure ? { unsure } : {}),
      ...(counted ? {} : { uncounted: true as const }),
    },
    walks,
  }
}

/**
 * What a site's gene is labelled with after its name: how many haplotypes the
 * site has, and unless the reference lacks the gene, in how many of them it is
 * an extra copy, or that it may be none where the drawing does not tell.
 * Nothing but the doubt where it is `uncounted`
 */
export function siteGeneNote({
  haplotypes,
  extra,
  lacks,
  unsure,
  uncounted,
}: NonNullable<GenePin['onSite']>) {
  const of = `${groupDigits(haplotypes)} hap.`
  return unsure
    ? '?'
    : uncounted
      ? ''
      : lacks
        ? `, ${of}`
        : extra === undefined
          ? `, ${of}, may not be extra`
          : extra === 0
            ? `, ${of}, no extra copy`
            : extra === haplotypes
              ? `, extra copy in ${of}`
              : `, extra copy in ${groupDigits(extra)} of ${of}`
}

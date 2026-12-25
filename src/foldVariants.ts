import { isBackbone } from './anchoredNodes'
import { rereadSites } from './rereadSites'
import { ownStrand } from './util/geometry'
import { groupBy } from './util/groups'

import type { RereadSites } from './rereadSites'
import type { Graph, GraphEdge, GraphNode, HiddenSite } from './types'

// A graph drawn at a zoom where nothing under `belowBp` can show: every allele
// shorter than that, and every deletion skipping less, folds into the
// reference.
//
// An allele is a run of segments contiguous on one stable sequence at one
// rank: the stretch one assembly contributed, which the junctions later
// assemblies cut it at do not break. One is big when its own length, or the
// reference between the backbone it hangs from, reaches `belowBp`. The fold
// keeps the backbone, every big allele, and from each big allele, both ways along
// it, a way back to the backbone (`waysBack`): one that goes into each segment by
// one side and out by the other, as a haplotype does, from the outermost of the
// allele's segments that has one. Alleles too small on their own can make a route
// through several of them that is large, and the fold keeps the largest between
// each two places on the backbone (`routeMiddles`). A link that skips less than
// `belowBp` along one sequence goes where what is kept joins its two ends in
// under `belowBp` without it (`unfoldFarSkips`). Nothing big loses its
// way to the reference and everything else goes, however tangled. Folding bubble by bubble stalls in a
// tangle: at bovine DEFB it left 98 alleles under 50 kb that this removes.
//
// Kept segments keep their ids. A run of one allele's segments that no kept
// link branches off merges into its first segment, so the result is itself an
// rGFA graph, and folding it again at a larger threshold closely matches
// folding the original at that one. That is what lets a coarse tier built by
// this fold and the same fold run on a fine cut draw nearly the same picture.
// They can differ where the way back from a big allele runs through a small
// one, as one fold may keep part of the small allele and the other none of it.
//
// A graph with walks is returned as it is, since a folded detour would need
// every walk rerouted along what is kept, and so is a graph with no backbone.
//
// `cut` is for a window cut out of a graph, whose reference can end inside a
// small skip: the fold then keeps the shortest skip that rejoins what the kept
// links leave apart (`bridges`). An allele can also leave the window and
// rejoin outside it, so that the reference it replaces cannot be measured: the
// fold keeps every allele with an end no link leaves (`leavesCut`), however
// short. `wholeBubbles` says the cut holds every bubble under its window
// whole, as an anchored tier's does, so such an end is a dead end of the graph
// and the allele folds by its length; the bridges stay. A segment of a
// component gfa-to-tabix moved to its own coordinates (`GraphNode.moved`)
// comes without its links to the rest of that component, so an allele holding
// one is kept by `leavesCut` there too. A cut's site that a route can read
// part of twice, around a cycle or turned around (rereadSites), is kept whole
// with every link among it and the reference inside it, however small it
// measures: such a route can run longer than any size the fold would hide it
// under, and a link of it folded as a small skip, as a short inversion
// inside it is, would leave the drawing no cycle to show. Without `cut` the fold
// is gfa-to-tabix's, which builds the coarse tiers from whole graphs, where
// such an end is a real dead end, and foldParity.test.ts holds the two
// together.
export function foldVariants(
  graph: Graph,
  belowBp: number,
  options: FoldOptions = {},
): Graph {
  return foldedVariants(graph, belowBp, options).graph
}

interface FoldOptions {
  cut?: boolean
  wholeBubbles?: boolean
  pick?: FoldPick
  // the cut's reread sites, where a pass before the fold changed the graph
  rereads?: RereadSites
}

/**
 * What a cut's fold keeps beside every site at or over its size: in each
 * column of `columnBp` of the reference, counted from coordinate 0 so the
 * columns do not move with the cut, the largest site whose longest allele
 * meets the reference in it first, or a skip that leaves it, as the drawing
 * places what the pick keeps. By its middle, a 2 Mb site at tomato
 * chr1:71.2-73.3 Mb took a column that its drawing, at its ends, left empty
 *
 * An inversion's link at or over the fold's size takes no column. It is kept
 * without one, and its arrow lies over the reference, clear of a small site
 * where it starts: at chr15:30.6 Mb over 20 Mb, a 1.5 Mb inversion's took the
 * column of a 52 kb deletion, which folded
 *
 * A site is a set of off-reference segments links join among themselves,
 * landing on one sequence, sized by the larger of the reference between its
 * outermost landings and its longest allele, or a link between reference
 * segments, sized by the reference it skips. The pick keeps the site's longest
 * allele, and the fold its way back, or the link. A site a route can read part
 * of twice (rereadSites), which the fold keeps whole, stays whole unless it is
 * a smudge, more than SMUDGE_NODES segments whose landings span under
 * `rereadSpanBp`: that one is picked like any other, so that a cut does not
 * draw hundreds of its segments in a few px, as at chr8:85.6 Mb on whole
 * chr8. Picking every narrow one truncated GOLGA8S at chr15:23.29 Mb at 10 Mb
 *
 * @category Figures
 */
export interface FoldPick {
  columnBp: number
  rereadSpanBp: number
}

/**
 * The segments over which a reread site whose landings span under a pick's
 * `rereadSpanBp` is a smudge (FoldPick)
 *
 * @category Figures
 */
export const SMUDGE_NODES = 40

// foldVariants, and the sites it hid as the render-time collapse counts sites
// (levelOfDetail.ts unitsOf): a set of off-reference segments that links
// among them join, every one of them folded, or a link between two reference
// segments that skips reference, dropped. A site lies on the reference
// between the positions its links land on; one landing on none, or on two
// sequences, is left out, and a set the fold kept part of hides no site, its
// kept part being drawn.
export function foldedVariants(
  graph: Graph,
  belowBp: number,
  { cut = false, wholeBubbles = false, pick, rereads: found }: FoldOptions = {},
): { graph: Graph; hidden: HiddenSite[] } {
  if (
    !(belowBp > 0) ||
    graph.paths?.length ||
    !graph.nodes.some(node => isBackbone(node))
  ) {
    return { graph, hidden: [] }
  }
  const { nodes, edges } = readForward(graph)
  const index = new Map(nodes.map((node, i) => [node.id, i]))
  const sides = edges.map(forwardSides)
  const links = linksAt(nodes.length, edges, sides, index)
  const allele = alleleOf(nodes, edges, sides, index)
  const members = groupBy(allele.keys(), i => allele[i]!)
  const own = cut ? rereadSites({ nodes, edges }) : undefined
  const rereads =
    own && found
      ? {
          nodes: new Set([...own.nodes, ...found.nodes]),
          edges: new Set([...own.edges, ...found.edges]),
        }
      : own
  const ends = edges.map(edge => [index.get(edge.from), index.get(edge.to)])
  const picked = pick
    ? pickedSites(nodes, sides, ends, links, allele, members, belowBp, pick)
    : undefined

  // the alleles of `belowBp` or more, and those the fold of a cut keeps besides
  const big: number[][] = []
  const besides: number[][] = []
  for (const group of members.values()) {
    if (isBackbone(nodes[group[0]!]!)) {
      continue
    }
    if (alleleContent(group, nodes, links, allele) >= belowBp) {
      big.push(group)
    } else if (
      picked?.alleles.has(allele[group[0]!]!) ||
      group.some(
        i => rereads?.nodes.has(nodes[i]!.id) && !picked?.narrow.has(i),
      ) ||
      (cut &&
        (!wholeBubbles || group.some(i => nodes[i]!.moved)) &&
        leavesCut(group, nodes, links, allele))
    ) {
      besides.push(group)
    }
  }

  const backbone = Uint8Array.from(nodes, node => (isBackbone(node) ? 1 : 0))
  const kept = Uint8Array.from(backbone)
  // the links its ways back and routes run through
  const wayLinks = new Set<string>()
  const keepWay = (from: number, ways: (WayBack | undefined)[]) => {
    for (
      let state: number | undefined = from, way = ways[from];
      state !== undefined && way;
      state = way.next, way = state === undefined ? undefined : ways[state]
    ) {
      kept[segmentOf(state)] = 1
      wayLinks.add(
        linkKey(
          state,
          way.next === undefined ? stateOf(way.to, way.toSide) : way.next ^ 1,
        ),
      )
    }
  }
  const ways = waysBack(nodes, links, backbone, 'turns')
  const keepAlleles = (groups: number[][]) => {
    for (const group of groups) {
      for (const i of group) {
        kept[i] = 1
      }
      for (const side of ['s', 'e'] as const) {
        const from = outermost(group, side, nodes, ways)
        if (from !== undefined) {
          keepWay(from, ways)
        }
      }
    }
  }
  keepAlleles(big)
  // each order of ways back finds routes the other does not, so places the first
  // joins by none are tried by length
  const joined = new Set<string>()
  for (const first of ['turns', 'length'] as const) {
    const routes = waysBack(nodes, links, kept, first)
    for (const i of routeMiddles(nodes, routes, belowBp, joined)) {
      keepWay(stateOf(i, 's'), routes)
      keepWay(stateOf(i, 'e'), routes)
    }
  }
  // after the routes, which stop at what is kept: a 3.5 Mb jump through two
  // small alleles went where a pick kept one of them
  keepAlleles(besides)

  const keeps = edges.map((_, k) => {
    const [a, b] = ends[k]!
    return a !== undefined && b !== undefined && !!kept[a] && !!kept[b]
  })
  const byName = (a: number, b: number) =>
    cmp(nodes[segmentOf(a)]!.name, nodes[segmentOf(b)]!.name) ||
    bySide(sideOf(a), sideOf(b))
  // the shortest first, ties to the lower names
  const smallSkips = edges
    .flatMap((_, k): SmallSkip[] => {
      const [a, b] = ends[k]!
      if (!keeps[k] || rereads?.edges.has(k) || picked?.skips.has(k)) {
        return []
      }
      const { from, to } = sides[k]!
      const bp = skipped(nodes[a!]!, from, nodes[b!]!, to)
      const states = [stateOf(a!, from), stateOf(b!, to)].sort(byName)
      return bp > 0 && bp < belowBp
        ? [{ k, bp, a: states[0]!, b: states[1]! }]
        : []
    })
    .sort((x, y) => x.bp - y.bp || byName(x.a, y.a) || byName(x.b, y.b))
  const folded = new Set(smallSkips.map(({ a, b }) => linkKey(a, b)))
  unfoldFarSkips(
    smallSkips.filter(({ a }) => !isBackbone(nodes[segmentOf(a)]!)),
    nodes,
    links,
    kept,
    folded,
    wayLinks,
    belowBp,
  )
  for (const { k, a, b } of smallSkips) {
    keeps[k] = !folded.has(linkKey(a, b))
  }
  const small = smallSkips.map(({ k }) => k)
  const bridging = new Set([
    ...small.filter(k => keeps[k]),
    ...(cut ? bridges(nodes.length, ends, keeps, small) : []),
  ])
  const keptEdges = edges.flatMap((edge, k) =>
    bridging.has(k) ? [{ ...edge, foldBridge: true }] : keeps[k] ? [edge] : [],
  )
  return {
    graph: mergeAlleleRuns({ ...graph, nodes, edges: keptEdges }, kept, allele),
    hidden: hiddenSites(
      nodes,
      sides,
      ends,
      kept,
      k => keeps[k]! || bridging.has(k),
    ),
  }
}

// The sites a pick keeps (FoldPick): the alleles, by their `alleleOf` set, the
// links, and the segments of reread sites too narrow to keep whole
function pickedSites(
  nodes: GraphNode[],
  sides: { from: Side; to: Side }[],
  ends: (number | undefined)[][],
  links: Link[][],
  allele: number[],
  members: Map<number, number[]>,
  belowBp: number,
  { columnBp, rereadSpanBp }: FoldPick,
) {
  const off = (i: number) => !isBackbone(nodes[i]!)
  const { find, join } = disjointSets(nodes.length)
  for (const [a, b] of ends) {
    if (a !== undefined && b !== undefined && off(a) && off(b)) {
      join(a, b)
    }
  }
  interface Site {
    bp: number
    start: number
    end: number
    refName: string | undefined
    oneSequence: boolean
    allele?: number
    // where its longest allele meets the reference first, which the fold
    // keeps with it
    at?: number
    skip?: number
  }
  const sets = new Map<number, Site>()
  const sites: Site[] = []
  ends.forEach(([a, b], k) => {
    if (a === undefined || b === undefined) {
      return
    }
    const { from, to } = sides[k]!
    if (off(a) !== off(b)) {
      const [set, reference, side] = off(a)
        ? [find(a), b, to]
        : [find(b), a, from]
      const node = nodes[reference]!
      const site = sets.get(set) ?? {
        bp: 0,
        start: Infinity,
        end: -Infinity,
        refName: node.stable!.refName,
        oneSequence: true,
      }
      site.oneSequence &&= node.stable!.refName === site.refName
      const at = position(node.stable!, node, side)
      site.start = Math.min(site.start, at)
      site.end = Math.max(site.end, at)
      sets.set(set, site)
    } else if (!off(a)) {
      const bp = skipped(nodes[a]!, from, nodes[b]!, to)
      const keptTurn = from === to && bp >= belowBp
      if (bp > 0 && !keptTurn) {
        const x = position(nodes[a]!.stable!, nodes[a]!, from)
        const y = position(nodes[b]!.stable!, nodes[b]!, to)
        sites.push({
          bp,
          start: Math.min(x, y),
          end: Math.max(x, y),
          refName: nodes[a]!.stable!.refName,
          oneSequence: true,
          skip: k,
        })
      }
    }
  })
  const longest = new Map<number, number>()
  for (const [set, group] of members) {
    const site = off(group[0]!) ? sets.get(find(group[0]!)) : undefined
    if (site) {
      const root = find(group[0]!)
      const bp = alleleContent(group, nodes, links, allele)
      if (bp > (longest.get(root) ?? -1)) {
        longest.set(root, bp)
        site.allele = set
        let at: number | undefined
        for (const i of group) {
          for (const { other, otherSide } of links[i]!) {
            const node = nodes[other]!
            if (isBackbone(node) && node.stable.refName === site.refName) {
              const here = position(node.stable, node, otherSide)
              at = at === undefined ? here : Math.min(at, here)
            }
          }
        }
        site.at = at
      }
    }
  }
  for (const [set, site] of sets) {
    if (site.oneSequence && site.allele !== undefined) {
      site.bp = Math.max(longest.get(set)!, site.end - site.start)
      sites.push(site)
    }
  }
  const count = new Map<number, number>()
  nodes.forEach((_, i) => {
    if (off(i)) {
      count.set(find(i), (count.get(find(i)) ?? 0) + 1)
    }
  })
  const columns = new Map<string, Site>()
  for (const site of sites) {
    const column = `${site.refName}:${Math.floor((site.at ?? site.start) / columnBp)}`
    const held = columns.get(column)
    if (
      !held ||
      site.bp > held.bp ||
      (site.bp === held.bp && site.start < held.start)
    ) {
      columns.set(column, site)
    }
  }
  const chosen = [...columns.values()]
  return {
    alleles: new Set(
      chosen.flatMap(s => (s.allele === undefined ? [] : [s.allele])),
    ),
    skips: new Set(chosen.flatMap(s => (s.skip === undefined ? [] : [s.skip]))),
    narrow: new Set(
      nodes.flatMap((_, i) => {
        const site = off(i) ? sets.get(find(i)) : undefined
        return site &&
          site.end - site.start < rereadSpanBp &&
          (count.get(find(i)) ?? 0) > SMUDGE_NODES
          ? [i]
          : []
      }),
    ),
  }
}

// The sites a fold hid (foldedVariants): each set of off-reference segments
// joined among themselves that it folded whole, by the reference its links
// land on, and each link between reference segments it dropped, but one for
// the two links of an inversion, each turning strand between the same two
// places
function hiddenSites(
  nodes: GraphNode[],
  sides: { from: Side; to: Side }[],
  ends: (number | undefined)[][],
  kept: Uint8Array,
  keptLink: (k: number) => boolean,
): HiddenSite[] {
  const off = (i: number) => !isBackbone(nodes[i]!)
  const { find, join } = disjointSets(nodes.length)
  for (const [a, b] of ends) {
    if (a !== undefined && b !== undefined && off(a) && off(b)) {
      join(a, b)
    }
  }
  const folded = new Map<number, boolean>()
  nodes.forEach((_, i) => {
    if (off(i)) {
      const set = find(i)
      folded.set(set, (folded.get(set) ?? true) && !kept[i])
    }
  })
  const lands = new Map<number, { refName: string; at: number }[]>()
  const hidden: HiddenSite[] = []
  const inversions = new Set<string>()
  const place = (i: number, side: Side) =>
    position(nodes[i]!.stable!, nodes[i]!, side)
  ends.forEach(([a, b], k) => {
    if (a === undefined || b === undefined) {
      return
    }
    const { from, to } = sides[k]!
    if (off(a) !== off(b)) {
      const [set, reference, side] = off(a)
        ? [find(a), b, to]
        : [find(b), a, from]
      const held = lands.get(set) ?? []
      held.push({
        refName: nodes[reference]!.stable!.refName,
        at: place(reference, side),
      })
      lands.set(set, held)
    } else if (
      !off(a) &&
      !keptLink(k) &&
      nodes[a]!.stable!.refName === nodes[b]!.stable!.refName
    ) {
      const [x, y] = [place(a, from), place(b, to)]
      const site = {
        refName: nodes[a]!.stable!.refName,
        start: Math.min(x, y),
        end: Math.max(x, y),
      }
      // a link joining two ends, or two starts, reads one segment as the
      // reference does and the other against it
      const inversion =
        from === to && `${site.refName}:${site.start}-${site.end}`
      if (!inversion || !inversions.has(inversion)) {
        hidden.push(site)
      }
      if (inversion) {
        inversions.add(inversion)
      }
    }
  })
  for (const [set, landings] of lands) {
    const { refName } = landings[0]!
    if (folded.get(set) && landings.every(l => l.refName === refName)) {
      hidden.push(
        landings.reduce(
          (site, { at }) => ({
            refName,
            start: Math.min(site.start, at),
            end: Math.max(site.end, at),
          }),
          { refName, start: Infinity, end: -Infinity },
        ),
      )
    }
  }
  return hidden
}

// The small skips a fold has to keep, shortest first: those joining what the
// kept links leave apart. A cut can end inside the reference a skip passes over, and then the
// skip is the only link to the segment past it, which dropped would float
// free of the graph.
function bridges(
  count: number,
  ends: (number | undefined)[][],
  keeps: boolean[],
  smallSkips: number[],
) {
  const sets = disjointSets(count)
  const join = (k: number) => {
    const [a, b] = ends[k]!
    return sets.join(a!, b!)
  }
  keeps.forEach((keep, k) => {
    if (keep) {
      join(k)
    }
  })
  return smallSkips.filter(join)
}

function disjointSets(count: number) {
  const parent = Array.from({ length: count }, (_, i) => i)
  const find = (i: number) => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]!]!
      i = parent[i]!
    }
    return i
  }
  const join = (a: number, b: number) => {
    const ra = find(a)
    const rb = find(b)
    parent[ra] = rb
    return ra !== rb
  }
  return { find, join }
}

type Side = 's' | 'e'
type Strand = '+' | '-'

// The graph with every segment read the way its stable sequence reads it. A
// path GFA's reference may read a segment reversed (`P ref a+,b-,c+`); this
// flips such a segment and complements the link ends on it, so `L a + b -`
// becomes `L a + b +` and the fold sees no strands. An rGFA segment is forward
// on its sequence already.
function readForward({ nodes, edges }: Graph) {
  const reversed = new Set(
    nodes.filter(node => node.stable?.strand === '-').map(node => node.id),
  )
  if (reversed.size === 0) {
    return { nodes, edges }
  }
  const read = (id: string, strand: Strand | undefined): Strand => {
    const own = strand ?? ownStrand(id)
    return reversed.has(id) ? complement(own) : own
  }
  return {
    nodes: nodes.map(node =>
      reversed.has(node.id)
        ? { ...node, stable: { ...node.stable!, strand: '+' as const } }
        : node,
    ),
    edges: edges.map(edge =>
      reversed.has(edge.from) || reversed.has(edge.to)
        ? {
            ...edge,
            fromStrand: read(edge.from, edge.fromStrand),
            toStrand: read(edge.to, edge.toStrand),
          }
        : edge,
    ),
  }
}

function complement(strand: Strand): Strand {
  return strand === '+' ? '-' : '+'
}

interface Link {
  other: number
  // the sides of this node and of the other the link attaches to
  side: Side
  otherSide: Side
}

// The ends a link joins, on each segment's own forward strand: `L a + b +`
// leaves a's end and enters b's start. An absent strand reads as the id's own.
function forwardSides(edge: GraphEdge): { from: Side; to: Side } {
  return {
    from: (edge.fromStrand ?? ownStrand(edge.from)) === '+' ? 'e' : 's',
    to: (edge.toStrand ?? ownStrand(edge.to)) === '+' ? 's' : 'e',
  }
}

function linksAt(
  count: number,
  edges: GraphEdge[],
  sides: { from: Side; to: Side }[],
  index: Map<string, number>,
) {
  const links: Link[][] = Array.from({ length: count }, () => [])
  edges.forEach((edge, k) => {
    const a = index.get(edge.from)
    const b = index.get(edge.to)
    if (a !== undefined && b !== undefined) {
      const { from, to } = sides[k]!
      links[a]!.push({ other: b, side: from, otherSide: to })
      links[b]!.push({ other: a, side: to, otherSide: from })
    }
  })
  return links
}

// Both segments' places, when they lie on one stable sequence at one rank
function onOneSequence(a: GraphNode, b: GraphNode) {
  const sa = a.stable
  const sb = b.stable
  return sa && sb?.refName === sa.refName && sb.rank === sa.rank
    ? ([sa, sb] as const)
    : undefined
}

// Whether a link reads one stable sequence straight on: it joins the end of
// one segment to the start of the next one there. A link back from the later
// segment to the earlier is not one, though they abut.
function continues(a: GraphNode, aSide: Side, b: GraphNode, bSide: Side) {
  const pair = onOneSequence(a, b)
  if (!pair) {
    return false
  }
  const [sa, sb] = pair
  return (
    (aSide === 'e' && bSide === 's' && sa.start + a.length === sb.start) ||
    (bSide === 'e' && aSide === 's' && sb.start + b.length === sa.start)
  )
}

// Reference bp a link jumps between two segments of one stable sequence at
// one rank, which is a deletion on that sequence; 0 for any other link
function skipped(a: GraphNode, aSide: Side, b: GraphNode, bSide: Side) {
  const pair = onOneSequence(a, b)
  if (!pair || continues(a, aSide, b, bSide)) {
    return 0
  }
  const [sa, sb] = pair
  return Math.abs(position(sb, b, bSide) - position(sa, a, aSide))
}

// Where a side of a segment lies on its stable sequence
function position({ start }: { start: number }, node: GraphNode, side: Side) {
  return side === 's' ? start : start + node.length
}

function alleleOf(
  nodes: GraphNode[],
  edges: GraphEdge[],
  sides: { from: Side; to: Side }[],
  index: Map<string, number>,
) {
  const { find, join } = disjointSets(nodes.length)
  edges.forEach((edge, k) => {
    const a = index.get(edge.from)
    const b = index.get(edge.to)
    if (
      a !== undefined &&
      b !== undefined &&
      continues(nodes[a]!, sides[k]!.from, nodes[b]!, sides[k]!.to)
    ) {
      join(a, b)
    }
  })
  return nodes.map((_, i) => find(i))
}

// An allele's own length, or the reference between the backbone positions
// its links land on where that is longer: a 93 bp segment standing in for
// 7 kb of reference is a 7 kb deletion. The backbone is never folded.
function alleleContent(
  group: number[],
  nodes: GraphNode[],
  links: Link[][],
  allele: number[],
) {
  if (isBackbone(nodes[group[0]!]!)) {
    return Infinity
  }
  let length = 0
  let refName: string | undefined
  let lo = Infinity
  let hi = -Infinity
  let oneSequence = true
  for (const i of group) {
    length += nodes[i]!.length
    for (const { other, otherSide } of links[i]!) {
      const node = nodes[other]!
      if (allele[other] !== allele[i] && isBackbone(node)) {
        refName ??= node.stable.refName
        oneSequence &&= node.stable.refName === refName
        const at = position(node.stable, node, otherSide)
        lo = Math.min(lo, at)
        hi = Math.max(hi, at)
      }
    }
  }
  return oneSequence && hi > lo ? Math.max(length, hi - lo) : length
}

function leavesCut(
  group: number[],
  nodes: GraphNode[],
  links: Link[][],
  allele: number[],
) {
  return (
    !isBackbone(nodes[group[0]!]!) &&
    alleleEnds(group, nodes, links, allele).some(
      ([i, side]) => !links[i]!.some(link => link.side === side),
    )
  )
}

// Where an allele meets the rest of the graph: each side of its first and
// last segment, in its stable sequence's order, that no link to the allele's
// own segments uses
function alleleEnds(
  group: number[],
  nodes: GraphNode[],
  links: Link[][],
  allele: number[],
) {
  const start = (i: number) => nodes[i]!.stable?.start ?? 0
  const end = (i: number) => start(i) + nodes[i]!.length
  let first = group[0]!
  let last = group[0]!
  for (const i of group) {
    if (start(i) < start(first)) {
      first = i
    }
    if (end(i) > end(last)) {
      last = i
    }
  }
  const ends: [number, Side][] = []
  for (const i of new Set([first, last])) {
    for (const side of ['s', 'e'] as const) {
      if (
        !links[i]!.some(
          link => link.side === side && allele[link.other] === allele[i],
        )
      ) {
        ends.push([i, side])
      }
    }
  }
  return ends
}

// The way back to a kept segment from a segment left by one side: how often it
// goes from one sequence to another, its bp past the segment itself, how many
// segments that is, the kept segment and side it lands on, and the state it
// leaves by next. A state is 2 * a segment, + 1 where left by its end; the side it
// was entered by is state ^ 1
interface WayBack {
  turns: number
  bp: number
  steps: number
  to: number
  toSide: Side
  next: number | undefined
}

const stateOf = (i: number, side: Side) => 2 * i + (side === 'e' ? 1 : 0)
const segmentOf = (state: number) => state >> 1
const sideOf = (state: number): Side => (state % 2 ? 'e' : 's')
const bySide = (a: Side, b: Side) => (a === b ? 0 : a === 's' ? -1 : 1)

const linkKey = (a: number, b: number) => (a < b ? `${a} ${b}` : `${b} ${a}`)

// The way back from every state of the nodes not kept. Of several, the one that
// changes sequence the fewest times, then the shortest, keeps the fewest nodes,
// as what stays on one sequence merges: the shortest of all takes the shorter
// side of every small variant, and in a base-level graph kept 8,497 segments for
// 75 kb. `first` says which counts first. Ties go to the fewer segments, so that
// one of no length that links to itself can't lead to itself, then to the lower
// landing and the lower next segment, by name, so the choice is the same for any
// order nodes arrive in
function waysBack(
  nodes: GraphNode[],
  links: Link[][],
  kept: Uint8Array,
  first: 'turns' | 'length',
) {
  const cost = (a: WayBack, b: WayBack) =>
    (first === 'turns'
      ? a.turns - b.turns || a.bp - b.bp
      : a.bp - b.bp || a.turns - b.turns) || a.steps - b.steps
  const names = (a: number, b: number) => cmp(nodes[a]!.name, nodes[b]!.name)
  const order = (a: WayBack, b: WayBack) =>
    cost(a, b) ||
    names(a.to, b.to) ||
    bySide(a.toSide, b.toSide) ||
    (a.next === undefined || b.next === undefined
      ? Number(a.next !== undefined) - Number(b.next !== undefined)
      : names(segmentOf(a.next), segmentOf(b.next)) ||
        bySide(sideOf(a.next), sideOf(b.next)))
  const ways: (WayBack | undefined)[] = Array.from({ length: 2 * nodes.length })
  const heap = new MinHeap<[number, WayBack]>(([, a], [, b]) => cost(a, b))
  const offer = (state: number, way: WayBack) => {
    const held = ways[state]
    if (!held || order(way, held) < 0) {
      ways[state] = way
      heap.push([state, way])
    }
  }
  links.forEach((at, i) => {
    if (!kept[i]) {
      for (const { other, side, otherSide } of at) {
        if (kept[other]) {
          offer(stateOf(i, side), {
            turns: 0,
            bp: 0,
            steps: 0,
            to: other,
            toSide: otherSide,
            next: undefined,
          })
        }
      }
    }
  })
  for (let top = heap.pop(); top !== undefined; top = heap.pop()) {
    const [state, way] = top
    if (ways[state] !== way) {
      continue
    }
    // what leads into this segment by its other side
    const i = segmentOf(state)
    const bp = way.bp + nodes[i]!.length
    for (const { other, side, otherSide } of links[i]!) {
      if (side !== sideOf(state) && !kept[other]) {
        const straight = continues(nodes[other]!, otherSide, nodes[i]!, side)
        offer(stateOf(other, otherSide), {
          ...way,
          turns: way.turns + (straight ? 0 : 1),
          bp,
          steps: way.steps + 1,
          next: state,
        })
      }
    }
  }
  return ways
}

// The state a big allele is left by one way along it: of its outermost segment
// that has a way back by that side
function outermost(
  group: number[],
  side: Side,
  nodes: GraphNode[],
  ways: (WayBack | undefined)[],
) {
  const outward = (i: number) => {
    const { start } = nodes[i]!.stable!
    return side === 's' ? -start : start + nodes[i]!.length
  }
  let best: number | undefined
  for (const i of group) {
    if (
      ways[stateOf(i, side)] &&
      (best === undefined ||
        outward(i) > outward(best) ||
        (outward(i) === outward(best) &&
          cmp(nodes[i]!.name, nodes[best]!.name) > 0))
    ) {
      best = i
    }
  }
  return best === undefined ? undefined : stateOf(best, side)
}

// Whether a walk of under `belowBp` through what is kept joins two ends of
// segments. One that runs `through` leaves the first and enters the second, so
// it stands in for a link between them in any longer walk; any other may set out
// or arrive inside the segments
function near(
  a: number,
  b: number,
  through: boolean,
  nodes: GraphNode[],
  links: Link[][],
  kept: Uint8Array,
  folded: Set<string>,
  belowBp: number,
) {
  // bp, an end of a segment, and whether the walk goes on into the segment
  const heap = new MinHeap<[number, number, boolean]>(([x], [y]) => x - y)
  heap.push([0, a, false])
  if (!through) {
    heap.push([0, a, true])
  }
  const seen = new Set<number>()
  for (let top = heap.pop(); top !== undefined; top = heap.pop()) {
    const [bp, end, inward] = top
    if (end === b && (inward || !through)) {
      return true
    }
    const key = 2 * end + (inward ? 1 : 0)
    if (seen.has(key)) {
      continue
    }
    seen.add(key)
    const i = segmentOf(end)
    if (inward) {
      if (bp + nodes[i]!.length < belowBp) {
        heap.push([bp + nodes[i]!.length, end ^ 1, false])
      }
    } else {
      for (const { other, side, otherSide } of links[i]!) {
        const into = stateOf(other, otherSide)
        if (
          side === sideOf(end) &&
          kept[i] &&
          kept[other] &&
          !folded.has(linkKey(end, into))
        ) {
          heap.push([bp, into, true])
        }
      }
    }
  }
  return false
}

// A kept link that skips less than `belowBp`, by its place among the edges and
// the two states it joins
interface SmallSkip {
  k: number
  bp: number
  a: number
  b: number
}

// A link that skips less than `belowBp` is a small change only where what is
// kept brings its two ends that near each other without it, and where a way back
// or a route runs through it, only where a walk stands in for it. On the
// backbone the reference does. Off it, each that is not is taken out of
// `folded`, in the order given
function unfoldFarSkips(
  skips: SmallSkip[],
  nodes: GraphNode[],
  links: Link[][],
  kept: Uint8Array,
  folded: Set<string>,
  wayLinks: Set<string>,
  belowBp: number,
) {
  for (const { a, b } of skips) {
    const key = linkKey(a, b)
    if (!near(a, b, wayLinks.has(key), nodes, links, kept, folded, belowBp)) {
      folded.delete(key)
    }
  }
}

// The middles of routes that leave the backbone, run through alleles the fold
// drops one by one, and rejoin it `belowBp` or more on, or are that long
// themselves: a 500 kb deletion through two 300 bp alleles. The longest route
// through a tangle is intractable, so a route is a segment and its way back from
// each side. Each small variant inside a long insertion makes a route as long
// between the same two places, so the largest between each two is kept, save
// between places `joined` holds, to which those found are added
function routeMiddles(
  nodes: GraphNode[],
  ways: (WayBack | undefined)[],
  belowBp: number,
  joined: Set<string>,
) {
  const largest = new Map<string, { size: number; middle: number }>()
  nodes.forEach((node, i) => {
    const a = ways[stateOf(i, 's')]
    const b = ways[stateOf(i, 'e')]
    if (!a || !b) {
      return
    }
    const [from, to] = [nodes[a.to]!, nodes[b.to]!]
    if (!isBackbone(from) || !isBackbone(to)) {
      return
    }
    const between =
      from.stable.refName === to.stable.refName
        ? Math.abs(
            position(from.stable, from, a.toSide) -
              position(to.stable, to, b.toSide),
          )
        : 0
    const size = Math.max(node.length + a.bp + b.bp, between)
    if (size < belowBp) {
      return
    }
    const ends = [stateOf(a.to, a.toSide), stateOf(b.to, b.toSide)]
      .sort((x, y) => x - y)
      .join(' ')
    if (joined.has(ends)) {
      return
    }
    const held = largest.get(ends)
    if (
      held &&
      (size < held.size ||
        (size === held.size && cmp(node.name, nodes[held.middle]!.name) > 0))
    ) {
      return
    }
    const route = new Set([i])
    for (let { next } of [a, b]) {
      while (next !== undefined) {
        // two ways back that share a segment count its bp twice
        if (route.has(segmentOf(next))) {
          return
        }
        route.add(segmentOf(next))
        next = ways[next]!.next
      }
    }
    largest.set(ends, { size, middle: i })
  })
  for (const ends of largest.keys()) {
    joined.add(ends)
  }
  return [...largest.values()].map(({ middle }) => middle)
}

function cmp(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0
}

class MinHeap<T> {
  private items: T[] = []

  constructor(private readonly order: (a: T, b: T) => number) {}

  push(item: T) {
    const { items } = this
    items.push(item)
    let i = items.length - 1
    while (i > 0) {
      const up = (i - 1) >> 1
      if (this.order(items[i]!, items[up]!) >= 0) {
        break
      }
      ;[items[i], items[up]] = [items[up]!, items[i]!]
      i = up
    }
  }

  pop() {
    const { items } = this
    const top = items[0]
    const last = items.pop()
    if (items.length > 0 && last !== undefined) {
      items[0] = last
      let i = 0
      for (;;) {
        const l = 2 * i + 1
        const r = l + 1
        let m = i
        if (l < items.length && this.order(items[l]!, items[m]!) < 0) {
          m = l
        }
        if (r < items.length && this.order(items[r]!, items[m]!) < 0) {
          m = r
        }
        if (m === i) {
          break
        }
        ;[items[i], items[m]] = [items[m]!, items[i]!]
        i = m
      }
    }
    return top
  }
}

const sideKey = (i: number, side: Side) => `${i}${side}`

// Consecutive kept segments of one allele, joined by the one kept link at the
// junction between them, become one segment over the run, named for the one
// that starts it and read along the stable sequence
function mergeAlleleRuns(
  graph: Graph,
  kept: Uint8Array,
  allele: number[],
): Graph {
  const { nodes, edges } = graph
  const index = new Map(nodes.map((node, i) => [node.id, i]))
  const sides = edges.map(forwardSides)
  const ends = edges.map((edge, k) => [
    { i: index.get(edge.from)!, side: sides[k]!.from },
    { i: index.get(edge.to)!, side: sides[k]!.to },
  ])
  const degree = new Map<string, number>()
  for (const pair of ends) {
    for (const { i, side } of pair) {
      degree.set(sideKey(i, side), (degree.get(sideKey(i, side)) ?? 0) + 1)
    }
  }
  const next = new Map<number, number>()
  const hasPrev = new Set<number>()
  const internal = new Set<number>()
  ends.forEach(([a, b], k) => {
    if (
      a!.i !== b!.i &&
      allele[a!.i] === allele[b!.i] &&
      continues(nodes[a!.i]!, a!.side, nodes[b!.i]!, b!.side) &&
      degree.get(sideKey(a!.i, a!.side)) === 1 &&
      degree.get(sideKey(b!.i, b!.side)) === 1
    ) {
      const [left, right] = a!.side === 'e' ? [a!, b!] : [b!, a!]
      next.set(left.i, right.i)
      hasPrev.add(right.i)
      internal.add(k)
    }
  })
  const headOf = nodes.map((_, i) => i)
  const merged = new Map<number, GraphNode>()
  nodes.forEach((_, i) => {
    if (kept[i] && !hasPrev.has(i) && next.has(i)) {
      const run = [i]
      for (let j = next.get(i); j !== undefined; j = next.get(j)) {
        run.push(j)
      }
      for (const j of run) {
        headOf[j] = i
      }
      merged.set(i, mergedNode(run.map(j => nodes[j]!)))
    }
  })
  return {
    ...graph,
    nodes: nodes.flatMap((node, i) =>
      !kept[i] || headOf[i] !== i ? [] : [merged.get(i) ?? node],
    ),
    edges: edges.flatMap((edge, k) => {
      const [a, b] = ends[k]!
      return internal.has(k)
        ? []
        : merged.has(headOf[a!.i]!) || merged.has(headOf[b!.i]!)
          ? [
              {
                ...edge,
                from: nodes[headOf[a!.i]!]!.id,
                to: nodes[headOf[b!.i]!]!.id,
                fromStrand: a!.side === 'e' ? '+' : '-',
                toStrand: b!.side === 's' ? '+' : '-',
              },
            ]
          : [edge]
    }),
  }
}

function mergedNode(run: GraphNode[]): GraphNode {
  const { samples: firstSamples, ...first } = run[0]!
  const length = run.reduce((sum, node) => sum + node.length, 0)
  const depth =
    length > 0
      ? run.reduce((sum, node) => sum + node.depth * node.length, 0) / length
      : first.depth
  const samples = run.every(node => node.samples)
    ? run.reduce(
        (common, node) => common.filter(s => node.samples!.includes(s)),
        firstSamples!,
      )
    : undefined
  return samples
    ? { ...first, length, depth, samples }
    : { ...first, length, depth }
}

import { isBackbone, readsAsReference } from './anchoredNodes'
import { ownStrand } from './util/geometry'

import type { AnchoredNode } from './anchoredNodes'
import type { Graph } from './types'

// The sites a route can read some segment of twice. A site is a set of
// off-reference segments that links among them join, with the reference
// lying wholly between the places its links land on, as the drawing's
// collapse and a fold's key measure it: its own bp and that span. A route
// that enters it from the reference read forward and leaves onto the
// reference read forward, reading a segment again on the way, around a cycle
// or turned around, can be longer than that measure, as many times longer as
// it goes round. Such a site cannot be held under a size: at chr15:23.29 Mb
// on the HPRC fold10000 tier a 125 kb segment read forward, back across 46 bp
// of reference and forward again through a 12.6 kb inversion is a 391 kb site
// that haplotypes cross with 640 kb of their own sequence.
//
// `nodes` holds the off-reference segments of every such site, by id, and
// `edges` every link among a such site's segments and the reference inside
// it, by index into `graph.edges`, the links any re-reading route there takes
export interface RereadSites {
  nodes: ReadonlySet<string>
  edges: ReadonlySet<number>
}

const NONE: RereadSites = { nodes: new Set(), edges: new Set() }

type Strand = '+' | '-'

// where a link reading `node` on `strand` leaves it, or arrives at it
const landing = (node: AnchoredNode, strand: Strand, leaving: boolean) =>
  node.stable.start +
  (leaving === readsAsReference(node, strand) ? node.length : 0)

// Rereading sites of a graph without walks; a graph with walks has routes of
// its own to measure, and a graph with no reference has no site
export function rereadSites({
  nodes,
  edges,
  paths,
}: Pick<Graph, 'nodes' | 'edges' | 'paths'>): RereadSites {
  if (paths?.length || !nodes.some(node => isBackbone(node))) {
    return NONE
  }
  const index = new Map(nodes.map((node, i) => [node.id, i]))
  const off = (i: number) => !isBackbone(nodes[i]!)
  const ends = edges.map(edge => {
    const a = index.get(edge.from)
    const b = index.get(edge.to)
    return a === undefined || b === undefined
      ? undefined
      : {
          a,
          b,
          sa: edge.fromStrand ?? ownStrand(edge.from),
          sb: edge.toStrand ?? ownStrand(edge.to),
        }
  })

  // the sites, as the collapse groups them (levelOfDetail.ts unitsOf)
  const parent = nodes.map((_, i) => i)
  const find = (i: number) => {
    let root = i
    while (parent[root] !== root) {
      root = parent[root]!
    }
    while (parent[i] !== root) {
      const next = parent[i]!
      parent[i] = root
      i = next
    }
    return root
  }
  const linksAt = nodes.map((): number[] => [])
  ends.forEach((end, k) => {
    if (end) {
      linksAt[end.a]!.push(k)
      linksAt[end.b]!.push(k)
      if (off(end.a) && off(end.b)) {
        parent[find(end.a)] = find(end.b)
      }
    }
  })
  const sites = new Map<number, number[]>()
  nodes.forEach((_, i) => {
    if (off(i)) {
      const root = find(i)
      const held = sites.get(root)
      if (held) {
        held.push(i)
      } else {
        sites.set(root, [i])
      }
    }
  })

  // each sequence's reference segments by start, for the reference inside
  // a site's span
  const byStart = new Map<string, number[]>()
  nodes.forEach((node, i) => {
    if (isBackbone(node)) {
      const held = byStart.get(node.stable.refName)
      if (held) {
        held.push(i)
      } else {
        byStart.set(node.stable.refName, [i])
      }
    }
  })
  const startOf = (i: number) => nodes[i]!.stable!.start
  for (const held of byStart.values()) {
    held.sort((x, y) => startOf(x) - startOf(y))
  }
  const inside = (refName: string, lo: number, hi: number) => {
    const held = byStart.get(refName) ?? []
    let first = 0
    let last = held.length
    while (first < last) {
      const mid = (first + last) >> 1
      if (startOf(held[mid]!) < lo) {
        first = mid + 1
      } else {
        last = mid
      }
    }
    const found: number[] = []
    for (let j = first; j < held.length && startOf(held[j]!) < hi; j++) {
      const node = nodes[held[j]!]!
      if (node.stable!.start + node.length <= hi) {
        found.push(held[j]!)
      }
    }
    return found
  }

  const looping = new Set<string>()
  const loopLinks = new Set<number>()
  for (const own of sites.values()) {
    const site = new Set(own)
    let refName: string | undefined
    let oneSequence = true
    let lo = Infinity
    let hi = -Infinity
    for (const i of own) {
      for (const k of linksAt[i]!) {
        const { a, b, sa, sb } = ends[k]!
        const [other, strand, leaving] =
          a === i ? [b, sb, false] : [a, sa, true]
        const node = nodes[other]!
        if (!site.has(other) && isBackbone(node)) {
          refName ??= node.stable.refName
          oneSequence &&= node.stable.refName === refName
          const at = landing(node, strand, leaving)
          lo = Math.min(lo, at)
          hi = Math.max(hi, at)
        }
      }
    }
    if (refName === undefined || !oneSequence) {
      continue
    }
    const members = [...own, ...inside(refName, lo, hi)]
    const links = loopRoutes(members, linksAt, ends, nodes)
    if (links) {
      for (const i of own) {
        looping.add(nodes[i]!.id)
      }
      for (const k of links) {
        loopLinks.add(k)
      }
    }
  }
  return looping.size > 0 ? { nodes: looping, edges: loopLinks } : NONE
}

// The links among `members` where a route entering them from the reference
// read forward, and leaving onto it, can read one of them twice: around a
// cycle, or reading it one way and later the other. Undefined where none can.
//
// Each member is two vertices, one for each way of reading it, and a link
// `a+ b+` is two arcs, a+ to b+ and b- to a-. A vertex on such a route is
// reached from where a route enters (F) and reaches where one leaves (B): the
// reference inside read forward, and the vertices links from or onto the
// reference outside read forward reach. A cycle through one of those, or a
// path from one to its other way of reading, lies within both, so the search
// keeps to them.
function loopRoutes(
  members: number[],
  linksAt: number[][],
  ends: ({ a: number; b: number; sa: Strand; sb: Strand } | undefined)[],
  nodes: Graph['nodes'],
) {
  const local = new Map(members.map((i, j) => [i, j]))
  const n = members.length * 2
  const vertex = (j: number, strand: Strand) => j * 2 + (strand === '-' ? 1 : 0)
  const flip = (strand: Strand): Strand => (strand === '+' ? '-' : '+')
  const forward = (i: number): Strand => nodes[i]!.stable?.strand ?? '+'
  const out: number[][] = Array.from({ length: n }, () => [])
  const into: number[][] = Array.from({ length: n }, () => [])
  const entries: number[] = []
  const exits: number[] = []
  const inner = new Set<number>()
  members.forEach((i, j) => {
    if (isBackbone(nodes[i]!)) {
      entries.push(vertex(j, forward(i)))
      exits.push(vertex(j, forward(i)))
    }
  })
  const arc = (x: number, sx: Strand, y: number, sy: Strand, k: number) => {
    const lx = local.get(x)
    const ly = local.get(y)
    if (lx !== undefined && ly !== undefined) {
      out[vertex(lx, sx)]!.push(vertex(ly, sy))
      into[vertex(ly, sy)]!.push(vertex(lx, sx))
      inner.add(k)
    } else if (ly !== undefined && isBackbone(nodes[x]!) && sx === forward(x)) {
      entries.push(vertex(ly, sy))
    } else if (lx !== undefined && isBackbone(nodes[y]!) && sy === forward(y)) {
      exits.push(vertex(lx, sx))
    }
  }
  const seen = new Set<number>()
  for (const i of members) {
    for (const k of linksAt[i]!) {
      if (!seen.has(k)) {
        seen.add(k)
        const { a, b, sa, sb } = ends[k]!
        arc(a, sa, b, sb, k)
        arc(b, flip(sb), a, flip(sa), k)
      }
    }
  }
  const reach = (starts: number[], arcs: number[][], within?: Uint8Array) => {
    const got = new Uint8Array(n)
    const stack: number[] = []
    for (const v of starts) {
      if (!got[v] && (!within || within[v])) {
        got[v] = 1
        stack.push(v)
      }
    }
    while (stack.length > 0) {
      const v = stack.pop()!
      for (const w of arcs[v]!) {
        if (!got[w] && (!within || within[w])) {
          got[w] = 1
          stack.push(w)
        }
      }
    }
    return got
  }
  const reached = reach(entries, out)
  const leaves = reach(exits, into)
  const both = new Uint8Array(n)
  for (let v = 0; v < n; v++) {
    both[v] = reached[v]! & leaves[v]!
  }
  if (cycles(out, both)) {
    return inner
  }
  // read one way and then the other: only a member both of whose ways a
  // route can take, which a site read forward alone has none of
  for (let v = 0; v < n; v++) {
    if (both[v] && both[v ^ 1] && reach(out[v]!, out, both)[v ^ 1]) {
      return inner
    }
  }
  return undefined
}

// Whether the arcs among the vertices `within` holds close a cycle: a depth
// first search meeting a vertex still on its stack
function cycles(out: number[][], within: Uint8Array) {
  const state = new Uint8Array(within.length)
  const stack: number[] = []
  const next: number[] = []
  for (let root = 0; root < within.length; root++) {
    if (!within[root] || state[root]) {
      continue
    }
    state[root] = 1
    stack.push(root)
    next.push(0)
    while (stack.length > 0) {
      const v = stack.at(-1)!
      const arcs = out[v]!
      const k = next.at(-1)!
      if (k === arcs.length) {
        state[v] = 2
        stack.pop()
        next.pop()
        continue
      }
      next[next.length - 1] = k + 1
      const w = arcs[k]!
      if (!within[w]) {
        continue
      }
      if (state[w] === 1) {
        return true
      }
      if (state[w] === 0) {
        state[w] = 1
        stack.push(w)
        next.push(0)
      }
    }
  }
  return false
}

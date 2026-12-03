import { groupDigits } from './graphLabels'
import { isGenericSample } from './pansn'
import { pathOrigin } from './pathAnchoring'
import { compareIds } from './util/canonicalOrder'

import type { GraphPath } from './types'

// Deterministic colour from a string (djb2-style hash to an HSL hue). Fine for
// the `random` node scheme, where a collision between two of thousands of nodes
// means nothing. NOT what the path ribbons use: see pathHueAt.
export function nameHue(name: string) {
  let hash = 0
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash)
  }
  return Math.abs(hash % 360)
}

// Ribbon hues are spread evenly over the wheel by position in the path list,
// not hashed from the path name. A hash draws from the wheel at random, and at
// five paths two of them landing on the same hue is common rather than
// unlucky: `Sakai#1#chr:1983339-1983535` and `NCTC86#1#chr:1709109-1710286`
// hash 26 degrees apart, which is two purples and a legend that cannot be read
// off the drawing. Evenly spaced, the worst case is the best available.
//
// The cost is that a path's colour depends on how many paths there are, so it
// moves when the cut changes. That is what the legend is for, and it is the
// same trade the Bandage demo this was ported from made.
export function pathHueAt(index: number, count: number) {
  return (index * 360) / count
}

export const PATH_SATURATION = 0.7
export const PATH_LIGHTNESS = 0.5

// Past this many paths a graph cannot be drawn per path at all, and the WHOLE
// of `paths.show` goes off with it: the node stripes, the edge ribbons and the
// key naming them.
//
// One number for all three because they are one statement, and they used to
// disagree. Only the stripes were capped. So a Minigraph-Cactus cut, which
// writes one W record per haplotype and walks every backbone link with all of
// them, drew: no stripes at all, a key hundreds of rows tall, and one bezier
// stroke per path per edge — measured at 99,800 strokes and 64 ms of geometry
// for 200 paths over 499 links, against 2,495 strokes for the five-path pggb
// cut the figures use. Every one of those is its own `beginPath`/`stroke` on
// the Canvas2D backend, every frame.
//
// 16 is where the drawing stops SAYING anything, not where it stops being fast.
// `pathHueAt` spreads the wheel evenly, so 16 hues are 22 degrees apart and
// still tellable and 200 are one degree; the ribbon fan is PATH_RIBBON_SPACING_PX
// per path, so 16 of them is a legible fan and 200 is a band wider than the
// nodes; and a key past about 16 rows is taller than the drawing beside it.
// Above the cap the honest picture is the plain one — which is exactly what a
// graph carrying no paths at all already draws.
export const MAX_PATH_COLORS = 16

// Whether this graph's paths can be drawn as colours. The resolver asks once
// and turns paths.show off where they cannot: the geometry, the hit index and
// the key each used to decide for themselves, which is how they came to
// disagree.
export function pathColorsLegible(pathCount: number) {
  return pathCount > 0 && pathCount <= MAX_PATH_COLORS
}

export function pathCssColor(index: number, count: number) {
  return `hsl(${pathHueAt(index, count)}, ${PATH_SATURATION * 100}%, ${
    PATH_LIGHTNESS * 100
  }%)`
}

// Beside reads, which take the blues and the reds, or boxes a node scheme
// tints, a tube map's paths step from dark grey to light, as sequenceTubeMap
// draws them under reads, so no tube shares a hue that means something else
export function pathGreyCssColor(index: number, count: number) {
  const lightness = count > 1 ? 25 + (45 * index) / (count - 1) : 45
  return `hsl(0, 0%, ${lightness}%)`
}

// A path is named the way its file names it — `K12#1#chr:1004500-1004961` for a
// P record `odgi extract` wrote, `HG00738#1` for a W record — and neither is a
// legend entry. The label is the least of that name which still tells the paths
// apart: the sample where samples are unique, the haplotype too where they are
// not, the whole stable name where even that repeats. Widening it for every row
// rather than only for the colliding ones, because a legend where one entry is
// `HG00738#1` and its neighbour is `HG01071` reads as two kinds of thing.
// A generic path, which vg files under a placeholder sample
// (`_gbwt_ref#0#GI262359905`), is named by its contig alone.
function labelTiers(name: string) {
  const parts = pathOrigin(name).name.split('#')
  const full = parts.join('#')
  if (parts.length >= 3 && isGenericSample(parts[0]!)) {
    const contig = parts.slice(2).join('#')
    return [contig, contig, full]
  }
  return [parts[0]!, parts.slice(0, 2).join('#'), full]
}

// A collapsed repeat puts one sequence through the same segments more than
// once, and `odgi extract` emits one path per visit — nine visits over five
// E. coli chromosomes at the rRNA operons, where every name tier above collides
// because the sequence really is the same one. What separates those is the
// offset each name carried, which is the one thing pathOrigin strips off.
function offsetTiers(name: string, tiers: string[]) {
  const { start } = pathOrigin(name)
  return tiers.map(t => `${t} @${groupDigits(start)}`)
}

export interface PathLegendEntry {
  name: string
  label: string
  color: string
}

// `colors` is what each path was actually drawn in, where that is not
// pathCssColor's hue. One entry per name: the records of a walk cut in pieces
// are one walk, drawn in the first record's colour.
export function pathLegend(
  paths: readonly Pick<GraphPath, 'name'>[],
  colors?: readonly string[],
): PathLegendEntry[] {
  const firstOf = new Map<string, number>()
  paths.forEach((path, i) => {
    if (!firstOf.has(path.name)) {
      firstOf.set(path.name, i)
    }
  })
  const entries = [...firstOf].map(([name, i]) => ({ name, i }))
  const named = entries.map(e => labelTiers(e.name))
  // narrowest first, with sample#haplotype before any offset: the offset tells
  // apart copies of one sequence that no wider name would, such as two copies
  // of one operon, and haplotypes take their own names
  const name = (t: number) => entries.map((_, k) => named[k]![t]!)
  const offset = (t: number) =>
    entries.map((e, k) => offsetTiers(e.name, named[k]!)[t]!)
  const candidates = [
    name(0),
    name(1),
    offset(0),
    name(2),
    offset(1),
    offset(2),
  ]
  const distinct = candidates.find(
    labels => new Set(labels).size === entries.length,
  )
  // Nothing separates two paths with the same name and the same offset, so the
  // widest labelling is as close as any can get.
  const labels = distinct ?? candidates.at(-1)!
  return entries.map(({ name: walkName, i }, k) => ({
    name: walkName,
    label: labels[k]!,
    color: colors?.[i] ?? pathCssColor(i, paths.length),
  }))
}

// A label per walk name, which is what a key, a bubble label and a walk row
// all show. The legend's labels are the shortest distinct tier, but two walks
// can share a name outright (fragments of one contig), so a repeat takes its
// ordinal.
export function walkLabelsOf(entries: { name: string; label: string }[]) {
  const seen = new Map<string, number>()
  return new Map(
    [...entries]
      .sort((a, b) => compareIds(a.label, b.label))
      .map(e => {
        const n = (seen.get(e.label) ?? 0) + 1
        seen.set(e.label, n)
        return [e.name, n > 1 ? `${e.label} (${n})` : e.label]
      }),
  )
}

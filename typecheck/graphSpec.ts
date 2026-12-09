// GraphSpec is the spec the reader reads, key by key: `pnpm typecheck` fails
// here, at the key, when spec.ts types a value the reader's guards refuse or
// the guards take one spec.ts does not type.
// Outside src, so neither the build nor a consumer's types depend on it.
import type { ReadGraphSpec } from '../src/grammar/read'
import type { GraphSpec } from '../src/grammar/spec'

type Identical<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false

type Holds<T extends true> = T

// an interface, an intersection of shapes and a mapped type of the same
// members compare as one
type Members<T> = T extends readonly (infer Item)[]
  ? readonly Members<Item>[]
  : T extends object
    ? { [K in keyof T]: Members<T[K]> }
    : T

type Typed<K extends keyof GraphSpec> = Members<GraphSpec[K]>
type Read<K extends keyof ReadGraphSpec> = Members<ReadGraphSpec[K]>

export type SameKeys = Holds<Identical<keyof GraphSpec, keyof ReadGraphSpec>>

export interface SameAtEachKey {
  $schema: Holds<Identical<Typed<'$schema'>, Read<'$schema'>>>
  width: Holds<Identical<Typed<'width'>, Read<'width'>>>
  height: Holds<Identical<Typed<'height'>, Read<'height'>>>
  heightMode: Holds<Identical<Typed<'heightMode'>, Read<'heightMode'>>>
  growMaxHeight: Holds<Identical<Typed<'growMaxHeight'>, Read<'growMaxHeight'>>>
  data: Holds<Identical<Typed<'data'>, Read<'data'>>>
  transform: Holds<Identical<Typed<'transform'>, Read<'transform'>>>
  layout: Holds<Identical<Typed<'layout'>, Read<'layout'>>>
  resolve: Holds<Identical<Typed<'resolve'>, Read<'resolve'>>>
  nodes: Holds<Identical<Typed<'nodes'>, Read<'nodes'>>>
  links: Holds<Identical<Typed<'links'>, Read<'links'>>>
  deletions: Holds<Identical<Typed<'deletions'>, Read<'deletions'>>>
  bubbles: Holds<Identical<Typed<'bubbles'>, Read<'bubbles'>>>
  paths: Holds<Identical<Typed<'paths'>, Read<'paths'>>>
  ends: Holds<Identical<Typed<'ends'>, Read<'ends'>>>
  strip: Holds<Identical<Typed<'strip'>, Read<'strip'>>>
  axis: Holds<Identical<Typed<'axis'>, Read<'axis'>>>
  genes: Holds<Identical<Typed<'genes'>, Read<'genes'>>>
  repeats: Holds<Identical<Typed<'repeats'>, Read<'repeats'>>>
  sites: Holds<Identical<Typed<'sites'>, Read<'sites'>>>
  threads: Holds<Identical<Typed<'threads'>, Read<'threads'>>>
  tubes: Holds<Identical<Typed<'tubes'>, Read<'tubes'>>>
  walks: Holds<Identical<Typed<'walks'>, Read<'walks'>>>
  rows: Holds<Identical<Typed<'rows'>, Read<'rows'>>>
  labels: Holds<Identical<Typed<'labels'>, Read<'labels'>>>
  facet: Holds<Identical<Typed<'facet'>, Read<'facet'>>>
  legend: Holds<Identical<Typed<'legend'>, Read<'legend'>>>
  hover: Holds<Identical<Typed<'hover'>, Read<'hover'>>>
  frame: Holds<Identical<Typed<'frame'>, Read<'frame'>>>
  extent: Holds<Identical<Typed<'extent'>, Read<'extent'>>>
}

type Channel<
  Part extends 'nodes' | 'links',
  Name extends keyof NonNullable<NonNullable<GraphSpec[Part]>['encoding']>,
> = NonNullable<NonNullable<GraphSpec[Part]>['encoding']>[Name]

export const mapped: Channel<'nodes', 'color'> = { field: 'depth' }
export const constant: Channel<'nodes', 'color'> = { value: '#000000' }
// @ts-expect-error a channel holds a field or a value, as the reader's oneState holds
export const both: Channel<'nodes', 'color'> = { field: 'depth', value: '#000' }
export const fadedByLift: Channel<'nodes', 'opacity'> = { field: 'lifted' }
// @ts-expect-error lifted is drawn only as nodes.encoding.opacity
export const widthByLift: Channel<'nodes', 'strokeWidth'> = { field: 'lifted' }
// @ts-expect-error lifted is drawn only as nodes.encoding.opacity
export const linkFadedByLift: Channel<'links', 'opacity'> = { field: 'lifted' }
// @ts-expect-error lifted is drawn only as nodes.encoding.opacity
export const linkColorByLift: Channel<'links', 'color'> = { field: 'lifted' }
// @ts-expect-error a line has a width, so only an opacity and a lightness take null
export const noWidth: Channel<'nodes', 'strokeWidth'> = null

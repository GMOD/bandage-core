import { PATH_LIGHTNESS, PATH_SATURATION, nameHue } from '../pathColors'
import {
  REFERENCE_RAMP_LIGHTNESS,
  REFERENCE_RAMP_SATURATION,
  rampHueAt,
} from '../referenceRampCss'
import { packAbgr, packHsl } from '../renderer/colorBits'
import { schemeColor } from '../walkEncoding'
import { WALK_FAMILIES } from './spec'

import type { ColorScale, NumberScale, Scheme, WalkFamily } from './spec'

export type FieldValue = number | string | undefined

type Rgb = readonly [number, number, number]

const DEPTH_GRADIENT: readonly Rgb[] = [
  [68, 1, 84],
  [59, 82, 139],
  [33, 145, 140],
  [94, 201, 98],
  [253, 231, 37],
]

const RANK_GRADIENT: readonly Rgb[] = [
  [237, 137, 44],
  [158, 42, 122],
]

const LENGTH_GRADIENT: readonly Rgb[] = [
  [220, 50, 50],
  [50, 120, 220],
]

export const UNIFORM_COLOR = '#3498db'
export const MISSING_COLOR = '#a0a0a0'
export const HAIRLINE_PX = 0.5

function sampleGradient(stops: readonly Rgb[], t: number) {
  const pos = Math.max(0, Math.min(1, t)) * (stops.length - 1)
  const i = Math.min(stops.length - 2, Math.floor(pos))
  const f = pos - i
  const a = stops[i]!
  const b = stops[i + 1]!
  return packAbgr(
    Math.round(a[0] + (b[0] - a[0]) * f),
    Math.round(a[1] + (b[1] - a[1]) * f),
    Math.round(a[2] + (b[2] - a[2]) * f),
    255,
  )
}

const isFamily = (scheme: Scheme): scheme is WalkFamily =>
  WALK_FAMILIES.some(family => family === scheme)

interface Ramp {
  at: (t: number) => number
  flat: number
}

function rampOf(scheme: Scheme): Ramp {
  return scheme === 'rainbow'
    ? {
        at: t =>
          packHsl(
            rampHueAt(t),
            REFERENCE_RAMP_SATURATION,
            REFERENCE_RAMP_LIGHTNESS,
          ),
        flat: 0.5,
      }
    : scheme === 'wheel'
      ? { at: t => packHsl(t * 360, 0.75, 0.5), flat: 0 }
      : scheme === 'rank'
        ? { at: t => sampleGradient(RANK_GRADIENT, t), flat: 0 }
        : scheme === 'length'
          ? { at: t => sampleGradient(LENGTH_GRADIENT, t), flat: 0.5 }
          : isFamily(scheme)
            ? { at: t => schemeColor(scheme, t), flat: 0.5 }
            : { at: t => sampleGradient(DEPTH_GRADIENT, t), flat: 0.5 }
}

const hashAbgr = (value: string) =>
  packHsl(nameHue(value), PATH_SATURATION, PATH_LIGHTNESS, 1)

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i
const FUNCTIONAL = /^(rgba?|hsla?)\(\s*([^)]*)\)$/i

function hexAbgr(hex: string) {
  const digits =
    hex.length === 4 ? hex.slice(1).replaceAll(/./g, '$&$&') : hex.slice(1)
  const at = (i: number) => Number.parseInt(digits.slice(i, i + 2), 16)
  return packAbgr(at(0), at(2), at(4), digits.length === 8 ? at(6) : 255)
}

function functionalAbgr(kind: string, args: string) {
  const parts = args.split(/[\s,/]+/).filter(part => part !== '')
  const numbers = parts.map(part => Number.parseFloat(part))
  const alpha = parts[3]?.endsWith('%') ? numbers[3]! / 100 : (numbers[3] ?? 1)
  const valid =
    (parts.length === 3 || parts.length === 4) &&
    numbers.every(n => Number.isFinite(n))
  return !valid
    ? undefined
    : kind.toLowerCase().startsWith('rgb')
      ? packAbgr(
          Math.round(numbers[0]!),
          Math.round(numbers[1]!),
          Math.round(numbers[2]!),
          Math.round(alpha * 255),
        )
      : packHsl(numbers[0]!, numbers[1]! / 100, numbers[2]! / 100, alpha)
}

export function cssAbgr(css: string) {
  const text = css.trim()
  const functional = FUNCTIONAL.exec(text)
  return HEX.test(text)
    ? hexAbgr(text)
    : functional
      ? functionalAbgr(functional[1]!, functional[2]!)
      : undefined
}

export const isCssColor = (css: string) => cssAbgr(css) !== undefined

const colorOr = (css: string | undefined, fallback: string) =>
  cssAbgr(css ?? fallback) ?? cssAbgr(fallback) ?? 0

const schemeName = (scheme: ColorScale['scheme']) =>
  typeof scheme === 'object' ? scheme.name : scheme

const extentOf = (scheme: ColorScale['scheme']) =>
  typeof scheme === 'object' ? scheme.extent : undefined

const curves = {
  linear: (v: number) => v,
  log: Math.log,
  sqrt: Math.sqrt,
}

type Curve = keyof typeof curves

const curveOf = (type: NumberScale['type']): Curve =>
  type === 'log' || type === 'sqrt' ? type : 'linear'

function domainEnds(scale: ColorScale | NumberScale, from: number) {
  const numbers = (scale.domain ?? []).map(Number)
  return {
    lo: scale.domainMin ?? numbers[0] ?? from,
    hi: scale.domainMax ?? numbers.at(-1) ?? 1,
  }
}

function fraction(scale: ColorScale | NumberScale, flat: number, from = 0) {
  const f = curves[curveOf(scale.type)]
  const { lo, hi } = domainEnds(scale, from)
  const mid = scale.domainMid
  const span = (a: number, b: number) => (v: number) =>
    f(b) === f(a) ? flat : (f(v) - f(a)) / (f(b) - f(a))
  const t =
    mid === undefined
      ? span(lo, hi)
      : (v: number) =>
          v < mid ? span(lo, mid)(v) / 2 : 0.5 + span(mid, hi)(v) / 2
  return scale.reverse ? (v: number) => 1 - t(v) : t
}

const thresholdCuts = (domain: ColorScale['domain']) =>
  (domain ?? [])
    .map(Number)
    .filter(cut => Number.isFinite(cut))
    .toSorted((a, b) => a - b)

const binOf = (cuts: readonly number[], v: number) => {
  const bin = cuts.findIndex(cut => v < cut)
  return bin === -1 ? cuts.length : bin
}

const toNumber = (value: FieldValue) =>
  value === undefined || value === '' ? Number.NaN : Number(value)

const keyOf = (value: FieldValue) => String(value)

function ordinalIndex(domain: ColorScale['domain']) {
  const stated = new Map((domain ?? []).map((v, i) => [keyOf(v), i]))
  const met = new Map<string, number>()
  return {
    stated,
    indexOf: (value: FieldValue) => {
      const key = keyOf(value)
      const known = stated.get(key)
      if (known === undefined && !met.has(key)) {
        met.set(key, stated.size + met.size)
      }
      return known ?? met.get(key)!
    },
  }
}

function rangeRamp(range: readonly string[]) {
  const stops = range.map(css => {
    const abgr = colorOr(css, MISSING_COLOR)
    const rgb: Rgb = [abgr & 0xff, (abgr >>> 8) & 0xff, (abgr >>> 16) & 0xff]
    return rgb
  })
  return stops.length === 1
    ? () => colorOr(range[0], MISSING_COLOR)
    : (t: number) => sampleGradient(stops, t)
}

function rampColors(scale: ColorScale) {
  const scheme = schemeName(scale.scheme) ?? 'depth'
  const ramp = rampOf(scheme)
  const extent = extentOf(scale.scheme)
  const along = extent
    ? (t: number) => extent[0] + (extent[1] - extent[0]) * t
    : (t: number) => t
  const ranged = !!scale.range?.length
  return {
    at:
      scale.range && ranged
        ? rangeRamp(scale.range)
        : (t: number) => ramp.at(along(t)),
    flat: ramp.flat,
    pinned:
      scheme === 'rank' && !ranged
        ? (v: number) => (v === 0 ? cssAbgr(UNIFORM_COLOR) : undefined)
        : () => undefined,
  }
}

function ordinalColor(scale: ColorScale) {
  const { stated, indexOf } = ordinalIndex(scale.domain)
  const unknown =
    scale.unknown === undefined
      ? undefined
      : colorOr(scale.unknown, MISSING_COLOR)
  const ramp = rampColors(scale)
  const scheme = schemeName(scale.scheme)
  const count = stated.size
  const byIndex = (i: number, value: FieldValue) =>
    scale.range?.length
      ? colorOr(scale.range[i % scale.range.length], MISSING_COLOR)
      : scheme === 'random'
        ? hashAbgr(keyOf(value))
        : scheme === 'wheel'
          ? ramp.at(count > 0 ? i / count : 0)
          : ramp.at(count > 1 ? i / (count - 1) : 0.5)
  return (value: FieldValue) => {
    const known = stated.has(keyOf(value))
    return !known && unknown !== undefined && count > 0
      ? unknown
      : byIndex(indexOf(value), value)
  }
}

function thresholdColor(scale: ColorScale) {
  const cuts = thresholdCuts(scale.domain)
  const ramp = rampColors(scale)
  const bins = cuts.length + 1
  const colors = Array.from({ length: bins }, (_, i) =>
    scale.range?.[i] === undefined
      ? ramp.at(bins === 1 ? 0 : i / (bins - 1))
      : colorOr(scale.range[i], MISSING_COLOR),
  )
  return (value: FieldValue) => colors[binOf(cuts, toNumber(value))]!
}

function continuousColor(scale: ColorScale) {
  const ramp = rampColors(scale)
  const t = fraction(scale, ramp.flat)
  const memo = new Map<number, number>()
  return (value: FieldValue) => {
    const v = toNumber(value)
    if (!memo.has(v)) {
      memo.set(v, ramp.pinned(v) ?? ramp.at(Math.max(0, Math.min(1, t(v)))))
    }
    return memo.get(v)!
  }
}

// A hue hashed from each value, and `unknown` for a value outside a stated
// domain
function randomColor(scale: ColorScale) {
  const stated = new Set((scale.domain ?? []).map(keyOf))
  const unknown =
    scale.unknown === undefined || stated.size === 0
      ? undefined
      : colorOr(scale.unknown, MISSING_COLOR)
  return (value: FieldValue) =>
    unknown !== undefined && !stated.has(keyOf(value))
      ? unknown
      : hashAbgr(keyOf(value))
}

// A colour scale compiled once to each value's packed abgr. A value the
// field has none for paints `invalid`; under an ordinal scale with a stated
// domain, a value it leaves out paints `unknown`.
export function compileColorScale(scale: ColorScale = {}) {
  const invalid = colorOr(scale.invalid, MISSING_COLOR)
  const type = scale.type ?? 'linear'
  const colorOf =
    schemeName(scale.scheme) === 'random' && !scale.range?.length
      ? randomColor(scale)
      : type === 'ordinal'
        ? ordinalColor(scale)
        : type === 'identity'
          ? (value: FieldValue) => colorOr(keyOf(value), MISSING_COLOR)
          : type === 'threshold'
            ? thresholdColor(scale)
            : continuousColor(scale)
  return (value: FieldValue) =>
    value === undefined ||
    value === '' ||
    (type !== 'ordinal' && type !== 'identity' && Number.isNaN(Number(value)))
      ? invalid
      : colorOf(value)
}

function proportional(scale: NumberScale, width: boolean) {
  const range = scale.range ?? [0, 1]
  const low = range[0] ?? 0
  const high = range.at(-1) ?? low
  const anchored = width && scale.type !== 'log'
  const from = anchored ? 0 : low
  const t = fraction(scale, 0, scale.type === 'log' ? 1 : 0)
  const clamp = scale.clamp ?? true
  return (v: number) => {
    const px = from + (high - from) * t(v)
    const floored = width ? Math.max(low, px) : px
    return clamp
      ? Math.min(Math.max(floored, Math.min(low, high)), Math.max(low, high))
      : floored
  }
}

function compileNumbers(scale: NumberScale, width: boolean) {
  const range = scale.range ?? [0, 1]
  const low = range[0] ?? 0
  const hairline = Math.min(HAIRLINE_PX, low)
  const type = scale.type ?? 'linear'
  const invalid = scale.invalid ?? low
  const { stated, indexOf } = ordinalIndex(scale.domain)
  const cuts = thresholdCuts(scale.domain)
  const continuous = proportional(scale, width)
  const numberOf = (value: FieldValue) => {
    const v = toNumber(value)
    return type === 'ordinal'
      ? !stated.has(keyOf(value)) && scale.unknown !== undefined
        ? scale.unknown
        : (range[indexOf(value) % range.length] ?? low)
      : type === 'identity'
        ? v
        : type === 'threshold'
          ? (range[binOf(cuts, v)] ?? low)
          : width && v <= 0
            ? hairline
            : continuous(v)
  }
  return (value: FieldValue) =>
    value === undefined ||
    value === '' ||
    (type !== 'ordinal' && Number.isNaN(Number(value)))
      ? invalid
      : numberOf(value)
}

// A width scale compiled once to each value's px. Linear and sqrt widths are
// proportional from the domain's low end, which is zero unless stated: the
// domain's top draws at the range's top, nothing draws thinner than the
// range's bottom but a zero, which is a hairline beneath it. A log width
// runs between the range's ends.
export const compileWidthScale = (scale: NumberScale = {}) =>
  compileNumbers(scale, true)

// An opacity or lightness scale compiled once to each value's share, the
// domain's ends drawn at the range's
export const compileUnitScale = (scale: NumberScale = {}) =>
  compileNumbers(scale, false)

export type ColorOf = ReturnType<typeof compileColorScale>
export type NumberOf = ReturnType<typeof compileNumbers>

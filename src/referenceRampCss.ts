// The reference-position ramp runs from hue 0 to REFERENCE_RAMP_MAX_HUE at a
// fixed saturation and lightness. `getNodeColor`, the walk schemes and the CSS
// below all read these numbers, so a key or an overlay matches the canvas.
//
// A linear track can reproduce the ramp exactly from two stated numbers and a
// node's reference midpoint:
// `hsl(min(300,max(0,(mid-start)/span*300)),70%,50%)` in a track's `color`
// slot paints a segment the colour the graph paints its node. The ramp stops at
// 300 rather than wrapping to 360, so the window's ends are red and magenta.
export const REFERENCE_RAMP_MAX_HUE = 300
export const REFERENCE_RAMP_SATURATION = 0.7
export const REFERENCE_RAMP_LIGHTNESS = 0.5

export function rampHueCss(hue: number) {
  return `hsl(${hue}, ${REFERENCE_RAMP_SATURATION * 100}%, ${REFERENCE_RAMP_LIGHTNESS * 100}%)`
}

// the hue at `frac` of the way along the ramp, clamped to its ends
export function rampHueAt(frac: number) {
  return Math.max(0, Math.min(1, frac)) * REFERENCE_RAMP_MAX_HUE
}

// What a position ramp runs over: the hues once along the domain, or, where it
// states a period, from green to violet and back in each `period` bp counted from
// 0, so a base's hue depends on its coordinate alone and the domain says only
// which stretch a key shows
export interface RampDomain {
  start: number
  end: number
  period?: number
}

// The hues a ramp with a period runs between. They keep clear of the gold exons
// are outlined in, which is lost on orange and yellow, and turning back at each
// end leaves no edge where a run starts again, which would read as a mark
const PERIOD_HUES = { from: 100, to: 280 }

// the hue of the base at `bp` of a ramp that runs there and back in `period`
export function periodHue(bp: number, period: number) {
  const along = (((bp % period) + period) % period) / period
  const { from, to } = PERIOD_HUES
  return from + (to - from) * (1 - Math.abs(2 * along - 1))
}

export function rampHue(bp: number, { start, end, period }: RampDomain) {
  return period === undefined
    ? rampHueAt((bp - start) / (end - start))
    : periodHue(bp, period)
}

// how many degrees of hue the ramp runs through from `start` on over `bp`,
// there and back counted alike
const hueRun = (start: number, bp: number, domain: RampDomain) =>
  domain.period === undefined
    ? rampHue(start + bp, domain) - rampHue(start, domain)
    : (bp / domain.period) * 2 * (PERIOD_HUES.to - PERIOD_HUES.from)

// hue degrees one gradient stop spans, since SVG interpolates stops in RGB
const HUE_STOP_DEG = 30

// The most hue one flat piece of a drawn reference span covers, so every
// point of it is within half this of its own position's hue
export const RAMP_PIECE_DEG = 6

// A reference span cut into the flat pieces the ramp paints it in, each
// covering at most RAMP_PIECE_DEG of hue: where each starts and ends, as
// fractions of the span from its start, and `at`, the bp whose colour it takes.
// One piece means the span is painted in one colour, its middle's. Under a
// period the pieces are cut at the same bp whatever span they are cut from
export function rampPieces(
  { start, bp }: { start: number; bp: number },
  domain: RampDomain,
) {
  const count = Math.max(
    1,
    Math.ceil(hueRun(start, bp, domain) / RAMP_PIECE_DEG - 1e-9),
  )
  const step =
    ((domain.period ?? 0) * RAMP_PIECE_DEG) /
    (2 * (PERIOD_HUES.to - PERIOD_HUES.from))
  const first = Math.floor(start / step + 1e-9)
  return step > 0 && count > 1
    ? Array.from(
        { length: Math.ceil((start + bp) / step - 1e-9) - first },
        (_, i) => ({
          from: Math.max(0, ((first + i) * step - start) / bp),
          to: Math.min(1, ((first + i + 1) * step - start) / bp),
          at: (first + i + 0.5) * step,
        }),
      )
    : Array.from({ length: count }, (_, i) => ({
        from: i / count,
        to: (i + 1) / count,
        at: start + (bp * (i + 0.5)) / count,
      }))
}

// The hues a gradient across `bp` of reference paints, evenly spaced along it
// and walked from `to`'s end when reversed. One hue means the span reads flat.
export function rampStops(
  { start, bp, reversed }: { start: number; bp: number; reversed?: boolean },
  domain: RampDomain,
) {
  const hues = hueRun(start, bp, domain)
  if (hues < 1) {
    return [rampHue(start + bp / 2, domain)]
  }
  const n = Math.ceil(hues / HUE_STOP_DEG)
  return Array.from({ length: n + 1 }, (_, i) =>
    rampHue(start + (bp * (reversed ? n - i : i)) / n, domain),
  )
}

export interface RampStop {
  offset: number
  color: string
}

// The hues over a ramp's domain, as the evenly spaced stops of a key's swatch
export function rampGradientStops(domain: RampDomain): RampStop[] {
  const hues = rampStops(
    { start: domain.start, bp: domain.end - domain.start },
    domain,
  )
  return hues.map((hue, i) => ({
    offset: hues.length > 1 ? i / (hues.length - 1) : 0,
    color: rampHueCss(hue),
  }))
}

export const rampGradientCss = (domain: RampDomain) =>
  `linear-gradient(to right, ${rampGradientStops(domain)
    .map(s => `${s.color} ${s.offset * 100}%`)
    .join(', ')})`

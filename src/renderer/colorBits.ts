// A colour is packed as an ABGR u32: red in byte 0, alpha in byte 3, the layout
// a shader reads from a u32 vertex attribute. `>>> 0` keeps an opaque colour
// positive, since alpha's top bit would otherwise set the sign.
export function packAbgr(r: number, g: number, b: number, a: number) {
  return ((a << 24) | (b << 16) | (g << 8) | r) >>> 0
}

export function abgrRed(c: number) {
  return c & 0xff
}

export function abgrGreen(c: number) {
  return (c >>> 8) & 0xff
}

export function abgrBlue(c: number) {
  return (c >>> 16) & 0xff
}

export function abgrAlpha(c: number) {
  return (c >>> 24) & 0xff
}

export function abgrHex(c: number) {
  return `#${[abgrRed(c), abgrGreen(c), abgrBlue(c)].map(v => v.toString(16).padStart(2, '0')).join('')}`
}

export function abgrToCssRgba(c: number) {
  return `rgba(${abgrRed(c)},${abgrGreen(c)},${abgrBlue(c)},${abgrAlpha(c) / 255})`
}

export function normalizedRgbToCssRgba(
  c: readonly [number, number, number],
  alpha: number,
) {
  return `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${alpha})`
}

// how strongly what is off the lifted walks shows
export const FADED_ALPHA = 0.3

// The same colour at a fraction of its alpha, so a faded node reads as the
// same ink through it on any background.
export function fadeAbgr(c: number, alpha: number) {
  return packAbgr(
    abgrRed(c),
    abgrGreen(c),
    abgrBlue(c),
    Math.round(abgrAlpha(c) * alpha),
  )
}

// Lighten a packed color toward white by 1 - 1/factor, leaving alpha alone.
// Mixing keeps the hue, where scaling each channel clamps the largest first
// and turns a green yellow. factor <= 1 returns the color unchanged.
export function brightenAbgr(c: number, factor: number) {
  const t = Math.max(0, 1 - 1 / factor)
  const lift = (v: number) => Math.round(v + (255 - v) * t)
  return packAbgr(
    lift(abgrRed(c)),
    lift(abgrGreen(c)),
    lift(abgrBlue(c)),
    abgrAlpha(c),
  )
}

// `#rrggbb`, opaque
export function hexAbgr(hex: string) {
  const v = Number.parseInt(hex.slice(1), 16)
  return packAbgr((v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff, 255)
}

const linear = (v: number) => {
  const s = v / 255
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}

// WCAG 2's relative luminance and contrast ratio, alpha ignored
export function relativeLuminance(c: number) {
  return (
    0.2126 * linear(abgrRed(c)) +
    0.7152 * linear(abgrGreen(c)) +
    0.0722 * linear(abgrBlue(c))
  )
}

export function contrastRatio(a: number, b: number) {
  const la = relativeLuminance(a)
  const lb = relativeLuminance(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

export function mixAbgr(c: number, to: number, t: number) {
  const mix = (a: number, b: number) => Math.round(a + (b - a) * t)
  return packAbgr(
    mix(abgrRed(c), abgrRed(to)),
    mix(abgrGreen(c), abgrGreen(to)),
    mix(abgrBlue(c), abgrBlue(to)),
    255,
  )
}

export function hslToRgb(
  h: number,
  s: number,
  l: number,
): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = l - c / 2
  let r = 0
  let g = 0
  let b = 0
  if (h < 60) {
    r = c
    g = x
  } else if (h < 120) {
    r = x
    g = c
  } else if (h < 180) {
    g = c
    b = x
  } else if (h < 240) {
    g = x
    b = c
  } else if (h < 300) {
    r = x
    b = c
  } else {
    r = c
    b = x
  }
  return [r + m, g + m, b + m]
}

export function packHsl(h: number, s: number, l: number, a = 1) {
  const [r, g, b] = hslToRgb(h, s, l)
  return packAbgr(
    Math.round(r * 255),
    Math.round(g * 255),
    Math.round(b * 255),
    Math.round(a * 255),
  )
}

// A colour as a host or path palette writes it: #rgb, #rrggbb, rgb(), rgba()
// or hsl(); anything else is undefined
export function cssAbgr(css: string) {
  const text = css.trim().toLowerCase()
  const [a = 0, b = 0, c = 0, alpha = 1] = (text.match(/-?[\d.]+/g) ?? []).map(
    Number,
  )
  return /^#[\da-f]{6}$/.test(text)
    ? hexAbgr(text)
    : /^#[\da-f]{3}$/.test(text)
      ? hexAbgr(text.replace(/[\da-f]/g, d => d + d))
      : text.startsWith('rgb')
        ? packAbgr(a, b, c, Math.round(alpha * 255))
        : text.startsWith('hsl')
          ? packHsl(((a % 360) + 360) % 360, b / 100, c / 100, alpha)
          : undefined
}

// Off-reference segments come off the ramp entirely and paint one flat charcoal.
//
// They used to keep the hue of the reference they replace, paler and softer, on
// the argument that the correspondence is the whole scheme. Two rounds of docs
// review say otherwise: a pale hue is still a hue on the ramp, so an alternative
// allele reads as reference sequence at that position rather than as sequence
// the reference does not have — "non-backbone parts of the bandage graph could
// be coloured in a non-spectrum colouring". Nothing is lost by dropping the hue,
// because in both anchored layouts an allele's x already states which reference
// position it attaches to, and in the force layout its position states nothing
// to begin with.
//
// Every node off the backbone takes it, however far it sits from the reference,
// so the colour states one fact a reader can check: the reference path does not
// visit this node.
const REFERENCE_RAMP_ALT_RGB = [60, 65, 72] as const
export const REFERENCE_RAMP_ALT_COLOR = packAbgr(...REFERENCE_RAMP_ALT_RGB, 255)
export const REFERENCE_RAMP_ALT_CSS = `rgb(${REFERENCE_RAMP_ALT_RGB.join(', ')})`
// A stretch whose nodes a cut didn't load is no sequence on the ramp, no exon
// and no allele off the reference, so it is drawn hollow in an untinted grey
// lighter than the off-reference charcoal
const NOT_LOADED_RGB = [128, 128, 128] as const
const NOT_LOADED_FILL_RGB = [244, 244, 244] as const
export const NOT_LOADED_COLOR = packAbgr(...NOT_LOADED_RGB, 255)
export const NOT_LOADED_CSS = `rgb(${NOT_LOADED_RGB.join(', ')})`
export const NOT_LOADED_FILL_COLOR = packAbgr(...NOT_LOADED_FILL_RGB, 255)
export const NOT_LOADED_FILL_CSS = `rgb(${NOT_LOADED_FILL_RGB.join(', ')})`
export const NOT_LOADED_RIM_PX = 1.5

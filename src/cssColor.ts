import { packAbgr, packHsl } from './renderer/colorBits'

const HEX = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i
const FUNCTIONAL = /^(rgb|hsl)a?\(\s*([^)]*)\)$/i
const AMOUNT = /^([+-]?(?:\d+\.?\d*|\.\d+))(%|deg)?$/

function hexAbgr(hex: string) {
  const digits =
    hex.length <= 5 ? hex.slice(1).replaceAll(/./g, '$&$&') : hex.slice(1)
  const at = (i: number) => Number.parseInt(digits.slice(i, i + 2), 16)
  return packAbgr(at(0), at(2), at(4), digits.length === 8 ? at(6) : 255)
}

const within = (n: number, top: number) => Math.min(Math.max(n, 0), top)

function functionalAbgr(kind: string, args: string) {
  const parts = args.split(/[\s,/]+/).filter(part => part !== '')
  const amounts = parts.flatMap(part => {
    const m = AMOUNT.exec(part)
    return m ? [{ n: Number(m[1]), unit: m[2] ?? '' }] : []
  })
  const [a, b, c, opacity = { n: 1, unit: '' }] = amounts
  const units = [a?.unit, b?.unit, c?.unit].join()
  const alpha = within(opacity.unit === '%' ? opacity.n / 100 : opacity.n, 1)
  const byte = (n: number) =>
    Math.round(within(units === '%,%,%' ? n * 2.55 : n, 255))
  return a === undefined ||
    b === undefined ||
    c === undefined ||
    amounts.length < parts.length ||
    amounts.length > 4 ||
    opacity.unit === 'deg'
    ? undefined
    : kind.toLowerCase() === 'rgb'
      ? units === ',,' || units === '%,%,%'
        ? packAbgr(byte(a.n), byte(b.n), byte(c.n), Math.round(alpha * 255))
        : undefined
      : units === ',%,%' || units === 'deg,%,%'
        ? packHsl(
            ((a.n % 360) + 360) % 360,
            within(b.n, 100) / 100,
            within(c.n, 100) / 100,
            alpha,
          )
        : undefined
}

// A colour as #rgb, #rrggbb, either with alpha, rgb() or hsl(), packed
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

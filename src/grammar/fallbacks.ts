export const FALLBACK_LEVELS = [
  'default',
  'unhonoured',
  'inapplicable',
] as const

export type FallbackLevel = (typeof FALLBACK_LEVELS)[number]

export const FALLBACK_CODES = {
  'color-default': 'default',
  'walk-unmatched': 'unhonoured',
  'walk-ambiguous': 'unhonoured',
  'anchored-by-tags': 'unhonoured',
  'haplotype-unmatched': 'unhonoured',
  'panel-unmatched': 'unhonoured',
  'segment-unmatched': 'unhonoured',
  'site-unmatched': 'unhonoured',
  'pass-unmatched': 'unhonoured',
  'gene-unmatched': 'unhonoured',
  'fold-nothing': 'unhonoured',
  'column-unheld': 'unhonoured',
  'column-shadowed': 'unhonoured',
  'walks-unloaded': 'unhonoured',
  'no-walks': 'unhonoured',
  'no-depth': 'unhonoured',
  'passes-uncounted': 'unhonoured',
  'paths-uncoloured': 'unhonoured',
  'widths-uncounted': 'unhonoured',
  'graph-unfolded': 'unhonoured',
  'mode-unavailable': 'unhonoured',
  'log-from-zero': 'unhonoured',
  'step-undrawn': 'unhonoured',
  'overlaps-ignored': 'unhonoured',
  'mode-inapplicable': 'inapplicable',
  'engine-inapplicable': 'inapplicable',
  'needs-fold': 'inapplicable',
  'needs-field': 'inapplicable',
  'needs-walks': 'inapplicable',
  'needs-pass-color': 'inapplicable',
  'needs-ordinal-scale': 'inapplicable',
  'needs-plain-band': 'inapplicable',
  'needs-reference': 'inapplicable',
  'needs-reference-axis': 'inapplicable',
  'needs-view': 'inapplicable',
  'needs-walk-rows': 'inapplicable',
  'needs-genes': 'inapplicable',
  'needs-domain': 'inapplicable',
  'scale-unread': 'inapplicable',
  'lifted-over': 'inapplicable',
  'key-shared': 'inapplicable',
  'not-shown': 'inapplicable',
  'walk-repeated': 'inapplicable',
  'color-shared': 'inapplicable',
  'host-drawn': 'inapplicable',
  'source-inapplicable': 'inapplicable',
} as const satisfies Record<string, FallbackLevel>

export type FallbackCode = keyof typeof FALLBACK_CODES

// What the graph's file holds that no drawing of it honours, whichever keys
// the spec states: a host may pass the graph beside a spec with no data.url
const OF_THE_FILE: readonly FallbackCode[] = ['overlaps-ignored']

export const isFallbackCode = (code: string): code is FallbackCode =>
  Object.hasOwn(FALLBACK_CODES, code)

// `reason` reads after `path`
export interface Fallback {
  path: string
  code: FallbackCode
  level: FallbackLevel
  stated: unknown
  drew: unknown
  reason: string
}

const isPlain = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isList = (value: unknown): value is readonly unknown[] =>
  Array.isArray(value)

const stepInto = (value: unknown, key: string) =>
  isList(value) ? value[Number(key)] : isPlain(value) ? value[key] : undefined

export const statedAt = (spec: unknown, path: string) =>
  path
    .split(/[.[\]]/)
    .filter(key => key !== '')
    .reduce<unknown>(stepInto, spec)

export function fallbackOf(
  spec: unknown,
  path: string,
  code: FallbackCode,
  reason: string,
  drew: unknown = null,
): Fallback {
  const stated = statedAt(spec, path)
  return {
    path,
    code,
    level:
      stated === undefined && !OF_THE_FILE.includes(code)
        ? 'default'
        : FALLBACK_CODES[code],
    stated: stated ?? null,
    drew,
    reason,
  }
}

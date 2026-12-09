// docs/spec.md's key tables, from the reader's own shapes (specPaths), what
// each key does (descriptions.ts), GRAPH_DEFAULTS and HOST_DRAWN

import { GRAPH_DEFAULTS } from '../../src/grammar/defaults.ts'
import {
  CHANNEL_KEYS,
  FALLBACK_KINDS,
  FIELD_KINDS,
  REQUIRED_WHERE,
  SPEC_KEYS,
  channelOf,
} from '../../src/grammar/descriptions.ts'
import { FALLBACK_CODES, isFallbackCode } from '../../src/grammar/fallbacks.ts'
import { requirementOf, specPaths } from '../../src/grammar/read.ts'
import { HOST_DRAWN } from '../../src/grammar/spec.ts'
import { fieldRows } from './grammarDoc.ts'
import {
  code,
  markdownTable,
  sourceHeader,
  writeBlocks,
} from '@jbrowse/autogen'

import type { SpecPath } from '../../src/grammar/read.ts'

export const GENERATOR = 'scripts/autogen/specDoc.ts'
const FILE = 'docs/spec.md'

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const defaultAt = (path: string) =>
  path.includes('[]')
    ? undefined
    : path
        .split('.')
        .reduce<unknown>(
          (at, key) => (isRecord(at) ? at[key] : undefined),
          GRAPH_DEFAULTS,
        )

const isHost = (path: string) => Object.hasOwn(HOST_DRAWN, path)

const requirement = (p: SpecPath) => {
  const need = requirementOf(p)
  return need === 'never'
    ? ''
    : need === 'always'
      ? 'required'
      : `required ${REQUIRED_WHERE[p.path] ?? 'in one of its shapes'}`
}

const nestedUnder = (p: SpecPath, paths: readonly SpecPath[]) =>
  paths.some(o => o.path.startsWith(`${p.path}[]`))
    ? 'a list of the keys below'
    : paths.some(o => o.path.startsWith(`${p.path}.`))
      ? 'an object of the keys below'
      : undefined

function takes(p: SpecPath, paths: readonly SpecPath[]) {
  const nested = nestedUnder(p, paths)
  const ways = [
    (p.values ?? []).map(v => code(v)).join(', '),
    ...p.wants,
    ...(nested ? [nested] : []),
  ].filter(Boolean)
  return [ways.join(', or '), requirement(p)].filter(Boolean).join('; ')
}

const described = (path: string, description = '') =>
  `${isHost(path) ? '**Host:** ' : ''}${description}`

const shownDefault = (path: string) => {
  const value = defaultAt(path)
  return value === undefined ? '' : code(value)
}

const canBeOff = (p: SpecPath) => p.leaf === 'off'

// a row per key, a channel's own keys standing as one row for the channel
function partRows(paths: readonly SpecPath[]) {
  const rows = new Map<string, SpecPath | undefined>()
  for (const p of paths) {
    const channel = channelOf(p.path)?.channel
    rows.set(channel ?? p.path, channel || canBeOff(p) ? undefined : p)
  }
  const offs = new Set(paths.filter(canBeOff).map(p => p.path))
  return [...rows].map(([path, spec]) => [
    code(path),
    spec
      ? takes(spec, paths)
      : `a channel${offs.has(path) ? ', or `null` for none' : ''}; see [Channels](#channels)`,
    shownDefault(path),
    described(path, SPEC_KEYS[path]),
  ])
}

const groupOf = (path: string) => {
  const head = path.split(/[.[]/)[0] ?? path
  return head === path ? 'Top level' : head
}

// consecutive parts of one key each share a table, headed by their names
function sections(paths: readonly SpecPath[]) {
  const groups = [...Map.groupBy(paths, p => groupOf(p.path))]
  return groups.reduce<
    { names: string[]; members: SpecPath[]; single: boolean }[]
  >((out, [name, members]) => {
    const last = out.at(-1)
    const single = members.length === 1 && name !== 'Top level'
    return last?.single && single
      ? [
          ...out.slice(0, -1),
          {
            names: [...last.names, name],
            members: [...last.members, ...members],
            single,
          },
        ]
      : [...out, { names: [name], members, single }]
  }, [])
}

function keysBlock(paths: readonly SpecPath[]) {
  return [
    sourceHeader({
      what: "the spec reader's shapes, their descriptions and `GRAPH_DEFAULTS`",
      path: 'src/grammar',
      url: 'https://github.com/GMOD/bandage-core/tree/main/src/grammar',
    }),
    ...sections(paths).map(({ names, members }) =>
      [
        `### ${names.map(n => (n === 'Top level' ? n : code(n))).join(', ')}`,
        markdownTable(
          ['Key', 'Takes', 'Default', 'What it does'],
          partRows(members),
        ),
      ].join('\n\n'),
    ),
  ].join('\n\n')
}

function channelMembers(paths: readonly SpecPath[]) {
  return Map.groupBy(
    paths.flatMap(p => {
      const inside = channelOf(p.path)
      return inside ? [{ ...inside, spec: p }] : []
    }),
    member => member.channel,
  )
}

const valuesOf = (p: SpecPath) => (p.values ?? []).map(String).join()

function channelsBlock(paths: readonly SpecPath[]) {
  const members = channelMembers(paths)
  const all = [...members.values()].flat()
  const widest = (key: string) =>
    all
      .filter(m => m.key === key)
      .map(m => valuesOf(m.spec))
      .toSorted((a, b) => b.length - a.length)[0]
  const keysUnder = (
    own: readonly { key: string; spec: SpecPath }[],
    part: string,
  ) =>
    own
      .filter(
        m => m.key.startsWith(`${part}.`) && m.key.split('.').length === 2,
      )
      .map(({ key, spec }) => {
        const name = code(key.slice(part.length + 1))
        return spec.values?.length && valuesOf(spec) !== widest(key)
          ? `${name} (${spec.values.map(v => code(v)).join(', ')})`
          : name
      })
      .join(', ')
  const own = (
    list: readonly { key: string; spec: SpecPath }[],
    key: string,
  ) => {
    const spec = list.find(m => m.key === key)?.spec
    return spec ? takes(spec, []) : ''
  }
  return markdownTable(
    ['Channel', '`field`', '`value`', '`scale`', '`legend`'],
    [...members].map(([channel, list]) => [
      code(channel),
      own(list, 'field'),
      own(list, 'value'),
      keysUnder(list, 'scale'),
      keysUnder(list, 'legend'),
    ]),
  )
}

function channelKeysBlock(paths: readonly SpecPath[]) {
  const all = [...channelMembers(paths).values()].flat()
  const keys = [...new Set(all.map(m => m.key))].toSorted(
    (a, b) =>
      Object.keys(CHANNEL_KEYS).indexOf(a) -
      Object.keys(CHANNEL_KEYS).indexOf(b),
  )
  return markdownTable(
    ['Key', 'Takes', 'What it does'],
    keys.map(key => {
      const specs = all.filter(m => m.key === key).map(m => m.spec)
      const values = [...new Set(specs.flatMap(s => s.values ?? []))]
      const wants = [...new Set(specs.flatMap(s => s.wants))]
      const nested = all.some(m => m.key.startsWith(`${key}.`))
        ? ['an object of the keys below']
        : []
      const need = specs.every(s => requirementOf(s) === 'always')
        ? ['required']
        : []
      return [
        code(key),
        [
          [values.map(v => code(v)).join(', '), ...wants, ...nested]
            .filter(Boolean)
            .join(', or '),
          ...need,
        ].join('; '),
        CHANNEL_KEYS[key] ?? '',
      ]
    }),
  )
}

function outlineValue(p: SpecPath, paths: readonly SpecPath[]) {
  const nested = nestedUnder(p, paths)
  const ways = [
    ...(p.values ?? []).map(v => JSON.stringify(v)),
    ...p.wants,
    ...(nested ? [nested] : []),
  ].join(' | ')
  const need = requirement(p).replaceAll('`', '')
  const value = defaultAt(p.path)
  return `${ways}${need ? ` (${need})` : ''}${value === undefined ? '' : ` = ${JSON.stringify(value)}`}`
}

function outlineBlock(paths: readonly SpecPath[]) {
  const lines: string[] = []
  const opened = new Set<string>()
  for (const p of paths) {
    const inside = channelOf(p.path)
    const path = inside ? inside.channel : p.path
    const parts = path.split('.')
    parts.forEach((part, depth) => {
      const prefix = parts.slice(0, depth + 1).join('.')
      const listOf = prefix.endsWith('[]') ? prefix.slice(0, -2) : undefined
      if (listOf !== undefined && opened.has(listOf)) {
        opened.add(prefix)
      } else if (!opened.has(prefix)) {
        opened.add(prefix)
        const pad = '  '.repeat(depth)
        const value =
          depth < parts.length - 1
            ? ''
            : inside || canBeOff(p)
              ? ` channel${canBeOff(p) ? ' | null' : ''}${defaultAt(path) === undefined ? '' : ` = ${JSON.stringify(defaultAt(path))}`}`
              : ` ${outlineValue(p, paths)}`
        lines.push(`${pad}${part}:${value}`)
      }
    })
  }
  return ['```text', ...lines, '```'].join('\n')
}

export const describedFields = () => fieldRows().filter(row => row.keys !== '')

export const fieldKindOf = (row: { rows: string; name: string }) =>
  `${row.rows}: ${row.name}`

function fieldsBlock() {
  return markdownTable(
    ['Field', 'Keys that take it', 'What it is'],
    describedFields().map(row => [
      row.field,
      row.keys,
      FIELD_KINDS[fieldKindOf(row)] ?? '',
    ]),
  )
}

function fallbacksBlock() {
  return markdownTable(
    ['Code', 'Level', 'What it names'],
    Object.keys(FALLBACK_KINDS).flatMap(kind =>
      isFallbackCode(kind)
        ? [[code(kind), code(FALLBACK_CODES[kind]), FALLBACK_KINDS[kind]]]
        : [],
    ),
  )
}

export function specDocBlocks() {
  const paths = specPaths()
  return [
    { file: FILE, name: 'outline', content: outlineBlock(paths) },
    { file: FILE, name: 'keys', content: keysBlock(paths) },
    { file: FILE, name: 'channels', content: channelsBlock(paths) },
    { file: FILE, name: 'channel keys', content: channelKeysBlock(paths) },
    { file: FILE, name: 'fields', content: fieldsBlock() },
    { file: FILE, name: 'fallbacks', content: fallbacksBlock() },
  ]
}

if (import.meta.main) {
  writeBlocks(specDocBlocks(), GENERATOR)
}

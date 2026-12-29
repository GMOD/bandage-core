import { GRAPH_DEFAULTS } from './defaults'
import {
  PATHS,
  SCALES,
  channelOf,
  drawn,
  fieldsOf,
  fillersOf,
  isPlain,
  readable,
  scenesOf,
  setAt,
  stepsOf,
  variants,
} from './everyKey.fixture.ts'
import { HOST_DRAWN } from './spec'

import type { SpecPath } from './read'

// Every key the reader accepts draws: for some value, beside what it needs to
// mean anything, it changes what core's figure, its tables or its tube map
// draw in one of the scenes below, or it is on HOST_DRAWN. Every value of a
// key's table draws too: apart from each other value of the table, and from
// the key left unset unless it is the default. The paths come from the
// reader's own guards, so a key or value added to the grammar fails here
// until something draws it.

async function drawsSomething(p: SpecPath) {
  for (const [source, scene] of scenesOf(p.path)) {
    for (const { fillers, base, variant } of variants(p)) {
      const after = readable(scene, fillers, variant)
      const drawnAfter = after && (await drawn(source, after))
      if (
        drawnAfter !== undefined &&
        drawnAfter !==
          (await drawn(source, readable(scene, fillers, base) ?? scene))
      ) {
        return true
      }
    }
  }
  return false
}

const SCHEMA_KEY = '$schema'

const hostDrawn = (path: string) =>
  Object.hasOwn(HOST_DRAWN, path) || path === SCHEMA_KEY

test('the host-drawn list names keys the reader accepts, each key alone and no part whole', () => {
  for (const host of Object.keys(HOST_DRAWN)) {
    expect(PATHS.some(p => p.path === host)).toBe(true)
  }
})

test("$schema names the spec's JSON Schema for an editor, which the reader carries and no drawing reads", () => {
  expect(PATHS.some(p => p.path === SCHEMA_KEY)).toBe(true)
  expect(hostDrawn(SCHEMA_KEY)).toBe(true)
  expect(Object.hasOwn(HOST_DRAWN, SCHEMA_KEY)).toBe(false)
})

test.each(PATHS.filter(p => !hostDrawn(p.path)).map(p => [p.path, p] as const))(
  '%s changes what core draws for some value',
  async (_, p) => {
    expect(await drawsSomething(p)).toBe(true)
  },
  300_000,
)

const defaultAt = (path: string) =>
  stepsOf(path).reduce<unknown>(
    (at, step) => (isPlain(at) ? at[step] : undefined),
    GRAPH_DEFAULTS,
  )

// The settings a value of a table is drawn in, each with the value left unset:
// the keys that must stand beside it, and for a channel's scale or legend a
// field of the channel and a scale type
function contextsOf(p: SpecPath) {
  const channel = channelOf(p.path)
  const fields = channel ? fieldsOf(channel) : [undefined]
  const scales = channel && p.path.includes('.scale.') ? SCALES : [undefined]
  const bases = fields.flatMap(field =>
    scales.map(scale => {
      const withField =
        channel && field !== undefined
          ? setAt({}, stepsOf(`${channel}.field`), field)
          : {}
      return channel && scale
        ? setAt(withField, stepsOf(`${channel}.scale`), scale)
        : withField
    }),
  )
  return fillersOf(p).flatMap(fillers => bases.map(base => ({ fillers, base })))
}

// Keys whose default the code states and GRAPH_DEFAULTS does not, which
// would echo it into every resolved spec: each value here draws as unset
const CODE_DEFAULTS: Record<string, readonly unknown[]> = {
  'layout.engine': ['stress'],
  'threads.reversed': ['heads'],
  'threads.mark': ['lane'],
}

const pairKey = (a: number, b: number) => `${a}|${b}`

// The values of a key's table that no scene draws, the pairs no scene draws
// apart, and those not the default that no scene draws apart from the key
// left unset, the search stopping once every one is found
async function valuesApart(p: SpecPath) {
  const values = [...new Set(p.values)]
  const fallback = defaultAt(p.path)
  const unread = new Set(values.map((_, i) => i))
  const together = new Set(
    values.flatMap((_, i) =>
      values.slice(i + 1).map((__, j) => pairKey(i, i + 1 + j)),
    ),
  )
  const inert = new Set(
    values.flatMap((value, i) =>
      value === fallback || CODE_DEFAULTS[p.path]?.includes(value) ? [] : [i],
    ),
  )
  const coRead = new Set<string>()
  const settled = () =>
    unread.size === 0 && together.size === 0 && inert.size === 0
  for (const [source, scene] of scenesOf(p.path)) {
    for (const { fillers, base } of settled() ? [] : contextsOf(p)) {
      const unsetSpec = readable(scene, fillers, base)
      const unset = unsetSpec && (await drawn(source, unsetSpec))
      const byValue = await Promise.all(
        values.map(async value => {
          const spec = readable(
            scene,
            fillers,
            setAt(base, stepsOf(p.path), value),
          )
          return spec && drawn(source, spec)
        }),
      )
      byValue.forEach((drawing, i) => {
        if (drawing !== undefined) {
          unread.delete(i)
          if (unset === undefined || drawing !== unset) {
            inert.delete(i)
          }
          byValue.forEach((other, j) => {
            if (j > i && other !== undefined) {
              coRead.add(pairKey(i, j))
              if (other !== drawing) {
                together.delete(pairKey(i, j))
              }
            }
          })
        }
      })
    }
  }
  const named = (i: number) => String(values[i])
  return {
    unread: [...unread].map(named),
    together: [...together]
      .filter(key => coRead.has(key))
      .map(key =>
        key
          .split('|')
          .map(i => named(Number(i)))
          .join(' and '),
      ),
    inert: [...inert].map(named),
  }
}

const TABLES = PATHS.filter(p => !hostDrawn(p.path) && p.values.length > 0)

test.each(TABLES.map(p => [p.path, p] as const))(
  "%s: each value draws apart from the table's others, and from unset unless it is the default",
  async (_, p) => {
    expect(await valuesApart(p)).toEqual({
      unread: [],
      together: [],
      inert: [],
    })
  },
  600_000,
)

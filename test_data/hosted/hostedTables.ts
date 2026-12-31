import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'

import type { GraphTables } from '../../src/gfa/graphTables'
import type { WalkRunsTables } from '../../src/gfa/walkRuns'

const isTyped = (
  value: unknown,
): value is { typed: string; values: (number | null)[] } =>
  typeof value === 'object' &&
  value !== null &&
  'typed' in value &&
  typeof value.typed === 'string' &&
  'values' in value &&
  Array.isArray(value.values)

const typedArrays: Record<string, (values: number[]) => ArrayLike<number>> = {
  Int32Array: values => Int32Array.from(values),
  Float64Array: values => Float64Array.from(values),
  Uint8Array: values => Uint8Array.from(values),
  Uint32Array: values => Uint32Array.from(values),
}

const revive = (_key: string, value: unknown) => {
  const make = isTyped(value) ? typedArrays[value.typed] : undefined
  return isTyped(value) && make ? make(value.values.map(v => v ?? NaN)) : value
}

const isHosted = (
  value: unknown,
): value is { refName: string; tables: GraphTables } =>
  typeof value === 'object' &&
  value !== null &&
  'refName' in value &&
  typeof value.refName === 'string' &&
  'tables' in value &&
  typeof value.tables === 'object'

/**
 * A cut of the hosted HPRC walk file saved here as `<name>.tables.json.gz`,
 * its typed arrays revived, and the reference sequence it was cut on
 */
export function hostedTables(name: string) {
  const fixture: unknown = JSON.parse(
    gunzipSync(
      readFileSync(join(__dirname, `${name}.tables.json.gz`)),
    ).toString(),
    revive,
  )
  if (!isHosted(fixture)) {
    throw new Error(`${name} holds no refName and tables`)
  }
  return fixture
}

const isRuns = (value: unknown): value is WalkRunsTables =>
  typeof value === 'object' &&
  value !== null &&
  'refName' in value &&
  'walks' in value &&
  'stretches' in value &&
  'reference' in value

/**
 * The runs the hosted HPRC walk file's `getRunsForRange` read of the same
 * window as `<name>.tables.json.gz`, saved here as `<name>.runs.json.gz`.
 * `amylase-whole` and `amylase-changes` are read of the walk file without a
 * `threshold` and with one, and `amylase-totals` of its events file by
 * `getLineRunsForRange`. `myo5a` is of the hosted mouse walk file, at
 * chr9:75,005,952-75,202,560
 */
export function hostedRuns(name: string) {
  const fixture: unknown = JSON.parse(
    gunzipSync(
      readFileSync(join(__dirname, `${name}.runs.json.gz`)),
    ).toString(),
    revive,
  )
  if (!isRuns(fixture)) {
    throw new Error(`${name} holds no runs`)
  }
  return fixture
}

// docs/graph-spec.schema.json, the JSON Schema a spec's `$schema` names:
// the reader's own shapes (specJsonSchema), with what each key does
// (descriptions.ts) and GRAPH_DEFAULTS

import { GRAPH_DEFAULTS } from '../../src/grammar/defaults.ts'
import {
  CHANNEL_KEYS,
  SPEC_KEYS,
  channelOf,
} from '../../src/grammar/descriptions.ts'
import { specJsonSchema } from '../../src/grammar/read.ts'
import { GRAPH_SPEC_SCHEMA, HOST_DRAWN } from '../../src/grammar/spec.ts'
import { formatter, writeFiles } from '@jbrowse/autogen'

import type { JsonSchema } from '../../src/grammar/read.ts'

export const FILE = 'docs/graph-spec.schema.json'

const LEFT_TO_THE_READER = [
  'the syntax of a colour',
  'a region that ends past its start',
  'the order of transform steps',
  'a field that is a column of data.samples or data.nodes',
  'a scale domain that suits its scale type',
  'the two amounts a linear, log or sqrt scale runs between',
  'a walk scheme that suits its field',
  'a list of passes named one way',
]

const isRecord = (value: unknown): value is JsonSchema =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isChannel = (path: string) => /\.encoding\.[A-Za-z]+$/.test(path)

function defaultAt(path: string) {
  const value = path.includes('[]')
    ? undefined
    : path
        .split('.')
        .reduce<unknown>(
          (at, key) => (isRecord(at) ? at[key] : undefined),
          GRAPH_DEFAULTS,
        )
  return channelOf(path) || (isRecord(value) && !isChannel(path))
    ? undefined
    : value
}

function descriptionAt(path: string) {
  const inside = channelOf(path)
  const text = inside ? CHANNEL_KEYS[inside.key] : SPEC_KEYS[path]
  return text === undefined
    ? undefined
    : `${Object.hasOwn(HOST_DRAWN, path) ? '**Host:** ' : ''}${text}`
}

const under = (path: string, key: string) => (path ? `${path}.${key}` : key)

function membersAnnotated(schema: JsonSchema, path: string): JsonSchema {
  const { properties, items, anyOf } = schema
  return {
    ...schema,
    ...(isRecord(properties)
      ? {
          properties: Object.fromEntries(
            Object.entries(properties).map(([key, member]) => [
              key,
              isRecord(member) ? annotated(member, under(path, key)) : member,
            ]),
          ),
        }
      : {}),
    ...(isRecord(items) ? { items: annotated(items, `${path}[]`) } : {}),
    ...(Array.isArray(anyOf)
      ? {
          anyOf: anyOf.map((branch: unknown) =>
            isRecord(branch) ? membersAnnotated(branch, path) : branch,
          ),
        }
      : {}),
  }
}

function annotated(schema: JsonSchema, path: string): JsonSchema {
  const description = descriptionAt(path)
  const value = defaultAt(path)
  return {
    ...(description === undefined ? {} : { description }),
    ...membersAnnotated(schema, path),
    ...(value === undefined ? {} : { default: value }),
  }
}

export function specSchemaFiles() {
  return [
    {
      file: FILE,
      content: JSON.stringify({
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        $id: GRAPH_SPEC_SCHEMA,
        title: 'Graph spec',
        description: `How a genome graph is drawn, as bandage-core's reader takes it (docs/spec.md). Generated from the reader's guards by pnpm autogen: its keys, their types and their enumerated values. The reader also checks ${LEFT_TO_THE_READER.join(', ')}.`,
        ...annotated(specJsonSchema(), ''),
      }),
    },
  ].map(formatter('node_modules/.bin/oxfmt'))
}

if (import.meta.main) {
  writeFiles(specSchemaFiles())
}

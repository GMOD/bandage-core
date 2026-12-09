import { readFileSync } from 'node:fs'

import { FILE, specSchemaFiles } from '../../scripts/autogen/specSchema.ts'
import { requirementOf, specJsonSchema, specPaths } from './read'
import { GRAPH_SPEC_SCHEMA, LAYOUT_TABLES } from './spec.ts'

type Schema = Readonly<Record<string, unknown>>

const isSchema = (value: unknown): value is Schema =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const branchesOf = (schema: Schema): Schema[] =>
  Array.isArray(schema.anyOf)
    ? schema.anyOf.filter(isSchema).flatMap(branchesOf)
    : [schema]

const itemsOf = (schema: Schema) =>
  branchesOf(schema).flatMap(branch =>
    isSchema(branch.items) ? [branch.items] : [],
  )

function schemasAt(schema: Schema, steps: readonly string[]): Schema[] {
  const [step, ...rest] = steps
  return step === undefined
    ? [schema]
    : branchesOf(schema).flatMap(branch => {
        const held = isSchema(branch.properties)
          ? branch.properties[step.replace('[]', '')]
          : undefined
        const members = !isSchema(held)
          ? []
          : step.endsWith('[]')
            ? itemsOf(held)
            : [held]
        return members.flatMap(member => schemasAt(member, rest))
      })
}

test('docs/graph-spec.schema.json shows the reader as it is: run pnpm autogen where it does not', () => {
  expect(FILE).toBe('docs/graph-spec.schema.json')
  for (const { file, content } of specSchemaFiles()) {
    expect(readFileSync(file, 'utf8')).toBe(content)
  }
})

test('the JSON Schema is the one $schema names', () => {
  const [{ content } = { content: '{}' }] = specSchemaFiles()
  expect(JSON.parse(content)).toMatchObject({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: GRAPH_SPEC_SCHEMA,
    title: 'Graph spec',
  })
})

test('the JSON Schema holds every path the reader accepts, and no key beside them', () => {
  const schema = specJsonSchema()
  for (const { path } of specPaths()) {
    expect([path, schemasAt(schema, path.split('.')).length > 0]).toEqual([
      path,
      true,
    ])
  }
  expect(schema.additionalProperties).toBe(false)
})

test("the JSON Schema carries a key's enumerated values, its number bounds, its required keys and a channel's field or value", () => {
  const schema = specJsonSchema()
  const at = (path: string) =>
    schemasAt(schema, path.split('.')).flatMap(branchesOf)
  expect(at('layout.mode')).toEqual([{ enum: LAYOUT_TABLES.mode }])
  expect(at('width')).toEqual([{ type: 'number', exclusiveMinimum: 0 }])
  expect(at('data.context')).toEqual([{ type: 'integer', minimum: 0 }])
  expect(at('nodes.encoding.opacity.value')).toEqual([
    { type: 'number', minimum: 0, maximum: 1 },
  ])
  expect(at('walks[]')[0]?.required).toEqual(['name'])
  expect(at('nodes.encoding.color')[0]?.not).toEqual({
    required: ['field', 'value'],
  })
  expect(at('transform[].threshold')).toEqual([
    { enum: ['auto'] },
    { type: 'number', minimum: 0 },
  ])
})

test('the JSON Schema requires a key where the reader does: always, in one shape of its part, or never, as requirementOf answers for the page', () => {
  const schema = specJsonSchema()
  for (const p of specPaths()) {
    const steps = p.path.split('.')
    const key = steps.at(-1)!.replace('[]', '')
    const shapes = schemasAt(schema, steps.slice(0, -1))
      .flatMap(branchesOf)
      .filter(branch => isSchema(branch.properties))
    const requiring = shapes.filter(
      branch => Array.isArray(branch.required) && branch.required.includes(key),
    )
    const holding = shapes.filter(
      branch => isSchema(branch.properties) && key in branch.properties,
    )
    expect([
      p.path,
      requiring.length === 0
        ? 'never'
        : requiring.length === shapes.length && holding.length === shapes.length
          ? 'always'
          : 'in one shape',
    ]).toEqual([p.path, requirementOf(p)])
  }
})

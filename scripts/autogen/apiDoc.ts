// docs/api.md's tables, from the TSDoc of every export tagged @category: its
// first paragraph, and its parameters' names off the declaration

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

import { markdownTable, sourceHeader, writeBlocks } from '@jbrowse/autogen'
import {
  SyntaxKind,
  getTextOfJSDocComment,
  isArrowFunction,
  isClassDeclaration,
  isExportDeclaration,
  isFunctionDeclaration,
  isIdentifier,
  isJSDoc,
  isNamedExports,
  isVariableStatement,
} from 'typescript/ast'
import { API } from 'typescript/sync'

import type {
  JSDoc,
  NodeArray,
  ParameterDeclaration,
  Statement,
} from 'typescript/ast'

export const GENERATOR = 'scripts/autogen/apiDoc.ts'
const FILE = 'docs/api.md'
const INDEX = 'src/index.ts'

export const CATEGORIES = [
  'Loading a graph',
  'Layouts',
  'Drawing to a canvas',
  'The graph spec',
  'Figures',
  'Haplotypes',
  'Genes and variants',
]

interface Entry {
  category: string
  name: string
  shown: string
  description: string
  module: string
}

const call = (name: string, parameters: NodeArray<ParameterDeclaration>) =>
  `${name}(${parameters.map(p => (isIdentifier(p.name) ? p.name.text : 'options')).join(', ')})`

const isExported = (statement: Statement) =>
  'modifiers' in statement &&
  Array.isArray(statement.modifiers) &&
  statement.modifiers.some(m => m.kind === SyntaxKind.ExportKeyword)

function declared(statement: Statement) {
  return isExportDeclaration(statement) &&
    statement.exportClause &&
    isNamedExports(statement.exportClause)
    ? statement.exportClause.elements.map(e => ({
        name: e.name.text,
        shown: e.name.text,
      }))
    : !isExported(statement)
      ? []
      : isFunctionDeclaration(statement) && statement.name
        ? [
            {
              name: statement.name.text,
              shown: call(statement.name.text, statement.parameters),
            },
          ]
        : isClassDeclaration(statement) && statement.name
          ? [{ name: statement.name.text, shown: statement.name.text }]
          : isVariableStatement(statement)
            ? statement.declarationList.declarations.flatMap(d =>
                isIdentifier(d.name)
                  ? [
                      {
                        name: d.name.text,
                        shown:
                          d.initializer && isArrowFunction(d.initializer)
                            ? call(d.name.text, d.initializer.parameters)
                            : d.name.text,
                      },
                    ]
                  : [],
              )
            : []
}

const categoryOf = (doc: JSDoc) =>
  getTextOfJSDocComment(
    doc.tags?.find(tag => tag.tagName.text === 'category')?.comment,
  )?.trim()

const firstParagraph = (doc: JSDoc) =>
  (getTextOfJSDocComment(doc.comment) ?? '')
    .split(/\n\s*\n/)[0]
    ?.replaceAll(/\s+/g, ' ')
    .trim() ?? ''

function entriesOf(api: API, file: string) {
  const lease = api.createSourceFileFromFile(file)
  const entries = lease.sourceFile.statements.flatMap(statement => {
    const doc = statement.jsDoc?.filter(isJSDoc).at(-1)
    const category = doc ? categoryOf(doc) : undefined
    return doc && category
      ? declared(statement).map(({ name, shown }) => ({
          category,
          name,
          shown,
          description: firstParagraph(doc),
          module: file.replace(/^src\//, '').replace(/\.ts$/, ''),
        }))
      : []
  })
  lease.dispose()
  return entries
}

function indexNames(api: API) {
  const lease = api.createSourceFileFromFile(INDEX)
  const names = lease.sourceFile.statements.flatMap(statement =>
    isExportDeclaration(statement) &&
    !statement.isTypeOnly &&
    statement.exportClause &&
    isNamedExports(statement.exportClause)
      ? statement.exportClause.elements.map(e => e.name.text)
      : [],
  )
  lease.dispose()
  return names
}

export function apiEntries() {
  const files = execFileSync('git', ['ls-files', 'src/*.ts'], {
    encoding: 'utf8',
  })
    .split('\n')
    .filter(
      file =>
        file.endsWith('.ts') &&
        !file.endsWith('.test.ts') &&
        readFileSync(file, 'utf8').includes('@category'),
    )
  const api = new API({ cwd: process.cwd() })
  const order = indexNames(api)
  const entries: Entry[] = files.flatMap(file => entriesOf(api, file))
  api.close()
  const rank = (e: Entry) =>
    order.includes(e.name) ? order.indexOf(e.name) : order.length
  return {
    order,
    entries: entries.toSorted(
      (a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name),
    ),
  }
}

export function apiDocBlocks() {
  const { order, entries } = apiEntries()
  const unknown = entries.filter(e => !CATEGORIES.includes(e.category))
  if (unknown.length > 0) {
    throw new Error(
      `@category not in CATEGORIES: ${unknown.map(e => `${e.name} (${e.category})`).join(', ')}`,
    )
  }
  return CATEGORIES.map((category, i) => ({
    file: FILE,
    name: category,
    content: [
      ...(i === 0
        ? [
            sourceHeader({
              what: 'the TSDoc of each export tagged `@category`',
              path: 'src',
              url: 'https://github.com/GMOD/bandage-core/tree/main/src',
            }),
          ]
        : []),
      markdownTable(
        ['Export', 'What it does'],
        entries
          .filter(e => e.category === category)
          .map(e => [
            `\`${e.shown}\`${order.includes(e.name) ? '' : ` (\`${e.module}\`)`}`,
            e.description,
          ]),
      ),
    ].join('\n\n'),
  }))
}

if (import.meta.main) {
  writeBlocks(apiDocBlocks(), GENERATOR)
}

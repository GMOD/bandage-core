import { staleFiles } from '@jbrowse/autogen'

import {
  GENERATOR,
  describedFields,
  fieldKindOf,
  specDocBlocks,
} from '../../scripts/autogen/specDoc.ts'
import { FIELD_KINDS } from './descriptions.ts'

test('docs/spec.md shows the reader as it is: run pnpm autogen where it does not', () => {
  expect(staleFiles(specDocBlocks(), GENERATOR)).toEqual([])
})

test('every field a key takes is described, and nothing else', () => {
  expect(Object.keys(FIELD_KINDS).toSorted()).toEqual(
    describedFields().map(fieldKindOf).toSorted(),
  )
})

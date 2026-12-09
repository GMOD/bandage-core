import {
  CHANNEL_KEYS,
  REQUIRED_WHERE,
  SPEC_KEYS,
  channelOf,
} from './descriptions'
import { requirementOf, specPaths } from './read'

const paths = specPaths().map(p => p.path)
const sorted = (keys: Iterable<string>) => [...new Set(keys)].toSorted()

test('every key the reader accepts, and each channel, is described, and nothing else', () => {
  expect(sorted(Object.keys(SPEC_KEYS))).toEqual(
    sorted(paths.map(path => channelOf(path)?.channel ?? path)),
  )
})

test('every key a channel takes is described once, for every channel', () => {
  expect(sorted(Object.keys(CHANNEL_KEYS))).toEqual(
    sorted(paths.flatMap(path => channelOf(path)?.key ?? [])),
  )
})

test('every key required in one shape of several says where', () => {
  expect(sorted(Object.keys(REQUIRED_WHERE))).toEqual(
    sorted(
      specPaths()
        .filter(p => requirementOf(p) === 'in one shape')
        .map(p => p.path),
    ),
  )
})

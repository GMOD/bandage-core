import { disjointSets } from './disjointSets'

test('joined keys share a set and a key never joined is its own', () => {
  const { find, join } = disjointSets<string>()
  expect(join('a', 'b')).toBe(true)
  expect(join('c', 'd')).toBe(true)
  expect(join('b', 'a')).toBe(false)
  expect(find('a')).toBe(find('b'))
  expect(find('a')).not.toBe(find('c'))
  expect(join('a', 'd')).toBe(true)
  expect(join('c', 'b')).toBe(false)
  expect(find('e')).toBe('e')
})

test('the sets are the ones a scan of the joins so far gives, in any order of joins', () => {
  let seed = 3
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31
  for (let t = 0; t < 50; t++) {
    const n = 2 + Math.floor(rand() * 40)
    const { find, join } = disjointSets<number>()
    const label = Array.from({ length: n }, (_, i) => i)
    for (let k = 0; k < n; k++) {
      const [a, b] = [Math.floor(rand() * n), Math.floor(rand() * n)]
      const [la, lb] = [label[a]!, label[b]!]
      expect(join(a, b)).toBe(la !== lb)
      label.forEach((l, i) => {
        label[i] = l === la ? lb : l
      })
      for (let i = 0; i < n; i++) {
        expect(find(i) === find(a)).toBe(label[i] === label[a])
      }
    }
  }
})

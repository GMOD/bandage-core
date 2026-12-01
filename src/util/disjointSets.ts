// Sets of keys that `join` merges, `find` naming each set by one of its keys,
// and a key never joined a set of its own. Halving each path walked and
// hanging the smaller set under the larger keep both near constant time
// whatever order the joins come in.
export function disjointSets<K>() {
  const parent = new Map<K, K>()
  const size = new Map<K, number>()
  const find = (key: K) => {
    let at = key
    let up = parent.get(at)
    while (up !== undefined) {
      const above = parent.get(up)
      if (above !== undefined) {
        parent.set(at, above)
      }
      at = above ?? up
      up = parent.get(at)
    }
    return at
  }
  // whether `a` and `b` were in different sets
  const join = (a: K, b: K) => {
    const [ra, rb] = [find(a), find(b)]
    if (ra !== rb) {
      const [small, large] =
        (size.get(ra) ?? 1) < (size.get(rb) ?? 1) ? [ra, rb] : [rb, ra]
      parent.set(small, large)
      size.set(large, (size.get(large) ?? 1) + (size.get(small) ?? 1))
    }
    return ra !== rb
  }
  return { find, join }
}

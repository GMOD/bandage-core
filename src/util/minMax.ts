export function minOf(values: Iterable<number>) {
  let min = Infinity
  for (const value of values) {
    min = Math.min(min, value)
  }
  return min
}

export function maxOf(values: Iterable<number>) {
  let max = -Infinity
  for (const value of values) {
    max = Math.max(max, value)
  }
  return max
}

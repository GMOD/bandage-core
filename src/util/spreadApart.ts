// The positions nearest `target`, least squares, that keep each `gap` between a
// position and the one before it, `target` in order. Less the running sum of
// the gaps the constraint is only that positions never decrease, so this is
// isotonic regression: pool adjacent violators. No first position is under `min`
// and no last one over `max`, where both can hold: less the gaps those bound every
// position alike, so the nearest is the same regression clamped.
export function spreadApart(
  target: readonly number[],
  gap: readonly number[],
  min = -Infinity,
  max = Infinity,
) {
  const offset: number[] = []
  let sum = 0
  for (const g of gap) {
    sum += g
    offset.push(sum)
  }
  const blocks: { mean: number; n: number }[] = []
  target.forEach((t, k) => {
    let block = { mean: t - offset[k]!, n: 1 }
    let last = blocks.at(-1)
    while (last && last.mean >= block.mean) {
      blocks.pop()
      const n = last.n + block.n
      block = { mean: (last.mean * last.n + block.mean * block.n) / n, n }
      last = blocks.at(-1)
    }
    blocks.push(block)
  })
  return blocks
    .flatMap(b => Array<number>(b.n).fill(b.mean))
    .map(
      (q, k) =>
        Math.max(min - (offset[0] ?? 0), Math.min(max - sum, q)) + offset[k]!,
    )
}

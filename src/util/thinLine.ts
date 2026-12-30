import { distanceToSegment } from './geometry'

import type { NodeSegment } from '../types'

// A line without the points it can lose and still pass within `off` of every one
// of them (Douglas-Peucker). Its first and last pieces stay as they are, since
// the links that meet it leave the way they head
export function thinLine(line: NodeSegment[], off: number) {
  if (line.length <= 4) {
    return line
  }
  const last = line.length - 2
  const kept = new Set([0, 1, last, last + 1])
  const spans: [number, number][] = [[1, last]]
  for (let span = spans.pop(); span; span = spans.pop()) {
    const [from, to] = span
    const [a, b] = [line[from]!, line[to]!]
    let far = off
    let at = 0
    for (let i = from + 1; i < to; i++) {
      const p = line[i]!
      const away = distanceToSegment(p.x, p.y, a.x, a.y, b.x, b.y)
      if (away > far) {
        far = away
        at = i
      }
    }
    if (at > 0) {
      kept.add(at)
      spans.push([from, at], [at, to])
    }
  }
  return line.filter((_, i) => kept.has(i))
}

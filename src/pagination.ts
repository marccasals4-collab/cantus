// Allocate complete systems to pages. Prefer fewer pages, then balance their fill.
export function paginate(heights: number[], first: number, later: number, gap: number) {
  const size = heights.length
  const cost = Array<number>(size + 1).fill(Infinity),
    next = Array<number>(size)
  cost[size] = 0
  for (let i = size - 1; i >= 0; i--) {
    const available = i ? later : first
    let used = 0
    for (let j = i; j < size; j++) {
      used += heights[j] + (j === i ? 0 : gap)
      if (j > i && used > available) break
      const spare = Math.max(0, 1 - used / available)
      const penalty = 100 + spare * spare * (j === size - 1 ? 0.65 : 1) + cost[j + 1]
      if (penalty < cost[i]) {
        cost[i] = penalty
        next[i] = j + 1
      }
    }
  }
  const ends: number[] = []
  for (let i = 0; i < size; i = next[i]) ends.push(next[i])
  return ends
}

export type Direction = -1 | 1
export const pedal = (key: string): Direction | 0 => {
  if (['ArrowDown', 'ArrowRight', 'PageDown', ' ', 'MediaTrackNext'].includes(key)) return 1
  if (['ArrowUp', 'ArrowLeft', 'PageUp', 'Backspace', 'MediaTrackPrevious'].includes(key)) return -1
  return 0
}

export function targetPage(page: number, count: number, spread: boolean, direction: Direction) {
  const step = spread ? 2 : 1
  const next = Math.floor(page / step) * step + step * direction
  return next < 0 || next >= count ? null : next
}

export function tapZone(x: number): Direction | 0 {
  return x < 0.30 ? -1 : x > 0.60 ? 1 : 0
}

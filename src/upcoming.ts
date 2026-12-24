import type { Mass } from './music.ts'

/** The first celebration with songs from today on. */
export function nextMass(masses: Mass[], today: string) {
  return masses.filter((m) => m.slots.length && m.date >= today)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))[0]
}

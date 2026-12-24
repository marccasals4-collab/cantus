import { uid, type Mass, type Slot, type Song } from './music.ts'

// Templates and moments without a song travel inside the list of masses. Slots keep
// pointing only to existing songs, so the server and the earlier versions of Cantus
// accept the file, keep the additional fields and join them like any other mass.
export type Gap = { id: string; moment: string; note: string; at: number }

/** Always in the past: no version proposes a template as the next celebration. */
export const templateDate = '2000-01-01'
export const usual = [
  'Entrada', 'Acte penitencial', 'Glòria', 'Salm', 'Al·leluia', 'Ofertori',
  'Sant', 'Anyell de Déu', 'Comunió', 'Final',
]
/** Sung with the same music most Sundays. Suggested as fixed songs of a template. */
export const ordinary = [
  'Aspersió', 'Acte penitencial', 'Glòria', 'Credo', 'Prefaci', 'Sant', 'Anamnesi', 'Doxologia',
  'Amén', 'Pare nostre', 'Embolisme', 'Anyell de Déu',
]

export const celebrations = (masses: Mass[]) => masses.filter((m) => !m.template)
export const templates = (masses: Mass[]) => masses.filter((m) => m.template)

export function validGaps(gaps: unknown) {
  return gaps === undefined || (Array.isArray(gaps) && gaps.every((g) => g &&
    [g.id, g.moment, g.note].every((v) => typeof v === 'string') && Number.isInteger(g.at) && g.at >= 0))
}

/** Every moment in order. Those still to be chosen have an empty songId. */
export function rowsOf(mass: Mass): Slot[] {
  const gaps = (mass.gaps ?? []).map(({ at, ...g }) => ({ at, row: { ...g, songId: '' } }))
  const rows: Slot[] = []
  for (let i = 0; i <= mass.slots.length; i++) {
    for (const g of gaps) if (g.at === i || (i === mass.slots.length && g.at > i)) rows.push(g.row)
    if (i < mass.slots.length) rows.push(mass.slots[i])
  }
  return rows
}

export function withRows(mass: Mass, rows: Slot[]): Mass {
  const { gaps: _, ...rest } = mass
  const slots: Slot[] = [], gaps: Gap[] = []
  for (const row of rows)
    if (row.songId) slots.push(row)
    else gaps.push({ id: row.id, moment: row.moment, note: row.note, at: slots.length })
  return { ...rest, slots, ...(gaps.length ? { gaps } : {}) }
}

export const blankRow = (moment: string): Slot => ({ id: uid(), moment, songId: '', note: '' })

/** A new mass, or a new template, with its own identifiers. */
export function copyMass(mass: Mass, changes: Partial<Mass>): Mass {
  return withRows({ ...mass, id: uid(), ...changes }, rowsOf(mass).map((r) => ({ ...r, id: uid() })))
}

export function usualTemplate(name = 'Missa dominical'): Mass {
  return withRows({ id: uid(), name, date: templateDate, template: true, slots: [] }, usual.map(blankRow))
}

export function massFrom(template: Mass | undefined, name: string, date: string): Mass {
  if (!template) return { id: uid(), name, date, slots: [] }
  const { template: _, ...mass } = copyMass(template, { name, date })
  return mass
}

/** The moments of a mass. Only the chosen rows keep their song and directions. */
export function templateFrom(mass: Mass, name: string, keep: Set<string>): Mass {
  return withRows(
    { id: uid(), name, date: templateDate, template: true, slots: [] },
    rowsOf(mass).map((r) => (keep.has(r.id) ? { ...r, id: uid() } : blankRow(r.moment))),
  )
}

/** Puts a song in its empty moment, or at the end when there is none. */
export function placeSong(mass: Mass, song: Song): Mass {
  const rows = rowsOf(mass)
  const own = rows.findIndex((r) => !r.songId && r.moment === song.moment)
  const i = own >= 0 ? own : rows.findIndex((r) => !r.songId && song.also?.includes(r.moment))
  if (i >= 0) rows[i] = { ...rows[i], songId: song.id }
  else rows.push({ id: uid(), songId: song.id, moment: song.moment, note: '' })
  return withRows(mass, rows)
}

/** A deleted song leaves its moment empty in the templates. */
export function withoutSong(mass: Mass, songId: string): Mass {
  if (!mass.slots.some((s) => s.songId === songId)) return mass
  const rows = rowsOf(mass)
  return withRows(mass, mass.template
    ? rows.map((r) => (r.songId === songId ? blankRow(r.moment) : r))
    : rows.filter((r) => r.songId !== songId))
}

/** Songs for a moment first, then the others. */
export function songsFor(songs: Song[], moment: string) {
  const fits = (s: Song) => s.moment === moment || !!s.also?.includes(moment)
  return { fitting: songs.filter(fits), others: songs.filter((s) => !fits(s)) }
}

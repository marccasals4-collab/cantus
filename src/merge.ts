import type { Library, Mass, Song } from './music.ts'

// Song objects are never modified in place, so their fingerprint can be kept.
const known = new WeakMap<object, string>()
const ordered = (_: string, v: unknown) =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
    : v
async function digest(file: Blob) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))
  return Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('')
}
async function print(row: Song | Mass) {
  let result = known.get(row)
  if (result === undefined) {
    // A restored library stores false or '' where a new song has no attachment.
    const { pdf, audio, ...rest } = row as Song
    result = JSON.stringify([rest, pdf ? await digest(pdf) : '', audio ? await digest(audio) : ''], ordered)
    known.set(row, result)
  }
  return result
}

type Row = Song | Mass
async function combine<T extends Row>(base: T[], mine: T[], theirs: T[]) {
  const index = async (rows: T[]) => {
    const map = new Map<string, { row: T; print: string }>()
    for (const row of rows) map.set(row.id, { row, print: await print(row) })
    return map
  }
  const [b, m, t] = [await index(base), await index(mine), await index(theirs)]
  const clashes: T[] = []
  const pick = (id: string) => {
    const [was, own, other] = [b.get(id), m.get(id), t.get(id)]
    if (own?.print === other?.print || own?.print === was?.print) return other?.row
    if (other?.print === was?.print) return own?.row
    clashes.push((own ?? other)!.row)
  }
  const rows: T[] = []
  // New entries are always placed first. Otherwise keep the shared order.
  for (const id of m.keys()) if (!t.has(id)) { const row = pick(id); if (row) rows.push(row) }
  for (const id of t.keys()) { const row = pick(id); if (row) rows.push(row) }
  return { rows, clashes }
}

export async function sameLibrary(a: Library, b: Library) {
  const list = async (rows: Row[]) => (await Promise.all(rows.map(print))).join('\n')
  return (await list(a.songs)) === (await list(b.songs)) && (await list(a.masses)) === (await list(b.masses))
}

/** Joins edits of different songs and masses. The same entry changed twice is never guessed. */
export async function merge(base: Library, mine: Library, theirs: Library) {
  const songs = await combine(base.songs, mine.songs, theirs.songs)
  const masses = await combine(base.masses, mine.masses, theirs.masses)
  const ids = new Set(songs.rows.map((s) => s.id))
  // One device removed a song while the other one was adding it to a mass.
  const orphans = masses.rows.filter((m) => m.slots.some((s) => !ids.has(s.songId)))
  const conflicts = [...new Set([
    ...songs.clashes.map((s) => s.title),
    ...[...masses.clashes, ...orphans].map((m) => m.name),
  ])]
  return { data: { ...mine, songs: songs.rows, masses: masses.rows } as Library, conflicts }
}

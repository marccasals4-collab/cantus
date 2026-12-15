import { strFromU8, unzipSync } from 'fflate'
import { fromXML, moments, seasons, type Song } from './music.ts'

type IndexEntry = {
  path: string
  sha256?: string
  title?: string
  ref?: string
  author?: string
  notes?: string
  art?: number
  moment?: string
  season?: string
  collection?: string
  forces?: string
  keywords?: string
  also?: string[]
  times?: string[]
}

export function validLabels(row: Partial<IndexEntry>) {
  const valid = (tags: unknown, allowed: string[]) =>
    tags === undefined || (Array.isArray(tags) && tags.every((t) => allowed.includes(t)))
  return (
    [row.title, row.ref, row.author, row.notes, row.collection, row.forces, row.keywords].every(
      (v) => v === undefined || typeof v === 'string',
    ) &&
    valid(row.also, moments) &&
    valid(row.times, seasons)
  )
}

// A ZIP adds scores only. It never replaces existing songs or Mass plans.
export async function readCollection(file: File, known: Set<string>, progress: (text: string) => void) {
  if (file.size > 80e6) throw Error('El ZIP supera els 80 MB.')
  let total = 0
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: ({ name, originalSize }) => {
      if (name.includes('__MACOSX/') || name.split('/').pop()?.startsWith('._')) return false
      if (!/\.(musicxml|xml)$/i.test(name) && name !== 'repertori.json')
        return false
      total += originalSize
      if (originalSize > 20e6 || total > 100e6 || name.split('/').includes('..'))
        throw Error('Arxiu no admès o massa gran.')
      return true
    },
  })
  let rows: IndexEntry[] = Object.keys(files)
    .filter((name) => /\.(musicxml|xml)$/i.test(name))
    .map((path) => ({ path }))
  if (files['repertori.json']) {
    const index = JSON.parse(strFromU8(files['repertori.json']))
    if (index.version !== 1 || !Array.isArray(index.scores) || index.scores.length !== rows.length)
      throw Error('L’índex del repertori és incomplet.')
    rows = index.scores
  }
  if (!rows.length) throw Error('El ZIP ha de contenir partitures MusicXML o XML.')
  const list: Song[] = []
  const paths = new Set<string>()
  const seen = new Set(known)
  for (const [i, row] of rows.entries()) {
    if (i % 5 === 0) {
      progress('Important les partitures · ' + (i + 1) + ' / ' + rows.length)
      await new Promise((ok) => setTimeout(ok, 0))
    }
    const path = row.path
    if (
      typeof path !== 'string' ||
      !/\.(musicxml|xml)$/i.test(path) ||
      paths.has(path) ||
      !files[path] ||
      !validLabels(row)
    )
      throw Error('L’índex conté una entrada no vàlida.')
    paths.add(path)
    const bytes = files[path]
    if (row.sha256) {
      const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource)
      const hash = Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, '0')).join('')
      if (hash !== row.sha256) throw Error('El fitxer ha canviat respecte a l’índex · ' + path)
    }
    const xml = strFromU8(bytes)
    if (seen.has(xml)) continue
    const song = fromXML(
      xml,
      path
        .split('/')
        .pop()!
        .replace(/\.[^.]+$/, ''),
    )
    for (const key of ['title', 'ref', 'notes', 'author', 'collection', 'forces', 'keywords'] as const) {
      const value = row[key]?.trim()
      if (value) song[key] = value
    }
    if (row.moment && moments.includes(row.moment)) song.moment = row.moment
    if (row.season && seasons.includes(row.season)) song.season = row.season
    if (row.art !== undefined && Number.isInteger(row.art) && row.art >= 0 && row.art < 8) song.art = row.art
    song.also = row.also
    song.times = row.times
    list.push(song)
    seen.add(xml)
  }
  return { list, skipped: rows.length - list.length }
}

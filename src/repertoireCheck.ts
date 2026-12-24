import identifiers from './reviewed.json' with { type: 'json' }
import type { Song } from './music'

// The app ships fingerprints only. No score, title or access token leaves the device.
const reviewed = new Map(identifiers.flatMap((row, i) => row.map(hash => [hash, i] as const)))

export async function inspectScores(songs: Pick<Song,'title'|'xml'|'ref'>[]) {
  const found = new Set<number>()
  const different: string[] = [], repeated: string[] = []
  const encoder = new TextEncoder()
  for (const song of songs) {
    if (!song.xml) continue
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(song.xml)))
    const key = Array.from(hash, b => b.toString(16).padStart(2,'0')).join('')
    const index = reviewed.get(key)
    const name = [song.ref, song.title].filter(Boolean).join(' · ')
    if (index === undefined) different.push(name)
    else if (found.has(index)) repeated.push(name)
    else found.add(index)
  }
  const missing = identifiers.flatMap((_,i) => found.has(i) ? [] : [i+1])
  return {count: found.size, total: identifiers.length, missing, different, repeated}
}

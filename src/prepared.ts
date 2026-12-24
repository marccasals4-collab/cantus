import { useEffect, useRef, useState } from 'react'
import { keepsCopy } from './repository'
import { discard, names, seal, unseal } from './vault'
import type { Mass, Song } from './music'

// The bundle name changes with every release, so an updated engraver never
// shows sheets laid out by an older one.
const release = 'sheet/' + import.meta.url.split('/').pop()!.replace(/\?.*/, '') + '/'
const limit = 150

async function sheetId(song: Song, chords: boolean) {
  const source = JSON.stringify([song.xml, song.title, song.ref, song.author, song.shift, chords])
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source)))
  return release + Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** The A4 pages of a song. Engraves them only the first time. */
export async function sheetFile(song: Song, chords: boolean): Promise<Blob> {
  if (!song.xml) return song.pdf!
  const id = await sheetId(song, chords)
  const saved = await unseal(id).catch(() => null)
  if (saved) return saved
  const file = await (await import('./scorePDF')).scorePDF(song, chords)
  // A full disk must not prevent reading.
  if (keepsCopy()) await seal(id, file).catch(() => {})
  return file
}

async function prune(needed: Set<string>) {
  const all = await names('sheet/')
  const old = all.filter((id) => !id.startsWith(release))
  const spare = all.filter((id) => id.startsWith(release) && !needed.has(id))
  const excess = Math.max(0, all.length - old.length - limit)
  for (const id of [...old, ...spare.slice(0, excess)]) await discard(id)
}

export type Preparation = { done: number; total: number; failed: string[] }

/** Lays out a whole mass while nobody is touching the screen. */
export function usePreparation(mass: Mass | undefined, songs: Song[], paused: boolean): Preparation | undefined {
  const [state, show] = useState<Preparation & { id: string }>()
  const stopped = useRef(paused)
  stopped.current = paused
  const wanted = mass ? [...new Set(mass.slots.map((s) => songs.find((x) => x.id === s.songId)))]
    .filter((s): s is Song => !!s) : []
  const latest = useRef(wanted)
  latest.current = wanted
  // Songs are replaced when edited, so their order here identifies the work.
  const serial = useRef({ songs: [] as Song[], n: 0 })
  if (wanted.length !== serial.current.songs.length || wanted.some((s, i) => s !== serial.current.songs[i]))
    serial.current = { songs: wanted, n: serial.current.n + 1 }
  const id = mass ? mass.id + '/' + serial.current.n : ''
  useEffect(() => {
    if (!keepsCopy() || !id || paused) return
    let cancelled = false
    let touched = Date.now()
    const touch = () => { touched = Date.now() }
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel']
    for (const e of events) window.addEventListener(e, touch, { passive: true, capture: true })
    async function quiet() {
      while (!cancelled && Date.now() - touched < 1500) await new Promise((ok) => setTimeout(ok, 250))
      return !cancelled && !stopped.current
    }
    async function run() {
      const list = latest.current
      const scores = list.filter((s) => s.xml || s.pdf)
      const result = { id, done: 0, total: scores.length, failed: [] as string[] }
      const saved = new Set(await names('sheet/'))
      const needed = new Set<string>()
      const missing: Song[] = []
      for (const s of scores) {
        const key = s.xml ? await sheetId(s, true) : ''
        if (key) needed.add(key)
        if (!key || saved.has(key)) result.done++
        else missing.push(s)
      }
      if (cancelled) return
      show({ ...result })
      for (const s of missing) {
        if (!(await quiet())) return
        try {
          await sheetFile(s, true)
          if (!(await names('sheet/')).includes(await sheetId(s, true))) throw Error()
          result.done++
        } catch { result.failed.push(s.title) }
        if (cancelled) return
        show({ ...result, failed: [...result.failed] })
      }
      await prune(needed)
    }
    void run().catch(() => {})
    return () => {
      cancelled = true
      for (const e of events) window.removeEventListener(e, touch, { capture: true })
    }
  }, [id, paused])
  return state?.id === id ? state : undefined
}

export function preparationText(p: Preparation | undefined) {
  if (!p) return ''
  if (p.failed.length) return 'No s’ha pogut preparar: ' + p.failed.join(', ')
  return p.done === p.total ? 'A punt sense connexió' : 'Preparant ' + (p.done + 1) + ' de ' + p.total + '…'
}

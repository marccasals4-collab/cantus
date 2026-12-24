import { useEffect, useRef, useState } from 'react'
import { ChevronDown, FileDown, RotateCcw } from 'lucide-react'
import type { Mass, Song } from './music'
import { lyricsOf, type Lyrics } from './lyrics'
import { sheetSizes, type SheetSize } from './sheetPDF'
import { download } from './store'
import { Modal, Select } from './ui'

const parse = (xml: string) => new DOMParser().parseFromString(xml, 'application/xml')

/** The words of the whole mass, to be checked once and then printed for the assembly. */
export function AssemblySheet({ mass, date, songs, change, close }: {
  mass: Mass
  date: string
  songs: Song[]
  change: (songs: Song[]) => void
  close: () => void
}) {
  const list = mass.slots.map((s) => ({ slot: s, song: songs.find((x) => x.id === s.songId)! }))
  const [read, setRead] = useState<Map<string, Lyrics>>()
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [omitted, omit] = useState<string[]>([])
  const [size, resize] = useState<SheetSize>('Normal')
  const [state, report] = useState('')
  const [busy, wait] = useState(false)
  // A shared refresh can replace the songs while the dialog is open.
  const latest = useRef({ songs, drafts })
  latest.current = { songs, drafts }
  useEffect(() => {
    // Let the dialog appear before reading long scores.
    const timer = setTimeout(() => setRead(lyricsOf([...new Set(list.map((x) => x.song))], songs, parse)), 30)
    return () => clearTimeout(timer)
  }, [])
  const automatic = (s: Song) => read?.get(s.id)?.text ?? ''
  const textOf = (s: Song) => drafts[s.id] ?? (s.lyrics || automatic(s))
  function keep() {
    const { songs, drafts } = latest.current
    const changed = songs.map((s) => {
      const draft = drafts[s.id]
      if (draft === undefined) return s
      const text = draft.trim()
      const lyrics = text && text !== automatic(s).trim() ? text : undefined
      return lyrics === (s.lyrics || undefined) ? s : { ...s, lyrics }
    })
    if (changed.some((s, i) => s !== songs[i])) change(changed)
  }
  const leave = () => { keep(); close() }
  const chosen = list.filter((x) => !omitted.includes(x.slot.id) && textOf(x.song).trim())
  async function save() {
    keep()
    wait(true)
    report('')
    try {
      const { sheetPDF } = await import('./sheetPDF')
      const { file, pages } = await sheetPDF(mass.name, date, chosen.map(({ slot, song }) => ({
        moment: slot.moment, title: song.title, ref: song.ref, text: textOf(song),
      })), size)
      await download(file, (mass.name + ' - Full de cants').replace(/[\\/:*?"<>|]/g, '-') + '.pdf')
      report('PDF preparat · ' + (pages === 1 ? '1 pàgina' : pages + ' pàgines'))
    } catch {
      report('No s’ha pogut preparar el PDF. Torna-ho a provar.')
    } finally {
      wait(false)
    }
  }
  return (
    <Modal title="Full per a l’assemblea" onClose={leave}>
      <p>
        Només la lletra dels cants. Obre’n un per corregir-la: el canvi es desa amb el cant i servirà per a les
        pròximes misses. Les línies que comencen amb «T.» o «R.» surten en negreta fins a «S.» o fins al final de
        l’estrofa.
      </p>
      {!read ? <p role="status">Llegint la lletra de les partitures…</p> : (
        <div className="sheetSongs">
          {list.map(({ slot, song }) => {
            const text = textOf(song)
            const own = text.trim() && text.trim() !== automatic(song).trim()
            const status = !text.trim() ? 'Sense lletra' : own ? 'Lletra corregida'
              : read.get(song.id)?.doubt ? 'Revisa la lletra' : ''
            return (
              <div className="sheetSong" key={slot.id}>
                <input
                  type="checkbox"
                  aria-label={'Inclou · ' + song.title}
                  checked={!!text.trim() && !omitted.includes(slot.id)}
                  disabled={!text.trim()}
                  onChange={(e) => omit(e.target.checked ? omitted.filter((x) => x !== slot.id) : [...omitted, slot.id])}
                />
                <details>
                  <summary>
                    <span className="grow">
                      <small>{slot.moment}</small>
                      <strong>{song.title}</strong>
                      {status && <small className={own ? 'sheetOwn' : 'sheetDoubt'}>{status}</small>}
                    </span>
                    <ChevronDown />
                  </summary>
                  <textarea
                    aria-label={'Lletra · ' + song.title}
                    rows={12}
                    placeholder="Escriu o enganxa la lletra. Deixa una línia en blanc entre estrofes."
                    value={text}
                    onChange={(e) => setDrafts({ ...drafts, [song.id]: e.target.value })}
                    onBlur={keep}
                  />
                  {own && automatic(song) && (
                    <button type="button" className="btn pale" onClick={() => {
                      if (!confirm('Vols descartar la lletra corregida i tornar a la de la partitura?')) return
                      latest.current.drafts = { ...drafts, [song.id]: automatic(song) }
                      setDrafts(latest.current.drafts)
                      keep()
                    }}>
                      <RotateCcw /> Torna a la lletra de la partitura
                    </button>
                  )}
                </details>
              </div>
            )
          })}
        </div>
      )}
      <label>
        Mida de la lletra
        <Select label="Mida de la lletra" value={size} list={Object.keys(sheetSizes)}
          onChange={(v) => resize(v as SheetSize)} />
      </label>
      <button className="btn primary" disabled={!read || busy || !chosen.length} onClick={save}>
        <FileDown /> {busy ? 'Preparant el PDF…' : 'Baixa el PDF · ' + chosen.length + (chosen.length === 1 ? ' cant' : ' cants')}
      </button>
      {state && <p role="status">{state}</p>}
    </Modal>
  )
}

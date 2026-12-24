import { useState } from 'react'
import { Search } from 'lucide-react'
import type { Mass, Song } from './music'
import { ordinary, rowsOf, songsFor, templateFrom } from './masses'
import { Cover, Modal } from './ui'

const normalize = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]/g, '')

/** Chooses a song, showing first those of the moment to fill. */
export function SongChoice({ songs, moment = '', title, choose, close }: {
  songs: Song[]
  moment?: string
  title: string
  choose: (s: Song) => void
  close: () => void
}) {
  const [search, query] = useState('')
  const needle = normalize(search)
  const found = songs.filter((s) => normalize([s.title, s.ref, s.author, s.season, s.keywords, ...(s.times || [])].join(' ')).includes(needle))
  const { fitting, others } = songsFor(found, moment)
  const row = (s: Song) => (
    <button type="button" className="row choice" key={s.id} onClick={() => choose(s)}>
      <Cover i={s.art} />
      <span>
        <strong>{s.title}</strong>
        <small>{[s.ref, s.moment, s.season].filter(Boolean).join(' · ')}</small>
      </span>
    </button>
  )
  return (
    <Modal title={title} onClose={close}>
      <div className="search row choiceSearch">
        <Search />
        <input aria-label="Cerca un cant" placeholder="Títol, número MD, autor o temps…" value={search}
          onChange={(e) => query(e.target.value)} />
      </div>
      <div className="choices">
        {!!fitting.length && <h3>{moment}</h3>}
        {fitting.map(row)}
        {!!others.length && !!moment && <h3>{fitting.length ? 'Altres cants' : 'Tots els cants'}</h3>}
        {others.map(row)}
        {!found.length && <p>Cap cant coincideix amb la cerca.</p>}
      </div>
    </Modal>
  )
}

/** Saves the structure of a mass. The usual ordinary keeps its songs. */
export function TemplateForm({ mass, songs, submit, cancel }: {
  mass: Mass
  songs: Song[]
  submit: (m: Mass) => void
  cancel: () => void
}) {
  const rows = rowsOf(mass)
  const [name, setName] = useState('Missa dominical')
  const [keep, setKeep] = useState(() => rows.filter((r) => r.songId && ordinary.includes(r.moment)).map((r) => r.id))
  return (
    <Modal title="Desa com a plantilla" onClose={cancel}>
      <form onSubmit={(e) => {
        e.preventDefault()
        if (name.trim()) submit(templateFrom(mass, name.trim(), new Set(keep)))
      }}>
        <label>
          Nom de la plantilla
          <input required autoFocus value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <p>La plantilla guarda l’ordre dels moments. Marca els cants que es repeteixen cada setmana; els altres es triaran en preparar la missa.</p>
        <div className="keepSongs">
          {rows.map((r) => r.songId ? (
            <label className="editionFlag" key={r.id}>
              <input type="checkbox" checked={keep.includes(r.id)}
                onChange={(e) => setKeep(e.target.checked ? [...keep, r.id] : keep.filter((x) => x !== r.id))} />
              <span><small>{r.moment}</small>{songs.find((s) => s.id === r.songId)?.title}</span>
            </label>
          ) : (
            <div className="editionFlag" key={r.id}><span><small>{r.moment}</small>Per triar</span></div>
          ))}
        </div>
        <button className="btn primary" disabled={!name.trim()}>Desa la plantilla</button>
      </form>
    </Modal>
  )
}

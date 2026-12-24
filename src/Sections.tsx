import { useMemo, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  Copy,
  FileDown,
  Maximize2,
  Pencil,
  Play,
  Plus,
  Trash2,
  X,
  Pause,
} from 'lucide-react'
import { keyNames, mod, moments, uid, type Library, type Mass, type Song, type Slot } from './music'
import { generate, patterns } from './harmony'
import { usePlayer, type Sound } from './audio'
import { Modal, Icon, Select, Step, Cover } from './ui'
import { sounds } from './Reader'
export const today = () =>
  new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)
export const dateOf = (d: string) =>
  d
    ? new Date(d + 'T12:00:00').toLocaleDateString('ca', { day: 'numeric', month: 'long', year: 'numeric' })
    : ''
export function makeSlot(s: Song): Slot {
  return { id: uid(), songId: s.id, moment: s.moment, note: '' }
}
export function MassForm({
  mass,
  submit,
  cancel,
  song,
}: {
  mass?: Mass
  submit: (m: Mass) => void
  cancel: () => void
  song?: Song
}) {
  const [name, setName] = useState(mass?.name || ''),
    [date, setDate] = useState(mass?.date || today())
  return (
    <Modal title={mass ? 'Edita la missa' : 'Nova missa'} onClose={cancel}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (name.trim())
            submit({
              name: name.trim(),
              date,
              id: mass?.id || uid(),
              slots: mass?.slots || (song ? [makeSlot(song)] : []),
            })
        }}
      >
        <label>
          Nom de la celebració
          <input
            required
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Missa de diumenge"
          />
        </label>
        <label>
          Data
          <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        {song && <small>Hi afegirem «{song.title}».</small>}
        <button className="btn primary" disabled={!name.trim()}>
          {mass ? 'Desa els canvis' : 'Crea la missa'}
        </button>
      </form>
    </Modal>
  )
}
export function Planner({
  data,
  set,
  start,
  resumeSlot,
  resume,
  print,
  ready,
}: {
  data: Library
  set: (d: Library) => void
  start: (i: number) => void
  resumeSlot: number
  resume: () => void
  print: () => void
  ready: string
}) {
  const [modal, open] = useState(''),
    [songId, choose] = useState(data.selected || data.songs[0]?.id),
    [slot, setSlot] = useState<Slot>()
  const mass = data.masses.find((m) => m.id === data.mass) ?? data.masses[0]
  const song = data.songs.find((s) => s.id === songId)
  const close = () => open('')
  function save(m: Mass) {
    set({
      ...data,
      mass: m.id,
      masses: data.masses.some((x) => x.id === m.id)
        ? data.masses.map((x) => (x.id === m.id ? m : x))
        : [m, ...data.masses],
    })
    close()
  }
  function update(slots: Slot[]) {
    save({ ...mass, slots })
  }
  function move(i: number, n: number) {
    const arr = mass.slots.slice()
    arr.splice(i + n, 0, ...arr.splice(i, 1))
    update(arr)
  }
  return (
    <div className="page">
      <div className="wrap">
        <div className="row">
          <h1>Misses</h1>
          <button className="btn primary" onClick={() => open('new')}>
            <Plus />
            Nova missa
          </button>
        </div>
        {!mass ? (
          <div className="box empty">
            <CalendarDays />
            <h2>Prepara la primera celebració</h2>
            <p>Tria els cants, ordena’ls i tingues totes les partitures a punt per a la missa.</p>
            <button className="btn primary" onClick={() => open('new')}>
              <Plus />
              Crea una missa
            </button>
          </div>
        ) : (
          <div className="plans">
            <aside className="box">
              {data.masses.map((m) => (
                <button
                  key={m.id}
                  className={'plan ' + (mass.id === m.id ? 'active' : '')}
                  onClick={() => set({ ...data, mass: m.id })}
                >
                  <strong>{m.name}</strong>
                  <small>
                    {dateOf(m.date)} · {m.slots.length} cants
                  </small>
                </button>
              ))}
            </aside>
            <section className="box planBody">
              <div className="row">
                <div className="grow">
                  <small>{dateOf(mass.date)}</small>
                  <h2>{mass.name}</h2>
                </div>
                <Icon title="Edita la missa" onClick={() => open('edit')}>
                  <Pencil />
                </Icon>
                <Icon
                  title="Duplica la missa"
                  onClick={() => save({ ...mass, id: uid(), name: mass.name + ' (còpia)' })}
                >
                  <Copy />
                </Icon>
                <Icon
                  title="Elimina la missa"
                  onClick={() => {
                    if (confirm('Vols eliminar aquesta missa? Es conservaran els cants.')) {
                      const masses = data.masses.filter((m) => m !== mass)
                      set({ ...data, masses, mass: masses[0]?.id || '' })
                    }
                  }}
                >
                  <Trash2 />
                </Icon>
              </div>
              <div className="row planButtons">
                <button className="btn pale" disabled={!data.songs.length} onClick={() => open('add')}>
                  <Plus />
                  Afegeix un cant
                </button>
                <button className="btn pale" disabled={!mass.slots.length} onClick={print}>
                  <FileDown />
                  Dossier PDF
                </button>
                <button className="btn primary" disabled={!mass.slots.length} onClick={() => start(0)}>
                  <Maximize2 />
                  Mode missa
                </button>
              </div>
              {ready && !!mass.slots.length && <p className="massReady" role="status">{ready}</p>}
              {resumeSlot >= 0 && (
                <button className="btn pale resumeMass" onClick={resume}>
                  Reprèn el cant {resumeSlot + 1} · {data.songs.find(s => s.id === mass.slots[resumeSlot].songId)?.title}
                </button>
              )}
              {!mass.slots.length && (
                <p>
                  {data.songs.length
                    ? 'Afegeix el primer cant de la missa.'
                    : 'Importa un cant al cançoner per començar.'}
                </p>
              )}
              {mass.slots.map((x, i) => {
                const s = data.songs.find((a) => a.id === x.songId)!
                return (
                  <div className="row slot" key={x.id}>
                    <button className="row grow" onClick={() => start(i)}>
                      <Cover i={s.art} />
                      <div>
                        <small>{x.moment}</small>
                        <strong>{s.title}</strong>
                        {x.note && <small>{x.note}</small>}
                      </div>
                    </button>
                    <Icon title="Mou amunt" disabled={!i} onClick={() => move(i, -1)}>
                      <ArrowUp />
                    </Icon>
                    <Icon title="Mou avall" disabled={i === mass.slots.length - 1} onClick={() => move(i, 1)}>
                      <ArrowDown />
                    </Icon>
                    <Icon
                      title="Moment i indicacions"
                      onClick={() => {
                        setSlot(x)
                        open('slot')
                      }}
                    >
                      <Pencil />
                    </Icon>
                    <Icon title="Treu de la missa" onClick={() => update(mass.slots.filter((a) => a !== x))}>
                      <X />
                    </Icon>
                  </div>
                )
              })}
            </section>
          </div>
        )}
        {(modal === 'new' || modal === 'edit') && (
          <MassForm mass={modal === 'edit' ? mass : undefined} cancel={close} submit={save} />
        )}
        {modal === 'add' && (
          <Modal title="Afegeix un cant" onClose={close}>
            <label>
              Cant
              <select value={songId} onChange={(e) => choose(e.target.value)}>
                {data.songs.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} · {s.moment}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="btn primary"
              disabled={!song}
              onClick={() => {
                setSlot(makeSlot(song!))
                open('slot')
              }}
            >
              Continua
            </button>
          </Modal>
        )}
        {modal === 'slot' && slot && (
          <Modal title={data.songs.find((s) => s.id === slot.songId)!.title} onClose={close}>
            <label>
              Moment de la missa
              <Select
                label="Moment de la missa"
                value={slot.moment}
                list={moments}
                onChange={(moment) => setSlot({ ...slot, moment })}
              />
            </label>
            <label>
              Indicacions
              <textarea
                placeholder="Estrofes, entrada del cor, repeticions…"
                value={slot.note}
                onChange={(e) => setSlot({ ...slot, note: e.target.value })}
              />
            </label>
            <button
              className="btn primary"
              onClick={() =>
                update(
                  mass.slots.some((s) => s.id === slot.id)
                    ? mass.slots.map((s) => (s.id === slot.id ? slot : s))
                    : [...mass.slots, slot],
                )
              }
            >
              Desa a la missa
            </button>
          </Modal>
        )}
      </div>
    </div>
  )
}
export function Progressions({ sound, setSound }: { sound: Sound; setSound: (s: Sound) => void }) {
  const [key, setKey] = useState(0),
    [minor, setMinor] = useState(false),
    [pattern, setPattern] = useState(0),
    [beats, setBeats] = useState(4),
    [tempo, setTempo] = useState(76),
    [chosen, choose] = useState(0)
  const tonics = minor
    ? ['Do', 'Do♯', 'Re', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'Si♭', 'Si']
    : keyNames
  const music = useMemo(() => generate(key, minor, pattern, beats), [key, minor, pattern, beats])
  const player = usePlayer(music.tones, music.end, tempo, 0, 'Mà esquerra', sound, 0.9)
  const selected = player.playing ? Math.min(music.list.length - 1, Math.floor(player.pos / beats)) : chosen
  const chord = music.list[selected] || music.list[0]
  let whites = 0
  return (
    <div className="page">
      <div className="wrap">
        <h1>Progressions harmòniques</h1>
        <p>Assaja una introducció o un final d’orgue amb inversions properes per a la mà esquerra.</p>
        <div className="box harmonic">
          <div className="options">
            <label>
              Progressió
              <Select
                label="Progressió"
                value={patterns[pattern].name}
                list={patterns.map((p) => p.name)}
                onChange={(x) => {
                  player.stop()
                  choose(0)
                  setPattern(patterns.findIndex((p) => p.name === x))
                }}
              />
            </label>
            <label>
              Tònica
              <Select
                label="Tònica"
                value={tonics[key]}
                list={tonics}
                onChange={(x) => setKey(tonics.indexOf(x))}
              />
            </label>
            <label>
              Mode
              <Select
                label="Mode"
                value={minor ? 'Menor' : 'Major'}
                list={['Major', 'Menor']}
                onChange={(x) => setMinor(x === 'Menor')}
              />
            </label>
            <label>
              Temps per acord
              <Select
                label="Temps per acord"
                value={String(beats)}
                list={['1', '2', '3', '4', '6']}
                onChange={(x) => {
                  player.stop()
                  setBeats(+x)
                }}
              />
            </label>
          </div>
          <p>{patterns[pattern].use}</p>
          <div className="chords">
            {music.list.map((c, i) => (
              <button
                key={i}
                className={selected === i ? 'current' : ''}
                onClick={() => {
                  player.seek(i * beats)
                  choose(i)
                }}
              >
                <small>{c.degree}</small>
                <h2>
                  {c.name}
                  {c.bass}
                </h2>
                <small>{c.labels.join(' · ')}</small>
              </button>
            ))}
          </div>
          <div className="keyboard">
            {Array.from({ length: 29 }, (_, i) => {
              const midi = 36 + i,
                black = [1, 3, 6, 8, 10].includes(mod(midi)),
                j = whites
              if (!black) whites++
              return (
                <div
                  className={(black ? 'black' : 'white') + (chord.notes.includes(midi) ? ' hit' : '')}
                  key={i}
                  style={{ left: ((j - (black ? 0.31 : 0)) * 100) / 17 + '%' }}
                >
                  {chord.notes.includes(midi)
                    ? chord.labels[chord.notes.indexOf(midi)]
                    : midi === 60
                      ? 'Do₄'
                      : ''}
                </div>
              )
            })}
          </div>
          <div className="row progressionTools">
            <button className="btn primary" onClick={player.toggle}>
              {player.loading ? 'Carregant l’orgue…' : player.playing ? (
                <>
                  <Pause />
                  Pausa
                </>
              ) : (
                <>
                  <Play />
                  Reprodueix
                </>
              )}
            </button>
            <Step label="tempo" value={tempo} step={2} min={30} max={200} onChange={setTempo}>
              {tempo} bpm
            </Step>
            <Select label="Instrument" value={sound} list={sounds} onChange={(s) => setSound(s as Sound)} />
          </div>
        </div>
      </div>
    </div>
  )
}

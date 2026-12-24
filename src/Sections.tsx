import { useMemo, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  Copy,
  FileDown,
  FileText,
  LayoutTemplate,
  Maximize2,
  Pencil,
  Play,
  Plus,
  Trash2,
  X,
  Pause,
} from 'lucide-react'
import { keyNames, mod, moments, type Library, type Mass, type Song, type Slot } from './music'
import { generate, patterns } from './harmony'
import { usePlayer, type Sound } from './audio'
import { Modal, Icon, Select, Step, Cover } from './ui'
import { sounds } from './Reader'
import {
  blankRow, celebrations, copyMass, massFrom, placeSong, rowsOf, templates, usualTemplate, withRows,
} from './masses'
import { SongChoice, TemplateForm } from './Templates'
import { AssemblySheet } from './AssemblySheet'
export const today = () =>
  new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)
export const dateOf = (d: string) =>
  d
    ? new Date(d + 'T12:00:00').toLocaleDateString('ca', { day: 'numeric', month: 'long', year: 'numeric' })
    : ''
export function MassForm({
  mass,
  submit,
  cancel,
  song,
  models = [],
  model,
}: {
  mass?: Mass
  submit: (m: Mass) => void
  cancel: () => void
  song?: Song
  /** The templates offered for a new mass. */
  models?: Mass[]
  model?: string
}) {
  const [name, setName] = useState(mass?.name || ''),
    [date, setDate] = useState(mass?.date || today()),
    // Start from the own template. The usual order is there for the first time.
    [structure, setStructure] = useState(model || models[0]?.id || 'usual')
  function create() {
    const from = structure === 'usual' ? usualTemplate() : models.find((m) => m.id === structure)
    const created = massFrom(from, name.trim(), date)
    return song ? placeSong(created, song) : created
  }
  return (
    <Modal title={mass?.template ? 'Edita la plantilla' : mass ? 'Edita la missa' : 'Nova missa'} onClose={cancel}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (name.trim()) submit(mass ? { ...mass, name: name.trim(), date } : create())
        }}
      >
        <label>
          {mass?.template ? 'Nom de la plantilla' : 'Nom de la celebració'}
          <input
            required
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Missa de diumenge"
          />
        </label>
        {!mass?.template && <label>
          Data
          <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
        </label>}
        {!mass && <label>
          Plantilla
          <select aria-label="Plantilla" value={structure} onChange={(e) => setStructure(e.target.value)}>
            {models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            <option value="usual">Estructura habitual de Cantus</option>
            <option value="">Sense plantilla</option>
          </select>
        </label>}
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
    [slot, setSlot] = useState<Slot>(),
    [templateId, showTemplate] = useState('')
  const planned = celebrations(data.masses), models = templates(data.masses)
  const template = models.find((m) => m.id === templateId) ?? (planned.length ? undefined : models[0])
  const mass = template ?? planned.find((m) => m.id === data.mass) ?? planned[0]
  const rows = mass ? rowsOf(mass) : []
  const missing = rows.filter((r) => !r.songId).length
  const close = () => open('')
  function save(m: Mass) {
    showTemplate(m.template ? m.id : '')
    set({
      ...data,
      mass: m.template ? data.mass : m.id,
      masses: data.masses.some((x) => x.id === m.id)
        ? data.masses.map((x) => (x.id === m.id ? m : x))
        : [m, ...data.masses],
    })
    close()
  }
  function update(next: Slot[]) {
    save(withRows(mass, next))
  }
  const put = (row: Slot) =>
    update(rows.some((r) => r.id === row.id) ? rows.map((r) => (r.id === row.id ? row : r)) : [...rows, row])
  function move(i: number, n: number) {
    const arr = rows.slice()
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
              {planned.map((m) => (
                <button
                  key={m.id}
                  className={'plan ' + (mass.id === m.id ? 'active' : '')}
                  onClick={() => {
                    showTemplate('')
                    set({ ...data, mass: m.id })
                  }}
                >
                  <strong>{m.name}</strong>
                  <small>
                    {dateOf(m.date)} · {m.slots.length} cants
                  </small>
                </button>
              ))}
              <h3 className="planGroup">Plantilles</h3>
              {models.map((m) => (
                <button
                  key={m.id}
                  className={'plan ' + (mass.id === m.id ? 'active' : '')}
                  onClick={() => showTemplate(m.id)}
                >
                  <strong>{m.name}</strong>
                  <small>Plantilla · {rowsOf(m).length} moments</small>
                </button>
              ))}
              <button className="plan planNew" onClick={() => save(usualTemplate())}>
                <span className="row"><Plus /> Nova plantilla</span>
              </button>
            </aside>
            <section className="box planBody">
              <div className="row">
                <div className="grow">
                  <small>{template ? 'Plantilla' : dateOf(mass.date)}</small>
                  <h2>{mass.name}</h2>
                </div>
                <Icon title={template ? 'Edita la plantilla' : 'Edita la missa'} onClick={() => open('edit')}>
                  <Pencil />
                </Icon>
                <Icon
                  title={template ? 'Duplica la plantilla' : 'Duplica la missa'}
                  onClick={() => save(copyMass(mass, { name: mass.name + ' (còpia)' }))}
                >
                  <Copy />
                </Icon>
                <Icon
                  title={template ? 'Elimina la plantilla' : 'Elimina la missa'}
                  onClick={() => {
                    if (confirm(template
                      ? 'Vols eliminar aquesta plantilla? Les misses que ja has preparat es conservaran.'
                      : 'Vols eliminar aquesta missa? Es conservaran els cants.')) {
                      const masses = data.masses.filter((m) => m !== mass)
                      showTemplate('')
                      set({ ...data, masses, mass: template ? data.mass : celebrations(masses)[0]?.id || '' })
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
                <button className="btn pale" onClick={() => {
                  setSlot(blankRow('Entrada'))
                  open('slot')
                }}>
                  <Plus />
                  Afegeix un moment
                </button>
                {template ? (
                  <button className="btn primary" onClick={() => open('new')}>
                    <CalendarDays />
                    Prepara una missa
                  </button>
                ) : <>
                  <button className="btn pale" disabled={!mass.slots.length} onClick={print}>
                    <FileDown />
                    Dossier PDF
                  </button>
                  <button className="btn pale" disabled={!mass.slots.length} onClick={() => open('sheet')}>
                    <FileText />
                    Full per a l’assemblea
                  </button>
                  <button className="btn pale" disabled={!rows.length} onClick={() => open('template')}>
                    <LayoutTemplate />
                    Desa com a plantilla
                  </button>
                  <button className="btn primary" disabled={!mass.slots.length} onClick={() => start(0)}>
                    <Maximize2 />
                    Mode missa
                  </button>
                </>}
              </div>
              {!template && !!missing && (
                <p className="massReady" role="status">
                  {missing === 1 ? 'Falta triar 1 cant.' : 'Falta triar ' + missing + ' cants.'} El mode missa se salta els moments buits.
                </p>
              )}
              {!template && ready && !!mass.slots.length && <p className="massReady" role="status">{ready}</p>}
              {!template && resumeSlot >= 0 && (
                <button className="btn pale resumeMass" onClick={resume}>
                  Reprèn el cant {resumeSlot + 1} · {data.songs.find(s => s.id === mass.slots[resumeSlot].songId)?.title}
                </button>
              )}
              {!rows.length && (
                <p>
                  {data.songs.length
                    ? 'Afegeix el primer cant de la missa.'
                    : 'Importa un cant al cançoner per començar.'}
                </p>
              )}
              {rows.map((x, i) => {
                const s = data.songs.find((a) => a.id === x.songId)
                const pick = () => {
                  setSlot(x)
                  open('song')
                }
                return (
                  <div className={'row slot' + (s ? '' : ' slotEmpty')} key={x.id}>
                    <button className="row grow" disabled={!s && !data.songs.length}
                      onClick={() => (s && !template ? start(mass.slots.indexOf(x)) : pick())}>
                      {s ? <Cover i={s.art} /> : <span className="cover coverEmpty"><Plus /></span>}
                      <div>
                        <small>{x.moment}</small>
                        <strong>{s ? s.title : template ? 'Es tria a cada missa' : 'Tria un cant'}</strong>
                        {x.note && <small>{x.note}</small>}
                      </div>
                    </button>
                    <Icon title="Mou amunt" disabled={!i} onClick={() => move(i, -1)}>
                      <ArrowUp />
                    </Icon>
                    <Icon title="Mou avall" disabled={i === rows.length - 1} onClick={() => move(i, 1)}>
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
                    <Icon title={template ? 'Treu de la plantilla' : 'Treu de la missa'} onClick={() => update(rows.filter((a) => a !== x))}>
                      <X />
                    </Icon>
                  </div>
                )
              })}
            </section>
          </div>
        )}
        {(modal === 'new' || modal === 'edit') && (
          <MassForm mass={modal === 'edit' ? mass : undefined} models={models} model={template?.id} cancel={close} submit={save} />
        )}
        {modal === 'template' && (
          <TemplateForm mass={mass} songs={data.songs} cancel={close} submit={save} />
        )}
        {modal === 'sheet' && (
          <AssemblySheet mass={mass} date={dateOf(mass.date)} songs={data.songs} close={close}
            change={(songs) => set({ ...data, songs })} />
        )}
        {modal === 'song' && slot && (
          <SongChoice songs={data.songs} moment={slot.moment} title={'Tria el cant · ' + slot.moment} close={close}
            choose={(s) => put({ ...slot, songId: s.id })} />
        )}
        {modal === 'add' && (
          <SongChoice songs={data.songs} title="Afegeix un cant" close={close}
            choose={(s) => {
              setSlot({ ...blankRow(s.moment), songId: s.id })
              open('slot')
            }} />
        )}
        {modal === 'slot' && slot && (
          <Modal title={data.songs.find((s) => s.id === slot.songId)?.title ?? 'Moment per omplir'} onClose={close}>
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
              onClick={() => put(slot)}
            >
              {template ? 'Desa a la plantilla' : 'Desa a la missa'}
            </button>
            {slot.songId && rows.some((r) => r.id === slot.id) && <>
              <button className="btn pale" onClick={() => open('song')}>Canvia el cant</button>
              <button className="btn pale" onClick={() => put({ ...slot, songId: '', note: '' })}>
                {template ? 'Deixa el cant per triar a cada missa' : 'Treu el cant i conserva el moment'}
              </button>
            </>}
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

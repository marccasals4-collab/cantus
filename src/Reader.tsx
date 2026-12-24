import { useReaderPinch } from './gestures'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  Hand,
  Headphones,
  ListPlus,
  Maximize2,
  Pause,
  Play,
  Printer,
  Download,
  Repeat2,
  RotateCcw,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
  PanelLeftOpen,
  PanelLeftClose,
} from 'lucide-react'
import { barAt, documentOf, keyLabel, readScore, type Song } from './music'
import { barOrder, readPlan, unfold } from './route'
import { android } from './device'
import { Score } from './Score'
import { Icon, Modal, Step, Select } from './ui'
import { clock, usePlayer, type Hands, type Sound } from './audio'
import { organVoices } from './organ'
export const sounds: Sound[] = [...organVoices, 'Piano']
function Track({ audio }: { audio: Blob }) {
  const [src, set] = useState('')
  useEffect(() => {
    const url = URL.createObjectURL(audio)
    set(url)
    return () => URL.revokeObjectURL(url)
  }, [audio])
  return <audio controls src={src || undefined} preload="metadata" />
}
type Props = {
  song: Song
  change: (s: Song) => void
  edit: () => void
  add: () => void
  pdf: (chords: boolean) => Promise<void>
  print: (chords: boolean) => void
  perform: boolean
  focus: (chords?: boolean) => void
  stand?: (chords:boolean)=>void
  side: boolean
  toggleSide: () => void
  sequence?: {
    title: string
    subtitle: string
    note: string
    move: (i: number) => void
    prev: boolean
    next: boolean
  }
  sound: Sound
  setSound: (s: Sound) => void
}
const none: never[] = []
export function Reader({
  song,
  change,
  edit,
  add,
  print,
  pdf,
  perform,
  focus,
  stand,
  side,
  toggleSide,
  sequence,
  sound,
  setSound,
}: Props) {
  const p = useMemo(() => (song.xml ? readScore(song.xml) : undefined), [song.xml])
  const [exporting, setExporting] = useState(false)
  const [chords, setChords] = useState(true),
    [zoom, setZoom] = useState(100),
    [volume, setVolume] = useState(0.8)
  const [panel, setPanel] = useState(''),
    [hands, setHands] = useState<Hands>(p?.left ? 'Dues mans' : 'Mà dreta')
  const [loop, setLoop] = useState(false),
    [range, setRange] = useState([1, p?.bars.length || 1])
  const scroll = useRef<HTMLDivElement>(null)
  useReaderPinch(scroll,zoom,setZoom)
  // La repetició d’un fragment triat segueix sempre l’ordre escrit.
  const full = useMemo(() => {
    if (!song.xml || !p) return
    const order = barOrder(readPlan(documentOf(song.xml)))
    return order.length === p.bars.length && order.every((b, i) => b === i) ? undefined : unfold(p, order)
  }, [song.xml, p])
  const [repeats, setRepeats] = useState(() => localStorage.getItem('cantus:repeats') !== 'no')
  const route = repeats && !loop ? full : undefined
  const length = route?.end ?? p?.end ?? 0
  const player = usePlayer(
    route?.tones || p?.tones || none,
    length,
    song.bpm,
    song.shift,
    hands,
    sound,
    volume,
    p && loop ? [p.bars[range[0] - 1], p.bars[range[1]] ?? p.end] : undefined,
  )
  const { playing, toggle } = player,
    pos = route ? route.written(player.pos) : player.pos,
    bar = p ? barAt(p.bars, pos) : 0
  const step = route ? barAt(route.starts, player.pos) : bar
  const turn = route ? route.order.slice(0, step + 1).filter((b) => b === route.order[step]).length : 1
  // «seek» rep temps escrit. El reproductor avança pel temps tocat.
  const heard = useRef({ route, pos })
  const seek = (t: number) => {
    heard.current.pos = t
    player.seek(route ? route.played(t, player.pos) : t)
  }
  useLayoutEffect(() => {
    if (heard.current.route !== route) seek(Math.min(heard.current.pos, p?.end ?? 0))
    heard.current.route = route
  }, [route])
  if (heard.current.route === route) heard.current.pos = pos
  const bpm = (n: number) => change({ ...song, bpm: Math.max(25, Math.min(240, n)) })
  const jump = (n: number) => {
    if (!p) return
    if (route) {
      player.seek(route.starts[Math.max(0, Math.min(route.starts.length - 1, step + n))])
      return showCursor()
    }
    const target = Math.max(0, Math.min(p.bars.length - 1, bar + n))
    if (loop && (target < range[0] - 1 || target > range[1] - 1)) setLoop(false)
    seek(p.bars[target])
    showCursor()
  }
  const showCursor = () =>
    requestAnimationFrame(() =>
      scroll.current?.querySelector('.cursor')?.scrollIntoView({ block: 'nearest' }),
    )
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        document.querySelector('dialog[open]') ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        /INPUT|TEXTAREA|SELECT|AUDIO/.test((e.target as Element)?.tagName)
      )
        return
      if (e.key === 'Escape' && perform) focus()
      if (e.code === 'Space' && p && (e.target as Element)?.tagName !== 'BUTTON') {
        e.preventDefault()
        toggle()
      }
      if (['ArrowRight', 'ArrowLeft'].includes(e.key)) {
        const n = e.key === 'ArrowRight' ? 1 : -1
        if (perform && sequence) sequence.move(n)
        else jump(n)
      }
      if (e.key === 'PageDown' || e.key === 'PageUp') {
        e.preventDefault()
        scroll.current?.scrollBy({ top: (e.key === 'PageDown' ? 1 : -1) * scroll.current.clientHeight * 0.8 })
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const close = () => setPanel('')
  const wasMobile = useRef(innerWidth <= 800)
  useEffect(() => {
    if (android) return
    const resize = () => {
      const mobile = innerWidth <= 800
      if (mobile !== wasMobile.current) {
        if (side === mobile) toggleSide()
        wasMobile.current = mobile
      }
    }
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [side, toggleSide])
  const end = p?.end || 0
  return (
    <main className={'reader' + (perform ? ' performing' : '')}>
      {perform ? (
        <div className="performanceTop row">
          <Icon title="Surt del mode missa" onClick={()=>focus()}>
            <X />
          </Icon>
          <div className="grow">
            <small>{sequence?.title || song.moment}</small>
            <h3>{song.title}</h3>
          </div>
          {stand && <Icon title="Faristol" onClick={()=>stand(chords)}><Maximize2 /></Icon>}
          {p && <strong>{keyLabel(p, song.shift)}</strong>}
          <Icon title="Allunya" onClick={() => setZoom(Math.max(60, zoom - 10))}>
            <ZoomOut />
          </Icon>
          <Icon title="Apropa" onClick={() => setZoom(Math.min(180, zoom + 10))}>
            <ZoomIn />
          </Icon>
          {sequence && (
            <>
              <Icon title="Cant anterior" disabled={!sequence.prev} onClick={() => sequence.move(-1)}>
                <ChevronLeft />
              </Icon>
              <Icon title="Cant següent" disabled={!sequence.next} onClick={() => sequence.move(1)}>
                <ChevronRight />
              </Icon>
            </>
          )}
        </div>
      ) : (
        <>
          <div className="heading row">
            <div className="grow">
              <div className="metadata">
                <span>{song.moment}</span>
                {song.season}
                {song.ref && ' · ' + song.ref}
              </div>
              <h1>{song.title}</h1>
            </div>
            <div className="row actions">
              {(p || song.pdf) && (
                <button
                  className="btn pdfButton"
                  aria-label="Descarrega el PDF"
                  title="Descarrega el PDF"
                  disabled={exporting}
                  onClick={async () => {
                    setExporting(true)
                    try {
                      await pdf(chords)
                    } finally {
                      setExporting(false)
                    }
                  }}
                >
                  <Download /> PDF
                </button>
              )}
              <button className="btn pale" aria-label="Afegeix a missa" title="Afegeix a missa" onClick={add}>
                <ListPlus />
                <span>Afegeix a missa</span>
              </button>
              <button className="btn primary" title="Mode missa" onClick={()=>focus(chords)}>
                <Maximize2 />
                <span>Mode missa</span>
              </button>
              <Icon title="Opcions del cant" className="pale" onClick={edit}>
                <Ellipsis />
              </Icon>
            </div>
          </div>
          <div className="tools row">
            <Icon
              className="collapse"
              title={side ? 'Amaga el repertori' : 'Mostra el repertori'}
              onClick={toggleSide}
            >
              {side ? <PanelLeftClose /> : <PanelLeftOpen />}
            </Icon>
            {p && (
              <>
                <span className="toolLabel">Tonalitat</span>
                <Step
                  label="tonalitat"
                  min={-12}
                  max={12}
                  value={song.shift}
                  step={1}
                  onChange={(n) => change({ ...song, shift: n })}
                >
                  <button
                    className="key"
                    title="Recupera la tonalitat original"
                    onClick={() => change({ ...song, shift: 0 })}
                  >
                    {keyLabel(p, song.shift)}
                  </button>
                </Step>
                <i />
                <button
                  className="row switch"
                  aria-pressed={chords && p.chords}
                  disabled={!p.chords}
                  title={p.chords ? 'Mostra o amaga els acords' : 'Aquest MusicXML no conté acords'}
                  onClick={() => setChords(!chords)}
                >
                  <b />
                  Acords
                </button>
              </>
            )}
            <div className="grow" />
            {song.audio && (p || song.pdf) && (
              <Icon
                title="Escolta l’enregistrament"
                onClick={() => {
                  if (playing) toggle()
                  setPanel('Enregistrament')
                }}
              >
                <Headphones />
              </Icon>
            )}
            {(p || song.pdf) && (
              <>
                <Icon title="Allunya" disabled={zoom <= 60} onClick={() => setZoom(zoom - 10)}>
                  <ZoomOut />
                </Icon>
                <button className="scale" title="Restableix el zoom" onClick={() => setZoom(100)}>
                  {zoom}%
                </button>
                <Icon title="Apropa" disabled={zoom >= 180} onClick={() => setZoom(zoom + 10)}>
                  <ZoomIn />
                </Icon>
                <i />
                <Icon title="Imprimeix o desa en PDF" onClick={() => print(chords)}>
                  <Printer />
                </Icon>
              </>
            )}
          </div>
        </>
      )}
      {player.loading && (
        <div role="status" className="toast">
          Preparant l’orgue…
        </div>
      )}
      <div className="sheetScroll" ref={scroll}>
        {perform && sequence?.note && <div className="cue">{sequence.note}</div>}
        <section className="paper">
          {p || song.pdf ? (
            <Score
              song={song}
              piece={p}
              zoom={zoom}
              chords={chords}
              pos={pos}
              playing={playing}
              seek={(t) => {
                if (p && loop && (t < p.bars[range[0] - 1] || t >= (p.bars[range[1]] ?? end))) setLoop(false)
                seek(t)
              }}
            />
          ) : song.audio ? (
            <div className="empty">
              <Headphones />
              <h2>{song.title}</h2>
              <Track audio={song.audio} />
            </div>
          ) : null}
          {song.notes && <p className="notes">{song.notes}</p>}
        </section>
      </div>
      {p && !perform && (
        <footer className="player row">
          <div className="row transport">
            <Icon title="Compàs anterior" onClick={() => jump(-1)}>
              <SkipBack fill="currentColor" />
            </Icon>
            <Icon className="play" title={playing ? 'Pausa' : 'Reprodueix'} onClick={toggle}>
              {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
            </Icon>
            <Icon title="Compàs següent" onClick={() => jump(1)}>
              <SkipForward fill="currentColor" />
            </Icon>
          </div>
          <div className="progress grow">
            <div className="row">
              <small>{clock((player.pos * 60) / song.bpm)}</small>
              <button onClick={() => setPanel('Compassos')}>
                Compàs {bar + 1} de {p.bars.length}
                {turn > 1 && ' · vegada ' + turn}
              </button>
              <small>{clock((length * 60) / song.bpm)}</small>
            </div>
            <input
              aria-label="Posició"
              type="range"
              min="0"
              max={length}
              step=".01"
              value={player.pos}
              style={{
                background: 'linear-gradient(to right,var(--green) ' + (100 * player.pos) / length + '%,#dce2dd 0)',
              }}
              onChange={(e) => {
                // Dins d’un fragment, la barra marca temps escrit.
                if (loop) {
                  setLoop(false)
                  seek(+e.target.value)
                } else player.seek(+e.target.value)
              }}
            />
          </div>
          <div className="row playbackTools">
            <button aria-label="Tempo" title="Tempo" className="ctl row" onClick={() => setPanel('Tempo')}>
              <span className="beat">♩</span>
              {song.bpm}
              <span className="unit">bpm</span>
            </button>
            <button
              aria-label="Mans i instrument"
              title="Mans i instrument"
              className="ctl row"
              onClick={() => setPanel('Mans i instrument')}
            >
              <Hand />
              <span>{hands}</span>
              <ChevronDown />
            </button>
            {full && (
              <button
                aria-label="Fes les repeticions"
                aria-pressed={!!route}
                title={
                  route
                    ? 'Es fan les repeticions, les voltes, D.C. i D.S. Prem per tocar-ho un sol cop.'
                    : 'Es toca un sol cop, tal com està escrit. Prem per fer les repeticions.'
                }
                className={'ctl row repeats' + (route ? ' active' : '')}
                onClick={() => {
                  localStorage.setItem('cantus:repeats', route ? 'no' : 'si')
                  setRepeats(!route)
                  if (!route) setLoop(false)
                }}
              >
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M12 2h3v12h-3zM9 2h1v12H9z" />
                  <circle cx="5.5" cy="6" r="1.4" />
                  <circle cx="5.5" cy="10" r="1.4" />
                </svg>
                <span>{route ? 'Amb repeticions' : 'Sense repeticions'}</span>
              </button>
            )}
            <Icon
              title="Repeteix compassos"
              className={loop ? 'active' : ''}
              onClick={() => setPanel('Compassos')}
            >
              <Repeat2 />
            </Icon>
            <Icon title="Volum" onClick={() => setPanel('Volum')}>
              {volume ? <Volume2 /> : <VolumeX />}
            </Icon>
          </div>
        </footer>
      )}
      {panel && (
        <Modal title={panel} onClose={close}>
          {panel === 'Enregistrament' && song.audio && <Track audio={song.audio} />}
          {panel === 'Tempo' && p && (
            <>
              <Step label="tempo" value={song.bpm} step={1} min={25} max={240} onChange={bpm}>
                <strong>♩ = {song.bpm} bpm</strong>
              </Step>
              <input
                aria-label="Tempo"
                type="range"
                min="25"
                max="240"
                value={song.bpm}
                onChange={(e) => bpm(+e.target.value)}
              />
              <button className="btn pale" onClick={() => bpm(p.bpm)}>
                <RotateCcw />
                Tempo original · {p.bpm}
              </button>
            </>
          )}
          {panel === 'Mans i instrument' && p && (
            <>
              <label>
                Mans
                <Select
                  label="Mans"
                  value={hands}
                  list={p.left ? ['Dues mans', 'Mà dreta', 'Mà esquerra'] : ['Mà dreta']}
                  onChange={(x) => setHands(x as Hands)}
                />
              </label>
              {!p.left && <small>La partitura només té una part amb un pentagrama.</small>}
              <label>
                Instrument
                <Select
                  label="Instrument"
                  value={sound}
                  list={sounds}
                  onChange={(x) => setSound(x as Sound)}
                />
              </label>
              {sound !== 'Piano' && (
                <small>
                  {sound === 'Orgue litúrgic'
                    ? 'Principal i flauta de 8′ a la melodia, amb bordó de 8′ als acords.'
                    : sound === 'Orgue suau'
                      ? 'Flauta i bordó de 8′, per a salms i acompanyament del cant.'
                      : 'Principals de 8′ i 4′ amb octaví de 2′, per a entrades i finals solemnes.'}{' '}
                  Enregistraments de tubs reals de Lars Palo (CC BY-SA 2.5).
                </small>
              )}
            </>
          )}
          {panel === 'Volum' && (
            <label>
              Volum · {Math.round(volume * 100)}%
              <input
                type="range"
                min="0"
                max="1"
                step=".01"
                value={volume}
                onChange={(e) => setVolume(+e.target.value)}
              />
            </label>
          )}
          {panel === 'Compassos' && p && (
            <>
              <div className="fields">
                {['Des del compàs', 'Fins al compàs'].map((x, i) => (
                  <label key={x}>
                    {x}
                    <select
                      value={range[i]}
                      onChange={(e) => {
                        const n = +e.target.value
                        setRange(i ? [Math.min(n, range[0]), n] : [n, Math.max(n, range[1])])
                        setLoop(false)
                      }}
                    >
                      {p.bars.map((_, j) => (
                        <option key={j} value={j + 1}>
                          {j + 1}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              <button
                className="btn primary"
                onClick={() => {
                  seek(p.bars[range[0] - 1])
                  setLoop(true)
                  close()
                }}
              >
                <Repeat2 />
                Activa la repetició
              </button>
              <button
                className="btn pale"
                onClick={() => {
                  setLoop(false)
                  close()
                }}
              >
                Desactiva la repetició
              </button>
              <button
                className="btn"
                onClick={() => {
                  player.stop()
                  setLoop(false)
                  close()
                }}
              >
                <RotateCcw />
                Torna a l’inici
              </button>
            </>
          )}
        </Modal>
      )}
    </main>
  )
}

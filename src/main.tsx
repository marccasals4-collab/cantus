import { Editions, ImportReview } from './Arrangements'
import { quality } from './quality'
import { suggest } from './versions'
import { ReviewPanel } from './ReviewPanel'
import {PersonalPanel} from './PersonalPanel'
import {automatic} from './personal'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowLeft,
  Maximize2,
  BookOpen,
  CalendarDays,
  Check,
  ChevronDown,
  CloudCheck,
  Download,
  CloudOff,
  LogOut,
  RefreshCw,
  Heart,
  Music2,
  Printer,
  Piano,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { type Library, type Song, moments, seasons, transpose } from './music'
import { backup, download, previousLibrary, parseFile, restore } from './store'
import { readCollection } from './catalog'
import { Stand } from './Stand'
import { nextMass } from './upcoming'
import { celebrations, placeSong, templates, withoutSong } from './masses'
import { preparationText, usePreparation } from './prepared'
import { android, nativeShell, navigation, reading, songMenu } from './device'
import { useUpdates, Updates } from './Updates'
import { Entry } from './Entry'
import { Failure, forget, keepsCopy, sessionClosed, resume, savedToken, sessionKey, type Session } from './repository'
import { useShared } from './useShared'
import { Reader } from './Reader'
import { dossier, printScore } from './Score'
import { Cover, Icon, Logo, Modal, Select } from './ui'
import { Planner, Progressions, MassForm, dateOf, today } from './Sections'
import type { Sound } from './audio'
import './style.css'
import './android.css'

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '')
const tabs = ['Cançoner', 'Misses', 'Progressions'],
  icons = [BookOpen, CalendarDays, Piano]
const err = (e: unknown) => (e instanceof Error ? e.message : 'S’ha produït un error.')
if (android) document.documentElement.classList.add('native')
const importRequested = location.search === '?importa=1'
if (
  importRequested ||
  location.search === '?repertori=1' ||
  location.search === '?pdf=1' ||
  location.search === '?lectura=1' ||
  location.search === '?impressio=1' ||
  location.search === '?recorda=1' ||
  location.search === '?faristol=1' ||
  location.search === '?partitures=2'
)
  history.replaceState(null, '', location.pathname + location.hash)
if (!android && import.meta.env.PROD && location.protocol !== 'file:' && 'serviceWorker' in navigator)
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {})

// Resolves once the whole application, not just the scores, is in this browser.
const shellReady: Promise<boolean> = android ? Promise.resolve(true)
  : 'serviceWorker' in navigator ? navigator.serviceWorker.ready.then(() => true) : Promise.resolve(false)

function App({ session, leave }: { session: Session; leave: (discardEdits?: boolean) => void }) {
  const [tab, go] = useState(0),
    [side, toggle] = useState(() => innerWidth > 800)
  const [narrow,setNarrow] = useState(() => android && innerWidth <= 800)
  const [detail,showDetail] = useState(false)
  const listOnly = narrow && !detail
  const listScroll = useRef(0)
  const songList = useRef<HTMLDivElement>(null)
  useEffect(()=>{
    if (!android) return
    const resize=()=>{
      const phone=innerWidth<=800
      setNarrow(phone)
      if (!phone) toggle(true)
    }
    window.addEventListener('resize',resize)
    return ()=>window.removeEventListener('resize',resize)
  },[])
  const [search, query] = useState(''),
    [moment, pick] = useState('Tots els moments'),
    [season, seasonal] = useState('Tots els temps'),
    [fav, star] = useState(false)
  const [collection, chooseCollection] = useState('Tots els grups')
  const [forces, chooseForces] = useState('Totes les formacions')
  const [modal, open] = useState(importRequested ? 'import' : ''),
    [draft, edit] = useState<Song>(),
    [adding, add] = useState(false)
  const [stand, displayStand] = useState(false)
  const [showChords, setChords] = useState(true)
  const [startPage, startFrom] = useState<'first'|'last'|'resume'>('resume')
  const [perform, focus] = useState(false),
    [slot, index] = useState(-1),
    [sound, setSound] = useState<Sound>('Orgue litúrgic')
  const [showingMenu,setMenu]=useState(false)
  const [dismissed,dismiss]=useState('')
  const [backupIssue,backupError]=useState(false)
  const [notice, notify] = useState(''),
    [busy, wait] = useState('')
  const [install, prompt] = useState<any>(null)
  const { data, set, problem, lastSync, saving, online, conflict, refreshing, refresh, flush, logout } = useShared(
    session,
    !!modal || !!busy || perform || showingMenu,
    leave, perform,
  )
  const updates = useUpdates(perform || showingMenu || !!busy || !!modal || !online)
  const [legacy, old] = useState<Library>()
  const [versions, historyList] = useState<string[]>([])
  const restoreInput = useRef<HTMLInputElement>(null)
  const [singleImport,single] = useState(false)
  const [pendingScores, reviewScores] = useState<Song[]>([])
  const [importErr, report] = useState('')
  const { songs, selected } = data
  const masses = celebrations(data.masses)
  const mass = masses.find((m) => m.id === data.mass) ?? masses[0]
  const upcoming = nextMass(masses, today())
  const planned = tab === 1 ? mass : upcoming
  const [shell, shellState] = useState(android)
  useEffect(() => { void shellReady.then(shellState) }, [])
  const offline = shell && keepsCopy() && !session.copyIssue
  const preparation = preparationText(usePreparation(planned, songs, perform || !!modal || !!busy || showingMenu))
  // Without a connection, an expired session cannot be opened again.
  const day = (time: number) => new Date(time).toLocaleDateString('sv')
  const expiresFirst = !!planned && Number.isFinite(session.expiry) &&
    planned.date >= day(session.expiry) && planned.date < day(Date.now() + 30 * 86400000)
  const readiness = !offline ? '' : preparation && expiresFirst
    ? 'La sessió caduca abans d’aquesta missa. Per renovar-la, tanca la sessió i torna a entrar.' : preparation
  const entry = slot >= 0 ? mass?.slots[slot] : undefined
  const song = songs.find((s) => s.id === (entry?.songId || selected)) || songs[0]
  useEffect(() => {
    if (!keepsCopy()) return
    if (selected) localStorage.setItem('cantus:last', selected)
    if (mass) localStorage.setItem('cantus:mass', mass.id)
  }, [selected, mass?.id])
  const bookmarkKey = mass && 'cantus:bookmark:' + mass.id
  const resumeSlot = mass
    ? mass.slots.findIndex(s => s.id === localStorage.getItem(bookmarkKey))
    : -1
  useEffect(() => {
    if (stand && entry) localStorage.setItem(bookmarkKey, entry.id)
  }, [stand, bookmarkKey, entry?.id])
  const groups = [...new Set(songs.map((s) => s.collection).filter((v): v is string => !!v))]
  const instruments = [...new Set(songs.map((s) => s.forces).filter((v): v is string => !!v))]
  const searchIndex = useMemo(()=>songs.map(s=>normalize([
    s.title,s.ref,s.author,s.moment,s.season,s.notes,s.forces,s.collection,s.keywords,
    ...(s.also || []), ...(s.times || []),
  ].join(' '))),[songs])
  const needle=normalize(search)
  const matches = songs.filter(
    (s,i) =>
      (!fav || s.favorite) &&
      (moment === 'Tots els moments' || s.moment === moment || s.also?.includes(moment)) &&
      (season === 'Tots els temps' || s.season === season || s.times?.includes(season)) &&
      (collection === 'Tots els grups' || s.collection === collection) &&
      (forces === 'Totes les formacions' || s.forces === forces) &&
      (!needle || searchIndex[i].includes(needle)),
  )
  const currentFilter =
    moment !== 'Tots els moments'
      ? moment
      : season !== 'Tots els temps'
        ? season
        : collection !== 'Tots els grups'
          ? collection
          : forces !== 'Totes les formacions'
            ? forces
            : ''
  const filterActive = !!currentFilter
  const clear = () => {
    query('')
    star(false)
    pick('Tots els moments')
    seasonal('Tots els temps')
    chooseCollection('Tots els grups')
    chooseForces('Totes les formacions')
  }
  function select(s: Song) {
    set({ ...data, selected: s.id })
    if (narrow) {
      showDetail(true)
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    } else if (innerWidth <= 800) toggle(false)
  }
  const suppressClick=useRef(0)
  async function actions(s:Song) {
    if (showingMenu) return
    suppressClick.current=Date.now()+700
    setMenu(true)
    try {
      const {index}=await songMenu(s.title,!!s.pdf||!!s.xml,!!s.favorite)
      if (index===0) {
        set({...data,selected:s.id})
        setChords(true); startFrom('resume'); displayStand(true); focus(true)
      } else if(index===1) select(s)
      else if(index===2) {set({...data,selected:s.id}); open(masses.length?'add':'new')}
      else if(index===3) change({...s,favorite:!s.favorite})
      else if(index===4) showEdit(s)
    } catch {notify('No s’han pogut obrir les opcions.')}
    finally {setMenu(false)}
  }
  function switchTab(n:number) {
    if (n === 0 && tab === 0 && listOnly) songList.current?.scrollTo({top:0,behavior:'smooth'})
    if (n === 0) showDetail(false)
    go(n)
  }
  useEffect(()=>{
    if (!android || !songList.current) return
    songList.current.scrollTop=listScroll.current
  },[tab,listOnly,perform])
  useEffect(()=>{
    if (!nativeShell) return
    const update=()=>void navigation(tab,tab===0 && narrow && detail,!!busy || !!document.querySelector('dialog[open]')).catch(()=>{})
    // Score rendering creates thousands of SVG nodes. Only listen to actual dialogs.
    window.addEventListener('cantus-dialog',update)
    update()
    return ()=>window.removeEventListener('cantus-dialog',update)
  },[tab,narrow,detail,busy,perform,modal])
  useEffect(()=>{
    if (!android) return
    const chooseTab=(event:Event)=>{
      const n=(event as Event & {tab:number}).tab
      if (perform || busy || document.querySelector('dialog[open]') || ![0,1,2].includes(n)) return
      switchTab(n)
    }
    window.addEventListener('cantus-tab',chooseTab)
    return ()=>window.removeEventListener('cantus-tab',chooseTab)
  },[tab,listOnly,perform,busy])
  function change(s: Song) {
    set({ ...data, songs: songs.map((x) => (s.id === x.id ? s : x)) })
  }
  function close() {
    reviewScores([])
    open('')
    report('')
  }
  function showEdit(s: Song, newSong = false) {
    edit(s)
    add(newSong)
    open('edit')
  }
  useEffect(() => {
    if (android) return
    previousLibrary()
      .then(old)
      .catch(() => {})
    const before = (e: Event) => {
      e.preventDefault()
      prompt(e)
    }
    window.addEventListener('beforeinstallprompt', before)
    return () => window.removeEventListener('beforeinstallprompt', before)
  }, [])
  useEffect(() => {
    const timer = setTimeout(() => notify(''), 3800)
    return () => clearTimeout(timer)
  }, [notice])
  useEffect(() => {
    notify('')
  }, [tab])
  useEffect(() => {
    if (!perform) return
    let lock: WakeLockSentinel | undefined,
      done = false
    async function wake() {
      try {
        lock = await navigator.wakeLock?.request('screen')
        if (done) lock?.release()
      } catch {}
    }
    const visible = () => {
      if (!document.hidden) wake()
    }
    wake()
    document.addEventListener('visibilitychange', visible)
    return () => {
      done = true
      lock?.release()
      document.removeEventListener('visibilitychange', visible)
    }
  }, [perform])
  useEffect(()=>{
    if (!android || !perform) return
    return ()=>reading(false)
  },[perform])
  useEffect(()=>{
    if (android && perform) reading(true,stand)
  },[perform,stand])
  useEffect(()=>{
    if (!android || stand) return
    const back=(event:Event)=>{
      const dialog=document.querySelector('dialog[open]')
      if (dialog) dialog.dispatchEvent(new Event('cancel',{cancelable:true}))
      else if (perform) exit()
      else if (tab!==0) switchTab(0)
      else if (narrow && detail) showDetail(false)
      else if (narrow && (search || filterActive || fav)) clear()
      else return
      event.preventDefault()
    }
    window.addEventListener('cantus-back',back)
    return ()=>window.removeEventListener('cantus-back',back)
  },[perform,stand,detail,narrow,tab,search,filterActive,fav])
  useEffect(()=>{
    if(!android || perform)return
    const save=()=>void automatic().then(()=>backupError(false)).catch(()=>backupError(true))
    const timer=setTimeout(save,1500)
    const hide=()=>{if(document.hidden)save()}
    document.addEventListener('visibilitychange',hide)
    return ()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',hide)}
  },[perform])
  function performAt(n: number, chords = true, resumePage = false) {
    setChords(chords)
    startFrom(n < 0 || resumePage ? 'resume' : 'first')
    displayStand(n>=0 || !!song?.pdf || !!song?.xml)
    index(n)
    focus(true)
    if (!android) document.documentElement.requestFullscreen?.().catch(() => {})
  }
  function exit() {
    displayStand(false)
    focus(false)
    index(-1)
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
  }
  async function run(label: string, action: () => Promise<void>) {
    wait(label)
    try {
      await action()
    } catch (e) {
      alert('No s’ha pogut completar l’operació. ' + err(e))
    } finally {
      wait('')
    }
  }
  async function importFiles(input: FileList | null) {
    if (!input?.length) return
    report('')
    wait('Important els cants…')
    const list: Song[] = [],
      errors: string[] = []
    const inputs = Array.from(input)
    const known = new Set(songs.map((s) => s.xml).filter((x): x is string => !!x))
    let skipped = 0
    const zipped = inputs.some((f) => /\.zip$/i.test(f.name))
    for (const f of inputs) {
      try {
        if (/\.zip$/i.test(f.name)) {
          const pack = await readCollection(f, known, wait)
          for (const s of pack.list) {
            list.push(s)
            known.add(s.xml!)
          }
          skipped += pack.skipped
        } else {
          const s = await parseFile(f)
          if (s.xml && known.has(s.xml)) {
            skipped++
            continue
          }
          list.push(s)
          if (s.xml) known.add(s.xml)
        }
      } catch (e) {
        errors.push(f.name + ' · ' + err(e))
      }
    }
    let needsReview=false
    for (const [i,s] of list.entries()) {
      if(!s.xml && !s.pdf) continue
      wait('Comprovant la maquetació · '+(i+1)+' / '+list.length)
      s.warnings=await quality(s)
      s.editionDate=Date.now()
      if(s.warnings.length || suggest(s,songs).possible.length || list.length===1) needsReview=true
      if(i%5===0) await new Promise(resolve=>setTimeout(resolve,0))
    }
    wait('')
    if (!list.length && skipped && !errors.length) {
      report('Aquestes partitures ja són al repertori. No s’ha modificat res.')
      return
    }
    if(needsReview){
      report([...errors, ...(skipped?[skipped+' partitures idèntiques omeses.']:[])].join(' · '))
      single(!zipped && list.length===1)
      reviewScores(list)
      open('review')
      return
    }
    if (!zipped && list.length === 1 && !errors.length) showEdit(list[0], true)
    else if (list.length) {
      set({ ...data, songs: [...list, ...songs], selected: list[0].id })
      clear()
      close()
      toggle(innerWidth > 800)
      notify(
        list.length + ' partitures importades' + (skipped ? ' · ' + skipped + ' de repetides omeses' : ''),
      )
    }
    if (errors.length) {
      if (list.length) alert(errors.join('\n'))
      else report(errors.join('\n'))
    }
  }
  function removeSong() {
    const count = masses.filter((m) => m.slots.some((x) => x.songId === song.id)).length
    if (
      !confirm(
        'Vols eliminar del repertori de tothom «' +
          song.title +
          '»?' +
          (count ? ' També es traurà de ' + count + ' celebracions.' : ''),
      )
    )
      return
    if (narrow) showDetail(false)
    const next = songs.filter((s) => s.id !== song.id)
    set({
      ...data,
      songs: next,
      selected: next[0]?.id || '',
      masses: data.masses.map((m) => withoutSong(m, song.id)),
    })
    close()
  }
  const sidebar = (
    <aside className={'sidebar' + (listOnly ? ' visible phoneLibrary' : side ? ' visible' : '')}>
      <div className="sidehead row">
        <h2>{listOnly ? 'Cançoner' : 'Repertori'}</h2>
        <span className="count">{songs.length}</span>
        <div className="grow" />
        <Icon title="Importa un cant" className="primary" onClick={() => open('import')}>
          <Plus />
        </Icon>
        <Icon title="Tanca el repertori" className="mobile" onClick={() => toggle(false)}>
          <X />
        </Icon>
      </div>
      <div className="search row">
        <Search />
        <input placeholder={listOnly ? 'Cerca per títol, número MD o autor' : 'Cerca un cant…'}
          aria-label="Cerca un cant" enterKeyHint="search" value={search}
          onKeyDown={e=>{if(e.key==='Enter') {e.currentTarget.blur(); if(matches.length===1)select(matches[0])}}}
          onChange={e=>{query(e.target.value); if(songList.current) songList.current.scrollTop=0}} />
        {search && (
          <Icon title="Esborra la cerca" onClick={() => query('')}>
            <X />
          </Icon>
        )}
      </div>
      <div className="filters row">
        <button className={'btn pale grow' + (filterActive ? ' active' : '')} onClick={() => open('filter')}>
          <SlidersHorizontal />
          <span>{currentFilter || moment}</span>
          <ChevronDown />
        </button>
        <Icon
          title="Preferits"
          className={'pale' + (fav ? ' active' : '')}
          aria-pressed={fav}
          onClick={() => star(!fav)}
        >
          <Heart fill={fav ? 'currentColor' : 'none'} />
        </Icon>
      </div>
      <div className="songs" ref={songList} onScroll={e=>{listScroll.current=e.currentTarget.scrollTop}}>
        {upcoming && !needle && !filterActive && !fav && (
          <section className="nextMass" aria-label="Pròxima missa">
            <button className="about" onClick={()=>{set({...data,mass:upcoming.id});switchTab(1)}}>
              <small>Pròxima missa · {dateOf(upcoming.date)}</small>
              <strong>{upcoming.name}</strong>
              <small role="status">{upcoming.slots.length} cants{readiness && ' · '+readiness}</small>
            </button>
            <button className="btn primary" onClick={()=>{set({...data,mass:upcoming.id});performAt(0)}}>
              <Maximize2/> Comença la missa
            </button>
          </section>
        )}
        {listOnly && song && (song.pdf || song.xml) && !needle && !filterActive && !fav && (
          <button className="quickStand" onClick={()=>performAt(-1)}>
            <Cover i={song.art}/>
            <span className="grow"><small>Obre al faristol</small><strong>{song.title}</strong></span>
            <Maximize2/>
          </button>
        )}
        {listOnly && !!matches.length && <div className="songCaption">{fav ? 'Preferits' : needle || filterActive ? 'Resultats' : 'Tots els cants'} · {matches.length}</div>}
        {matches.map((s) => (
          <div key={s.id} className={'song row' + (song?.id === s.id ? ' selected' : '')}>
            <button
              title={s.title}
              aria-pressed={song?.id === s.id}
              className="row grow item"
              onContextMenu={nativeShell ? (event)=>{event.preventDefault();void actions(s)} : undefined}
              onClick={() => {if(Date.now()>suppressClick.current) select(s)}}
            >
              <Cover i={s.art} />
              <div className="truncate">
                <strong>{s.title}</strong>
                <small>
                  {s.final ? '✓ Definitiva · ' : ''}{s.warnings?.length ? 'Revisa · ' : ''}{s.moment}
                  {s.ref ? ' · ' + s.ref : s.pdf ? ' · PDF' : !s.xml ? ' · Àudio' : ''}
                </small>
              </div>
            </button>
            <Icon
              className={s.favorite ? 'liked' : ''}
              title={(s.favorite ? 'Treu dels preferits' : 'Fes preferit') + ' · ' + s.title}
              onClick={() => change({ ...s, favorite: !s.favorite })}
            >
              <Heart fill={s.favorite ? 'currentColor' : 'none'} />
            </Icon>
          </div>
        ))}
        {!matches.length && (
          <div className="empty">
            <Music2 />
            <p>{songs.length ? 'Cap cant coincideix amb la cerca.' : 'El repertori és buit.'}</p>
            {!!songs.length && (
              <button className="btn pale" onClick={clear}>
                Neteja els filtres
              </button>
            )}
          </div>
        )}
      </div>
      <button className="import" onClick={() => open('import')}>
        <Upload />
        Importa partitures
      </button>
    </aside>
  )
  return (
    <div className={'app'+(nativeShell?' withShell':'')+(narrow && detail && tab===0?' readingSong':'')}>
      {!perform && (
        <header>
          {narrow && detail && tab===0 ? <button className="row toLibrary" onClick={()=>showDetail(false)}>
            <ArrowLeft/> Cançoner
          </button> : <button className="brand row" onClick={() => switchTab(0)}>
            <Logo />
            Cantus
          </button>}
          {!nativeShell && <nav>
            {tabs.map((name, i) => {
              const I = icons[i]
              return (
                <button key={i} className={tab === i ? 'chosen' : ''} onClick={() => switchTab(i)}>
                  <I />
                  {name}
                </button>
              )
            })}
          </nav>}
          <div className="row topTools">
            <button
              className="online row"
              title="Estat del repertori compartit"
              onClick={() => open('settings')}
            >
              {online && !problem ? <CloudCheck /> : <CloudOff />}
              <span>
                {saving ? 'Desant…' : problem ? 'Canvis pendents' : online ? 'Compartit' : 'Sense connexió'}
              </span>
            </button>
            <Icon title="Configuració" onClick={() => open('settings')}
              className={updates.available ? 'withUpdate' : ''}
              aria-label={updates.available ? 'Configuració · Actualització disponible' : 'Configuració'}>
              <Settings />
            </Icon>
          </div>
        </header>
      )}
      {nativeShell && updates.available && updates.available!==dismissed && !perform && !modal && !busy && !problem && (
        <div className="updateNotice">
          <button onClick={()=>open('settings')}><Download/> Cantus {updates.available} disponible</button>
          <Icon title="Més tard" onClick={()=>dismiss(updates.available)}><X/></Icon>
        </div>
      )}
      {problem && !perform && (
        <div className="warning syncWarning" role="alert">
          {problem}
          {!conflict && <button onClick={flush}>Torna a desar</button>}
          <button onClick={() => run('Creant la còpia…', () => backup(data))}>Baixa els canvis</button>
          <button onClick={() => refresh(true)}>Actualitza</button>
        </div>
      )}
      {stand && song ? <Stand
          song={song}
          chords={showChords}
          previous={slot>0}
          before={entry && slot>0 ? songs.find(s=>s.id===mass.slots[slot-1]?.songId) : undefined}
          programme={entry && mass.slots.map(x=>({id:x.id,moment:x.moment,title:songs.find(s=>s.id===x.songId)?.title || ''}))}
          current={slot}
          jump={(i)=>{startFrom('first');index(i)}}
          following={entry ? songs.find(s=>s.id===mass.slots[slot+1]?.songId) : undefined}
          moment={entry && (slot+1)+' / '+mass.slots.length+' · '+entry.moment}
          slotId={entry && JSON.stringify([mass.id, entry.id])}
          note={entry?.note}
          start={startPage}
          move={(n)=>{ startFrom(n>0?'first':'last');index(slot+n) }}
          close={exit}
          rehearse={()=>displayStand(false)}
        /> : (tab === 0 || perform) && (
        <div className="desk">
          {!perform && (
            <>
              {!android && side && (
                <button className="scrim" aria-label="Amaga la llista" onClick={() => toggle(false)} />
              )}
              {(!narrow || listOnly) && sidebar}
            </>
          )}
          {listOnly && !perform ? null : song ? (
            <Reader
              key={song.id + '-' + slot + '-' + perform}
              song={song}
              change={change}
              edit={() => showEdit(song)}
              add={() => open(masses.length ? 'add' : 'new')}
              pdf={(chords) =>
                run('Maquetant la partitura…', async () => {
                  const { scorePDF } = await import('./scorePDF')
                  const file = await scorePDF(song, chords)
                  download(
                    file,
                    [song.ref, song.title]
                      .filter(Boolean)
                      .join(' - ')
                      .replace(/[\\/:*?"<>|]/g, '-') + '.pdf',
                  )
                })
              }
              print={(chords) =>
                run('Preparant la impressió…', () =>
                  printScore(song, chords),
                )
              }
              perform={perform}
              focus={(chords) => (perform ? exit() : performAt(-1, chords))}
              stand={chords=>{setChords(chords);startFrom('resume');displayStand(true)}}
              side={side}
              toggleSide={() => narrow ? showDetail(false) : toggle(!side)}
              sound={sound}
              setSound={setSound}
              sequence={
                entry
                  ? {
                      title: slot + 1 + ' / ' + mass.slots.length + ' · ' + entry.moment,
                      subtitle: mass.name,
                      note: entry.note,
                      move: (n) => index(Math.max(0, Math.min(mass.slots.length - 1, slot + n))),
                      prev: slot > 0,
                      next: slot < mass.slots.length - 1,
                    }
                  : undefined
              }
            />
          ) : (
            <div className="empty grow">
              <BookOpen />
              <h2>El teu cançoner</h2>
              <button className="btn primary" onClick={() => open('import')}>
                Importa un cant
              </button>
            </div>
          )}
        </div>
      )}
      {!perform && tab === 1 && (
        <Planner
          data={data}
          set={set}
          start={performAt}
          resumeSlot={resumeSlot}
          ready={readiness}
          resume={() => performAt(resumeSlot, true, true)}
          print={() =>
            run('Preparant el dossier…', () =>
              dossier(
                mass.name + ' · ' + dateOf(mass.date),
                mass.slots.map((x) => ({ ...x, song: songs.find((s) => s.id === x.songId)! })),
              ),
            )
          }
        />
      )}
      {tab === 2 && <Progressions sound={sound} setSound={setSound} />}
      {modal === 'filter' && (
        <Modal title="Filtra el repertori" onClose={close}>
          <label>
            Moment de la missa
            <Select
              label="Moment de la missa"
              value={moment}
              onChange={pick}
              list={['Tots els moments', ...moments]}
            />
          </label>
          <label>
            Temps litúrgic o celebració
            <Select
              label="Temps litúrgic"
              value={season}
              onChange={seasonal}
              list={['Tots els temps', ...seasons]}
            />
          </label>
          {groups.length > 0 && (
            <label>
              Grup del repertori
              <Select
                label="Grup del repertori"
                value={collection}
                onChange={chooseCollection}
                list={['Tots els grups', ...groups]}
              />
            </label>
          )}
          {instruments.length > 0 && (
            <label>
              Formació
              <Select
                label="Formació"
                value={forces}
                onChange={chooseForces}
                list={['Totes les formacions', ...instruments]}
              />
            </label>
          )}
          <button className="btn primary" onClick={close}>
            Mostra els resultats ({matches.length})
          </button>
          <button
            className="btn"
            onClick={() => {
              clear()
              close()
            }}
          >
            Neteja els filtres
          </button>
        </Modal>
      )}
      {modal === 'import' && (
        <Modal title="Importa al repertori" onClose={()=>{if(!busy)close()}}>
          <label
            className="drop"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              if (!busy) importFiles(e.dataTransfer.files)
            }}
          >
            <Upload />
            <strong>{busy || 'Tria el ZIP o altres fitxers'}</strong>
            <small>ZIP de partitures, MusicXML, XML, MXL, PDF o àudio</small>
            <input
              disabled={!!busy}
              aria-label="Tria els fitxers"
              type="file"
              multiple
              accept=".zip,.musicxml,.xml,.mxl,.pdf,.mp3,.ogg,.wav,.aac,.m4a,.flac"
              onChange={(e) => {
                importFiles(e.target.files)
                e.target.value = ''
              }}
            />
          </label>
          {importErr && <p role="alert">{importErr}</p>}
          <p>
            Tot el que importis serà visible per a tothom amb accés. Tria el ZIP sense descomprimir-lo. Es
            conserven els cants i les misses actuals i s’ometen les partitures idèntiques.
          </p>
        </Modal>
      )}
      {modal === 'review' && (
        <Modal title="Revisa la importació" onClose={close}>
          <ImportReview songs={songs} pending={pendingScores} error={importErr} save={(updated,added,count)=>{
            if(singleImport && added.length===1){reviewScores([]);showEdit(added[0],true);return}
            if (count || added.length) {
              const first=updated.find((s,i)=>s!==songs[i])
              set({...data,songs:[...added,...updated],selected:first?.id||added[0]?.id||selected})
              clear()
              toggle(innerWidth>800)
              notify('Partitures actualitzades · '+count+' · Noves · '+added.length)
            }
            close()
          }}/>
        </Modal>
      )}
      {modal === 'edit' && draft && (
        <Modal title={adding ? 'Nou cant' : 'Opcions del cant'} onClose={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (!draft.title.trim()) return
              if (adding) {
                set({ ...data, songs: [draft, ...songs], selected: draft.id })
                clear()
                if (narrow) showDetail(true)
                toggle(innerWidth > 800)
              } else change(draft)
              close()
            }}
          >
            {(draft.xml||draft.pdf) && <Editions song={draft} onChange={edit}/>}
            <label>
              Títol
              <input
                required
                value={draft.title}
                onChange={(e) => edit({ ...draft, title: e.target.value })}
              />
            </label>
            <div className="fields">
              <label>
                Autor o font
                <input value={draft.author} onChange={(e) => edit({ ...draft, author: e.target.value })} />
              </label>
              <label>
                Referència
                <input
                  placeholder="MD 123"
                  value={draft.ref}
                  onChange={(e) => edit({ ...draft, ref: e.target.value })}
                />
              </label>
              <label>
                Moment
                <Select
                  label="Moment"
                  list={moments}
                  value={draft.moment}
                  onChange={(moment) => edit({ ...draft, moment })}
                />
              </label>
              <label>
                Temps o celebració
                <Select
                  label="Temps"
                  list={seasons}
                  value={draft.season}
                  onChange={(season) => edit({ ...draft, season })}
                />
              </label>
            </div>
            <div className="fields">
              <label>
                Grup del repertori
                <input
                  list="groups"
                  value={draft.collection || ''}
                  onChange={(e) => edit({ ...draft, collection: e.target.value })}
                />
                <datalist id="groups">
                  {groups.map((g) => (
                    <option key={g} value={g} />
                  ))}
                </datalist>
              </label>
              <label>
                Formació
                <input
                  list="forces"
                  value={draft.forces || ''}
                  onChange={(e) => edit({ ...draft, forces: e.target.value })}
                />
                <datalist id="forces">
                  {instruments.map((f) => (
                    <option key={f} value={f} />
                  ))}
                </datalist>
              </label>
            </div>
            <label>
              Paraules clau
              <input
                value={draft.keywords || ''}
                onChange={(e) => edit({ ...draft, keywords: e.target.value })}
              />
            </label>
            {(!!draft.also?.length || !!draft.times?.length) && (
              <small>{[...(draft.also || []), ...(draft.times || [])].join(' · ')}</small>
            )}
            <label>
              Notes o lletra
              <textarea
                rows={2}
                value={draft.notes}
                onChange={(e) => edit({ ...draft, notes: e.target.value })}
              />
            </label>
            {(draft.xml || draft.pdf) && (
              <label>
                Enregistrament {draft.audio ? '· adjuntat' : ''}
                <input
                  type="file"
                  accept="audio/*"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f && f.size < 80e6) edit({ ...draft, audio: f })
                    else if (f) alert('L’àudio ha de ser inferior a 80 MB.')
                  }}
                />
              </label>
            )}
            <button disabled={!draft.title.trim()} className="btn primary">
              {adding ? 'Afegeix al repertori' : 'Desa els canvis'}
            </button>
          </form>
          {!adding && (
            <div className="row downloads">
              {(song.xml || song.pdf) && (
                <Icon
                  title="Imprimeix el cant"
                  onClick={() => {
                    close()
                    run('Preparant la impressió…', () =>
                      printScore(song),
                    )
                  }}
                >
                  <Printer />
                </Icon>
              )}
              {song.xml && (
                <button
                  className="btn pale"
                  onClick={() =>
                    download(
                      new Blob([transpose(song.xml!, song.shift)], {
                        type: 'application/vnd.recordare.musicxml+xml',
                      }),
                      song.title + '.musicxml',
                    )
                  }
                >
                  <Download />
                  MusicXML
                </button>
              )}
              {song.pdf && (
                <button className="btn pale" onClick={() => download(song.pdf!, song.title + '.pdf')}>
                  <Download />
                  PDF
                </button>
              )}
              {song.audio && (
                <button
                  className="btn pale"
                  onClick={() =>
                    download(
                      song.audio!,
                      song.audio instanceof File ? song.audio.name : song.title + '.audio',
                    )
                  }
                >
                  <Download />
                  Àudio
                </button>
              )}
              <Icon title="Elimina el cant" className="danger" onClick={removeSong}>
                <Trash2 />
              </Icon>
            </div>
          )}
          {draft.demo && (
            <small>Peça de mostra original de Cantus per practicar, sense referència al Cantoral MD.</small>
          )}
        </Modal>
      )}
      {modal === 'add' && (
        <Modal title="Afegeix a missa" onClose={close}>
          {masses.map((m) => (
            <button
              className="plan pale"
              key={m.id}
              onClick={() => {
                set({
                  ...data,
                  mass: m.id,
                  masses: data.masses.map((x) => (m === x ? placeSong(m, song) : x)),
                })
                notify('Cant afegit a «' + m.name + '»')
                close()
              }}
            >
              <strong>{m.name}</strong>
              <small>{dateOf(m.date)}</small>
            </button>
          ))}
          <button className="btn primary" onClick={() => open('new')}>
            <Plus />
            Nova missa
          </button>
        </Modal>
      )}
      {modal === 'new' && (
        <MassForm
          song={song}
          models={templates(data.masses)}
          cancel={close}
          submit={(m) => {
            set({ ...data, mass: m.id, masses: [m, ...data.masses] })
            notify('Missa creada amb el primer cant')
            close()
          }}
        />
      )}
      {modal === 'history' && (
        <Modal title="Versions anteriors" onClose={() => open('settings')}>
          <p>
            Baixa una de les darreres 20 còpies. Per recuperar-la, tria «Substitueix el repertori compartit» a
            Configuració. El canvi afectarà tothom.
          </p>
          {!versions.length && <p>Encara no hi ha versions desades.</p>}
          {versions.map((v) => {
            const date = new Date(Number(v.split('-')[0]))
            return (
              <button
                className="btn pale"
                key={v}
                disabled={!!busy}
                onClick={() =>
                  run('Baixant la còpia…', async () => {
                    const file = await session.previous(v)
                    download(file, 'Cantus-' + date.toISOString().slice(0, 19).replaceAll(':', '-') + '.zip')
                  })
                }
              >
                <Download />
                {date.toLocaleString('ca-ES', { dateStyle: 'medium', timeStyle: 'medium' })}
              </button>
            )
          })}
        </Modal>
      )}
      {modal === 'settings' && (
        <Modal title="Configuració" onClose={close}>
          {android && <Updates state={updates} blocked={saving || refreshing || conflict || !!problem || !online}/>}
          {(android || session.remember) && <div className="syncCard" role="status">
            <strong>{conflict ? 'Cal revisar els canvis' : problem ? 'Canvis pendents' : saving ? 'Desant…' : online ? 'Repertori sincronitzat' : 'Repertori local'}</strong>
            <span>{songs.length} {android ? 'cants al dispositiu' : 'cants'}{lastSync ? ' · Última comprovació ' + new Date(lastSync).toLocaleTimeString('ca-ES') : ''}</span>
            <span>{session.permanent ? 'Sessió permanent en aquest dispositiu' : 'Sessió temporal fins al '+new Date(session.expiry).toLocaleString('ca-ES')}</span>
            {!android && <span>{offline ? 'Es pot obrir sense connexió en aquest navegador'
              : session.copyIssue || 'Encara no es pot obrir sense connexió'}</span>}
          </div>}
          <h3>Repertori compartit</h3>
          <ReviewPanel songs={songs} />
          <p>
            Hi ha {songs.length} partitures i {masses.length} misses. Tothom amb la contrasenya pot afegir,
            modificar i eliminar contingut. Els canvis es desen al servidor.
          </p>
          <button
            className="btn pale"
            disabled={saving || refreshing}
            onClick={() => {
              close()
              refresh(true)
            }}
          >
            <RefreshCw /> Actualitza el repertori
          </button>
          <button className="btn pale" onClick={logout}>
            <LogOut /> Tanca la sessió
          </button>
          {android && backupIssue && <p role="alert">No s’ha pogut fer la còpia personal automàtica. Comprova l’espai del dispositiu.</p>}
          {android && <PersonalPanel data={data}/>}
          <h3>{android?'Còpies del repertori compartit':'Còpies de seguretat'}</h3>
          <button className="btn primary" onClick={() => run('Creant la còpia…', () => backup(data))}>
            <Download />
            Desa una còpia ZIP
          </button>
          <button
            className="btn pale"
            disabled={!!busy}
            onClick={() =>
              run('Carregant les versions…', async () => {
                historyList(await session.versions())
                open('history')
              })
            }
          >
            <RefreshCw /> Versions anteriors
          </button>
          <button className="btn pale" onClick={() => restoreInput.current?.click()}>
            <Upload />
            Substitueix el repertori compartit
          </button>
          <input
            hidden
            ref={restoreInput}
            type="file"
            accept=".zip"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (!file) return
              run('Comprovant la còpia…', async () => {
                const copy = await restore(file)
                if (
                  confirm(
                    'Això substituirà el repertori i les misses de TOTHOM per ' +
                      copy.songs.length +
                      ' cants i ' +
                      celebrations(copy.masses).length +
                      ' misses?',
                  )
                ) {
                  set(copy)
                  go(0)
                  clear()
                  close()
                  notify('Còpia carregada')
                }
              })
              e.target.value = ''
            }}
          />
          {legacy && (
            <button className="btn pale" onClick={() => run('Recuperant la còpia…', () => backup(legacy))}>
              <Download /> Baixa la còpia local anterior
            </button>
          )}
          <h3>Accés</h3>
          {android ? <p>{session.permanent ? 'Pots obrir el cançoner sense cobertura. En tancar la sessió hauràs de tornar a identificar-te.' : 'Per activar la sessió permanent, torna a entrar amb «Mantén la sessió oberta» activat.'} Els canvis pendents se sincronitzen en recuperar la connexió. La sincronització s’atura durant el mode missa.</p> : <p>
            {session.remember
              ? 'Pots obrir Cantus sense connexió en aquest navegador fins que caduqui la sessió. Els canvis pendents s’envien en recuperar la connexió. En tancar la sessió s’esborra la còpia de les partitures.'
              : 'Aquesta sessió dura un màxim de 10 hores i no es pot obrir sense connexió. Per poder-ho fer, torna a entrar amb «Recorda’m durant 30 dies» marcat.'}
            {' '}Les anotacions del faristol es desen només en aquest navegador.
          </p>}
          {install && (
            <button
              className="btn pale"
              onClick={() => {
                install.prompt()
                prompt(null)
              }}
            >
              Instal·la Cantus
            </button>
          )}
          <h3>Dreceres</h3>
          <p>
            Fes clic a la partitura per saltar a una nota. L’espai inicia o pausa l’assaig i les fletxes
            canvien de compàs. Al faristol, l’espai, les fletxes i AvPàg i RePàg giren full. Esc mostra les
            eines i, si el tornes a prémer, surt del mode missa.
          </p>
        </Modal>
      )}
      {notice && (
        <div className="toast" role="status">
          <Check />
          {notice}
        </div>
      )}
      {busy && <div className="busy">{busy}</div>}
    </div>
  )
}
function Cantus() {
  const [session, enter] = useState<Session>()
  const [restoring, setRestoring] = useState(true)
  useEffect(() => {
    let active = true
    async function start() {
      const token = await savedToken()
      if (!token) return
      try {
        const s = await resume(token)
        if (active && (await savedToken()) === token) enter(s)
      } catch (err) {
        if (err instanceof Failure && err.status === 401 && (await savedToken()) === token) await forget()
        else if (android) alert('No s’ha pogut obrir la còpia local. Torna a entrar amb connexió.')
      }
    }
    start().catch(() => {}).finally(() => { if (active) setRestoring(false) })
    const changed = (event: StorageEvent) => {
      if ((event.key === sessionKey || event.key === null) && !event.newValue) {
        enter(undefined)
        void sessionClosed().catch(() => {})
      }
    }
    window.addEventListener('storage', changed)
    return () => {
      active = false
      window.removeEventListener('storage', changed)
    }
  }, [])
  if (restoring) return <main className="entry"><section role="status">Obrint el repertori…</section></main>
  function leave(discardEdits = false) {
    void forget(discardEdits).catch(() => alert('No s’ha pogut eliminar la sessió local.'))
    enter(undefined)
  }
  return session ? <App session={session} leave={leave} /> : <Entry enter={enter} />
}
createRoot(document.getElementById('root')!).render(<Cantus />)

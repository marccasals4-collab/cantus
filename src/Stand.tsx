import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Headphones, LockKeyhole, LockKeyholeOpen, PenLine, Undo2, X, Check, BookOpen, File, ArrowUpToLine, ArrowDownToLine } from 'lucide-react'
import worker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { Song } from './music'
import { seal, unseal } from './vault'
import { pedal, tapZone, targetPage, type Direction } from './turns'
import './stand.css'

type Stroke = { color: string; path: string }
type Sheet = { doc: PDFDocumentProxy; key: string; trim: boolean }
type Props = {
  song: Song
  following?: Song
  chords: boolean
  moment?: string
  note?: string
  slotId?: string
  previous: boolean
  start: 'first' | 'last' | 'resume'
  move: (n: Direction) => void
  close: () => void
  rehearse: () => void
}

// Retain at most the current and next score. Warming the next item avoids
// engraving a whole MusicXML file on the beat when the organist turns a page.
async function openSheet(song: Song, chords: boolean): Promise<Sheet> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  pdfjs.GlobalWorkerOptions.workerSrc = worker
  const source = song.xml ? new TextEncoder().encode(song.xml) : await song.pdf!.arrayBuffer()
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', source))
  const fingerprint = Array.from(digest, x => x.toString(16).padStart(2, '0')).join('')
  const key = ['ink1',song.id,fingerprint,song.shift,chords].join('/')
  const file = song.xml ? await (await import('./scorePDF')).scorePDF(song, chords) : song.pdf!
  const doc = await pdfjs.getDocument({data: await file.arrayBuffer(), isEvalSupported:false}).promise
  return {doc, key, trim: !!song.xml}
}

let inkQueue = Promise.resolve()
function saveInk(id: string, lines: Stroke[]) {
  const saving = inkQueue.then(() => seal(id, new Blob([JSON.stringify(lines)])))
  inkQueue = saving.catch(() => {})
  return saving
}

function Leaf({sheet, num, color, penOnly, visible, failure, undo, selected, pick}: {
  sheet: Sheet; num: number; color:string; penOnly:boolean; visible:boolean; failure:(text:string)=>void
  undo:number; selected:boolean; pick:()=>void
}) {
  const id = sheet.key + '/' + num
  const host = useRef<HTMLDivElement>(null)
  const [ink, display] = useState<Stroke[]>([])
  const [loaded, ready] = useState(false)
  const [unreadable, markUnreadable] = useState(false)
  const [ratio, aspect] = useState(0.707)
  const draft = useRef<SVGPathElement>(null)
  const active = useRef<{id:number;path:string} | null>(null)
  const undoId = useRef(undo)
  useEffect(() => {
    let disposed = false
    let cancel: (()=>void) | undefined
    const parent = host.current!
    async function paint() {
      const page = await sheet.doc.getPage(num+1)
      if (disposed) return
      const basic = page.getViewport({scale:1})
      const viewport = page.getViewport({scale: Math.min(2100/basic.width, Math.sqrt(3900000/basic.width/basic.height))})
      // Cantus leaves at least 26 pt side margins on its A4 pages.
      // External PDFs may extend to the edge, so they are never cropped.
      const dx = sheet.trim ? Math.floor(viewport.width * 0.033) : 0
      const dy = sheet.trim ? Math.floor(viewport.height * 0.024) : 0
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width) - 2*dx
      canvas.height = Math.ceil(viewport.height) - 2*dy
      aspect(canvas.width / canvas.height)
      const task = page.render({canvas,viewport,transform:[1,0,0,1,-dx,-dy]})
      cancel = () => {
        task.cancel()
        canvas.width = canvas.height = 0
      }
      try { await task.promise } finally { page.cleanup() }
      if (disposed) return
      parent.replaceChildren(canvas)
      await inkQueue
      const saved = await unseal(id)
      const lines = saved ? JSON.parse(await saved.text()) : []
      if (!disposed) { display(lines); ready(true) }
    }
    void paint().catch(()=>{if(!disposed)markUnreadable(true)})
    return () => { disposed = true; cancel?.(); parent.replaceChildren() }
  },[id,sheet])
  // A faulty page being preloaded must not cover the page being played.
  useEffect(()=>{
    if (visible && unreadable) failure('No s’ha pogut obrir la pàgina. Torna al lector d’assaig.')
  },[visible,unreadable])
  function commit(lines: Stroke[]) {
    display(lines)
    void saveInk(id,lines).catch(()=>failure('No s’ha pogut desar l’anotació. Comprova l’espai disponible.'))
  }
  useEffect(()=>{
    if(undoId.current !== undo && selected && loaded && ink.length) commit(ink.slice(0,-1))
    undoId.current=undo
  },[undo])
  function cancelStroke() {
    active.current=null
    draft.current?.removeAttribute('d')
  }
  useEffect(()=>{
    window.addEventListener('resize',cancelStroke)
    return ()=>window.removeEventListener('resize',cancelStroke)
  },[])
  useEffect(cancelStroke,[color,visible,penOnly])
  function point(e: React.PointerEvent<SVGSVGElement>) {
    const box=e.currentTarget.getBoundingClientRect()
    return Math.round((e.clientX-box.left)*1000/box.width)+' '+Math.round((e.clientY-box.top)*1000/box.height)
  }
  return <div className={'leafSlot'+(visible?'':' waiting')} aria-hidden={!visible}>
    <div className="leaf" style={{aspectRatio:ratio,width:'min(100cqw, '+100*ratio+'cqh)'}}>
      <div ref={host} className="paperCanvas" />
      {!loaded && <span className="sheetLoading">Preparant el full…</span>}
      <svg className="ink" viewBox="0 0 1000 1000" preserveAspectRatio="none"
        style={{pointerEvents:color && loaded ? 'auto':'none'}}
        onPointerDown={e=>{
          if (!color || active.current || !e.isPrimary || e.button!==0) return
          if ((penOnly && e.pointerType!=='pen') || Math.max(e.width,e.height)>35) return
          pick()
          e.currentTarget.setPointerCapture(e.pointerId)
          const line='M'+point(e)+'l0.2 0'
          active.current={id:e.pointerId,path:line}
          draft.current!.setAttribute('d',line)
        }}
        onPointerMove={e=>{
          const stroke=active.current
          if (!stroke || stroke.id!==e.pointerId) return
          stroke.path+='L'+point(e)
          draft.current?.setAttribute('d',stroke.path)
        }}
        onPointerUp={e=>{
          const stroke=active.current
          if(stroke?.id!==e.pointerId)return
          commit([...ink,{color,path:stroke.path}])
          cancelStroke()
        }}
        onPointerCancel={e=>{if(active.current?.id===e.pointerId)cancelStroke()}}
        onLostPointerCapture={e=>{if(active.current?.id===e.pointerId)cancelStroke()}}>
        {ink.map((s,i)=><path key={i} stroke={s.color} d={s.path}/>)}
        <path ref={draft} stroke={color || 'none'} />
      </svg>
    </div>
  </div>
}

export function Stand({song,following,chords,moment,note,slotId,previous,start,move,close,rehearse}:Props) {
  // The same song can occur more than once in a celebration. Ink belongs
  // to the score, while the page belongs to this occurrence.
  const pageKey = (s: Sheet) => 'page:' + s.key + (slotId ? ':' + slotId : '')
  const cache=useRef(new Map<Song,Promise<Sheet>>()).current
  const [sheet, show]=useState<Sheet>()
  const [page,go]=useState(0)
  const [landscape,rotate]=useState(innerWidth>innerHeight)
  const [dual,pair]=useState(true)
  const [controls,menu]=useState(false)
  const [locked,lock]=useState(false)
  const [color,pen]=useState('')
  const [penOnly,restrictPen]=useState(false)
  const [toolsAbove,dockAbove]=useState(false)
  const [chosen,select]=useState(0)
  const [undo,revert]=useState(0)
  const [message,tell]=useState('')
  const [error,fail]=useState('')
  const touch=useRef<{x:number;y:number;id:number;at:number}|null>(null)
  const count=sheet?.doc.numPages || 0
  const spread=landscape && dual && count>1
  const first=spread ? page-page%2 : page
  const last=spread ? Math.min(first+1,count-1):first
  function evict(key:Song) {
    void cache.get(key)?.then(s=>s.doc.destroy()).catch(()=>{})
    cache.delete(key)
  }
  useEffect(()=>{
    const resize=()=>{touch.current=null;rotate(innerWidth>innerHeight)}
    window.addEventListener('resize',resize)
    if (!localStorage.getItem('cantus:guided')) {
      tell('Toca la dreta per avançar, l’esquerra per tornar i el centre per veure els controls.')
      localStorage.setItem('cantus:guided','1')
    }
    return ()=>{window.removeEventListener('resize',resize); for(const key of cache.keys())evict(key)}
  },[])
  useEffect(()=>{
    if (!message) return
    const t=setTimeout(()=>tell(''),message.length>48?4800:1800)
    return ()=>clearTimeout(t)
  },[message])
  useEffect(()=>{
    let stopped=false
    let timer:number
    touch.current=null;show(undefined);fail('');pen('');menu(false)
    for (const key of cache.keys()) if (key!==song && key!==following) evict(key)
    const get=(s:Song)=>{
      if (!cache.has(s)) cache.set(s,openSheet(s,chords))
      return cache.get(s)!
    }
    if (!song.xml && !song.pdf) {
      fail('Aquest cant només té àudio. Obre l’assaig per escoltar-lo.')
      return
    }
    get(song).then(s=>{
      if(stopped)return
      const end=s.doc.numPages-1
      const saved=Number(localStorage.getItem(pageKey(s))) || 0
      const n=start==='last'?end:start==='resume'?Math.min(end,Math.max(0,saved)):0
      go(n);select(n);show(s)
      if (following && (following.xml || following.pdf)) timer=window.setTimeout(()=>{
        void get(following).catch(()=>cache.delete(following))
      },300)
    }).catch(()=>{if(!stopped)fail('No s’ha pogut maquetar aquesta peça. Pots obrir el lector d’assaig.')})
    return ()=>{stopped=true;clearTimeout(timer)}
  },[song,following,chords,slotId])
  useEffect(()=>{
    if (sheet) localStorage.setItem(pageKey(sheet),String(page))
  },[sheet,page])
  function turn(direction:Direction) {
    if (color) return
    touch.current=null
    const next=targetPage(page,count,spread,direction)
    if (next!==null) {fail('');go(next);select(next);menu(false);tell('');return}
    if (direction===1 ? !!following : previous) move(direction)
    else tell(direction===1?'Final del cant':'Primer full')
  }
  function toggle() {
    touch.current=null
    tell('')
    if (color) {pen('');menu(true)}
    else menu(!controls)
  }
  useEffect(()=>{
    const back=()=>{if(color || !controls)toggle();else if(!locked)close()}
    const key=(e:KeyboardEvent)=>{
      if(e.altKey||e.ctrlKey||e.metaKey)return
      if(e.key==='Escape'){e.preventDefault();back();return}
      const step=pedal(e.key)
      if(!step || (e.key===' ' && controls && e.target instanceof HTMLButtonElement))return
      e.preventDefault()
      if(!e.repeat && (sheet || error)) turn(step)
    }
    window.addEventListener('keydown',key)
    window.addEventListener('cantus-back',back)
    const next=()=>{if(sheet || error)turn(1)}
    const previous=()=>{if(sheet || error)turn(-1)}
    window.addEventListener('cantus-next',next)
    window.addEventListener('cantus-previous',previous)
    return ()=>{
      window.removeEventListener('keydown',key)
      window.removeEventListener('cantus-back',back)
      window.removeEventListener('cantus-next',next)
      window.removeEventListener('cantus-previous',previous)
    }
  })
  const slots:number[]=[]
  for(let n=Math.max(first-1,0);n<=Math.min(count-1,last+(spread?2:1));n++)slots.push(n)
  return <main className="stand" aria-label="Faristol">
    <div className="sheets"
      onPointerDown={e=>{
        if(color || !sheet || touch.current || !e.isPrimary || e.button!==0 || Math.max(e.width,e.height)>35){touch.current=null;return}
        e.currentTarget.setPointerCapture(e.pointerId)
        touch.current={x:e.clientX,y:e.clientY,id:e.pointerId,at:Date.now()}
      }}
      onPointerMove={e=>{
        const t=touch.current
        if (t && (e.pointerId!==t.id || Math.hypot(e.clientX-t.x,e.clientY-t.y)>17)) touch.current=null
      }}
      onPointerCancel={()=>touch.current=null}
      onLostPointerCapture={()=>touch.current=null}
      onPointerUp={e=>{
        const t=touch.current
        touch.current=null
        if (!t || t.id!==e.pointerId || color || Math.hypot(e.clientX-t.x,e.clientY-t.y)>17 || Date.now()-t.at>600)return
        const n=tapZone(t.x/innerWidth)
        if (!n || controls) toggle()
        else if (!locked) turn(n)
        else tell('Toc bloquejat · Toca el centre per desbloquejar')
      }}>
      {sheet && slots.map(n=><Leaf key={sheet.key+':'+n} sheet={sheet} num={n} visible={n>=first&&n<=last}
        color={color} penOnly={penOnly} selected={chosen===n} pick={()=>{select(n);go(n)}} failure={fail} undo={undo}/>)}
      {!sheet && !error && <span className="sheetLoading">Preparant la partitura…</span>}
    </div>
    {message && !controls && <div role="status" className="standToast">{message}</div>}
    {(controls || error) && !color && <div className="standTop">
      <div><small>{moment || song.ref || 'Mode missa'} · {count ? (first+1)+(last>first?'–'+(last+1):'')+' / '+count : 'Faristol'}</small>
        <h3>{song.title}</h3>{note && <p>{note}</p>}{error && <p role="alert">{error}</p>}</div>
      <button onClick={close} disabled={locked && !error}><X/> Surt</button>
    </div>}
    {(controls || error || color) && <div className={'standBar'+(color && toolsAbove?' above':'')}>
      {color ? <>
        {['#1456b3','#ae2833','#167048','#222222'].map((c,i)=><button key={c}
          aria-label={['Blau','Vermell','Verd','Negre'][i]} aria-pressed={color===c} onClick={()=>pen(c)}>
          <span style={{background:c}}/></button>)}
        <button aria-pressed={penOnly} onClick={()=>restrictPen(!penOnly)}><PenLine/> Només llapis</button>
        <button aria-label={toolsAbove?'Mou les eines a baix':'Mou les eines a dalt'} onClick={()=>dockAbove(!toolsAbove)}>
          {toolsAbove?<ArrowDownToLine/>:<ArrowUpToLine/>}
        </button>
        <button aria-label="Desfés el darrer traç" onClick={()=>revert(undo+1)}><Undo2/></button>
        <button onClick={()=>{pen('');menu(false)}}><Check/> Fet</button>
      </> : <>
        <button aria-label="Pàgina anterior" disabled={locked || (!first && !previous)} onClick={()=>turn(-1)}><ChevronLeft/></button>
        {!locked && <>
          <button onClick={rehearse}><Headphones/> Assaig</button>
          {landscape && count>1 && <button aria-label="Canvia entre un full i dos" onClick={()=>pair(!dual)}>{dual?<File/>:<BookOpen/>}</button>}
          {sheet && <button onClick={()=>{select(page);pen('#1456b3')}}><PenLine/> Anota</button>}
        </>}
        {sheet && <button aria-pressed={locked} onClick={()=>{lock(!locked);menu(false);tell(locked?'Toc activat':'Toc bloquejat · El pedal continua actiu')}}>
          {locked?<LockKeyholeOpen/>:<LockKeyhole/>}{locked?'Desbloqueja':'Bloqueja'}</button>}
        <button aria-label="Pàgina següent" disabled={locked || (last>=count-1 && !following)} onClick={()=>turn(1)}><ChevronRight/></button>
      </>}
    </div>}
  </main>
}

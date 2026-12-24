import {automatic} from './personal'
import { useStandGestures } from './gestures'
import { margins,whole,type WindowBox } from './margins'
import { advance,halfTurn,pageShape,region,screens,type PageShape,type Place,type View } from './screens'
import { Scan, Maximize } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Headphones, LockKeyhole, LockKeyholeOpen, PenLine, Undo2, X, Check, BookOpen, File, Columns2, SquareSplitVertical, ZoomIn, ArrowUpToLine, ArrowDownToLine, ListMusic } from 'lucide-react'
import worker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
import type { Song } from './music'
import { sheetFile } from './prepared'
import { seal, unseal } from './vault'
import { pedal, tapZone, targetPage, type Direction } from './turns'
import './stand.css'

type Stroke = { color: string; path: string }
type Sheet = { doc: PDFDocumentProxy; pages: Promise<PDFPageProxy>[]; key: string; trim: boolean; painting: Map<number,Promise<void>> }
type Props = {
  song: Song
  following?: Song
  before?: Song
  programme?: { id: string; moment: string; title: string }[]
  current?: number
  jump?: (i: number) => void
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

// Retain at most the previous, current and next score. Warming the next item avoids
// engraving a whole MusicXML file on the beat when the organist turns a page.
async function openSheet(song: Song, chords: boolean): Promise<Sheet> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  pdfjs.GlobalWorkerOptions.workerSrc = worker
  const source = song.xml ? new TextEncoder().encode(song.xml) : await song.pdf!.arrayBuffer()
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', source))
  const fingerprint = Array.from(digest, x => x.toString(16).padStart(2, '0')).join('')
  const key = ['ink1',song.id,fingerprint,song.shift,chords].join('/')
  const file = await sheetFile(song, chords)
  const doc = await pdfjs.getDocument({data: await file.arrayBuffer(), isEvalSupported:false}).promise
  // PDF.js 5.4 shares the page count between open documents, so the pages must be
  // requested before the next song is loaded. Drawing them is still left for later.
  const pages = Array.from({length:doc.numPages},(_,i)=>doc.getPage(i+1))
  for (const page of pages) page.catch(()=>{})
  return {doc, pages, key, trim: !!song.xml, painting: new Map()}
}

let inkQueue = Promise.resolve()
let safetyTimer=0
export function inkSaved(){return inkQueue}
function saveInk(id: string, lines: Stroke[]) {
  const saving = inkQueue.then(() => seal(id, new Blob([JSON.stringify(lines)])))
  inkQueue = saving.catch(() => {})
  clearTimeout(safetyTimer)
  safetyTimer=window.setTimeout(()=>void inkQueue.then(automatic).catch(()=>{}),2500)
  return saving
}

// Rows below this point hold the footer printed by Cantus on its own pages.
const footer = 0.97

function Leaf({box,tall,fine,measured,place,sheet, num, color, penOnly, visible, failure, undo, selected, pick}: {
  box:WindowBox; tall:number; fine:boolean; measured:(id:string,shape:PageShape|null)=>void
  place?:{divided?:boolean;style?:React.CSSProperties}; sheet: Sheet; num: number; color:string; penOnly:boolean; visible:boolean; failure:(text:string)=>void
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
    // A page cannot be cleaned up by one drawing while another one is using it.
    const previous = sheet.painting.get(num)
    async function paint() {
      await previous
      if (disposed) return
      const page = await sheet.pages[num]
      if (disposed) return
      const basic = page.getViewport({scale:1})
      const viewport = page.getViewport({scale: Math.min((fine?2600:2100)/basic.width, Math.sqrt((fine?7600000:3900000)/basic.width/basic.height))})
      // Cantus leaves at least 26 pt side margins on its A4 pages.
      // Retain the original coordinate system of older annotations.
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
      const shape=pageShape(canvas,margins(canvas),sheet.trim?footer:1)
      parent.replaceChildren(canvas)
      await inkQueue
      const saved = await unseal(id)
      const lines: Stroke[] = saved ? JSON.parse(await saved.text()) : []
      if (disposed) return
      // Marks below the music also count as content.
      for (const {path} of lines) for (const [,y] of path.matchAll(/[ML]-?[\d.]+ (-?[\d.]+)/g))
        shape.end=Math.min(1,Math.max(shape.end,Number(y)/1000))
      measured(id,shape)
      display(lines)
      ready(true)
    }
    sheet.painting.set(num,paint().catch(()=>{if(!disposed){markUnreadable(true);measured(id,null)}}))
    return () => { disposed = true; cancel?.(); parent.replaceChildren() }
  },[id,sheet,fine])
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
  return <div className={'leafSlot'+(visible?'':' waiting')+(place?.divided?' divided':'')} style={visible?place?.style:undefined} aria-hidden={!visible}>
    <div className="leaf" style={{aspectRatio:ratio*box.w/box.h,width:'min(100cqw, '+100*ratio*box.w/tall+'cqh)',overflow:'hidden'}}>
      <div className="leafArt" style={{position:'absolute',width:100/box.w+'%',height:100/box.h+'%',left:-100*box.x/box.w+'%',top:-100*box.y/box.h+'%'}}>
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
      </svg></div>
    </div>
  </div>
}

export function Stand({song,following,before,programme,current,jump,chords,moment,note,slotId,previous,start,move,close,rehearse}:Props) {
  // The same song can occur more than once in a celebration. Ink belongs
  // to the score, while the page belongs to this occurrence.
  const pageKey = (s: Sheet) => 'page:' + s.key + (slotId ? ':' + slotId : '')
  const cache=useRef(new Map<Song,Promise<Sheet>>()).current
  const [sheet, show]=useState<Sheet>()
  const [place,go]=useState<Place>({page:0,part:0})
  const page=place.page
  const [size,resized]=useState({w:innerWidth,h:innerHeight})
  const landscape=size.w>size.h
  const [preferred,prefer]=useState<View>(()=>({'0':'one','2':'large'} as Record<string,View>)[localStorage.getItem('cantus:dual') || ''] || 'two')
  const [split,splitTurns]=useState(()=>localStorage.getItem('cantus:split')==='1')
  const [shapes,shape]=useState<Record<string,PageShape|null>>({})
  const [options,showOptions]=useState(false)
  const [controls,menu]=useState(false)
  const [locked,lock]=useState(false)
  const [index,showIndex]=useState(false)
  const [color,pen]=useState('')
  const [penOnly,restrictPen]=useState(()=>localStorage.getItem('cantus:pen')==='1')
  const [toolsAbove,dockAbove]=useState(()=>localStorage.getItem('cantus:above')==='1')
  useEffect(()=>{
    localStorage.setItem('cantus:dual',{one:'0',two:'1',large:'2'}[preferred])
    localStorage.setItem('cantus:split',split?'1':'0')
    localStorage.setItem('cantus:pen',penOnly?'1':'0')
    localStorage.setItem('cantus:above',toolsAbove?'1':'0')
  },[preferred,split,penOnly,toolsAbove])
  const [chosen,select]=useState(0)
  const [undo,revert]=useState(0)
  const [message,tell]=useState('')
  const [error,fail]=useState('')
  const [crop,setCrop]=useState(()=>localStorage.getItem('cantus:crop')!=='0')
  const count=sheet?.doc.numPages || 0
  const view:View=!landscape || (preferred==='two' && count<2) ? 'one' : preferred
  const spread=view==='two'
  const gradual=split && view!=='large'
  const first=spread ? page-page%2 : page
  const last=spread ? Math.min(first+1,count-1):first
  // Halfway through a turn, the next page already replaces the music just played.
  const upcoming=gradual && place.part ? targetPage(page,count,spread,1) : null
  const trim=landscape && (crop || view==='large')
  const shapeOf=(n:number)=>sheet && shapes[sheet.key+'/'+n]
  const measured=useCallback((id:string,s:PageShape|null)=>shape(all=>({...all,[id]:s})),[])
  const partsOf=(n:number)=>{
    const s=shapeOf(n)
    return s ? screens(s,region(s,crop,true),size.w,size.h) : []
  }
  const parts=view==='large' ? partsOf(page) : []
  const part=Math.min(place.part,Math.max(0,parts.length-1))
  function boxOf(n:number):{box:WindowBox;tall:number} {
    const s=shapeOf(n)
    if(!s)return {box:whole,tall:1}
    const box=region(s,crop,trim)
    if(view!=='large')return {box,tall:box.h}
    const all=partsOf(n),{top,bottom}=all[n===page?part:0]
    return {box:{...box,y:top,h:bottom-top},tall:Math.max(...all.map(p=>p.bottom-p.top))}
  }
  const seam=upcoming!==null && !spread ? halfTurn(shapeOf(page)||undefined,shapeOf(upcoming)||undefined,crop,trim,size.w,size.h) : undefined
  function evict(key:Song) {
    void cache.get(key)?.then(s=>s.doc.destroy()).catch(()=>{})
    cache.delete(key)
  }
  useEffect(()=>{
    let sideways=innerWidth>innerHeight
    const resize=()=>{
      resized({w:innerWidth,h:innerHeight})
      if(sideways!==innerWidth>innerHeight)go(p=>({...p,part:0}))
      sideways=innerWidth>innerHeight
    }
    window.addEventListener('resize',resize)
    if (!localStorage.getItem('cantus:guided')) {
      tell('Toca els costats per girar full, el centre per veure les eines i amplia amb dos dits.')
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
    show(undefined);fail('');pen('');menu(false);showIndex(false);showOptions(false);shape({})
    for (const key of cache.keys()) if (key!==song && key!==following && key!==before) evict(key)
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
      go({page:n,part:start==='last'?Infinity:0});select(n);show(s)
      if (following && (following.xml || following.pdf)) timer=window.setTimeout(()=>{
        void get(following).catch(()=>cache.delete(following))
      },300)
    }).catch(()=>{if(!stopped)fail('No s’ha pogut maquetar aquesta peça. Pots obrir el lector d’assaig.')})
    return ()=>{stopped=true;clearTimeout(timer)}
  },[song,following,before,chords,slotId])
  useEffect(()=>{
    if (sheet) localStorage.setItem(pageKey(sheet),String(page))
  },[sheet,page])
  function turn(direction:Direction) {
    if (color) return
    // Its divisions are not known yet: a turn now could skip half a page.
    if (view==='large' && sheet && shapeOf(page)===undefined) return
    showIndex(false);showOptions(false)
    const next=advance({page,part:view==='large'?part:upcoming===null?0:1},direction,{count,view,gradual,parts:Math.max(1,parts.length)})
    if (next!==null) {fail('');go(next);select(next.page);menu(false);tell('');return}
    if (direction===1 ? !!following : previous) move(direction)
    else tell(direction===1?'Final del cant':'Primer full')
  }
  function toggle() {
    tell('')
    if (index || options) {showIndex(false);showOptions(false);menu(false);return}
    if (color) {pen('');menu(true)}
    else menu(!controls)
  }
  useEffect(()=>{
    const back=()=>{if(color || index || options || !controls)toggle();else if(!locked)close()}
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
  const gestures=useStandGestures([sheet?.key,first,place.part,view,crop].join(':'),!!color,x=>{
    if(!sheet)return
    const direction=tapZone(x)
    if(!direction||controls||gestures.zoomed)toggle()
    else if(!locked)turn(direction)
    else tell('Toc bloquejat · Toca el centre per desbloquejar')
  },direction=>{if(sheet&&!controls&&!locked)turn(direction)})
  const slots:number[]=[]
  for(let n=Math.max(first-1,0);n<=Math.min(count-1,last+(spread?2:1)+(upcoming===null?0:1));n++)slots.push(n)
  const visible=(n:number)=>upcoming===null ? n>=first&&n<=last : n===upcoming || n===(spread?first+1:page)
  function placeOf(n:number):{divided?:boolean;style?:React.CSSProperties} {
    if(seam)return {style:{position:'absolute',inset:0,
      clipPath:n===page ? 'inset('+100*seam.from+'% 0 0 0)' : 'inset(0 0 '+100*(1-seam.to)+'% 0)'}}
    if(!spread)return {}
    // The right-hand page stays where it is until the turn is completed.
    return {divided:n===first+1,style:n===upcoming ? {order:-1} : undefined}
  }
  function choose(next:View) {
    prefer(next);go({page,part:0});showOptions(false);menu(false)
  }
  const views:[View,string,string,React.ReactNode][]=[
    ['two','Dos fulls','Tot a la vista, sense girar en els cants de dos fulls.',<BookOpen/>],
    ['large','Mig full ampliat','La música més gran. Cada toc avança mig full, sense tallar cap pentagrama.',<ZoomIn/>],
    ['one','Un full','El full sencer, centrat a la pantalla.',<File/>],
  ]
  return <main className="stand" aria-label="Faristol">
    <div className="sheets" ref={gestures.view}>
      {sheet && slots.map(n=><Leaf {...boxOf(n)} fine={view==='large'} measured={measured} place={placeOf(n)} key={sheet.key+':'+n} sheet={sheet} num={n} visible={visible(n)}
        color={color} penOnly={penOnly} selected={chosen===n} pick={()=>{select(n);if(n!==page)go({page:n,part:0})}} failure={fail} undo={undo}/>)}
      {!sheet && !error && <span className="sheetLoading">Preparant la partitura…</span>}
      {seam && <div className="seam" style={{top:100*seam.from+'%'}}/>}
    </div>
    {sheet && !controls && !color && (trim || upcoming!==null) && <div className="standMark" aria-hidden="true">
      {upcoming===null ? (first+1)+(last>first?'–'+(last+1):'')+' / '+count+(part<parts.length-1?' ↓':'')
        : spread ? (upcoming+1)+' | '+(first+2) : '↑ '+(upcoming+1)+'  ↓ '+(page+1)}</div>}
    {message && !controls && <div role="status" className="standToast">{message}</div>}
    {index && programme && <div role="navigation" className="standIndex" aria-label="Cants de la missa">
      <ol>{programme.map((x,i)=><li key={x.id}><button aria-current={i===current ? 'true' : undefined}
        ref={i===current ? el=>el?.scrollIntoView({block:'nearest'}) : undefined}
        onClick={()=>{showIndex(false);menu(false);if(i!==current)jump?.(i)}}>
        <b>{i+1}</b><span className="indexText"><small>{x.moment}</small>{x.title}</span></button></li>)}</ol>
    </div>}
    {options && <div role="group" className="standIndex standViews" aria-label="Vista">
      <ol>
        {landscape && views.map(([id,name,about,icon])=><li key={id}><button aria-pressed={preferred===id} onClick={()=>choose(id)}>
          {icon}<span className="indexText">{name}<small>{about}</small></span></button></li>)}
        {view!=='large' && <li><button aria-pressed={split} onClick={()=>{splitTurns(!split);go({page,part:0});showOptions(false);menu(false);tell(split?'Gir de full sencer':'Gir per meitats · El segon toc completa el gir')}}>
          {spread?<Columns2/>:<SquareSplitVertical/>}<span className="indexText">Gir per meitats<small>El primer toc canvia la part que ja has tocat; el segon completa el gir.</small></span></button></li>}
        <li><button aria-pressed={crop} aria-label="Retalla els marges" onClick={()=>{
          localStorage.setItem('cantus:crop',crop?'0':'1')
          setCrop(!crop);showOptions(false);menu(false);tell(crop?'Marges sencers':'Marges ajustats')
        }}><Scan/><span className="indexText">Marges ajustats<small>Aprofita la pantalla retallant les vores blanques.</small></span></button></li>
      </ol>
    </div>}
    {(controls || error) && !color && !index && !options && <div className="standTop">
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
        <button aria-label="Pàgina anterior" disabled={locked || (!first && !place.part && !previous)} onClick={()=>turn(-1)}><ChevronLeft/></button>
        {!locked && <>
          {gestures.zoomed && <button aria-label="Restableix el zoom" onClick={()=>{gestures.reset();menu(false)}}><Maximize/> 100%</button>}
          {programme && programme.length>1 && <button aria-expanded={index} onClick={()=>{showOptions(false);showIndex(!index)}}><ListMusic/> Índex</button>}
          <button onClick={rehearse}><Headphones/> Assaig</button>
          {sheet && <button aria-expanded={options} onClick={()=>{showIndex(false);showOptions(!options)}}><BookOpen/> Vista</button>}
          {sheet && <button onClick={()=>{
            // Both halves of a turn cannot be annotated at once: return to the current page.
            if(view!=='large')go({page,part:0})
            showIndex(false);showOptions(false);select(page);pen('#1456b3')
          }}><PenLine/> Anota</button>}
        </>}
        {sheet && <button aria-pressed={locked} onClick={()=>{lock(!locked);menu(false);tell(locked?'Toc activat':'Toc bloquejat · El pedal continua actiu')}}>
          {locked?<LockKeyholeOpen/>:<LockKeyhole/>}{locked?'Desbloqueja':'Bloqueja'}</button>}
        <button aria-label="Pàgina següent" disabled={locked || (last>=count-1 && part>=parts.length-1 && !following)} onClick={()=>turn(1)}><ChevronRight/></button>
      </>}
    </div>}
  </main>
}

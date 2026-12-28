type Cue = { bar: number; text: string; below: boolean; bold: boolean }
type System = {top:number; bottom:number}

// Verses typed with fixed line breaks leave stray half lines once they are set
// in a narrower column. Join a line to the previous one when it goes on with
// the same sentence, and keep the breaks between lines of poetry.
export function reflow(text: string) {
  return text.split('\n').reduce((out, raw) => {
    const line = raw.trim()
    const last = out.trimEnd()
    if (!out) return line
    const goesOn = line && !out.endsWith('\n') && (/ \/$/.test(last) || /^\/ /.test(line) ||
      / (?:a|al|amb|de|del|dels|el|els|en|i|la|les|per|que|un|una)$/.test(last) ||
      (!/[.,;:!?»…]$/.test(last) && (/^[\p{Ll}(«]/u.test(line) || /^\d+[,.]\d/.test(line))))
    return goesOn ? last + ' ' + line : out + '\n' + line
  }, '')
}

// Fix what the renderer would print wrongly. The stored score is untouched.
export function tidy(doc: Document) {
  for (const part of doc.querySelectorAll('part')) {
    const first = part.querySelector('measure')
    if (first && !part.querySelector('time')) {
      const time = doc.createElement('time')
      time.append(doc.createElement('senza-misura'))
      const attributes = first.querySelector(':scope > attributes')
      const key = attributes?.querySelector(':scope > key')
      if (key) key.after(time)
      else attributes?.querySelector(':scope > divisions')?.after(time)
    }
  }
  // Free rhythm has no time signature, but the renderer prints 4/4.
  for (const free of doc.querySelectorAll('time > senza-misura')) {
    const time = free.parentElement!
    const beats = doc.createElement('beats'), type = doc.createElement('beat-type')
    beats.textContent = type.textContent = '4'
    time.replaceChildren(beats, type)
    time.setAttribute('print-object', 'no')
  }
  // Two joined syllables under one note carry two marks, but the renderer reads
  // only the first one and would lose the hyphen before or after them.
  for (const lyric of doc.querySelectorAll('lyric')) {
    const marks = Array.from(lyric.querySelectorAll('syllabic'))
    if (marks.length < 2) continue
    const joined = /middle|end/.test(marks[0].textContent || ''), open = /begin|middle/.test(marks.at(-1)!.textContent || '')
    marks[0].textContent = joined ? open ? 'middle' : 'end' : open ? 'begin' : 'single'
  }
  // One fermata for each staff and beat, however many voices carry it.
  for (const measure of doc.querySelectorAll('part > measure')) {
    if (measure.querySelectorAll('fermata').length < 2) continue
    const found: {node:Element; beat:string; rest:boolean}[] = []
    let at = 0, start = 0
    for (const e of measure.children) {
      const duration = Number(e.querySelector(':scope > duration')?.textContent || 0)
      if (e.tagName === 'backup') at -= duration
      else if (e.tagName === 'forward') at += duration
      else if (e.tagName === 'note') {
        const chord = !!e.querySelector(':scope > chord')
        if (!chord) start = at
        const beat = start + ':' + (e.querySelector(':scope > staff')?.textContent || '1')
        for (const node of e.querySelectorAll('fermata'))
          found.push({node, beat, rest: !!e.querySelector(':scope > rest')})
        if (!chord && !e.querySelector(':scope > grace')) at += duration
      }
    }
    const kept = new Set<string>()
    for (const f of found.sort((a, b) => Number(a.rest) - Number(b.rest))) {
      if (kept.has(f.beat)) f.node.remove()
      kept.add(f.beat)
    }
  }
}

export function indications(doc: Document) {
  const cues: Cue[] = []
  const parts = doc.querySelectorAll('score-partwise > part')
  // MusicXML directions sharing a beat get concatenated by the renderer.
  // Reserve independent lines and keep their original measure anchors.
  for (const p of parts) p.querySelectorAll('measure').forEach((m,bar,bars) => {
    // Some editions write every line of the extra verses as its own direction.
    let verse: Cue|undefined
    for (const words of m.querySelectorAll('direction-type > words')) {
      const d = words.closest('direction')!
      const text = words.textContent?.trim() || ''
      const below = d.getAttribute('placement') === 'below' && text !== 'allarg.'
      const opening = /^\d+[.] /.test(text)
      const closing = bar === bars.length-1 && text.length > 20 && text.endsWith('.')
      if (!text || (below && text.length < 60 && !text.includes('\n') && !opening && !closing && !verse) ||
        /^(dim\.|cresc\.|rit\.)$/.test(text)) continue
      const redundant = text === '𝄋' && !!doc.querySelector('segno') &&
        Array.from(m.querySelectorAll('words')).some(w => w.textContent?.includes('D.S.'))
      if (redundant) words.textContent = ''
      else if (below && verse && !opening && !/[\n]/.test(text)) verse.text += '\n' + text
      else if (!cues.some(c => c.text === text && c.bar === bar)) {
        const cue = {bar,text,below,bold:words.getAttribute('font-weight')==='bold'}
        cues.push(cue)
        if (below && opening && !text.includes('\n')) verse = cue
      }
      const parent = words.parentElement!
      words.remove()
      if (!parent.childElementCount) parent.remove()
      if (!d.querySelector('direction-type')) d.remove()
    }
  })
  const christmas = !!doc.querySelector('ending[number="1, 2, 3"]') &&
    cues.some(c => c.text.includes('Estrofes 1, 3, 5 i 7'))
  if (christmas) for(const p of parts) {
    const bars = p.querySelectorAll('measure')
    for (const i of [4,8,13,18,23]) {
      const start = doc.createElement('print')
      start.setAttribute('new-system','yes')
      bars[i]?.prepend(start)
    }
  }
  const voltas = Array.from(parts[0]?.querySelectorAll('ending[type="start"]') || [])
    .map(e => (e.getAttribute('number') || '').split(/[,\s]+/).join(', '))
  return {cues,christmas,voltas,segno:!!doc.querySelector('segno'),toCoda:!!doc.querySelector('[tocoda]')}
}

// Every word split between notes needs its hyphen, also where the renderer had
// no room for it before the syllables were spaced.
function hyphenate(svg:SVGSVGElement,width:number) {
  for(const staff of svg.querySelectorAll('g.staffline')){
    const words=Array.from(staff.querySelectorAll<SVGTextElement>('.lyrics text'))
      .map(t=>({t,b:t.getBBox(),y:Number(t.getAttribute('y'))}))
    const dashes=Array.from(staff.querySelectorAll<SVGTextElement>('.dash text'))
      .map(t=>({t,b:t.getBBox(),y:Number(t.getAttribute('y'))}))
    const bars=Array.from(staff.querySelectorAll<SVGPathElement>('g.vf-measure > path:first-of-type')).map(p=>p.getBBox().x)
    for(const {t,b,y} of words){
      if(!t.dataset.join) continue
      let from=b.x+b.width
      const next=Math.min(Infinity,...words.filter(w=>Math.abs(w.y-y)<9 && w.b.x>b.x+.1).map(w=>w.b.x))
      const last=next===Infinity
      let to=last ? Math.min(width-2,from+11) : next
      const drawn=dashes.filter(d=>{
        const x=d.b.x+d.b.width/2
        return Math.abs(d.y-y)<9 && x>from-1 && (last || x<to+1)
      })
      // A hyphen on top of a barline cannot be seen.
      const hidden=(d:DOMRect)=>bars.some(x=>x>d.x-2 && x<d.x+d.width+2)
      if(drawn.some(d=>!hidden(d.b))) {
        for(const d of drawn) if(hidden(d.b)) d.t.remove()
        continue
      }
      for(const d of drawn) d.t.remove()
      const bar=bars.find(x=>x>from-1 && x<to+1)
      if(bar!==undefined){
        if(bar-from>=6 || bar-from>=to-bar) to=Math.min(to,bar)
        else from=bar
      }
      const dash=t.cloneNode() as SVGTextElement
      delete dash.dataset.join
      dash.textContent='-'
      const g=document.createElementNS('http://www.w3.org/2000/svg','g')
      g.setAttribute('class','vf-text dash')
      g.append(dash)
      staff.append(g)
      // A shorter hyphen is better than a missing one.
      const size=parseFloat(t.getAttribute('font-size')||'20'), wide=dash.getBBox().width
      const scale=Math.max(.5,Math.min(1,(to-from-1)/wide))
      if(scale<1) dash.setAttribute('font-size',size*scale+'px')
      dash.setAttribute('x',String((from+to-wide*scale)/2))
      if(scale<1) dash.setAttribute('y',String(y-size*(1-scale)*.22))
    }
  }
}

export function spaceMusic(svg:SVGSVGElement, systems:System[], zoom:number,
  anchors:{row:number;x:number}[], {cues,voltas,segno,toCoda}:ReturnType<typeof indications>) {
  const width = svg.viewBox.baseVal.width
  if (!width || !systems.length) return []
  const boundaries = systems.slice(1).map((s,i)=>(s.top + systems[i].bottom)/(2*zoom))
  const rows = systems.map(()=>({top:Infinity,bottom:-Infinity,nodes:[] as SVGGraphicsElement[]}))
  // Keep the entire volta bracket above the chord lane, including its number.
  // Without voltas, the same thin lines are tuplet brackets and stay in place.
  if(voltas.length) for(const bar of svg.querySelectorAll('g.vf-measure')){
    const endings=bar.querySelectorAll<SVGElement>(':scope > rect[height="15"],:scope > rect[height="1"],:scope > text[font-size="9pt"]')

    for(const n of endings) {
      if(n.tagName==='rect' && n.getAttribute('height')==='1' && Number(n.getAttribute('width'))<30) continue
      n.setAttribute('y',String(Number(n.getAttribute('y'))-24))
    }
  }
  const limitsByText=new Map<SVGTextElement,{start:number;end:number}>()
  for (const staff of svg.querySelectorAll('g.staffline')) {
    let area: {start:number;end:number}|undefined
    for(const g of staff.children){
      if(g.classList.contains('vf-measure')){
        const box=g.querySelector<SVGPathElement>(':scope > path')?.getBBox()
        area=box && {start:box.x+5,end:box.x+box.width-5}
      }
      const lyric=g.classList.contains('lyrics') && g.querySelector('text')
      if(area && lyric) limitsByText.set(lyric,area)
    }
  }
  // The renderer shows only the first number of a shared ending: 1 for 1, 2.
  const numbers = Array.from(svg.querySelectorAll<SVGTextElement>('.vf-measure > text[font-size="9pt"]'))
  if (numbers.length === voltas.length) numbers.forEach((t,i) => { t.textContent = voltas[i] })
  // After a pickup, the renderer also numbers the second bar of the score.
  for (const t of svg.querySelectorAll<SVGTextElement>('.measure-number text'))
    if (!(t.getBBox().y > boundaries[0])) t.remove()
  const seen = new Set<string>()
  const texts = new Map<string,SVGTextElement[]>()
  for (const t of svg.querySelectorAll('text')) {
    const key = [t.getAttribute('x'),t.getAttribute('y'),t.textContent].join('|')
    if (seen.has(key)) { t.remove(); continue }
    seen.add(key)
    // The coda sign itself is not a jump.
    if (t.textContent==='To' && !toCoda && t.parentElement?.classList.contains('vf-measure')) { t.remove(); continue }
    if (t.textContent==='D.S.')
      t.setAttribute('y',String(Number(t.getAttribute('y'))-25))
    const b=t.getBBox()
    if (b.x+b.width > width-4) t.setAttribute('x', String(Math.max(4,width-4-b.width)))
    if (b.x<1) t.setAttribute('x','3')
    if(t.parentElement?.classList.contains('dash')) continue
    const line = Math.round(Number(t.getAttribute('y'))*2)
    const area=limitsByText.get(t)
    const id = area ? 'lyric:'+line+':'+area.start : t.getAttribute('font-size')==='21px' && t.parentElement?.classList.contains('vf-text')
      ? 'chord:'+boundaries.filter(y=>b.y+b.height>y).length
      : line+':'+t.parentElement?.getAttribute('class')
    if (!texts.has(id)) texts.set(id,[])
    texts.get(id)!.push(t)
  }
  for(const line of texts.values()){
    const sorted=line.map(t=>({t,b:t.getBBox()})).sort((a,b)=>a.b.x-b.b.x)
    const area=limitsByText.get(sorted[0].t)
    if(sorted.length<2 && !area) continue
    const lo=area?.start??6
    // A word that goes on in the next bar keeps its hyphen before the barline.
    let hi=(area?.end??(width-7))-(area && sorted.at(-1)!.t.dataset.join ? 6 : 0)
    // Leave room for the hyphen between two syllables of the same word.
    const gaps=sorted.map(x=>x.t.dataset.join ? 10 : 3)
    // Allow long reciting syllables to use the space before their note.
    // Balance a crowded line backwards from its right margin.
    const total=sorted.reduce((n,x,i)=>n+x.b.width+gaps[i],0)-gaps.at(-1)!
    // A very short bar may borrow the free space before the next syllable.
    if(area && total>hi-lo){
      const y=sorted[0].t.getAttribute('y')
      const next=Math.min(width-6,...Array.from(limitsByText.keys())
        .filter(t=>t.getAttribute('y')===y && !line.includes(t)).map(t=>t.getBBox().x).filter(x=>x>hi))
      hi=Math.max(hi,Math.min(next-6,lo+total))
    }
    const scale=Math.min(1,(hi-lo)/Math.max(1,total))
    let stop=hi
    const limits:number[]=[]
    for(let i=sorted.length-1;i>=0;i--){
      limits[i]=stop-sorted[i].b.width*scale
      stop=limits[i]-(gaps[i-1]??0)
    }
    let previous=lo
    for(let i=0;i<sorted.length;i++){
      const {t,b}=sorted[i]
      const next=sorted[i+1]?.b.x??(width-6)
      const natural=Math.min(b.x,next-b.width*scale-gaps[i])
      const start=Math.max(previous,Math.min(limits[i],Math.max(natural,b.x-Math.max(8,b.width*.32))))
      if(scale<1) t.setAttribute('font-size',String(parseFloat(t.getAttribute('font-size')||'20')*scale)+'px')
      t.setAttribute('x',String(start))
      previous=start+b.width*scale+gaps[i]
    }
  }
  // Joined vowels (‿) come from another font and get their own baseline.
  for(const staff of svg.querySelectorAll('g.staffline')){
    const words=Array.from(staff.querySelectorAll<SVGTextElement>('.lyrics text'))
    for(const t of words){
      if(!t.textContent?.includes('‿')) continue
      const y=Number(t.getAttribute('y'))
      const line=words.map(w=>w.textContent?.includes('‿')?NaN:Number(w.getAttribute('y')))
        .filter(v=>Math.abs(v-y)<9).sort((a,b)=>Math.abs(a-y)-Math.abs(b-y))
      if(line.length) t.setAttribute('y',String(line[0]))
    }
  }
  // A hyphen carried over to the next system is drawn across the staff there.
  for(const staff of svg.querySelectorAll('g.staffline')){
    const lines=Array.from(staff.querySelectorAll('.lyrics text')).map(t=>Number(t.getAttribute('y')))
    if(lines.length) for(const t of staff.querySelectorAll('.dash text'))
      if(Number(t.getAttribute('y'))<Math.min(...lines)-9){
        t.setAttribute('y',String(Math.min(...lines)))
        t.setAttribute('font-size','20px')
      }
  }
  // A syllable moved to the left may end up under another stem. Lower the
  // whole line a little, without reaching the chord symbols of the next staff.
  const staves=Array.from(svg.querySelectorAll('g.staffline'))
  for(const [i,staff] of staves.entries()){
    const words=Array.from(staff.querySelectorAll<SVGTextElement>('.lyrics text'))
    if(!words.length) continue
    const notes=Array.from(staff.querySelectorAll<SVGPathElement>('.vf-stem path,.vf-notehead path,.vf-beam path,.vf-flag path'))
      .map(n=>n.getBBox())
    let drop=0
    for(const t of words){
      const b=t.getBBox(), top=Number(t.getAttribute('y'))-parseFloat(t.getAttribute('font-size')||'20')*.75
      for(const n of notes)
        if(n.x<b.x+b.width && n.x+n.width>b.x && n.y<top) drop=Math.max(drop,n.y+n.height+1-top)
    }
    if(!drop) continue
    const lowest=Math.max(...words.map(t=>Number(t.getAttribute('y'))))+4
    for(const t of staves[i+1]?.querySelectorAll<SVGTextElement>('.vf-text:not(.lyrics):not(.dash) text')||[])
      drop=Math.min(drop,Math.max(0,Number(t.getAttribute('y'))-16-lowest))
    for(const t of staff.querySelectorAll('.lyrics text,.dash text'))
      t.setAttribute('y',String(Number(t.getAttribute('y'))+Math.min(drop,7)))
  }
  // A chord symbol late in the bar is drawn lower than the rest of its line.
  for(const staff of staves){
    const symbols=Array.from(staff.querySelectorAll<SVGTextElement>('.vf-text:not(.lyrics):not(.dash) text[font-size="21px"]'))
    const line=Math.min(...symbols.map(t=>Number(t.getAttribute('y'))))
    for(const t of symbols) if(Number(t.getAttribute('y'))-line<14) t.setAttribute('y',String(line))
  }
  // Keep the segno beside the first chord symbol, not on top of it.
  if(segno) for(const bar of svg.querySelectorAll('g.vf-measure')){
    const top=bar.querySelector<SVGPathElement>(':scope > path')?.getBBox().y??0
    for(const sign of bar.querySelectorAll<SVGPathElement>(':scope > path:not([fill="none"])')){
      const b=sign.getBBox()
      if(b.width<8 || b.width>30 || b.height<14 || b.y+b.height>top+4) continue
      const chord=Array.from(texts).filter(([id])=>id.startsWith('chord:')).flatMap(([,line])=>line)
        .map(t=>t.getBBox()).find(c=>c.x<b.x+b.width+3 && b.x<c.x+c.width && Math.abs(c.y+c.height/2-b.y-b.height/2)<30)
      if(chord) sign.dataset.dx=String(chord.x-4-b.x-b.width)
    }
  }
  const syllables=Array.from(svg.querySelectorAll<SVGTextElement>('.lyrics text')).map(t=>t.getBBox())
  const hyphens=Array.from(svg.querySelectorAll<SVGTextElement>('.dash text')).map(t=>t.getBBox())
  for(const t of svg.querySelectorAll<SVGTextElement>('.dash text')){
    const b=t.getBBox()
    if(syllables.some(x=>Math.abs(x.y-b.y)<9 && x.x<b.x+b.width+1 && b.x<x.x+x.width+1)) t.remove()
  }
  hyphenate(svg,width)
  for(const t of svg.querySelectorAll<SVGTextElement>('.vf-text text')){
    if(!/^(?:mp|mf|p{1,3}|f{1,3})$/.test(t.textContent||'')) continue
    const b=t.getBBox()
    if([...syllables,...hyphens].some(x=>Math.abs(x.y-b.y)<16 && x.x<b.x+b.width+9 && b.x<x.x+x.width+9))
      t.setAttribute('y', String(Number(t.getAttribute('y'))-21))
  }
  // Voltas and note stems belong to the measure, even when drawn high
  // enough to be geometrically closer to the preceding system.
  const owner = new Map<Element,number>()
  for(const bar of svg.querySelectorAll('g.vf-measure')){
    const staff=bar.querySelector<SVGPathElement>(':scope > path')
    if(staff){
      const y=staff.getBBox().y
      owner.set(bar,boundaries.filter(b=>y>b).length)
    }
  }
  for (const node of svg.querySelectorAll<SVGGraphicsElement>('path,rect,text,line,circle,ellipse,polygon,polyline')) {
    const b=node.getBBox()
    let i=0
    while(i<boundaries.length && b.y+b.height/2>boundaries[i]) i++
    i=owner.get(node.closest('g.vf-measure')!)??i
    const row=rows[i]
    row.nodes.push(node)
    row.top=Math.min(row.top,b.y)
    row.bottom=Math.max(row.bottom,b.y+b.height)
    node.dataset.row=String(i)
  }
  const offsets:number[]=[]
  let cursor=12
  const ctx=document.createElement('canvas').getContext('2d')!
  rows.forEach((row,i)=>{
    const lanes:number[]=[]
    const labels: {text:string;bold:boolean;x:number;lane:number}[]=[]
    let reading=0
    for(const cue of cues){
      const anchor=anchors[cue.bar]
      if(!anchor || anchor.row!==i || cue.below) continue
      ctx.font=(cue.bold?'bold ':'italic ')+'18px "Times New Roman",serif'
      const measure=(s:string)=>ctx.measureText(s).width*1.04
      for(const paragraph of cue.text.split('\n')){
        const lines:string[]=[]
        let line=''
        for(const word of paragraph.trim().split(/\s+/)){
          if(line && measure(line+' '+word)>width-38){lines.push(line);line=''}
          line+=(line?' ':'')+word
        }
        if(line) lines.push(line)
        for(const text of lines){
          const w=measure(text)
          const x=Math.max(14,Math.min(width-w-16,lines.length>1?14:anchor.x))
          // A recited text spread over several bars must read downwards.
          const from=text.length>45?reading:0
          let lane=lanes.findIndex((end,j)=>j>=from && end+22<x)
          if(lane===-1) lane=lanes.length
          if(text.length>45) reading=lane
          lanes[lane]=x+w
          labels.push({text,bold:cue.bold,x,lane})
        }
      }
    }
    const start=cursor
    for(const label of labels){
      const t=document.createElementNS(svg.namespaceURI,'text')
      t.textContent=label.text
      t.setAttribute('x',String(label.x)); t.setAttribute('y',String(cursor+17+label.lane*24))
      t.setAttribute('font-size','18px')
      t.setAttribute('font-family','Times New Roman, serif')
      t.setAttribute(label.bold?'font-weight':'font-style',label.bold?'bold':'italic')
      t.setAttribute('fill','#19201e')
      t.setAttribute('data-row',String(i))
      svg.append(t)
    }
    cursor+=lanes.length?lanes.length*24+5:0
    const dy=cursor-row.top
    offsets.push(dy*zoom)
    for(const node of row.nodes){
      node.dataset.dy=String(dy)
      node.setAttribute('transform','translate('+(node.dataset.dx||0)+' '+dy+') '+(node.getAttribute('transform')||''))
    }
    cursor+=row.bottom-row.top
    systems[i]={top:start*zoom,bottom:cursor*zoom}
    cursor+=38
  })
  // The unabridged extra stanzas follow the score, outside the staff area.
  ctx.font='19px "Times New Roman",serif'
  for(const cue of cues.filter(c=>c.below)){
    for(const paragraph of reflow(cue.text).split('\n')){
      let line=''
      const add=()=>{
        if(!line) return
        const n=document.createElementNS(svg.namespaceURI,'text')
        n.setAttribute('x','15');n.setAttribute('y',String(cursor+17))
        n.setAttribute('font-size','19px');n.setAttribute('font-family','Times New Roman, serif')
        n.setAttribute('data-row',String(rows.length-1))
        n.textContent=line
        svg.append(n)
        cursor+=25
        line=''
      }
      for(const word of paragraph.trim().split(/\s+/)){
        if(ctx.measureText(line+' '+word).width>width-40) add()
        line+=(line?' ':'')+word
      }
      add()
      cursor+=8
    }
  }
  const height=cursor+4
  svg.setAttribute('viewBox','0 0 '+width+' '+height)
  svg.setAttribute('height',String(height*zoom))
  return offsets
}

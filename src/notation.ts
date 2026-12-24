type Cue = { bar: number; text: string; below: boolean; bold: boolean }
type System = {top:number; bottom:number}

export function indications(doc: Document) {
  const cues: Cue[] = []
  const parts = doc.querySelectorAll('score-partwise > part')
  // MusicXML directions sharing a beat get concatenated by the renderer.
  // Reserve independent lines and keep their original measure anchors.
  for (const p of parts) p.querySelectorAll('measure').forEach((m,bar) => {
    for (const words of m.querySelectorAll('direction-type > words')) {
      const d = words.closest('direction')!
      const text = words.textContent?.trim() || ''
      const below = d.getAttribute('placement') === 'below' && text !== 'allarg.'
      if (!text || (below && text.length < 60 && !text.includes('\n') && !/^\d+[.] /.test(text)) ||
        /^(dim\.|cresc\.|rit\.)$/.test(text)) continue
      if (!cues.some(c => c.text === text && c.bar === bar))
        cues.push({bar,text,below,bold:words.getAttribute('font-weight')==='bold'})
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
  return {cues,christmas,voltas:!!doc.querySelector('ending')}
}

export function spaceMusic(svg:SVGSVGElement, systems:System[], zoom:number,
  anchors:{row:number;x:number}[], cues:Cue[], christmas:boolean, voltas:boolean) {
  const width = svg.viewBox.baseVal.width
  if (!width || !systems.length) return []
  const boundaries = systems.slice(1).map((s,i)=>(s.top + systems[i].bottom)/(2*zoom))
  const rows = systems.map(()=>({top:Infinity,bottom:-Infinity,nodes:[] as SVGGraphicsElement[]}))
  // Keep the entire volta bracket above the chord lane, including its number.
  // Without voltas, the same thin lines are tuplet brackets and stay in place.
  if(voltas) for(const bar of svg.querySelectorAll('g.vf-measure')){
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
  const seen = new Set<string>()
  const texts = new Map<string,SVGTextElement[]>()
  for (const t of svg.querySelectorAll('text')) {
    const key = [t.getAttribute('x'),t.getAttribute('y'),t.textContent].join('|')
    if (seen.has(key)) { t.remove(); continue }
    seen.add(key)
    if (t.textContent==='D.S.' || t.textContent==='𝄋')
      t.setAttribute('y',String(Number(t.getAttribute('y'))-25))
    const b=t.getBBox()
    if (christmas && t.parentElement?.classList.contains('vf-measure') && t.textContent==='1')
      t.textContent='1, 2, 3'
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
    const lo=area?.start??6, hi=area?.end??(width-7)
    const gap=3
    // Allow long reciting syllables to use the space before their note.
    // Balance a crowded line backwards from its right margin.
    const total=sorted.reduce((n,x)=>n+x.b.width+gap,0)
    const scale=Math.min(1,(hi-lo)/Math.max(1,total-gap))
    let stop=hi
    const limits:number[]=[]
    for(let i=sorted.length-1;i>=0;i--){
      limits[i]=stop-sorted[i].b.width*scale
      stop=limits[i]-gap
    }
    let previous=lo
    for(let i=0;i<sorted.length;i++){
      const {t,b}=sorted[i]
      const next=sorted[i+1]?.b.x??(width-6)
      const natural=Math.min(b.x,next-b.width*scale-gap)
      const start=Math.max(previous,Math.min(limits[i],Math.max(natural,b.x-Math.max(8,b.width*.32))))
      if(scale<1) t.setAttribute('font-size',String(parseFloat(t.getAttribute('font-size')||'20')*scale)+'px')
      t.setAttribute('x',String(start))
      previous=start+b.width*scale+gap
    }
  }
  const syllables=Array.from(svg.querySelectorAll<SVGTextElement>('.lyrics text')).map(t=>t.getBBox())
  for(const t of svg.querySelectorAll<SVGTextElement>('.dash text')){
    const b=t.getBBox()
    if(syllables.some(x=>Math.abs(x.y-b.y)<9 && x.x<b.x+b.width+1 && b.x<x.x+x.width+1)) t.remove()
  }
  for(const t of svg.querySelectorAll<SVGTextElement>('.vf-text text')){
    if(!/^(?:mp|mf|p{1,3}|f{1,3})$/.test(t.textContent||'')) continue
    const b=t.getBBox()
    if(syllables.some(x=>Math.abs(x.y-b.y)<16 && x.x<b.x+b.width+2 && b.x<x.x+x.width+2))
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
          let lane=lanes.findIndex(end=>end+22<x)
          if(lane===-1) lane=lanes.length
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
      node.setAttribute('transform','translate(0 '+dy+') '+(node.getAttribute('transform')||''))
    }
    cursor+=row.bottom-row.top
    systems[i]={top:start*zoom,bottom:cursor*zoom}
    cursor+=38
  })
  // The unabridged extra stanzas follow the score, outside the staff area.
  ctx.font='19px "Times New Roman",serif'
  for(const cue of cues.filter(c=>c.below)){
    for(const paragraph of cue.text.split('\n')){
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

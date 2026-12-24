import { readScore, transpose, type Song } from './music'
import { engrave } from './Score'
import { inspectScores } from './repertoireCheck'
import worker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'

type Box = {x:number;y:number;width:number;height:number}
function overlaps(boxes:Box[]) {
  boxes.sort((a,b)=>a.y-b.y)
  for(let i=0;i<boxes.length;i++){
    const a=boxes[i]
    for(let j=i+1;j<boxes.length;j++){
      const b=boxes[j]
      if(b.y>=a.y+a.height) break
      if(Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x)>Math.min(a.height,b.height)*.12 &&
        Math.min(a.y+a.height,b.y+b.height)-b.y>Math.min(a.height,b.height)*.48) return true
    }
  }
  return false
}

async function checkPdf(pdf:Blob) {
  const js=await import('pdfjs-dist/legacy/build/pdf.mjs')
  js.GlobalWorkerOptions.workerSrc=worker
  const doc=await js.getDocument({data:await pdf.arrayBuffer(),isEvalSupported:false}).promise
  const issues:string[]=[]
  let scanned=0
  try {
    if(doc.numPages>60) issues.push('Supera les 60 pàgines que admet el visor.')
    for(let i=1;i<=Math.min(doc.numPages,60);i++){
      const page=await doc.getPage(i)
      const boxes:Box[]=[]
      let outside=false
      const [x0,y0,x1,y1]=page.view
      for(const item of (await page.getTextContent()).items){
        if(!('str' in item) || !item.str.trim() || !item.width || !item.height || item.transform[1])continue
        const [,,,,x,y]=item.transform
        if(x<x0-2 || x+item.width>x1+2 || y<y0-2 || y>y1+2) outside=true
        boxes.push({x,y,width:item.width,height:item.height})
      }
      if(!boxes.length)scanned++
      if(outside || overlaps(boxes)) issues.push('Pàgina '+i+' · possible text tallat o encavalcat.')
      page.cleanup()
      if(issues.length>=5){issues.push('Revisa també les pàgines següents.');break}
    }
    if(scanned) issues.push('Hi ha pàgines sense text detectable. Revisa-les visualment.')
    return issues
  } finally {await doc.destroy()}
}

export async function quality(song:Song) {
  try {
    if(!song.xml) return song.pdf ? await checkPdf(song.pdf) : []
    // These exact files were rendered and checked at release time.
    if((await inspectScores([song])).count) return []
    const piece=readScore(song.xml),xml=transpose(song.xml,0,true)
    const result:string[]=[]
    const doc=new DOMParser().parseFromString(xml,'application/xml')
    if(Array.from(doc.querySelectorAll('lyric text')).some(t=>(t.textContent?.length||0)>28))
      result.push('Hi ha frases llargues sota una sola nota. Revisa les síl·labes.')
    const box=document.createElement('div')
    box.style.cssText='position:fixed;left:-20000px;top:0;visibility:hidden;pointer-events:none'
    document.body.append(box)
    try{
      for(const [w,z] of [[360,.7],[1100,1]]){
        box.replaceChildren()
        box.style.width=w+'px'
        const {systems}=await engrave(box,xml,piece,z)
        const svg=box.querySelector('svg')
        if(!systems.length || !svg) throw Error()
        const frame=svg.getBoundingClientRect()
        const text=Array.from(svg.querySelectorAll('text')).filter(t=>t.textContent?.trim()).map(t=>t.getBoundingClientRect())
        const prefix=w===360?'Mòbil · ':'A4 · '
        if(text.some(t=>t.left<frame.left-2 || t.right>frame.right+2 || t.top<frame.top-2 || t.bottom>frame.bottom+2))
          result.push(prefix+'algun text pot quedar tallat.')
        if(overlaps(text))result.push(prefix+'hi pot haver textos superposats.')
        if(text.some(t=>t.height<11*z && t.width>0)) result.push(prefix+'hi ha text molt petit.')
      }
    } finally {box.remove()}
    return result
  } catch {return ['No s’ha pogut comprovar la maquetació. Revisa el fitxer abans d’utilitzar-lo.']}
}

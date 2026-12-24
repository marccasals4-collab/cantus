import {whole,type WindowBox} from './margins.ts'
import {targetPage,type Direction} from './turns.ts'

/** Blank rows where a page may be cut, as fractions of its height. */
export type Gap={from:number;to:number}
export type PageShape={ratio:number;area:WindowBox;gaps:Gap[];end:number}
export type Part={top:number;bottom:number}
export type View='one'|'two'|'large'
export type Place={page:number;part:number}
const middle=(g:Gap)=>(g.from+g.to)/2

/** Finds the blank space between systems. A system is a block of ink holding a whole
 * staff, so chords, lyrics and directions stay with the staff they are closest to.
 * Ink below `foot` belongs to the page footer. */
export function systemGaps(data:Uint8ClampedArray,w:number,h:number,foot=1):{gaps:Gap[];end:number} {
  const ink=new Uint32Array(h),long=new Uint8Array(h)
  for(let y=0;y<h;y++){
    let run=0
    for(let x=0,i=y*w*4;x<w;x++,i+=4){
      if(data[i+3]>=25 && Math.min(data[i],data[i+1],data[i+2])<205){
        ink[y]++
        if(++run>w*.09)long[y]=1
      } else run=0
    }
  }
  const blocks:{top:number;bottom:number;staff:boolean}[]=[]
  const limit=Math.min(h,Math.floor(foot*h))
  for(let y=0;y<limit;y++){
    if(ink[y]<=w*.001)continue
    const top=y
    let lines=0
    for(;y<h && ink[y]>w*.001;y++)if(long[y] && !long[y-1])lines++
    if(top>0 || y<h)blocks.push({top,bottom:y,staff:lines>=5})
  }
  if(!blocks.length)return {gaps:[],end:1}
  const gaps:Gap[]=[]
  const widest=(a:number,b:number)=>{
    let best={from:0,to:0}
    for(let i=a;i<b;i++){
      const from=blocks[i].bottom/h,to=blocks[i+1].top/h
      if(to-from>best.to-best.from)best={from,to}
    }
    return best
  }
  const systems=blocks.flatMap((b,i)=>b.staff?[i]:[])
  for(let i=1;i<systems.length;i++)gaps.push(widest(systems[i-1],systems[i]))
  // Stanzas printed after the music can go to the following screen. Lyrics stay close to the staff.
  const last=systems.at(-1)
  if(last!==undefined && last<blocks.length-1){
    const gap=widest(last,blocks.length-1)
    // A page number alone does not deserve a screen.
    if(gap.to-gap.from>.025 && gap.to<.93)gaps.push(gap)
  }
  return {gaps,end:blocks.at(-1)!.bottom/h}
}

export function pageShape(canvas:HTMLCanvasElement,area:WindowBox,foot:number):PageShape {
  const ratio=canvas.width/canvas.height
  try {
    const k=Math.min(1,1300/canvas.height)
    const reduced=document.createElement('canvas')
    const w=reduced.width=Math.ceil(canvas.width*k),h=reduced.height=Math.ceil(canvas.height*k)
    const ctx=reduced.getContext('2d',{willReadFrequently:true})!
    ctx.drawImage(canvas,0,0,w,h)
    return {ratio,area,...systemGaps(ctx.getImageData(0,0,w,h).data,w,h,foot)}
  } catch{return {ratio,area,gaps:[],end:1}}
}

/** The region of a page worth showing. `trim` also drops the footer and the empty end. */
export function region(shape:PageShape,crop:boolean,trim:boolean):WindowBox {
  const box=crop?shape.area:whole
  if(!trim)return box
  return {...box,h:Math.min(box.y+box.h,shape.end+.014)-box.y}
}

const widthOf=(shape:PageShape,box:WindowBox,part:Part,W:number,H:number)=>
  Math.min(W,H*shape.ratio*box.w/(part.bottom-part.top))

/** Divides a page into the fewest screens that make the music clearly larger than
 * a whole page held upright, always between systems. */
export function screens(shape:PageShape,box:WindowBox,W:number,H:number):Part[] {
  const end=box.y+box.h
  const target=Math.min(W,Math.max(W*.68,H*1.05))
  const width=(parts:Part[])=>Math.min(...parts.map(p=>widthOf(shape,box,p,W,H)))
  let best:Part[]=[{top:box.y,bottom:end}]
  if(width(best)>=target)return best
  const cuts=shape.gaps.map(middle).filter(y=>y>box.y && y<end)
  if(!cuts.length){
    // A scan without clear spaces: repeat a strip so no staff is only seen in halves.
    for(let n=2;n<=6;n++){
      const height=box.h/(n-(n-1)*.16)
      best=Array.from({length:n},(_,i)=>({top:box.y+i*height*.84,bottom:box.y+i*height*.84+height}))
      if(width(best)>=target)break
    }
    return best
  }
  const divide=(top:number,from:number,n:number):Part[]=>{
    if(n===1)return [{top,bottom:end}]
    let choice:Part[]=[],size=Infinity
    for(let i=from;i<=cuts.length-n+1;i++){
      const trial=[{top,bottom:cuts[i]},...divide(cuts[i],i+1,n-1)]
      const height=Math.max(...trial.map(p=>p.bottom-p.top))
      if(height<size){size=height;choice=trial}
    }
    return choice
  }
  for(let n=2;n<=cuts.length+1;n++){
    const trial=divide(box.y,0,n)
    if(width(trial)>width(best)+1)best=trial
    if(width(best)>=target)break
  }
  return best
}

/** Where to join the top of the next page with the rest of the current one, as
 * fractions of the screen. The music still being played does not move. */
export function halfTurn(now:PageShape|undefined,next:PageShape|undefined,crop:boolean,trim:boolean,W:number,H:number) {
  const onScreen=(shape:PageShape)=>{
    const box=region(shape,crop,trim)
    const h=Math.min(H,W/(shape.ratio*box.w/box.h))
    return (y:number)=>((H-h)/2+(y-box.y)/box.h*h)/H
  }
  if(!now)return {from:.5,to:.5}
  const y=onScreen(now)
  let cuts=now.gaps.map(g=>y(middle(g))).filter(v=>v>=.3 && v<=.72)
  if(!cuts.length)cuts=[.5]
  const reach=(cut:number)=>{
    if(!next?.gaps.length)return cut
    const z=onScreen(next)
    // The rest of a short page is blank, so nothing is cut there.
    if(z(next.end)<=cut)return cut
    const ends=next.gaps.map(g=>z(g.from)>cut?0:Math.min(cut,z(middle(g))))
    return Math.max(...ends) || cut
  }
  const score=(cut:number)=>reach(cut)-Math.abs(cut-.5)
  const from=cuts.reduce((a,b)=>score(b)>score(a)?b:a)
  return {from,to:reach(from)}
}

/** The following position, or null at either end of the song. */
export function advance(place:Place,direction:Direction,{count,view,gradual,parts}:{
  count:number;view:View;gradual:boolean;parts:number
}):Place|null {
  const {page,part}=place
  if(view==='large'){
    const now=Math.min(part,parts-1)+direction
    if(now>=0 && now<parts)return {page,part:now}
    const next=page+direction
    return next<0 || next>=count ? null : {page:next,part:direction<0?Infinity:0}
  }
  if(gradual){
    const next=targetPage(page,count,view==='two',1)
    if(part)return direction<0 || next===null ? {page,part:0} : {page:next,part:0}
    if(direction>0)return next===null ? null : {page,part:1}
  }
  const next=targetPage(page,count,view==='two',direction)
  return next===null ? null : {page:next,part:0}
}

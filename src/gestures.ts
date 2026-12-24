import {useEffect, useRef, useState, type RefObject} from 'react'
import {android} from './device'
type Point={x:number;y:number}
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y)
const pair=(a:Point,b:Point)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(1,distance(a,b))})
const clamp=(v:number,limit:number)=>Math.min(limit,Math.max(-limit,v))
const original={x:0,y:0,k:1}

export function useStandGestures(resetKey:string, disabled:boolean, tap:(x:number)=>void, swipe:(n:-1|1)=>void) {
  const view=useRef<HTMLDivElement>(null)
  const pose=useRef(original)
  const [zoomed,zoom]=useState(false)
  const callbacks=useRef({tap,swipe})
  callbacks.current={tap,swipe}
  const reset=()=>{
    pose.current=original
    if(view.current)view.current.style.transform=''
    zoom(false)
  }
  useEffect(()=>{
    reset()
    window.addEventListener('resize',reset)
    return ()=>window.removeEventListener('resize',reset)
  },[resetKey])
  useEffect(()=>{
    const el=view.current!
    if(disabled)return
    const points=new Map<number,Point>()
    let start: (Point & {time:number}) | undefined
    let moved=false, multi=false, blocked=false
    const draw=(k:number,x:number,y:number)=>{
      pose.current=k<=1.015?original:{k,x:clamp(x,innerWidth*(k-1)/2),y:clamp(y,innerHeight*(k-1)/2)}
      const p=pose.current
      el.style.transform=p.k>1?'translate3d('+p.x+'px,'+p.y+'px,0) scale('+p.k+')':''
      zoom(p.k>1)
    }
    const down=(e:PointerEvent)=>{
      if(e.button!==0)return
      const pt={x:e.clientX,y:e.clientY}
      if(!points.size){start={...pt,time:Date.now()};moved=false;multi=false;blocked=false}
      points.set(e.pointerId,pt)
      if(points.size>1)multi=true
      if(points.size>2 || Math.max(e.width,e.height)>35)blocked=true
      el.setPointerCapture(e.pointerId)
    }
    const move=(e:PointerEvent)=>{
      const prev=points.get(e.pointerId)
      if(!prev || blocked)return
      const values=[...points.values()]
      points.set(e.pointerId,{x:e.clientX,y:e.clientY})
      const {x,y,k}=pose.current
      if(values.length===2){
        const [a,b]=[...points.values()]
        const p=pair(values[0],values[1]),q=pair(a,b)
        const next=Math.min(4,Math.max(1,k*q.d/p.d))
        draw(next,q.x-innerWidth/2-(p.x-innerWidth/2-x)*next/k,q.y-innerHeight/2-(p.y-innerHeight/2-y)*next/k)
      } else {
        if(start && distance(start,{x:e.clientX,y:e.clientY})>15)moved=true
        if(k>1)draw(k,x+e.clientX-prev.x,y+e.clientY-prev.y)
      }
    }
    const finish=(e:PointerEvent)=>{
      if(!points.delete(e.pointerId)||points.size||multi||blocked||!start||e.type!=='pointerup')return
      const x=e.clientX-start.x, y=e.clientY-start.y, dt=Date.now()-start.time
      if(dt<600&&!moved&&Math.hypot(x,y)<=15)callbacks.current.tap(start.x/innerWidth)
      else if(dt<600&&Math.abs(x)>Math.max(72,innerWidth*.18)&&Math.abs(x)>Math.abs(y)*2.5&&pose.current.k===1)
        callbacks.current.swipe(x<0?1:-1)
    }
    el.addEventListener('pointerdown',down)
    el.addEventListener('pointermove',move)
    for(const key of ['pointerup','pointercancel','lostpointercapture'] as const)el.addEventListener(key,finish)
    return ()=>{
      el.removeEventListener('pointerdown',down)
      el.removeEventListener('pointermove',move)
      for(const key of ['pointerup','pointercancel','lostpointercapture'] as const)el.removeEventListener(key,finish)
    }
  },[disabled,resetKey])
  return {view,zoomed,reset}
}

// Give immediate visual feedback, but only re-engrave once the fingers lift.
export function useReaderPinch(ref:RefObject<HTMLDivElement|null>,zoom:number,change:(v:number)=>void) {
  useEffect(()=>{
    const el=ref.current
    if(!android || !el)return
    let start=0, next=zoom, position=0, mid=0
    const paper=el.querySelector<HTMLElement>('.paper')!
    const get=(e:TouchEvent)=>Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY)
    function begin(e:TouchEvent) {
      if(e.touches.length!==2)return
      e.preventDefault()
      start=Math.max(1,get(e))
      const box=paper.getBoundingClientRect()
      const x=(e.touches[0].clientX+e.touches[1].clientX)/2-box.left
      const y=(e.touches[0].clientY+e.touches[1].clientY)/2-box.top
      mid=y-el!.scrollTop
      position=y/Math.max(1,paper.offsetHeight)
      paper.style.transformOrigin=x+'px '+y+'px'
    }
    function move(e:TouchEvent){
      if(!start||e.touches.length!==2)return
      e.preventDefault()
      next=Math.max(60,Math.min(180,Math.round(zoom*get(e)/start/10)*10))
      paper.style.transform='scale('+next/zoom+')'
    }
    function end(e:TouchEvent){
      if(!start)return
      start=0
      paper.style.transform=''
      if(e.type==='touchcancel'||next===zoom)return
      change(next)
      const observer=new ResizeObserver(()=>{
        if(paper.querySelector('.loading'))return
        el!.scrollTop=position*paper.offsetHeight-mid
        observer.disconnect()
      })
      observer.observe(paper)
      setTimeout(()=>observer.disconnect(),1700)
    }
    el.addEventListener('touchstart',begin,{passive:false})
    el.addEventListener('touchmove',move,{passive:false})
    el.addEventListener('touchend',end)
    el.addEventListener('touchcancel',end)
    return ()=>{
      el.removeEventListener('touchstart',begin)
      el.removeEventListener('touchmove',move)
      el.removeEventListener('touchend',end)
      el.removeEventListener('touchcancel',end)
      paper.style.transform=''
    }
  },[zoom,change,ref])
}

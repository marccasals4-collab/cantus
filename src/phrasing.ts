import type {Tone} from './music'

// A key shared by both hands opens a single pipe. Keep written repetitions.
export function phrasing(tones:Tone[], speed:number) {
  const keys=new Map<number,Tone>()
  const notes:Tone[]=[]
  for(const n of tones){
    const last=keys.get(n.midi)
    if(last && n.at < last.at+last.len-0.00001){
      last.len=Math.max(last.len,n.at+n.len-last.at)
      if(n.hand===1)last.hand=1
    } else {
      const current={...n}
      notes.push(current)
      keys.set(n.midi,current)
    }
  }
  // Support connected phrases through the pipe's attack, never bridge a rest.
  const attacks=new Set(notes.map(n=>n.hand+':'+Math.round(n.at*10000)))
  keys.clear()
  for(let i=notes.length-1;i>=0;i--){
    const n=notes[i], next=keys.get(n.midi), end=n.at+n.len
    if(next && Math.abs(next.at-end)<.00001)n.len-=Math.min(.022*speed,n.len*.12)
    else if(attacks.has(n.hand+':'+Math.round(end*10000)))
      n.len+=Math.min(.044*speed,n.len*.18,Math.max(0,(next?.at??Infinity)-end))
    keys.set(n.midi,n)
  }
  return notes
}

// Schedule the start of the next pass before reaching the loop boundary.
export function timeline(notes:Tone[], start:number, from:number, to:number,
  speed:number, repeat:boolean, first:number,
  play:(n:Tone,time:number,length:number)=>void){
  const cycle=(to-from)/speed
  let base=first-(start-from)/speed, index=0, lower=start
  return (now:number)=>{
    const elapsed=now-first+(start-from)/speed
    if(cycle<=0 || (!repeat && elapsed>=cycle))return null
    if(now>=base+cycle){
      base+=Math.floor((now-base)/cycle)*cycle
      lower=from;index=0
    }
    const ahead=now+1.6
    while(base<ahead){
      while(index<notes.length){
        const n=notes[index]
        if(n.at>=to)break
        const begin=base+(Math.max(lower,n.at)-from)/speed
        if(begin>=ahead)break
        index++
        const at=Math.max(now,begin)
        const length=base+(Math.min(n.at+n.len,to)-from)/speed-at
        if(length>.005) play(n,at,length)
      }
      if(!repeat || base+cycle>=ahead)break
      base+=cycle;lower=from;index=0
    }
    return elapsed<0?start:from+(elapsed%cycle)*speed
  }
}

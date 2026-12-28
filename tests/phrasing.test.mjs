import test from 'node:test'
import assert from 'node:assert/strict'
import {phrasing,timeline} from '../src/phrasing.ts'
const n=(at,midi=60,hand=1,len=1)=>({at,midi,hand,len})
test('Unisons, repeticions, legato i silencis',()=>{
 const src=[n(0,60,2),n(0),n(1),n(2,62),n(4,64)]
 const events=phrasing(src,1)
 assert.equal(events.length,4)
 assert.equal(events[0].hand,1)
 assert.ok(events[0].len<1 && events[1].len>1)
 assert.equal(events[2].len,1)
 assert.equal(src[0].len,1)
})
test('Un retard de la interfície no desplaça el pols ni el bucle',()=>{
 const times=[]
 const tick=timeline([n(0),n(.5),n(1)],0,0,1,2,true,1,(_,t)=>times.push(t))
 for(const t of [.95,1.81,2.4,3.55])tick(t)
 times.forEach((v,i)=>assert.equal(v,1+i*.25))
 assert.ok(times.length>15)
})
test('En reprendre una nota sostinguda respecta el final',()=>{
 const times=[]
 const tick=timeline([n(0,60,1,4)],2,0,4,2,false,1,(_,t,d)=>times.push([t,d]))
 tick(.96);tick(1.3);assert.equal(tick(2),null)
 assert.deepEqual(times,[[1,1]])
})
test('Preparar el so uns segons abans dona les mateixes notes que tocar-les al moment',()=>{
 const notes=[n(0),n(1,62),n(2,64,1,2)]
 const run=(ahead)=>{
  const out=[]
  const tick=timeline(notes,1,0,4,2,true,0,(e,t,d)=>out.push([e.midi,t,d]))
  for(let t=0;t<9;t+=.04)tick(t,ahead?Math.ceil((t+.01)/ahead)*ahead+ahead:undefined)
  return out.filter(x=>x[1]<9)
 }
 assert.ok(run().length>12)
 assert.deepEqual(run(.75),run())
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {systemGaps,screens,region,halfTurn,advance} from '../src/screens.ts'
import {whole} from '../src/margins.ts'

const W=400,H=566
function sheet(draw){
  const d=new Uint8ClampedArray(W*H*4).fill(255)
  draw((x,y,w,h=1)=>{for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)d.fill(0,(i+j*W)*4,(i+j*W)*4+3)})
  return d
}
// Two staves joined by a barline, with chords above and lyrics below.
const system=(put,y,w=360)=>{
  for(let s=0;s<2;s++)for(let l=0;l<5;l++)put(20,y+s*40+l*5,w)
  put(20,y,1,61)
  put(40,y-12,8,5)
  put(40,y+68,60,5)
}
const page=draw=>({ratio:W/H,area:whole,...systemGaps(sheet(draw),W,H,.95)})
const four=page(put=>{put(20,20,120,12);put(20,40,360);for(const y of [80,200,320,440])system(put,y);put(20,545,30,8)})

test('Els talls cauen entre sistemes i respecten els acords i la lletra',()=>{
  assert.equal(four.gaps.length,3)
  for(const [i,y] of [80,200,320].entries()){
    assert.ok(four.gaps[i].from*H>=y+72)
    assert.ok(four.gaps[i].to*H<=y+120-11)
  }
  assert.ok(Math.abs(four.end*H-513)<=1)
})
test('Les estrofes finals es poden separar, el peu de pàgina no',()=>{
  const verses=page(put=>{system(put,80);for(const y of [220,230,240])put(20,y,150,5)})
  assert.equal(verses.gaps.length,1)
  assert.equal(page(put=>system(put,80)).gaps.length,0)
  const foreign=systemGaps(sheet(put=>{system(put,80);put(20,545,30,8)}),W,H)
  assert.deepEqual([foreign.gaps.length,foreign.end>.95],[0,true])
})
test('Mig full: poques pantalles, música més gran i res perdut',()=>{
  for(const [w,h] of [[1280,800],[1024,768],[1366,1024]]){
    const box=region(four,true,true),parts=screens(four,box,w,h)
    assert.equal(parts.length,2)
    assert.equal(parts[0].top,box.y)
    assert.equal(parts[0].bottom,parts[1].top)
    assert.equal(parts[1].bottom,box.y+box.h)
    const width=Math.min(...parts.map(p=>Math.min(w,h*four.ratio/(p.bottom-p.top))))
    assert.ok(width>1.4*h*four.ratio)
  }
  const short=page(put=>system(put,80))
  assert.equal(screens(short,region(short,true,true),1280,800).length,1)
  const scan={ratio:.707,area:whole,gaps:[],end:1},parts=screens(scan,whole,1280,800)
  assert.ok(parts.length>1&&parts[1].top<parts[0].bottom&&Math.abs(parts.at(-1).bottom-1)<1e-9)
})
test('El gir per meitats uneix els dos fulls en espais en blanc',()=>{
  const seam=halfTurn(four,four,true,false,800,1280)
  const top=(1280-800/four.ratio)/2,y=v=>(v*1280-top)/(800/four.ratio)
  assert.ok(seam.to<=seam.from&&seam.from>.3&&seam.from<.72)
  for(const v of [seam.from,seam.to])assert.ok(four.gaps.some(g=>y(v)>g.from&&y(v)<g.to))
  assert.deepEqual(halfTurn(undefined,undefined,true,false,800,1280),{from:.5,to:.5})
})
test('Ordre dels passos en cada vista',()=>{
  const walk=(options,place={page:0,part:0},direction=1)=>{
    const seen=[]
    while(place&&seen.length<20){seen.push(place.page+'.'+Math.min(place.part,options.parts-1));place=advance(place,direction,options)}
    return seen.join(' ')
  }
  const large={count:2,view:'large',gradual:false,parts:2}
  assert.equal(walk(large),'0.0 0.1 1.0 1.1')
  assert.equal(walk(large,{page:1,part:Infinity},-1),'1.1 1.0 0.1 0.0')
  const half={count:3,view:'one',gradual:true,parts:9}
  assert.equal(walk(half),'0.0 0.1 1.0 1.1 2.0')
  // One touch is enough to go back for a repeat.
  assert.equal(walk(half,{page:2,part:0},-1),'2.0 1.0 0.0')
  assert.equal(walk({...half,view:'two',count:4}),'0.0 0.1 2.0')
  assert.equal(walk({...half,gradual:false}),'0.0 1.0 2.0')
})

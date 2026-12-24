// Reading views of the stand on a tablet, with a simulated repertoire service.
// SCORES (optional): folder of private MusicXML files to use instead of the samples.
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { extname } from 'node:path'
import { chromium } from 'playwright-core'
import { strToU8, zipSync } from 'fflate'
import { initial } from '../src/examples.ts'

const samples = initial().songs
let songs = samples.slice(0,2)
// Repeat the music of a sample until it fills three pages.
const bodies = songs[0].xml.split(/(?=<part id=)/)
let number = 0
const long = bodies.map(part => part.replace(/(<measure[\s\S]*<\/measure>)/, all => {
  number = 0
  const one = all.match(/<measure[\s\S]*?<\/measure>/g)
  return Array.from({length:9},(_,k)=>one.map(m=>(k?m.replace(/<attributes>[\s\S]*?<\/attributes>/,''):m).replace(/number="[^"]*"/,()=>'number="'+(++number)+'"')).join('')).join('')
})).join('')
songs = [{...songs[0],xml:long,demo:undefined},songs[1]].map((s,i)=>({...s,id:'s'+i,title:'Cant '+(i+1),favorite:false}))
if (process.env.SCORES) {
  const files=(await readdir(process.env.SCORES)).filter(f=>f.endsWith('.musicxml')).sort()
  songs=await Promise.all(files.map(async(f,i)=>({...samples[0],demo:undefined,shift:0,ref:'',id:'s'+i,title:f.replace('.musicxml','').replaceAll('_',' '),xml:await readFile(process.env.SCORES+'/'+f,'utf8')})))
}
const slots = songs.map((s,i)=>({id:'k'+i,songId:s.id,moment:'Entrada',note:''}))
const data = {version:1,songs,selected:'s0',mass:'m',masses:[{id:'m',name:'Missa',date:'2099-01-01',slots}]}
const archive = Buffer.from(zipSync({'cantus.json':strToU8(JSON.stringify(data))}))
const service = 'https://cantus-repertori-compartit.loftydugong4.chatgpt.site'
const base = 'https://cantus.test/cantus/'
const mime = {'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.woff2':'font/woff2','.svg':'image/svg+xml'}
const browser = await chromium.launch({executablePath:process.env.CHROMIUM})
const ctx = await browser.newContext({hasTouch:true,viewport:{width:1280,height:800},deviceScaleFactor:process.env.SHOTS?1.5:1,serviceWorkers:'block'})
await ctx.route('**/*',async r=>{
  const url=new URL(r.request().url())
  if(url.origin===service){
    const reply=(status,body,extra={})=>r.fulfill({status,body,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Expose-Headers':'X-Revision',...extra}})
    if(url.pathname==='/login')return reply(200,(Date.now()+36000000)+'.web')
    if(url.pathname==='/check')return reply(200,'1')
    if(url.pathname==='/read')return reply(200,archive,{'X-Revision':'1'})
    return reply(409,'Només lectura')
  }
  assert.ok(url.href.startsWith(base),url.href)
  const file='dist/'+(url.pathname.slice('/cantus/'.length)||'index.html')
  await r.fulfill({body:await readFile(file),contentType:mime[extname(file)]||'application/octet-stream'})
})
const errors=[]
const p=await ctx.newPage()
p.setDefaultTimeout(12000)
p.on('pageerror',e=>errors.push(e))
const btn=name=>p.getByRole('button',{name,exact:true})
const settle=async()=>{
  await p.locator('.leafSlot:not(.waiting) canvas').first().waitFor()
  await p.waitForFunction(()=>!document.querySelector('.sheets .sheetLoading'))
  await p.waitForTimeout(120)
}
const shot=async name=>{if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/'+name+'.png'})}
const next=async()=>{await p.keyboard.press('PageDown');await settle()}
const back=async()=>{await p.keyboard.press('PageUp');await settle()}
const mark=async()=>(await p.locator('.standMark').count()) ? (await p.locator('.standMark').innerText()).trim() : ''
// Every visible page: number, visible size and the part of the page on show.
const pages=()=>p.evaluate(()=>[...document.querySelectorAll('.leafSlot:not(.waiting)')].map(s=>{
  const leaf=s.querySelector('.leaf').getBoundingClientRect(),art=s.querySelector('.leafArt').getBoundingClientRect()
  return {x:leaf.x,y:leaf.y,w:leaf.width,h:leaf.height,sheet:art.width,from:(leaf.y-art.y)/art.height,to:(leaf.bottom-art.y)/art.height,clip:s.style.clipPath}
}).sort((a,b)=>a.x-b.x))
const view=async name=>{
  await p.keyboard.press('Escape')
  await btn('Vista').click()
  await shot('vista')
  await p.locator('.standViews button',{hasText:name}).click()
  await p.mouse.move(1,1)
  await settle()
}
try {
  await p.goto(base)
  await p.locator('#password').fill('sample')
  await btn('Entra a Cantus').click()
  await p.locator('.heading').waitFor()
  await btn('Comença la missa').click()
  await settle()
  await p.waitForTimeout(300)
  const count=Number((await mark()).split('/')[1])
  if(!process.env.SCORES)assert.ok(count>=3,'Cal un cant de tres fulls')
  assert.equal(await mark(),'1–2 / '+count)
  const pair=await pages()
  assert.equal(pair.length,2)
  await p.waitForFunction(()=>!document.querySelector('.standToast'))
  await shot('dos-fulls')

  await view('Mig full ampliat')
  const [top]=await pages()
  assert.ok(top.sheet>pair[0].sheet*1.35,'La música ha de ser clarament més gran')
  assert.ok(top.w<=1280&&top.h<=801)
  assert.equal(await mark(),'1 / '+count+' ↓')
  await shot('ampliat-1')
  await next()
  const [bottom]=await pages()
  assert.ok(Math.abs(bottom.from-top.to)<.002,'Les dues meitats han de ser contigües')
  assert.ok(Math.abs(bottom.sheet-top.sheet)<2,'La mida no ha de canviar dins del full')
  assert.equal(await mark(),'1 / '+count)
  await shot('ampliat-2')
  await next()
  assert.match(await mark(),/^2 \//)
  await back()
  assert.ok(Math.abs((await pages())[0].from-bottom.from)<.002,'Enrere torna a la segona meitat')
  // Marks stay on the music in every view.
  await p.keyboard.press('Escape')
  await btn('Anota').click()
  await p.mouse.move(500,300);await p.mouse.down();await p.mouse.move(600,340,{steps:6});await p.mouse.up()
  await btn('Fet').click()
  const inkAt=()=>p.evaluate(()=>{const i=document.querySelector('.leafSlot:not(.waiting) path[d]').getBoundingClientRect(),a=document.querySelector('.leafSlot:not(.waiting) .leafArt').getBoundingClientRect();return [(i.x-a.x)/a.width,(i.y-a.y)/a.height]})
  const drawn=await inkAt()
  await view('Un full')
  const kept=await inkAt()
  assert.ok(Math.hypot(drawn[0]-kept[0],drawn[1]-kept[1])<.004,'L’anotació s’ha mogut')
  assert.equal((await pages()).length,1)
  await shot('un-full')
  console.log('Large half page, contiguous halves, constant size, ink OK')

  await p.setViewportSize({width:800,height:1280})
  await settle()
  await view('Gir per meitats')
  await p.waitForFunction(()=>!document.querySelector('.standToast'))
  const [before]=await pages()
  await next()
  const both=await pages()
  assert.equal(both.length,2)
  const still=both.find(s=>s.clip.includes('% 0px 0px')||/inset\([\d.]+% 0/.test(s.clip))
  assert.deepEqual([still.x,still.y,still.w],[before.x,before.y,before.w],'La meitat que es toca no es pot moure')
  assert.equal(await p.locator('.seam').count(),1)
  await shot('gir-meitats')
  await next()
  assert.equal((await pages()).length,1)
  assert.equal(await p.locator('.seam').count(),0)
  await back()
  assert.equal((await pages()).length,1,'Un sol toc torna al full anterior')
  await next()
  await p.keyboard.press('Escape')
  await btn('Anota').click()
  await settle()
  assert.equal((await pages()).length,1,'S’anota sobre el full sencer')
  await btn('Fet').click()
  console.log('Portrait half turn keeps the music still OK')

  await p.setViewportSize({width:1280,height:800})
  await settle()
  await view('Dos fulls')
  while((await mark()).split('–')[0]!=='1')await back()
  if(count>=3){
    const right=(await pages())[1]
    await next()
    assert.equal(await mark(),'3 | 2')
    const turned=await pages()
    assert.ok(Math.abs(turned[1].x-right.x)<1&&Math.abs(turned[1].y-right.y)<1,'El full de la dreta no es mou')
    await shot('dos-fulls-gir')
    await next()
    assert.match(await mark(),/^3/)
  }
  // Preferences survive a restart.
  await p.keyboard.press('Escape')
  await btn('Surt').click()
  assert.deepEqual(await p.evaluate(()=>[localStorage.getItem('cantus:dual'),localStorage.getItem('cantus:split')]),['1','1'])
  // A narrow phone shows every option without scrolling sideways.
  await p.setViewportSize({width:390,height:800})
  await btn('Misses').click()
  await btn('Mode missa').click()
  await settle()
  await p.keyboard.press('Escape')
  await btn('Vista').click()
  assert.ok(await p.evaluate(()=>[...document.querySelectorAll('.standBar button,.standIndex button')].every(b=>{const r=b.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight})))
  await shot('mobil')
  assert.deepEqual(errors,[])
  console.log('Two-page half turn, preferences, narrow screen OK')
} catch(e) {
  await shot('error')
  console.error((await p.locator('body').innerText()).slice(0,400),errors)
  throw e
} finally { await browser.close() }

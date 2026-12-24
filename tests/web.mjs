// Exercise the public web build with a simulated repertoire service. No production network.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { chromium } from 'playwright-core'
import { strToU8, strFromU8, zipSync, unzipSync } from 'fflate'
import { initial } from '../src/examples.ts'

const songs = initial().songs.slice(0,3).map((s,i)=>({...s,id:'s'+i,title:'Cant '+(i+1),favorite:false}))
// El primer cant repeteix la partitura sencera.
songs[0].xml=songs[0].xml.replace(/<\/measure>(?![\s\S]*<\/measure>)/,'<barline location="right"><bar-style>light-heavy</bar-style><repeat direction="backward"/></barline></measure>')
const slots = songs.map((s,i)=>({id:'k'+i,songId:s.id,moment:'Entrada',note:''}))
const data = {version:1,songs,selected:'s0',mass:'m',masses:[{id:'m',name:'Missa web',date:'2099-01-01',slots}]}
let archive = Buffer.from(zipSync({'cantus.json':strToU8(JSON.stringify(data))}))
let revision = 1, writes = 0
const service = 'https://cantus-repertori-compartit.loftydugong4.chatgpt.site'
const base = 'https://cantus.test/cantus/'
const mime = {'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.woff2':'font/woff2','.svg':'image/svg+xml'}
const browser = await chromium.launch({executablePath:process.env.CHROMIUM})
const ctx = await browser.newContext({hasTouch:true,viewport:{width:1280,height:860},serviceWorkers:'block'})
await ctx.route('**/*',async r=>{
  const url=new URL(r.request().url()), body=r.request().postDataBuffer()
  if(url.origin===service){
    const reply=(status,body,extra={})=>r.fulfill({status,body,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Expose-Headers':'X-Revision',...extra}})
    if(url.pathname==='/login')return reply(200,(Date.now()+36000000)+'.web')
    if(url.pathname==='/check')return reply(200,String(revision))
    if(url.pathname==='/read')return reply(200,archive,{'X-Revision':String(revision)})
    assert.equal(url.pathname,'/write')
    const end=body.indexOf(10)
    if(body.subarray(0,end).toString().split(' ')[1]!==String(revision))return reply(409,'Conflicte de prova')
    archive=body.subarray(end+1);writes++
    return reply(200,String(++revision))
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
const leaf=()=>p.locator('.leafSlot:not(.waiting) canvas').first().waitFor()
async function enter(){
  await p.goto(base)
  await p.locator('#password').fill('sample')
  await btn('Entra a Cantus').click()
  await p.locator('.heading').waitFor()
}
const shown=async title=>{
  await p.waitForTimeout(400)
  await leaf()
  await p.keyboard.press('Escape')
  await p.locator('.standTop h3').getByText(title,{exact:true}).waitFor()
}
const lastPage=async()=>{
  // Songs can take one or more sheets. Advance until the next song appears.
  for(let i=0;i<12;i++){
    const key=await p.evaluate(()=>localStorage.getItem('cantus:bookmark:m'))
    await p.keyboard.press('PageDown')
    await p.waitForTimeout(150)
    if(await p.evaluate(()=>localStorage.getItem('cantus:bookmark:m'))!==key)return
  }
  throw Error('No canvia de cant')
}
try {
  await enter()
  await p.locator('.nextMass').getByText('Missa web').waitFor()
  assert.equal(await p.getByText(/A punt sense connexió/).count(),0)
  await btn('Comença la missa').click()
  await leaf()
  await lastPage()
  await shown('Cant 2')
  await btn('Índex').click()
  await p.locator('.standIndex button').nth(2).click()
  await shown('Cant 3')
  await btn('Anota').click()
  await p.mouse.move(500,300);await p.mouse.down();await p.mouse.move(600,340,{steps:6});await p.mouse.up()
  await btn('Fet').click()
  await p.locator('.leafSlot:not(.waiting) path[d]').first().waitFor({state:'attached'})
  await p.keyboard.press('Escape')
  await btn('Assaig').click()
  await p.locator('.performanceTop').waitFor()
  await btn('Faristol').click()
  await leaf()
  await p.keyboard.press('Escape')
  await p.keyboard.press('Escape')
  await p.locator('.stand').waitFor({state:'hidden'})
  console.log('Web stand, index, ink, rehearsal, keyboard exit OK')
  await enter()
  await btn('Misses').click()
  await p.getByText('Reprèn el cant 3 · Cant 3').click()
  await leaf()
  await p.locator('.leafSlot:not(.waiting) path[d]').first().waitFor({state:'attached'})
  await p.keyboard.press('Escape')
  await btn('Surt').click()
  await btn('Cançoner').click()
  console.log('Position and ink survive a new session OK')
  const files=unzipSync(archive),d=JSON.parse(strFromU8(files['cantus.json']))
  d.songs[1].notes='Des d’Android'
  archive=Buffer.from(zipSync({'cantus.json':strToU8(JSON.stringify(d))}));revision++
  await btn('Fes preferit · Cant 1').click()
  for(let i=0;!writes&&i<100;i++)await p.waitForTimeout(50)
  const saved=JSON.parse(strFromU8(unzipSync(archive)['cantus.json'])).songs
  assert.equal(saved[0].favorite,true)
  assert.equal(saved[1].notes,'Des d’Android')
  console.log('Web and Android edits join OK')
  const repeats=btn('Fes les repeticions'), slider=p.getByLabel('Posició',{exact:true})
  await p.locator('.cursor').waitFor()
  const length=async()=>+await slider.getAttribute('max')
  const twice=await length()
  assert.equal(await repeats.getAttribute('aria-pressed'),'true')
  await slider.fill(String(twice*.75))
  await p.getByText(/Compàs \d+ de \d+ · vegada 2/).waitFor()
  await repeats.click()
  assert.equal(await length(),twice/2)
  assert.ok(Math.abs(+await slider.inputValue()-twice/4)<.02)
  await repeats.click()
  assert.equal(await length(),twice)
  await slider.fill(String(twice/2-.5))
  await btn('Reprodueix').click()
  await p.waitForFunction(half=>+document.querySelector('.progress input').value>half+.5,twice/2)
  await p.getByText(/vegada 2/).waitFor()
  if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/web-repeticions.png'})
  await btn('Pausa').click()
  await btn('Mans i instrument').click()
  await p.getByText(/Lars Palo/).waitFor()
  await btn('Tanca').click()
  console.log('Repeats on and off, position and organ playback OK')
  await p.setViewportSize({width:390,height:800})
  await p.waitForTimeout(500)
  assert.ok(await p.evaluate(()=>[...document.querySelectorAll('.player button')].every(b=>{const r=b.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth})))
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/web-mobil.png'})
  await btn('Misses').click()
  await btn('Mode missa').click()
  await leaf()
  await p.touchscreen.tap(175,400)
  await btn('Índex').click()
  await p.waitForTimeout(200)
  assert.ok(await p.evaluate(()=>[...document.querySelectorAll('.standBar button,.standIndex button')].every(b=>{const r=b.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight})))
  if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/web-mobil-index.png'})
  await p.locator('.standIndex button').nth(1).click()
  await p.waitForTimeout(400)
  await leaf()
  await p.setViewportSize({width:1280,height:860})
  await p.waitForTimeout(500)
  if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/web-faristol.png'})
  assert.deepEqual(errors,[])
  console.log('Narrow web layout OK')
} catch(e) {
  console.error((await p.locator('body').innerText()).slice(0,400))
  throw e
} finally { await browser.close() }

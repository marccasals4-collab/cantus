// Exercise the built UI against a simulated Capacitor bridge. No production network.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { chromium } from 'playwright-core'
import { PDFDocument } from 'pdf-lib'
import { strToU8, strFromU8, zipSync, unzipSync } from 'fflate'
import { initial } from '../src/examples.ts'

const pdf = await PDFDocument.create()
for (const n of [1,2,3]) pdf.addPage().drawText('Cantus ' + n, {x: 40,y: 640})
const sample = initial().songs[0]
const songs = [{...sample, id:'pdf', title:'Tres fulls', pdf:true, xml:undefined, favorite:false},sample]
const slots = songs.map(({id: songId},i)=>({id:String(i),songId,moment:'Entrada',note:''}))
slots.push({...slots[0],id:'repeat1'}, {...slots[0],id:'repeat2'})
const data = {version:1,songs,selected:'pdf',mass:'m',masses:[{id:'m',name:'Prova',date:'2099-01-01',slots}]}
let archive = Buffer.from(zipSync({'cantus.json':strToU8(JSON.stringify(data)),'0.pdf':await pdf.save()}))
let revision=1, writes=0, online=true, logins=0, loseReply=false
const buffers = new Map()
const browser = await chromium.launch({executablePath:process.env.CHROMIUM})
const ctx = await browser.newContext({hasTouch:true,viewport:{width:960,height:1536},serviceWorkers:'block'})
const base='https://localhost/'
let releaseStatus = 200, updates = 0, downloaded
const apk='https://github.com/marccasals4-collab/cantus/releases/download/android-v1.0.2/Cantus-1.0.2.apk'
const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.woff2':'font/woff2','.svg':'image/svg+xml'}
await ctx.route('**/*',async r=>{
  const url=r.request().url()
  if(url==='https://api.github.com/repos/marccasals4-collab/cantus/releases?per_page=30') {
    updates++
    assert.equal(r.request().headers().cookie,undefined)
    assert.equal(r.request().headers().referer,undefined)
    return r.fulfill({status:releaseStatus,headers:{'Access-Control-Allow-Origin':'*'},json:[
      {draft:false,prerelease:false,tag_name:'android-v1.0.2',assets:[
        {name:'Cantus-1.0.2.apk',state:'uploaded',browser_download_url:apk}
      ]}
    ]})
  }
  assert.ok(url.startsWith(base),url)
  const file='dist/'+(new URL(url).pathname.slice(1)||'index.html')
  await r.fulfill({body:await readFile(file),contentType:mime[extname(file)]||'application/octet-stream'})
})
await ctx.exposeFunction('device', (plugin,op,{id,offset,header,data,path,version})=>{
  assert.equal(plugin,'CantusDevice')
  if(op==='version')return {name:'1.0.0',code:10000}
  if(op==='openUpdate'){downloaded=version;return}
  if(op==='reader')return
  if(op==='discard'){buffers.delete(id);return}
  if(op==='chunk')return {data:buffers.get(id).subarray(offset,offset+393216).toString('base64')}
  if(op==='append'){buffers.set(id,Buffer.concat([buffers.get(id)||Buffer.alloc(0),Buffer.from(data,'base64')]));return}
  if(!online)throw Error('offline')
  if(path==='/login?remember=1'){logins++;return {status:200,text:(Date.now()+2592000000)+'.sample'}}
  if(path==='/check')return {status:200,text:String(revision)}
  if(path==='/read'){buffers.set(id,archive);return {status:200,revision:String(revision),length:archive.length}}
  if(path==='/write'){
    if(header.trim().split(' ')[1]!==String(revision)) return {status:409,text:'Conflicte de prova'}
    archive=buffers.get(id)
    writes++
    revision++
    if(loseReply){loseReply=false;throw Error('reply lost')}
    return {status:200,text:String(revision)}
  }
  throw Error(path)
})
await ctx.addInitScript(()=>{
  window.androidBridge={}
  const methods=['post','append','discard','chunk','reader','version','openUpdate'].map(name=>({name,rtype:'promise'}))
  window.Capacitor={PluginHeaders:[{name:'CantusDevice',methods}],nativePromise:window.device}
})
const errors=[]
async function open(){
  const p=await ctx.newPage()
  p.setDefaultTimeout(12000)
  p.on('pageerror',e=>{errors.push(e);console.error(e.message)})
  await p.goto(base)
  return p
}
let p=await open()
const btn=name=>p.getByRole('button',{name,exact:true})
const tap=x=>p.touchscreen.tap(x,550)
const leaf=()=>p.locator('.leafSlot:not(.waiting) canvas').first().waitFor()
const position=(n,slot='')=>p.waitForFunction(({n,slot})=>Object.keys(localStorage).some(k=>
  k.startsWith('page:ink1/pdf/') && (slot?k.endsWith(JSON.stringify(['m',slot])):!k.endsWith(']')) &&
  localStorage.getItem(k)===String(n)),{n,slot})
try {
  await p.locator('#password').fill('sample')
  await btn('Entra a Cantus').click()
  await p.locator('.heading').waitFor()
  await p.locator('header .withUpdate').waitFor()
  assert.equal(updates,1)
  await p.locator('button[title="Configuració"]').click()
  await p.getByText('v1.0.0').waitFor()
  assert.equal(downloaded,undefined)
  await btn('Actualitza Cantus 1.0.2').click()
  await p.waitForTimeout(100)
  assert.equal(downloaded,'1.0.2')
  releaseStatus=503
  await btn('Comprova si hi ha actualitzacions').click()
  await p.getByText(/No s’han pogut consultar les versions/).waitFor()
  releaseStatus=200
  await btn('Tanca').click()
  console.log('Update badge, manual download, network errors OK')
  await btn('Opcions del cant').click()
  await p.locator('dialog[open]').waitFor()
  const back=()=>p.evaluate(()=>window.dispatchEvent(new Event('cantus-back',{cancelable:true})))
  assert.equal(await back(),false)
  await p.locator('dialog[open]').waitFor({state:'hidden'})
  assert.equal(await back(),true)
  online=false
  await p.close()
  p=await open()
  await btn('Mode missa').click()
  await leaf()
  // A drag returning to its origin, a palm and a two-finger gesture are not turns.
  await p.mouse.move(870,530)
  await p.mouse.down()
  await p.mouse.move(790,500,{steps:4})
  await p.mouse.move(870,530,{steps:4})
  await p.mouse.up()
  const touch=await ctx.newCDPSession(p)
  for(const touchPoints of [[{x:865,y:520,radiusX:30,radiusY:30}],[{x:820,y:540},{x:885,y:500}]]) {
    await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints})
    await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  }
  await tap(532)
  await btn('Anota').waitFor()
  await position(0)
  await tap(532)
  await tap(875)
  await position(1)
  await tap(380)
  await btn('Anota').click()
  await p.mouse.move(280,340)
  await p.mouse.down()
  await p.mouse.move(395,378,{steps:10})
  await p.mouse.up()
  await btn('Fet').click()
  await p.locator('.leafSlot:not(.waiting) path[d]').waitFor({state:'attached'})
  await p.keyboard.press('PageDown')
  await position(2)
  await p.keyboard.press('ArrowLeft')
  await position(1)
  await p.close()
  p=await open()
  await btn('Mode missa').click()
  await leaf()
  await p.locator('.leafSlot:not(.waiting) path[d]').waitFor({state:'attached'})
  await p.setViewportSize({width:1536,height:960})
  await p.waitForFunction(()=>document.querySelectorAll('.leafSlot:not(.waiting) canvas').length===2)
  await p.keyboard.press('PageDown')
  await position(2)
  await p.keyboard.press('PageUp')
  await position(0)
  await tap(765)
  await btn('Anota').click()
  await btn('Mou les eines a dalt').click()
  assert.ok((await p.locator('.standBar').boundingBox()).y<100)
  await btn('Només llapis').click()
  await p.touchscreen.tap(1110,430)
  await btn('Mou les eines a baix').click()
  await position(0)
  assert.equal(await p.locator('.leafSlot:not(.waiting) path[d]').count(),1)
  const stylus=await ctx.newCDPSession(p)
  for(const [type,x,buttons] of [['mousePressed',1120,1],['mouseMoved',1150,1],['mouseReleased',1150,0]]) {
    await stylus.send('Input.dispatchMouseEvent',{type,pointerType:'pen',button:'left',buttons,x,y:440,clickCount:1})
  }
  await position(1)
  await p.locator('.leafSlot:not(.waiting) path[d]').nth(1).waitFor({state:'attached'})
  await p.setViewportSize({width:960,height:1536})
  await p.waitForFunction(()=>document.querySelectorAll('.leafSlot:not(.waiting) path[d]').length===2)
  await btn('Desfés el darrer traç').click()
  await btn('Fet').click()
  await p.waitForFunction(()=>document.querySelectorAll('.leafSlot:not(.waiting) path[d]').length===1)
  await tap(380)
  await btn('Bloqueja').click()
  await tap(860)
  await p.getByText('Toc bloquejat · Toca el centre per desbloquejar').waitFor()
  await position(1)
  await p.evaluate(()=>window.dispatchEvent(new Event('cantus-previous')))
  await position(0)
  await p.evaluate(()=>window.dispatchEvent(new Event('cantus-next')))
  await position(1)
  await p.keyboard.press('PageUp')
  await position(0)
  await p.keyboard.down('PageDown')
  await p.keyboard.down('PageDown')
  await p.keyboard.up('PageDown')
  await tap(380)
  await btn('Desbloqueja').waitFor()
  await position(1)
  await btn('Desbloqueja').click()
  await tap(380)
  await btn('Surt').click()
  console.log('Offline restart, ink, page recovery, rotation, stylus, undo, palm/drag rejection, lock, HID repeat OK')
  await btn('Misses').click()
  await btn('Mode missa').click()
  await leaf()
  await position(0,'0')
  await p.keyboard.press('PageDown')
  await position(1,'0')
  await p.close()
  p=await open()
  await btn('Misses').click()
  await p.getByText('Reprèn el cant 1 · Tres fulls').click()
  await leaf()
  await p.keyboard.press('PageDown')
  await position(2,'0')
  await p.keyboard.press('PageDown')
  await p.waitForFunction(()=>Object.keys(localStorage).some(k=>k.startsWith('page:ink1/ex0/')))
  await leaf()
  await tap(380)
  await p.locator('.standTop h3').getByText(sample.title).waitFor()
  await tap(380)
  await tap(890)
  await position(0,'repeat1')
  await leaf()
  for (const n of [1,2]) {
    await tap(890)
    await position(n,'repeat1')
  }
  await tap(890)
  await position(0,'repeat2')
  await leaf()
  // Any song of the mass is reachable from the stand.
  await tap(380)
  await btn('Índex').click()
  assert.equal(await p.locator('.standIndex li').count(),4)
  assert.match(await p.locator('.standIndex [aria-current=true]').innerText(),/^4/)
  assert.equal(await p.evaluate(()=>{const r=document.querySelector('.standIndex').getBoundingClientRect(),b=document.querySelector('.standBar').getBoundingClientRect();return r.bottom<=b.top}),true)
  await p.evaluate(()=>window.dispatchEvent(new Event('cantus-back')))
  await p.locator('.standIndex').waitFor({state:'hidden'})
  await tap(380)
  await btn('Índex').click()
  await p.locator('.standIndex button').nth(1).click()
  await p.waitForTimeout(400)
  await leaf()
  await tap(380)
  await p.locator('.standTop h3').getByText(sample.title).waitFor()
  await btn('Surt').click()
  await btn('Cançoner').click()
  await p.locator('.nextMass').getByText(/A punt sense connexió/).waitFor()
  console.log('Mass index and offline preparation OK')
  console.log('PDF to MusicXML in celebration order OK')
  await btn('Fes preferit · Tres fulls').click()
  await p.getByText(/No hi ha connexió/).waitFor()
  await p.close()
  p=await open()
  await btn('Treu dels preferits · Tres fulls').waitFor()
  await p.getByText(/No hi ha connexió/).waitFor()
  online=true
  await p.evaluate(()=>window.dispatchEvent(new Event('online')))
  await p.locator('.syncWarning').waitFor({state:'hidden'})
  assert.equal(writes,1)
  assert.ok(JSON.parse(strFromU8(unzipSync(archive)['cantus.json'])).songs[0].favorite)
  const shared=()=>JSON.parse(strFromU8(unzipSync(archive)['cantus.json']))
  const elsewhere=edit=>{
    const files=unzipSync(archive),d=JSON.parse(strFromU8(files['cantus.json']))
    edit(d.songs)
    archive=Buffer.from(zipSync({...files,'cantus.json':strToU8(JSON.stringify(d))}))
    revision++
  }
  const settled=async n=>{for(let i=0;writes<n&&i<100;i++)await p.waitForTimeout(50);assert.equal(writes,n)}
  // Another device edits a different song at the same time.
  elsewhere(s=>{s[1].notes='Altre dispositiu'})
  await btn('Treu dels preferits · Tres fulls').click()
  await settled(2)
  assert.equal(shared().songs[0].favorite,false)
  assert.equal(shared().songs[1].notes,'Altre dispositiu')
  // The server accepts a change but its reply never arrives. Edit the same song again.
  loseReply=true
  await btn('Fes preferit · Tres fulls').click()
  await settled(3)
  await p.locator('.syncWarning').waitFor()
  await btn('Treu dels preferits · Tres fulls').click()
  await settled(4)
  await p.locator('.syncWarning').waitFor({state:'hidden'})
  assert.equal(shared().songs[0].favorite,false)
  // Offline edits still join after a restart.
  online=false
  await btn('Fes preferit · Tres fulls').click()
  await p.locator('.syncWarning').waitFor()
  await p.close()
  elsewhere(s=>{s[1].notes='Segon canvi'})
  online=true
  p=await open()
  await settled(5)
  assert.equal(shared().songs[0].favorite,true)
  assert.equal(shared().songs[1].notes,'Segon canvi')
  // The same song changed twice is left for the person to decide.
  elsewhere(s=>{s[0].notes='Una altra nota'})
  await btn('Treu dels preferits · Tres fulls').click()
  await p.getByText(/S’ha canviat també en un altre dispositiu: Tres fulls/).waitFor()
  assert.equal(writes,5)
  assert.equal(shared().songs[0].notes,'Una altra nota')
  assert.equal(logins,1)
  assert.ok(updates>=2)
  await p.locator('button[title="Configuració"]').click()
  assert.equal(await btn('Actualitza Cantus 1.0.2').isDisabled(),true)
  assert.deepEqual(errors,[])
  console.log('Pending edits survive restarts, reconnect once, join separate edits, survive lost replies, reject same-song conflict OK')
} catch(e) {
  console.error((await p.locator('body').innerText()).slice(0,320))
  throw e
} finally { await browser.close() }

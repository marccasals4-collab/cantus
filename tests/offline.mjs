// Open and edit the web build without a connection, against a simulated service.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { simulate } from './service.mjs'

const s=await simulate()
const browser=await chromium.launch({executablePath:process.env.CHROMIUM})
let ctx,p
const errors=[]
async function profile(){
  await ctx?.close()
  ctx=await browser.newContext({viewport:{width:1280,height:860}})
  ctx.setDefaultTimeout(12000)
}
async function open(){
  const page=await ctx.newPage()
  page.on('pageerror',e=>errors.push(e))
  await page.goto(s.base)
  return page
}
const btn=(name,page=p)=>page.getByRole('button',{name,exact:true})
const ready=(page=p)=>page.locator('.heading').waitFor()
const status=(text,page=p)=>page.locator('header .online').getByText(text,{exact:true}).waitFor()
async function enter(remember=true,page=p){
  await page.locator('#password').fill(s.password)
  if(remember)await page.locator('[name=remember]').check()
  await btn('Entra a Cantus',page).click()
  await ready(page)
}
const until=async(test,what)=>{for(let i=0;i<200;i++){if(await test())return;await new Promise(ok=>setTimeout(ok,50))}throw Error(what)}
const stored=(page=p)=>page.evaluate(()=>new Promise((ok,fail)=>{
  const o=indexedDB.open('cantus-device',1)
  o.onerror=()=>fail(o.error)
  o.onsuccess=()=>{const r=o.result.transaction('vault').objectStore('vault').getAllKeys();r.onsuccess=()=>{o.result.close();ok(r.result.map(String))}}
}))
const has=async(id,page=p)=>(await stored(page)).includes(id)
async function settings(page=p){await page.locator('button[title="Configuració"]').click()}
// Closing must not ask anything once the edits are safe in the browser.
async function closeSafely(){
  let asked=false
  p.on('dialog',d=>{asked=d.type();void d.accept()})
  await p.close({runBeforeUnload:true})
  await until(()=>p.isClosed(),'The page stays open')
  assert.equal(asked,false)
}
try {
  await profile()
  p=await open()
  await enter()
  await p.locator('.nextMass').getByText(/A punt sense connexió/).waitFor()
  await settings()
  await p.getByText('Es pot obrir sense connexió en aquest navegador').waitFor()
  await btn('Tanca').click()
  await p.close()
  await s.disconnect()
  p=await open()
  await ready()
  await status('Sense connexió')
  await btn('Comença la missa').click()
  await p.locator('.leafSlot:not(.waiting) canvas').first().waitFor()
  await p.keyboard.press('Escape')
  await p.keyboard.press('Escape')
  await p.locator('.stand').waitFor({state:'hidden'})
  console.log('Offline opening and mass OK')

  await btn('Fes preferit · Cant 1').click()
  await p.getByText(/Els canvis queden desats en aquest navegador/).waitFor()
  await closeSafely()
  p=await open()
  await btn('Treu dels preferits · Cant 1').waitFor()
  await s.connect()
  s.elsewhere(d=>{d.songs[1].notes='Des d’Android'})
  await p.evaluate(()=>window.dispatchEvent(new Event('online')))
  await until(()=>s.writes===1,'Pending edit not sent')
  await status('Compartit')
  await p.locator('.syncWarning').waitFor({state:'hidden'})
  assert.equal(s.shared().songs[0].favorite,true)
  assert.equal(s.shared().songs[1].notes,'Des d’Android')
  console.log('Offline edits survive a restart and join the other device OK')

  // Opening with a connection starts from the copy, then brings the news.
  await p.close()
  s.elsewhere(d=>{d.songs[2].title='Cant nou'})
  const reads=s.reads
  p=await open()
  await p.locator('.songs').getByText('Cant nou').waitFor()
  assert.equal(s.reads,reads+1)

  // The second tab never replaces the copy that holds the first one's edits.
  await s.disconnect()
  await btn('Treu dels preferits · Cant 1').click()
  await p.getByText(/Els canvis queden desats en aquest navegador/).waitFor()
  const other=await open()
  await btn('Fes preferit · Cant 1',other).waitFor()
  await settings(other)
  await other.getByText(/obert en una altra pestanya/).waitFor()
  await btn('Tanca',other).click()
  await p.close()
  await s.connect()
  await other.evaluate(()=>window.dispatchEvent(new Event('online')))
  await until(()=>s.writes===2,'Second tab did not send')
  assert.equal(s.shared().songs[0].favorite,false)
  await other.close()
  p=await open()
  await status('Compartit')
  await until(async()=>!await p.locator('.syncWarning').count(),'Warning stays')
  assert.equal(s.shared().songs[0].favorite,false)
  console.log('Two tabs OK')

  // A web update while offline use continues keeps the files of the open tab.
  for(const version of ['b','c']){
    s.version=version
    await p.evaluate(async()=>{await (await navigator.serviceWorker.ready).update()})
    await until(()=>p.evaluate(async v=>{
      const reg=await navigator.serviceWorker.ready,keys=await caches.keys()
      return !reg.installing&&!reg.waiting&&reg.active.state==='activated'&&keys.length===2&&keys.some(k=>k.includes(':'+v))
    },version),'Web update '+version)
  }
  await s.disconnect()
  await p.close()
  p=await open()
  await ready()
  await s.connect()
  console.log('Web update OK')

  // Without the password there is nothing to read.
  await settings()
  await btn('Tanca la sessió').click()
  await p.locator('#password').waitFor()
  await until(async()=>!(await stored()).some(k=>k==='library'||k==='base'||k.startsWith('sheet/')),'Copy remains')
  await s.disconnect()
  await p.reload()
  await p.locator('#password').fill(s.password)
  await btn('Entra a Cantus').click()
  await p.getByText(/No hi ha connexió amb el repertori/).waitFor()
  await s.connect()
  console.log('Logout removes the copy OK')

  // A changed password locks the browser at once. Unsent edits wait for the new one.
  await enter()
  await until(()=>has('library'),'No copy')
  await s.disconnect()
  await btn('Fes preferit · Cant 1').click()
  await p.getByText(/Els canvis queden desats en aquest navegador/).waitFor()
  await s.connect()
  s.revoked=true
  const writes=s.writes
  await p.evaluate(()=>window.dispatchEvent(new Event('online')))
  await p.locator('#password').waitFor()
  assert.equal(await p.locator('.heading').count(),0)
  s.revoked=false;s.password='nova'
  await p.reload()
  await p.getByText(/Hi ha canvis pendents d’enviar/).waitFor()
  // This time the session is not remembered, so nothing stays afterwards.
  await enter(false)
  await until(()=>s.writes===writes+1,'Recovered edit not sent')
  assert.equal(s.shared().songs[0].favorite,true)
  await until(async()=>!await has('library'),'Copy remains')
  await p.reload()
  await p.locator('#password').waitFor()
  assert.equal(await p.getByText(/Hi ha canvis pendents d’enviar/).count(),0)
  console.log('Changed password and recovery OK')

  // Same after the session expires, even without a connection.
  s.days=8/86400
  await enter()
  await until(()=>has('library'),'No copy')
  await p.locator('.nextMass').getByText(/La sessió caduca abans d’aquesta missa/).waitFor()
  await s.disconnect()
  await btn('Treu dels preferits · Cant 1').click()
  await p.locator('#password').waitFor()
  await p.reload()
  await p.getByText(/Hi ha canvis pendents d’enviar/).waitFor()
  await s.connect()
  s.days=30
  await enter()
  await until(()=>s.writes===writes+2,'Expired edit not sent')
  assert.equal(s.shared().songs[0].favorite,false)
  console.log('Expiry OK')

  // Discarding is only possible after confirming it.
  await s.disconnect()
  await btn('Fes preferit · Cant 1').click()
  await p.getByText(/Els canvis queden desats en aquest navegador/).waitFor()
  p.once('dialog',d=>void d.accept())
  await settings()
  await btn('Tanca la sessió').click()
  await p.locator('#password').waitFor()
  await until(async()=>!await has('library'),'Copy remains')
  await s.connect()

  // A session that is not remembered never stores the scores.
  await profile()
  p=await open()
  await enter(false)
  await btn('Fes preferit · Cant 1').click()
  await until(()=>s.shared().songs[0].favorite,'Not saved')
  assert.ok(!(await stored()).some(k=>k==='library'||k==='base'||k.startsWith('sheet/')))
  assert.equal(await p.getByText(/A punt sense connexió/).count(),0)
  assert.deepEqual(errors,[])
  console.log('Session that is not remembered OK')
} catch(e) {
  console.error(await p.evaluate(()=>caches.keys()).catch(()=>''))
  console.error((await p.locator('body').innerText().catch(()=>'')).slice(0,500))
  throw e
} finally {
  await browser.close()
  await s.disconnect().catch(()=>{})
}

// Templates and the sheet for the assembly in the web and Android builds. No production network.
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { chromium } from 'playwright-core'
import { PDFDocument } from 'pdf-lib'
import { strToU8, strFromU8, zipSync, unzipSync } from 'fflate'
import { initial } from '../src/examples.ts'

const service = 'https://cantus-repertori-compartit.loftydugong4.chatgpt.site'
const mime = {'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.woff2':'font/woff2','.svg':'image/svg+xml'}
const samples = initial().songs
const shots = process.env.SHOTS
const browser = await chromium.launch({executablePath:process.env.CHROMIUM})

async function check(name, native, viewport) {
  const songs = samples.map((s,i)=>({...s,id:'s'+i,favorite:false}))
  const data = {version:1,songs,selected:'s0',mass:'',masses:[]}
  let archive = Buffer.from(zipSync({'cantus.json':strToU8(JSON.stringify(data))})), revision = 1, writes = 0, saved
  const shared = () => JSON.parse(strFromU8(unzipSync(archive)['cantus.json']))
  const base = native ? 'https://localhost/' : 'https://cantus.test/cantus/'
  const ctx = await browser.newContext({hasTouch:true,viewport,serviceWorkers:'block',acceptDownloads:true})
  const answer = (path, header, body) => {
    if (path.startsWith('/login')) return {status:200,text:(Date.now()+36000000)+'.sample'}
    if (path === '/check') return {status:200,text:String(revision)}
    if (path === '/read') return {status:200,revision:String(revision),body:archive}
    assert.equal(path,'/write')
    if (header.trim().split(' ')[1] !== String(revision)) return {status:409,text:'Conflicte de prova'}
    archive = body; writes++
    return {status:200,text:String(++revision)}
  }
  await ctx.route('**/*', async (r) => {
    const url = new URL(r.request().url())
    if (url.origin === service && !native) {
      const raw = r.request().postDataBuffer() || Buffer.alloc(0), end = raw.indexOf(10)
      const reply = answer(url.pathname, raw.subarray(0,end).toString(), raw.subarray(end+1))
      return r.fulfill({status:reply.status,body:reply.body||reply.text,headers:{'Access-Control-Allow-Origin':'*',
        'Access-Control-Expose-Headers':'X-Revision',...(reply.revision?{'X-Revision':reply.revision}:{})}})
    }
    if (url.origin === 'https://api.github.com') return r.fulfill({status:503,body:''})
    assert.ok(url.href.startsWith(base),url.href)
    const file = 'dist/'+(url.href.slice(base.length)||'index.html')
    await r.fulfill({body:await readFile(file),contentType:mime[extname(file)]||'application/octet-stream'})
  })
  if (native) {
    const buffers = new Map()
    await ctx.exposeFunction('device',(plugin,op,{id,offset,header,data,path,name})=>{
      if (op==='version') return {name:'1.0.0',code:10000}
      if (op==='reader') return
      if (op==='discard') {buffers.delete(id);return}
      if (op==='chunk') return {data:buffers.get(id).subarray(offset,offset+393216).toString('base64')}
      if (op==='append') {buffers.set(id,Buffer.concat([buffers.get(id)||Buffer.alloc(0),Buffer.from(data,'base64')]));return}
      if (op==='save') {saved={name,bytes:buffers.get(id)};return}
      const reply = answer(path,header,buffers.get(id))
      if (reply.body) {buffers.set(id,reply.body);return {status:200,revision:reply.revision,length:reply.body.length}}
      return reply
    })
    await ctx.addInitScript(()=>{
      window.androidBridge={}
      const methods=['post','append','discard','chunk','reader','version','save'].map(name=>({name,rtype:'promise'}))
      window.Capacitor={PluginHeaders:[{name:'CantusDevice',methods}],nativePromise:window.device}
    })
  }
  const errors = []
  const p = await ctx.newPage()
  p.setDefaultTimeout(12000)
  p.on('pageerror',(e)=>errors.push(e))
  p.on('dialog',(d)=>d.accept())
  const btn = (name) => p.getByRole('button',{name,exact:true})
  const slots = () => p.locator('.slot').evaluateAll((all)=>all.map((e)=>[e.querySelector('small').textContent,e.querySelector('strong').textContent]))
  const settled = async (test) => {
    for (let i=0;i<120;i++) {if (test(shared())) return;await p.waitForTimeout(50)}
    throw Error('No s’ha desat · '+JSON.stringify(shared().masses))
  }
  const shot = async (label) => {
    await p.waitForTimeout(150)
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),label+' overflows')
    const dialog = await p.evaluate(()=>{const d=document.querySelector('dialog[open]');return !d||d.scrollWidth<=d.clientWidth})
    assert.ok(dialog,label+' dialog overflows')
    if (shots) await p.screenshot({path:shots+'/'+name+'-'+label+'.png'})
  }
  const enter = async () => {
    await p.goto(base)
    if (await p.locator('#password').waitFor({timeout:native&&writes?2500:12000}).then(()=>true,()=>false)) {
      await p.locator('#password').fill('sample')
      await btn('Entra a Cantus').click()
    }
    await btn('Misses').click()
  }
  try {
    await enter()
    // The first mass already brings the usual moments, without a single song.
    await btn('Nova missa').click()
    await p.getByLabel('Nom de la celebració').fill('Primer diumenge')
    await p.getByLabel('Data').fill('2099-01-04')
    await btn('Crea la missa').click()
    assert.equal((await slots()).length,10)
    await settled((d)=>d.masses[0]?.gaps?.length===10 && !d.masses[0].slots.length)
    assert.ok(await btn('Mode missa').isDisabled())
    await shot('missa-buida')
    const fill = async (moment) => {
      await p.locator('.slot',{hasText:moment}).locator('button.grow').click()
      const title = await p.locator('.choice strong').first().textContent()
      if (moment==='Entrada') await shot('tria')
      await p.locator('.choice').first().click()
      return title
    }
    const entry = await fill('Entrada')
    const communion = await fill('Comunió')
    assert.deepEqual((await slots()).filter((x)=>x[1]!=='Tria un cant'),[['Entrada',entry],['Comunió',communion]])
    await p.getByText('Falta triar 8 cants.').waitFor()
    // Reorder across an empty moment and keep the place after a new session.
    await p.locator('.slot',{hasText:'Entrada'}).getByTitle('Mou avall').click()
    assert.deepEqual((await slots())[1],['Entrada',entry])
    await p.locator('.slot',{hasText:'Entrada'}).getByTitle('Mou amunt').click()
    await fill('Sant')
    await settled((d)=>d.masses[0].slots.length===3)
    const before = await slots()
    // Every slot still points to a song: earlier versions open the same file.
    assert.ok(shared().masses.every((m)=>m.slots.every((s)=>songs.some((x)=>x.id===s.songId))))
    await shot('missa')
    // The template keeps the ordinary and leaves the rest to choose.
    await btn('Desa com a plantilla').click()
    await p.getByLabel('Nom de la plantilla').fill('Missa de les dotze')
    await shot('plantilla-desar')
    await btn('Desa la plantilla').click()
    await btn('Prepara una missa').waitFor()
    await settled((d)=>d.masses.some((m)=>m.template))
    const model = shared().masses.find((m)=>m.template)
    assert.equal(model.slots.length,1)
    assert.equal(model.gaps.length,9)
    await shot('plantilla')
    await btn('Prepara una missa').click()
    assert.equal(await p.getByLabel('Plantilla',{exact:true}).evaluate((e)=>e.selectedOptions[0].text),'Missa de les dotze')
    await p.getByLabel('Nom de la celebració').fill('Segon diumenge')
    await p.getByLabel('Data').fill('2099-01-11')
    await shot('nova')
    await btn('Crea la missa').click()
    await settled((d)=>d.masses.length===3)
    assert.equal((await slots()).filter((x)=>x[1]!=='Tria un cant').length,1)
    await btn('Edita la missa').click()
    await p.getByLabel('Nom de la celebració').fill('Segon diumenge de gener')
    await btn('Desa els canvis').click()
    assert.equal((await slots()).length,10)
    // Reload: everything comes back from the shared file.
    await settled((d)=>d.masses.some((m)=>m.name==='Segon diumenge de gener'))
    await p.waitForTimeout(300)
    await enter()
    await p.locator('.plan',{hasText:'Primer diumenge'}).click()
    assert.deepEqual(await slots(),before)
    // The mass skips the empty moments.
    await btn('Mode missa').click()
    await p.locator('.leafSlot:not(.waiting) canvas').first().waitFor()
    await p.keyboard.press('Escape')
    await btn('Índex').click()
    assert.equal(await p.locator('.standIndex li').count(),3)
    await p.keyboard.press('Escape')
    await p.keyboard.press('Escape')
    if (await p.locator('.stand').isVisible()) await btn('Surt').click()
    console.log(name+' · templates, empty moments, reload and mass OK')

    await btn('Full per a l’assemblea').click()
    await p.locator('.sheetSong').first().waitFor()
    await p.locator('.sheetSong summary').first().click()
    const area = p.getByLabel('Lletra · '+entry)
    assert.match(await area.inputValue(),/\p{L}{4}/u)
    await area.fill('T. Lletra corregida · col·laboració, “cançó”.\n\n1. Una estrofa pròpia.')
    await shot('full')
    const output = async () => {
      saved = undefined
      const wait = native ? undefined : p.waitForEvent('download')
      await p.getByRole('button',{name:/Baixa el PDF/}).click()
      if (!native) {const file=await wait;saved={name:file.suggestedFilename(),bytes:await readFile(await file.path())}}
      await p.getByText(/PDF preparat/).waitFor()
      return saved
    }
    const file = await output()
    assert.equal(file.name,'Primer diumenge - Full de cants.pdf')
    assert.equal((await PDFDocument.load(file.bytes)).getPageCount(),1)
    if (shots) await writeFile(shots+'/'+name+'.pdf',file.bytes)
    await settled((d)=>d.songs.find((s)=>s.title===entry).lyrics?.startsWith('T. Lletra corregida'))
    await btn('Tanca').click()
    await btn('Full per a l’assemblea').click()
    await p.getByText('Lletra corregida',{exact:true}).waitFor()
    await p.locator('.sheetSong summary').first().click()
    await btn('Torna a la lletra de la partitura').click()
    await settled((d)=>!d.songs.find((s)=>s.title===entry).lyrics)
    await btn('Tanca').click()

    // Removing a template keeps the masses. The usual order remains available.
    await p.locator('.plan',{hasText:'Missa de les dotze'}).click()
    await btn('Elimina la plantilla').click()
    await settled((d)=>d.masses.length===2 && !d.masses.some((m)=>m.template))
    assert.deepEqual(errors,[])
    console.log(name+' · sheet, corrections and removal OK')
  } catch (e) {
    console.error((await p.locator('body').innerText()).slice(0,500))
    if (shots) await p.screenshot({path:shots+'/'+name+'-error.png'})
    throw e
  } finally { await ctx.close() }
}
try {
  await check('web',false,{width:1280,height:860})
  await check('web-mobil',false,{width:360,height:760})
  await check('android-tauleta',true,{width:960,height:1536})
  await check('android-mobil',true,{width:390,height:800})
} finally { await browser.close() }

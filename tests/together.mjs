// The parts of 1.4 working together: a mass from a template, read, played and printed without a connection.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { PDFDocument } from 'pdf-lib'
import { simulate } from './service.mjs'

const s = await simulate()
const end = /<\/measure>(?![\s\S]*<\/measure>)/
s.elsewhere(d => {
  // The first song repeats the whole score.
  d.songs[0].xml = d.songs[0].xml.replace(end, '<barline location="right"><bar-style>light-heavy</bar-style><repeat direction="backward"/></barline></measure>')
  d.songs[0].moment = 'Entrada'
  d.songs[1].moment = 'Sant'
  d.masses[0].date = new Date(Date.now()+9*86400000).toISOString().slice(0,10)
})
const day = new Date(Date.now()+2*86400000).toISOString().slice(0,10)
const browser = await chromium.launch({executablePath:process.env.CHROMIUM,args:['--autoplay-policy=no-user-gesture-required']})
const ctx = await browser.newContext({viewport:{width:1280,height:800},acceptDownloads:true})
ctx.setDefaultTimeout(15000)
const errors = []
let p
async function open() {
  p = await ctx.newPage()
  p.on('pageerror', e => errors.push(e))
  p.on('dialog', d => void d.accept())
  await p.goto(s.base)
}
const btn = name => p.getByRole('button',{name,exact:true})
const until = async (test, what) => {for (let i=0;i<240;i++) {if (await test()) return;await new Promise(ok=>setTimeout(ok,50))} throw Error(what)}
const slot = text => p.locator('.slot',{hasText:text})
const pages = () => p.locator('.leafSlot:not(.waiting) canvas').first().waitFor()
try {
  await open()
  await p.locator('#password').fill(s.password)
  await p.locator('[name=remember]').check()
  await btn('Entra a Cantus').click()
  await p.locator('.heading').waitFor()

  // A template with a fixed Sant, and a mass made from it.
  await btn('Misses').click()
  await btn('Nova missa').click()
  await p.getByLabel('Nom de la celebració').fill('Missa model')
  await p.getByLabel('Data').fill('2020-01-05')
  await btn('Crea la missa').click()
  await slot('Sant').locator('button.grow').click()
  await p.locator('.choice',{hasText:'Cant 2'}).click()
  await btn('Desa com a plantilla').click()
  await p.getByLabel('Nom de la plantilla').fill('Dominical')
  await btn('Desa la plantilla').click()
  await btn('Prepara una missa').click()
  await p.getByLabel('Nom de la celebració').fill('Missa de prova')
  await p.getByLabel('Data').fill(day)
  await btn('Crea la missa').click()
  await slot('Entrada').locator('button.grow').click()
  await p.locator('.choice',{hasText:'Cant 1'}).click()
  await until(() => s.shared().masses.find(m=>m.name==='Missa de prova')?.slots.length===2, 'Mass not saved')
  // It becomes the next mass, never the template, and its two songs get prepared.
  await btn('Cançoner').click()
  const next = {getByText: t => p.locator('.nextMass').getByText(t)}
  await next.getByText('Missa de prova').waitFor()
  await next.getByText(/2 cants · A punt sense connexió/).waitFor({timeout:30000})
  console.log('Mass from a template prepared for offline use OK')

  await p.close()
  await s.disconnect()
  await open()
  await p.locator('.heading').waitFor()
  await next.getByText(/2 cants · A punt sense connexió/).waitFor()

  // The recorded pipes and the repeats, never heard before in this browser.
  await p.locator('.songs').getByTitle('Cant 1',{exact:true}).click()
  await p.locator('.cursor').waitFor()
  const slider = p.getByLabel('Posició',{exact:true}), total = +await slider.getAttribute('max')
  assert.equal(await btn('Fes les repeticions').getAttribute('aria-pressed'),'true')
  await slider.fill(String(total/2-.5))
  await btn('Reprodueix').click()
  await p.waitForFunction(half => +document.querySelector('.progress input').value>half+.5, total/2)
  await p.getByText(/vegada 2/).waitFor()
  await btn('Pausa').click()
  const pipes = await p.evaluate(async () => {
    const names = (await Promise.all((await caches.keys()).map(async k => (await (await caches.open(k)).keys()).map(r=>r.url)))).flat()
    return Promise.all(names.filter(u=>u.endsWith('.flac')).map(async u =>
      (await new OfflineAudioContext(2,1,44100).decodeAudioData(await (await fetch(u)).arrayBuffer())).duration))
  })
  assert.equal(pipes.length,4)
  assert.ok(pipes.every(d=>d>10))
  console.log('Organ and repeats offline OK')

  // Reading views on the prepared mass, which skips the moments without a song.
  await btn('Comença la missa').click()
  await pages()
  await p.keyboard.press('Escape')
  await btn('Vista').click()
  await p.getByText('Mig full ampliat').first().click()
  await p.keyboard.press('Escape')
  await pages()
  if (await btn('Índex').count()===0) await p.keyboard.press('Escape')
  await btn('Índex').click()
  assert.equal(await p.locator('.standIndex li').count(),2)
  await p.locator('.standIndex li button').nth(1).click()
  await pages()
  if (process.env.SHOTS) await p.screenshot({path:process.env.SHOTS+'/juntes-faristol.png'})
  for (let i=0;i<4 && await p.locator('.stand').isVisible();i++) {
    if (await btn('Surt').isVisible()) await btn('Surt').click()
    else await p.keyboard.press('Escape')
    await p.waitForTimeout(150)
  }
  assert.equal(await p.locator('.stand').isVisible(),false)
  console.log('Enlarged half page and index offline OK')

  // Sheet with the words, and edits to the template and the mass, all offline.
  await btn('Misses').click()
  await p.locator('.plan',{hasText:'Missa de prova'}).click()
  await btn('Full per a l’assemblea').click()
  await p.locator('.sheetSong').first().waitFor()
  const wait = p.waitForEvent('download')
  await p.getByRole('button',{name:/Baixa el PDF/}).click()
  assert.ok((await PDFDocument.load(await readFile(await (await wait).path()))).getPageCount()>=1)
  await btn('Tanca').click()
  await slot('Comunió').locator('button.grow').click()
  await p.locator('.choice',{hasText:'Cant 3'}).click()
  await p.locator('.plan',{hasText:'Dominical'}).click()
  await slot('Glòria').getByTitle('Treu de la plantilla').click()
  await p.getByText(/Els canvis queden desats en aquest navegador/).waitFor()
  await p.close()
  await open()
  await p.locator('.heading').waitFor()
  await next.getByText(/3 cants · A punt sense connexió/).waitFor({timeout:30000})
  console.log('Assembly sheet and template edits offline OK')

  // Another device changes another mass meanwhile.
  await s.connect()
  s.elsewhere(d => {d.masses.find(m=>m.id==='m').name='Canviada a la tauleta'})
  await p.evaluate(() => window.dispatchEvent(new Event('online')))
  await until(() => s.shared().masses.find(m=>m.name==='Missa de prova').slots.length===3, 'Offline edits not sent')
  const {masses, songs} = s.shared(), model = masses.find(m=>m.template)
  assert.equal(masses.length,4)
  assert.equal(masses.find(m=>m.id==='m').name,'Canviada a la tauleta')
  assert.deepEqual([model.name,model.slots.length,model.gaps.length],['Dominical',1,8])
  assert.equal(masses.find(m=>m.name==='Missa de prova').gaps.length,7)
  assert.ok(masses.every(m=>m.slots.every(x=>songs.some(y=>y.id===x.songId))))
  assert.deepEqual(errors,[])
  console.log('Templates and masses join with another device OK')
} catch (e) {
  console.error(e)
  console.error((await p.locator('body').innerText().catch(()=>'')).slice(0,900), errors)
  if (process.env.SHOTS) await p.screenshot({path:process.env.SHOTS+'/juntes-error.png'}).catch(()=>{})
  throw e
} finally {
  await browser.close()
  await s.disconnect().catch(()=>{})
}

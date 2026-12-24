// A long song followed by a short one: preparing the short one must not close the
// remaining pages of the long one. (PDF.js shares its page count between documents.)
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { chromium } from 'playwright-core'
import { PDFDocument } from 'pdf-lib'
import { strToU8, zipSync } from 'fflate'
import { initial } from '../src/examples.ts'

const files = {}, songs = []
for (const [i,n] of [4,1,2,1].entries()) {
  const pdf = await PDFDocument.create()
  for (let k=1;k<=n;k++) pdf.addPage().drawText('Cant '+(i+1)+' full '+k,{x:40,y:640})
  files[i+'.pdf'] = await pdf.save()
  songs.push({...initial().songs[0],id:'s'+i,title:'Cant '+(i+1),pdf:true,xml:undefined})
}
const slots = songs.map((s,i)=>({id:'k'+i,songId:s.id,moment:'Entrada',note:''}))
const data = {version:1,songs,selected:'s0',mass:'m',masses:[{id:'m',name:'Missa',date:'2099-01-01',slots}]}
const archive = Buffer.from(zipSync({'cantus.json':strToU8(JSON.stringify(data)),...files}))
const base = 'https://cantus.test/cantus/'
const mime = {'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.woff2':'font/woff2','.svg':'image/svg+xml'}
const browser = await chromium.launch({executablePath:process.env.CHROMIUM})
const ctx = await browser.newContext({viewport:{width:800,height:1280},serviceWorkers:'block'})
await ctx.route('**/*',async r=>{
  const url=new URL(r.request().url())
  if(url.hostname.startsWith('cantus-repertori')){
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
const p = await ctx.newPage()
p.setDefaultTimeout(8000)
try {
  await p.goto(base)
  await p.locator('#password').fill('sample')
  await p.getByRole('button',{name:'Entra a Cantus',exact:true}).click()
  await p.getByRole('button',{name:'Misses',exact:true}).click()
  await p.getByRole('button',{name:'Mode missa',exact:true}).click()
  // Forward through the whole mass and back again, as when repeating a verse.
  for (const key of [...Array(7).fill('PageDown'),...Array(7).fill('PageUp')]) {
    await p.locator('.leafSlot:not(.waiting) canvas').first().waitFor()
    await p.waitForTimeout(700)
    await p.keyboard.press(key)
    await p.waitForTimeout(100)
    assert.equal(await p.locator('.standTop [role=alert]').count(),0,'Una pàgina no s’ha pogut obrir')
  }
  await p.locator('.leafSlot:not(.waiting) canvas').first().waitFor()
  console.log('Long song followed by short ones, forward and back OK')
} finally { await browser.close() }

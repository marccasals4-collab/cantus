// A local copy of the published web and a simulated repertoire service. No production network.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { strToU8, strFromU8, zipSync, unzipSync } from 'fflate'
import { initial } from '../src/examples.ts'

const service = 'https://cantus-repertori-compartit.loftydugong4.chatgpt.site'
const mime = {'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.woff2':'font/woff2',
  '.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json'}
const later = days => new Date(Date.now()+days*86400000).toISOString().slice(0,10)

export async function simulate(port = 0, dist = 'dist/') {
  const songs = initial().songs.slice(0,3).map((s,i)=>({...s,id:'s'+i,title:'Cant '+(i+1),notes:'',favorite:false}))
  const slots = songs.map((s,i)=>({id:'k'+i,songId:s.id,moment:'Entrada',note:''}))
  const data = {version:1,songs,selected:'s0',mass:'m',masses:[{id:'m',name:'Missa web',date:later(3),slots}]}
  let archive = Buffer.from(zipSync({'cantus.json':strToU8(JSON.stringify(data))}))
  const state = {port, revision:1, writes:0, logins:0, reads:0, days:30, password:'sample', revoked:false, version:'',
    shared:()=>JSON.parse(strFromU8(unzipSync(archive)['cantus.json'])),
    elsewhere(edit) {
      const d=state.shared()
      edit(d)
      archive=Buffer.from(zipSync({'cantus.json':strToU8(JSON.stringify(d))}))
      state.revision++
    }}
  async function answer(req,res) {
    const url=new URL(req.url,'http://localhost')
    if(url.pathname.startsWith('/service/')){
      const parts=[]
      for await(const part of req)parts.push(part)
      const body=Buffer.concat(parts),end=body.indexOf(10)
      const reply=(status,text,extra={})=>{res.writeHead(status,{'Cache-Control':'no-store',...extra});res.end(text)}
      const path=url.pathname.slice(8)
      if(path==='/login'){
        if(body.toString()!==state.password)return reply(401,'Contrasenya incorrecta.')
        state.logins++
        return reply(200,(Date.now()+(url.searchParams.has('remember')?state.days*86400000:36000000))+'.web')
      }
      if(state.revoked)return reply(401,'La sessió ha caducat. Torna a entrar.')
      if(path==='/check')return reply(200,String(state.revision))
      if(path==='/read'){state.reads++;return reply(200,archive,{'X-Revision':String(state.revision)})}
      if(path!=='/write')return reply(404,'')
      if(body.subarray(0,end).toString().split(' ')[1]!==String(state.revision))return reply(409,'Conflicte de prova')
      archive=body.subarray(end+1);state.writes++
      return reply(200,String(++state.revision))
    }
    const name=url.pathname.slice('/cantus/'.length)||'index.html'
    try {
      let body=await readFile(dist+name)
      if(name.endsWith('.js'))body=body.toString().replaceAll(service,'http://localhost:'+state.port+'/service')
      if(name==='sw.js')body=body.replace("VERSION='","VERSION='"+state.version)
      res.writeHead(200,{'Content-Type':mime[extname(name)]||'application/octet-stream'})
      res.end(body)
    } catch {res.writeHead(404);res.end()}
  }
  let server
  // Nothing answers while offline: neither the web nor the service.
  state.connect=async()=>{
    server=createServer((q,r)=>void answer(q,r))
    await new Promise(ok=>server.listen(state.port,'localhost',ok))
    state.port=server.address().port
  }
  state.disconnect=()=>new Promise(ok=>{server.close(ok);server.closeAllConnections()})
  await state.connect()
  state.base='http://localhost:'+state.port+'/cantus/'
  return state
}

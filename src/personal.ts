import {seal,unseal,listInk,mergeInk} from './vault'
import {archive,restore} from './store'
import type {Library} from './music'

type Personal={version:1; at:number; ink:[string,unknown][]; settings:[string,string][]}
const encoder=new TextEncoder()
const magic='CANTUS11'
const isSetting=(k:string)=>['cantus:last','cantus:mass','cantus:crop','cantus:guided','cantus:pen','cantus:dual','cantus:split','cantus:above'].includes(k)
  || k.startsWith('cantus:bookmark:')||k.startsWith('page:ink1/')
const snapshot=async():Promise<Personal>=>({
  version:1,at:Date.now(),ink:await listInk(),
  settings:Object.keys(localStorage).filter(isSetting).map(k=>[k,localStorage.getItem(k)!])
})
const pack=(state:Personal)=>new Blob([JSON.stringify(state)])
const invalid=()=>{throw Error('Còpia incompleta o incompatible.')}
function validate(data:Personal) {
  if(data?.version!==1||!Number.isFinite(data.at)||!Array.isArray(data.ink)||!Array.isArray(data.settings))invalid()
  for(const [k,v] of data.settings)
    if(typeof k!=='string'||!isSetting(k)||typeof v!=='string'||v.length>16384||k.length>16384)invalid()
  for(const [k,a] of data.ink){
    if(typeof k!=='string'||!k.startsWith('ink1/')||k.length>4096||!Array.isArray(a))throw Error('Anotacions incorrectes.')
    for(const line of a){
      if(!/^#[\da-f]{6}$/i.test(line.color)||typeof line.path!=='string'||!/^M[\dLl .-]+$/.test(line.path))invalid()
    }
  }
  return data
}
let saving=Promise.resolve()
export function automatic(){
  const run=saving.then(async()=>{
    const now=await snapshot(),earlier=await readLocal('recent')
    if(earlier && new Date(earlier.at).toDateString()!==new Date(now.at).toDateString())
      await seal('personal:previous',pack(earlier))
    await seal('personal:recent',pack(now))
  })
  saving=run.catch(()=>{})
  return run
}
export async function readLocal(label:string): Promise<Personal|undefined>{
  const stored=await unseal('personal:'+label)
  return stored ? validate(JSON.parse(await stored.text())) : undefined
}
export async function applyPersonal(data:Personal) {
  validate(data)
  await saving
  await seal('personal:undo',pack(await snapshot()))
  await mergeInk(data.ink)
  for(const [k,v] of data.settings)localStorage.setItem(k,v)
  await automatic()
}

async function derive(phrase:string,salt:Uint8Array<ArrayBuffer>){
  const source=await crypto.subtle.importKey('raw',encoder.encode(phrase.normalize('NFC')),'PBKDF2',false,['deriveKey'])
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,hash:'SHA-256',iterations:600000},source,
    {name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
export async function personalFile(library:Library,phrase:string){
  const settings=pack(await snapshot())
  const zip=await archive(library)
  if(settings.size>40000000||zip.size>91000000)throw Error('La còpia és massa gran per a aquest dispositiu.')
  const len=new Uint8Array(4)
  new DataView(len.buffer).setUint32(0,settings.size)
  const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12))
  const key=await derive(phrase,salt)
  const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(magic)},key,
    await new Blob([len,settings,zip]).arrayBuffer())
  return new Blob([magic,salt,iv,cipher],{type:'application/octet-stream'})
}
export async function openPersonal(file:Blob,phrase:string){
  if(file.size>132000000||file.size<60||await file.slice(0,8).text()!==magic)invalid()
  const raw=new Uint8Array(await file.arrayBuffer())
  const key=await derive(phrase,raw.slice(8,24))
  const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:raw.slice(24,36),additionalData:encoder.encode(magic)},key,raw.subarray(36))
    .catch(()=>{throw Error('La clau de la còpia és incorrecta o el fitxer està danyat.')})
  const length=new DataView(data).getUint32(0)
  if(length>40000000||length+4>=data.byteLength)invalid()
  const personal=validate(JSON.parse(new TextDecoder().decode(data.slice(4,4+length))))
  const zip=new Blob([data.slice(4+length)],{type:'application/zip'})
  await restore(zip)
  return {personal,zip}
}

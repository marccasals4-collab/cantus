import { android, send } from './device'
import { seal, unseal } from './vault'
import { archive, restore } from './store'
import type { Library } from './music'

const url = 'https://cantus-repertori-compartit.loftydugong4.chatgpt.site'

export class Failure extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function request(path: string, parts: BlobPart[]) {
  const body = new Blob(parts, { type: 'text/plain' })
  if (body.size > 90000000) throw new Failure(413, 'El repertori comprimit supera els 90 MB.')
  let response: Response
  try {
    response = android ? await send(path, parts) : await fetch(url + path, {
      method: 'POST',
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      body,
    })
  } catch {
    throw new Failure(0, 'No hi ha connexió amb el repertori. Torna-ho a provar.')
  }
  if (!response.ok) {
    const message = await response.text()
    throw new Failure(response.status, message.length < 200 && message ? message : 'Servei no disponible.')
  }
  return response
}

export const sessionKey = 'cantus:shared:session'

export async function forget() {
  if (android) {
    const saved=await savedToken().catch(()=>null)
    await seal('session',null)
    if (saved?.startsWith('{')) {
      const device=parseAuth(saved).device
      if (device) void request('/forget',[device]).catch(()=>{})
    }
    return
  }
  try {
    localStorage.removeItem(sessionKey)
  } catch { /* Storage is disabled. */ }
}

export async function savedToken() {
  if (android) return (await unseal('session'))?.text() ?? null
  try {
    return localStorage.getItem(sessionKey)
  } catch {
    return null
  }
}

export async function connect(password: string, remember = false) {
  const token = await (await request(remember ? '/login?remember=1' : '/login', [password])).text()
  const session = await resume(token, true)
  if (remember) {
    try {
      if (android) await seal('session', new Blob([token]))
      else localStorage.setItem(sessionKey, token)
    } catch {
      throw Error(android
        ? 'No s’ha pogut desar la sessió. Desactiva «Recorda’m» per entrar.'
        : 'Aquest navegador no permet recordar la sessió. Desmarca la casella per entrar.')
    }
  } else await forget()
  return session
}

// All writes are serialized so a slow checkpoint cannot replace a newer snapshot.
let queue = Promise.resolve()
export function checkpoint(data: Library, revision: string, dirty: boolean) {
  if (!android) return Promise.resolve()
  const save = queue.then(async () => {
    const meta = JSON.stringify({revision, dirty})
    const prefix = new TextEncoder().encode(meta)
    if (prefix.length > 255) throw Error('Revisió incorrecta.')
    await seal('library', new Blob([new Uint8Array([prefix.length]), prefix, await archive(data)]))
  })
  queue = save.catch(() => {})
  return save
}

// The last shared state, kept only to join offline edits with other devices.
export function saveBase(data: Library, revision: string) {
  if (!android) return Promise.resolve()
  const save = queue.then(async () => {
    const prefix = new TextEncoder().encode(revision)
    if (prefix.length > 255) throw Error('Revisió incorrecta.')
    await seal('base', new Blob([new Uint8Array([prefix.length]), prefix, await archive(data)]))
  })
  queue = save.catch(() => {})
  return save
}
async function localBase(revision: string) {
  const blob = await unseal('base')
  if (!blob) return
  const size = new Uint8Array(await blob.slice(0,1).arrayBuffer())[0]
  if (await blob.slice(1,1+size).text() !== revision) return
  return restore(blob.slice(1+size), true)
}
function parseAuth(raw:string) {
  if (!android || !raw.startsWith('{')) return {token:raw,device:''}
  const {token,device}=JSON.parse(raw)
  if(typeof token!=='string'||typeof device!=='string'||!/^[a-f0-9-]{72}$/.test(device)) throw Error('Autorització incorrecta.')
  return {token:token as string,device:device as string}
}
async function localCopy() {
  await queue
  const blob = await unseal('library')
  if (!blob) return
  const size = new Uint8Array(await blob.slice(0,1).arrayBuffer())[0]
  const {revision, dirty} = JSON.parse(await blob.slice(1,1+size).text()) as {revision:string;dirty:boolean}
  return { revision, dirty, data: await restore(blob.slice(1+size), true) }
}

export async function resume(raw: string, login = false) {
  const {device,token:initial}=parseAuth(raw)
  let token=initial
  const expires=()=>Number(token.split('.')[0])
  if (!Number.isFinite(expires()) || (!device && expires() <= Date.now()))
    throw new Failure(401, 'La sessió ha caducat. Torna a entrar.')
  const expiry=device ? Infinity : expires()
  let renewal:Promise<void> | undefined
  async function access() {
    if (device && expires()<=Date.now()+60000) {
      // Only a network operation needs a fresh access token. A local launch never waits for it.
      renewal ??= request('/renew',[device]).then(async r=>{
        const next=await r.text()
        if (!(Number(next.split('.')[0])>Date.now())) throw Error('Resposta de sessió incorrecta.')
        token=next
      }).finally(()=>{renewal=undefined})
      await renewal
    }
    return token
  }
  const read = async () => {
    const res = await request('/read', [(await access()) + '\n'])
    const revision = res.headers.get('X-Revision')
    if (!revision) throw Error('No s’ha pogut verificar la versió del repertori.')
    return { data: await restore(await res.blob()), revision }
  }
  const check = async () => (await request('/check', [(await access()) + '\n'])).text()
  const write = async (version: string, data: Library) =>
    (await request('/write', [(await access()) + ' ' + version + '\n', await archive(data)])).text()
  const versions = async (): Promise<string[]> => (await request('/versions', [(await access()) + '\n'])).json()
  const previous = async (version: string) =>
    (await request('/backup', [(await access()) + ' ' + version + '\n'])).blob()
  const ops = { permanent:!!device, read, write, check, versions, previous, expiry }
  const cached = android ? await localCopy().catch(e=>{
    if (!login) throw e
    // Do not silently overwrite a damaged snapshot during a new login.
    throw Error('No s’ha pogut obrir la còpia del dispositiu. Conserva les dades de Cantus.')
  }) : undefined
  const fromCache = cached && (!login || cached.dirty)
  const snapshot = fromCache ? cached : { ...(await read()), dirty: false }
  if (android) {
    if (!fromCache) await checkpoint(snapshot.data, snapshot.revision, false)
    const last = localStorage.getItem('cantus:last')
    if (last && snapshot.data.songs.some(s => s.id === last)) snapshot.data.selected = last
    const mass = localStorage.getItem('cantus:mass')
    if (mass && snapshot.data.masses.some(m => m.id === mass)) snapshot.data.mass = mass
  }
  // Without a matching base, a conflict is still reported instead of guessed.
  const base = !snapshot.dirty ? snapshot.data : await localBase(snapshot.revision).catch(() => undefined)
  return { ...ops, ...snapshot, base, fromCache: !!fromCache }
}
export type Session = Awaited<ReturnType<typeof connect>>

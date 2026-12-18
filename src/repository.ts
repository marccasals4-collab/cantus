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
  if (android) return seal('session', null)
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
async function localCopy() {
  await queue
  const blob = await unseal('library')
  if (!blob) return
  const size = new Uint8Array(await blob.slice(0,1).arrayBuffer())[0]
  const {revision, dirty} = JSON.parse(await blob.slice(1,1+size).text()) as {revision:string;dirty:boolean}
  return { revision, dirty, data: await restore(blob.slice(1+size)) }
}

export async function resume(token: string, login = false) {
  const expiry = Number(token.split('.')[0])
  if (!Number.isFinite(expiry) || expiry <= Date.now()) throw new Failure(401, 'La sessió ha caducat. Torna a entrar.')
  const read = async () => {
    const res = await request('/read', [token + '\n'])
    const revision = res.headers.get('X-Revision')
    if (!revision) throw Error('No s’ha pogut verificar la versió del repertori.')
    return { data: await restore(await res.blob()), revision }
  }
  const check = async () => (await request('/check', [token + '\n'])).text()
  const write = async (version: string, data: Library) =>
    (await request('/write', [token + ' ' + version + '\n', await archive(data)])).text()
  const versions = async (): Promise<string[]> => (await request('/versions', [token + '\n'])).json()
  const previous = async (version: string) =>
    (await request('/backup', [token + ' ' + version + '\n'])).blob()
  const ops = { read, write, check, versions, previous, expiry }
  const cached = android ? await localCopy() : undefined
  const fromCache = cached && (!login || cached.dirty)
  const snapshot = fromCache ? cached : { ...(await read()), dirty: false }
  if (android) {
    if (!fromCache) await checkpoint(snapshot.data, snapshot.revision, false)
    const last = localStorage.getItem('cantus:last')
    if (last && snapshot.data.songs.some(s => s.id === last)) snapshot.data.selected = last
    const mass = localStorage.getItem('cantus:mass')
    if (mass && snapshot.data.masses.some(m => m.id === mass)) snapshot.data.mass = mass
  }
  return { ...ops, ...snapshot, fromCache: !!fromCache }
}
export type Session = Awaited<ReturnType<typeof connect>>

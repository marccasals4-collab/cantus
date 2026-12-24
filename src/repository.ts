import { android, send } from './device'
import { discard, names, seal, unseal } from './vault'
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
      // With poor coverage, a stalled check must not hold back later edits.
      signal: path === '/check' ? AbortSignal.timeout(20000) : undefined,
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

// In a browser, the sealed copy only exists for remembered sessions and belongs
// to one tab at a time. Otherwise a second tab could replace pending edits.
let remembered = false
let releaseCopy: (() => void) | undefined
let closing: Promise<unknown> = Promise.resolve()
function ownCopy() {
  if (releaseCopy) return Promise.resolve(true)
  if (!navigator.locks) return Promise.resolve(false)
  return new Promise<boolean>((done) => {
    // A page being reloaded may take a moment to let go of the copy.
    navigator.locks.request('cantus:copy', { signal: AbortSignal.timeout(1000) }, () => {
      done(true)
      return new Promise<void>((free) => { releaseCopy = free })
    }).catch(() => done(false))
  })
}
/** Whether this browser tab, or the Android app, can write the local copy. */
export const keepsCopy = () => android || (remembered && !!releaseCopy)
// Lets another tab look after the local copy, once the last save is finished.
async function release() {
  await queue
  releaseCopy?.()
  releaseCopy = undefined
  remembered = false
}
async function eraseCopy() {
  for (const id of ['library', 'base', ...(await names('sheet/'))]) await discard(id)
}
async function openCopy() {
  const blob = await unseal('library')
  if (!blob) return
  const size = new Uint8Array(await blob.slice(0,1).arrayBuffer())[0]
  const meta = JSON.parse(await blob.slice(1,1+size).text()) as {revision:string;dirty:boolean}
  return { ...meta, archive: blob.slice(1+size) }
}
/** Edits that this browser could not send before the session ended. */
export async function hasPending() {
  await queue
  return !!(await openCopy().catch(() => undefined))?.dirty
}
/** Another tab closed the session. Only the tab in charge has something to remove. */
export const sessionClosed = async () => { if (!android && releaseCopy) await closeCopy(false) }
// Closing a session removes the scores from the browser. Unsent edits stay
// sealed until the password is entered again, unless they are discarded.
function closeCopy(discardEdits: boolean) {
  const close = removeCopy(discardEdits && !!releaseCopy)
  closing = close.catch(() => {})
  return close
}
async function removeCopy(discardEdits: boolean) {
  remembered = false
  // Another open tab removes its own copy.
  if (!(await ownCopy())) return
  const erase = queue.then(async () => {
    if (discardEdits || !(await openCopy().catch(() => undefined))?.dirty) await eraseCopy()
  })
  queue = erase.catch(() => {})
  try {
    await erase
  } finally {
    await release()
  }
}

export async function forget(discardEdits = false) {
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
  await closeCopy(discardEdits)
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
  const session = await resume(token, true, remember)
  if (!android && !remember) {
    // A session that is not remembered leaves nothing behind, except edits
    // from an earlier one until the server has them.
    try { localStorage.removeItem(sessionKey) } catch { /* Storage is disabled. */ }
    await checkpoint(session.data, session.revision, session.dirty).catch(() => {})
    return session
  }
  if (remember) {
    try {
      if (android) await seal('session', new Blob([token]))
      else {
        localStorage.setItem(sessionKey, token)
        // Ask the browser not to clear the copy when the disk is nearly full.
        void navigator.storage?.persist?.().catch(() => {})
      }
    } catch {
      if (!android) await closeCopy(false).catch(() => {})
      throw Error(android
        ? 'No s’ha pogut desar la sessió. Desactiva «Recorda’m» per entrar.'
        : 'Aquest navegador no permet recordar la sessió. Desmarca la casella per entrar.')
    }
  } else await forget()
  return session
}

// All writes are serialized so a slow checkpoint cannot replace a newer snapshot.
let queue: Promise<unknown> = Promise.resolve()
let latest = 0
/** Resolves to true when this exact state is safe on the device. */
export function checkpoint(data: Library, revision: string, dirty: boolean): Promise<boolean> {
  if (!android && !releaseCopy) return Promise.resolve(false)
  const turn = ++latest
  const save = queue.then(async () => {
    // A newer state is already waiting and includes this one.
    if (turn !== latest) return false
    if (!android && !remembered) {
      // Edits recovered by a session that is not remembered.
      if (!dirty) await eraseCopy()
      else if (await openCopy()) await store()
      else return false
      return dirty
    }
    try {
      await store()
    } catch (e) {
      if (android || dirty) throw e
      // The server has everything. An outdated copy would be worse than none.
      await eraseCopy()
      return false
    }
    return true
  })
  async function store() {
    const meta = JSON.stringify({revision, dirty})
    const prefix = new TextEncoder().encode(meta)
    if (prefix.length > 255) throw Error('Revisió incorrecta.')
    await seal('library', new Blob([new Uint8Array([prefix.length]), prefix, await archive(data)]))
  }
  queue = save.catch(() => {})
  return save
}

// The last shared state, kept only to join offline edits with other devices.
export function saveBase(data: Library, revision: string) {
  if (!keepsCopy()) return Promise.resolve()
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
  const copy = await openCopy()
  if (!copy) return
  return { revision: copy.revision, dirty: copy.dirty, data: await restore(copy.archive, true) }
}

export async function resume(raw: string, login = false, remember = true) {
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
  let copyIssue = ''
  await closing
  const own = android || await ownCopy()
  if (!own) copyIssue = 'Cantus és obert en una altra pestanya, que és la que conserva la còpia.'
  remembered = own && remember
  const cached = await localCopy().catch(async e=>{
    if (!android) {
      // The browser can still work online. Leave the damaged copy untouched.
      copyIssue = 'No s’ha pogut obrir la còpia d’aquest navegador.'
      await release()
      return undefined
    }
    if (!login) throw e
    // Do not silently overwrite a damaged snapshot during a new login.
    throw Error('No s’ha pogut obrir la còpia del dispositiu. Conserva les dades de Cantus.')
  })
  const online = async () => ({ ...(await read()), dirty: false })
  let fromCache = !!cached && own && (!login || cached.dirty)
  let snapshot: Awaited<ReturnType<typeof online>>
  if (fromCache) snapshot = cached!
  else try {
    snapshot = await online()
  } catch (e) {
    // A second tab prefers the server, but can also open without it.
    if (own || login || !cached || !(e instanceof Failure) || e.status) throw e
    snapshot = cached
    fromCache = true
  }
  if (android || remember) {
    const kept = fromCache || await checkpoint(snapshot.data, snapshot.revision, false).catch(e => {
      if (android) throw e
      return false
    })
    if (!kept && !copyIssue)
      copyIssue = 'Aquest navegador no ha pogut desar la còpia. Comprova l’espai lliure.'
    const last = localStorage.getItem('cantus:last')
    if (last && snapshot.data.songs.some(s => s.id === last)) snapshot.data.selected = last
    const mass = localStorage.getItem('cantus:mass')
    if (mass && snapshot.data.masses.some(m => m.id === mass)) snapshot.data.mass = mass
  }
  // Without a matching base, a conflict is still reported instead of guessed.
  const base = !snapshot.dirty ? snapshot.data : await localBase(snapshot.revision).catch(() => undefined)
  return { ...ops, ...snapshot, base, fromCache, remember, copyIssue }
}
export type Session = Awaited<ReturnType<typeof connect>>

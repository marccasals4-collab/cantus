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
    response = await fetch(url + path, {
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

export function forget() {
  try {
    localStorage.removeItem(sessionKey)
  } catch { /* Storage is disabled. */ }
}

export function savedToken() {
  try {
    return localStorage.getItem(sessionKey)
  } catch {
    return null
  }
}

export async function connect(password: string, remember = false) {
  const token = await (await request(remember ? '/login?remember=1' : '/login', [password])).text()
  const session = await resume(token)
  if (remember) {
    try {
      localStorage.setItem(sessionKey, token)
    } catch {
      throw Error('Aquest navegador no permet recordar la sessió. Desmarca la casella per entrar.')
    }
  } else forget()
  return session
}

export async function resume(token: string) {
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
  return { read, write, check, versions, previous, expiry, ...(await read()) }
}
export type Session = Awaited<ReturnType<typeof connect>>

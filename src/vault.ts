// Device-only, transactional snapshots. The non-exportable key belongs to
// this WebView origin. Neither the key nor the ink is included in backups.
let database: Promise<IDBDatabase> | undefined
function db() {
  return database ??= new Promise((resolve, reject) => {
    const opening = indexedDB.open('cantus-device', 1)
    opening.onupgradeneeded = () => opening.result.createObjectStore('vault')
    opening.onsuccess = () => resolve(opening.result)
    opening.onerror = () => reject(opening.error)
  })
}
async function record<T>(id: string, value?: T | null) {
  const database = await db()
  return new Promise<T | undefined>((resolve, reject) => {
    const tx = database.transaction('vault', value === undefined ? 'readonly' : 'readwrite')
    const store = tx.objectStore('vault')
    const op = value === undefined ? store.get(id) : value === null ? store.delete(id) : store.put(value, id)
    tx.oncomplete = () => resolve(value === undefined ? op.result : undefined)
    tx.onabort = () => reject(Error('No s’ha pogut desar al dispositiu. Comprova l’espai lliure.'))
  })
}
let key: Promise<CryptoKey> | undefined
function secret() {
  return key ??= (async () => {
    const current = await record<CryptoKey>('key')
    if (current) return current
    const next = await crypto.subtle.generateKey({name:'AES-GCM',length:256}, false, ['encrypt','decrypt'])
    await record('key', next)
    return next
  })()
}
const encoder = new TextEncoder()
type Box = { iv: Uint8Array<ArrayBuffer>; bytes: ArrayBuffer }
export async function seal(id: string, data: Blob | null) {
  if (!data) { await record(id, null); return }
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const bytes = await crypto.subtle.encrypt({name:'AES-GCM', iv, additionalData:encoder.encode(id)}, await secret(), await data.arrayBuffer())
  await record<Box>(id, { iv, bytes })
}
export async function unseal(id: string) {
  const saved = await record<Box>(id)
  if (!saved) return null
  return new Blob([await crypto.subtle.decrypt({name:'AES-GCM', iv:saved.iv, additionalData:encoder.encode(id)}, await secret(), saved.bytes)])
}

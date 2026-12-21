import { Capacitor, registerPlugin } from '@capacitor/core'

export const android = Capacitor.getPlatform() === 'android'
type Transfer = { id: string }
type Reply = { status: number; revision?: string; text?: string; length?: number }
interface Native {
  songMenu(options:{title:string;score:boolean;favorite:boolean}): Promise<{index?:number}>

  credentials(options: {error:string}): Promise<{ticket:string;remember:boolean}>
  navigation(options: {tab:number;detail:boolean;blocked:boolean}): Promise<void>
  version(options: object): Promise<{name:string; code:number}>
  openUpdate(options: {version:string}): Promise<void>
  reader(options: { active: boolean; pages: boolean }): Promise<void>
  append(options: Transfer & { data: string }): Promise<void>
  chunk(options: Transfer & { offset: number }): Promise<{data: string}>
  discard(options: Transfer): Promise<void>
  post(options: Transfer & { path: string; header: string }): Promise<Reply>
  save(options: Transfer & { name: string; mime: string }): Promise<void>
  print(options: Transfer & { name: string }): Promise<void>
}

const native = registerPlugin<Native>('CantusDevice')
type Headers = {PluginHeaders?: {name:string; methods:{name:string}[]}[]}
export const nativeShell = android && !!(Capacitor as Headers).PluginHeaders?.some(p =>
  p.name === 'CantusDevice' && p.methods.some(m => m.name === 'credentials'))
export const credentials = (error:string) => native.credentials({error})
export const navigation = (tab:number, detail:boolean, blocked:boolean) =>
  native.navigation({tab,detail,blocked})
export const installedVersion = () => native.version({})
export const openUpdate = (version:string) => native.openUpdate({version})
export function reading(active: boolean, pages = false) {
  if (android) void native.reader({ active, pages }).catch(() => {})
}

// Keep binary bridge messages bounded, even with large audio/PDF attachments.
const block = 384 * 1024
async function transfer<T>(file: Blob | undefined, run: (id: string) => Promise<T>) {
  const id = crypto.randomUUID()
  try {
    if (file) for (let i = 0; i < file.size; i += block) {
      const bytes = new Uint8Array(await file.slice(i, i + block).arrayBuffer())
      let raw = ''
      for (let j = 0; j < bytes.length; j += 8192) raw += String.fromCharCode(...bytes.subarray(j, j + 8192))
      await native.append({ id, data: btoa(raw) })
    }
    return await run(id)
  } finally {
    await native.discard({ id }).catch(() => {})
  }
}

export function send(path: string, parts: BlobPart[]) {
  return transfer(parts.length > 1 ? new Blob(parts.slice(1)) : undefined, async (id) => {
    const reply = await native.post({ id, path, header: String(parts[0]) })
    const body: BlobPart[] = []
    for (let offset = 0; offset < (reply.length || 0); offset += block) {
      const { data } = await native.chunk({ id, offset })
      body.push(Uint8Array.from(atob(data), c => c.charCodeAt(0)))
    }
    return new Response(reply.text ?? new Blob(body), {
      status: reply.status,
      headers: reply.revision ? { 'X-Revision': reply.revision } : {},
    })
  })
}

export function saveDocument(file: Blob, name: string, print = false) {
  return transfer(file, id => print
    ? native.print({ id, name })
    : native.save({ id, name, mime: file.type || 'application/octet-stream' }))
}

export const songMenu = (title:string,score:boolean,favorite:boolean)=>native.songMenu({title,score,favorite})

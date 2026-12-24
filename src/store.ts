import { validEditions } from './versions'
import { android, saveDocument } from './device'
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate'
import { blank, fromXML, readScore, type Library, type Song } from './music'
import { validLabels } from './catalog'
import { validGaps } from './masses'
export async function previousLibrary(): Promise<Library | undefined> {
  const base = await new Promise<IDBDatabase>((ok, fail) => {
    const req = indexedDB.open('cantus:' + location.pathname.replace(/index\.html$/, ''), 1)
    req.onupgradeneeded = () => req.result.createObjectStore('library')
    req.onsuccess = () => ok(req.result)
    req.onerror = () => fail(req.error)
  })
  return new Promise((ok, fail) => {
    const req = base.transaction('library').objectStore('library').get('data')
    req.onsuccess = () => ok(req.result)
    req.onerror = () => fail(req.error)
    base.close()
  })
}
export function download(data: Blob, name: string) {
  if (android) return saveDocument(data, name).catch(() => alert('No s’ha pogut desar el fitxer.'))
  const url = URL.createObjectURL(data)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 20000)
}
function unpack(bytes: Uint8Array, max: number, filter = (name: string) => !!name) {
  let total = 0
  return unzipSync(bytes, {
    filter: (f) => {
      if (!filter(f.name)) return false
      total += f.originalSize
      if (total > max || f.name.split('/').includes('..'))
        throw Error('Arxiu comprimit no admès o massa gran.')
      return true
    },
  })
}
export async function parseFile(file: File) {
  const title = file.name.replace(/\.[^.]+$/, '')
  if (file.size > 80e6) throw Error('Cada fitxer pot ocupar com a màxim 80 MB.')
  if (/\.pdf$/i.test(file.name)) return { ...blank(title), pdf: file }
  if (/\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(file.name)) return { ...blank(title), audio: file }
  let xml = ''
  if (/\.mxl$/i.test(file.name)) {
    const files = unpack(new Uint8Array(await file.arrayBuffer()), 20e6, (n) => /\.(musicxml|xml)$/i.test(n))
    const path =
      files['META-INF/container.xml'] &&
      new DOMParser()
        .parseFromString(strFromU8(files['META-INF/container.xml']), 'text/xml')
        .querySelector('rootfile')
        ?.getAttribute('full-path')
    const entry = files[path || Object.keys(files).find((n) => !n.startsWith('META-INF/'))!]
    if (!entry) throw Error('Falta el document principal de l’MXL.')
    xml = strFromU8(entry)
  } else if (/\.(musicxml|xml)$/i.test(file.name) && file.size < 20e6) xml = await file.text()
  else throw Error('Cal un MusicXML, MXL, PDF o àudio compatible.')
  return fromXML(xml, title)
}
export async function archive(data: Library) {
  const files: Record<string, Uint8Array> = {},
    songs = []
  for (const [i, s] of data.songs.entries()) {
    const { pdf, audio, ...entry } = s
    if (pdf) files[i + '.pdf'] = new Uint8Array(await pdf.arrayBuffer())
    if (audio) files[i + '.audio'] = new Uint8Array(await audio.arrayBuffer())
    songs.push({ ...entry, pdf: !!pdf, audio: audio?.type || (audio ? 'audio/mpeg' : '') })
  }
  files['cantus.json'] = strToU8(JSON.stringify({ ...data, songs, version: 1 }))
  return new Blob([zipSync(files, { level: 3 }) as BlobPart], { type: 'application/zip' })
}
export async function backup(data: Library) {
  download(await archive(data), 'Cantus-' + new Date().toISOString().slice(0, 10) + '.zip')
}
export async function restore(file: Blob, trustedLocal = false): Promise<Library> {
  const f = unpack(new Uint8Array(await file.arrayBuffer()), 500e6)
  const data = JSON.parse(strFromU8(f['cantus.json']))
  const bad = () => {
    throw Error('Còpia de Cantus incompleta o incompatible.')
  }
  if (data.version !== 1 || !Array.isArray(data.songs) || !Array.isArray(data.masses)) bad()
  const ids = new Set<string>()
  const strings = (...xs: unknown[]) => xs.every((x) => typeof x === 'string')
  data.songs.forEach((s: Song, i: number) => {
    if (
      !validLabels(s) ||
      !validEditions(s) ||
      !strings(s.id, s.title, s.author, s.moment, s.season, s.ref, s.notes) ||
      !s.id ||
      ids.has(s.id) ||
      !Number.isInteger(s.art) ||
      s.art < 0 ||
      s.art > 7 ||
      !Number.isInteger(s.shift) ||
      Math.abs(s.shift) > 12 ||
      !Number.isFinite(s.bpm) ||
      s.bpm < 25 ||
      s.bpm > 240
    )
      bad()
    ids.add(s.id)
    if (s.lyrics !== undefined && typeof s.lyrics !== 'string') delete s.lyrics
    if (s.xml && !trustedLocal) readScore(s.xml)
    if (!trustedLocal) for(const old of s.history || []) if(old.xml) readScore(old.xml)
    if (s.pdf) {
      if (!f[i + '.pdf']) bad()
      s.pdf = new Blob([f[i + '.pdf'] as BlobPart], { type: 'application/pdf' })
    }
    if (s.audio) {
      if (!f[i + '.audio']) bad()
      s.audio = new Blob([f[i + '.audio'] as BlobPart], { type: String(s.audio) })
    }
    if (!s.xml && !s.pdf && !s.audio) bad()
  })
  for (const m of data.masses) {
    if (!strings(m.id, m.name, m.date) || !Array.isArray(m.slots)) bad()
    for (const s of m.slots) if (!strings(s.id, s.moment, s.note) || !ids.has(s.songId)) bad()
    // Optional fields never prevent opening the repertoire.
    if (!validGaps(m.gaps)) delete m.gaps
  }
  return data
}

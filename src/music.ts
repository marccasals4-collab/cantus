import { organEdition } from './editions.ts'
import { completeBeams } from './beams.ts'
// Temps en negres, altura en semitons MIDI.
export type Tone = { at: number; len: number; midi: number; hand: 1 | 2 }
export type Piece = {
  tones: Tone[]
  bars: number[]
  end: number
  key: number
  minor: boolean
  bpm: number
  chords: boolean
  left: boolean
  right: boolean
}
export type Song = {
  final?: boolean
  editionDate?: number
  editionTitle?: string
  warnings?: string[]
  history?: import("./versions").Edition[]
  id: string
  title: string
  author: string
  moment: string
  season: string
  ref: string
  notes: string
  favorite: boolean
  shift: number
  bpm: number
  art: number
  xml?: string
  pdf?: Blob
  audio?: Blob
  demo?: boolean
  collection?: string
  forces?: string
  keywords?: string
  also?: string[]
  times?: string[]
  /** Reviewed words for the assembly. Without it they are read from the score. */
  lyrics?: string
}
export type Slot = { id: string; moment: string; songId: string; note: string }
export type Mass = {
  id: string
  name: string
  date: string
  slots: Slot[]
  template?: boolean
  gaps?: import('./masses').Gap[]
}
export type Library = { songs: Song[]; masses: Mass[]; selected: string; mass: string }
export const moments = [
  'Entrada',
  'Aspersió',
  'Acte penitencial',
  'Glòria',
  'Salm',
  'Al·leluia',
  'Abans de l’Evangeli',
  'Després de l’Evangeli',
  'Credo',
  'Ofertori',
  'Prefaci',
  'Sant',
  'Anamnesi',
  'Doxologia',
  'Amén',
  'Pare nostre',
  'Embolisme',
  'Anyell de Déu',
  'Comunió',
  'Acció de gràcies',
  'Comiat',
  'Final',
  'Altres',
]
export const seasons = [
  'Tot l’any',
  'Advent',
  'Nadal',
  'Quaresma',
  'Setmana Santa',
  'Pasqua',
  'Temps ordinari',
  'Solemnitats',
  'Mare de Déu',
  'Sants',
  'Casament',
  'Exèquies',
]
export const mod = (a: number, n = 12) => ((a % n) + n) % n
const natural = [0, 2, 4, 5, 7, 9, 11],
  letters = 'CDEFGAB'
export const keyNames = ['Do', 'Re♭', 'Re', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'La♭', 'La', 'Si♭', 'Si']
export function keyLabel(p: Piece, shift: number) {
  const n = mod(p.key + shift)
  return (
    (p.minor
      ? ['Do', 'Do♯', 'Re', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'Si♭', 'Si'][n]
      : keyNames[n]) + (p.minor ? ' m' : ' M')
  )
}
export function esc(s: string) {
  return s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}
export function documentOf(xml: string) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (
    doc.documentElement.localName !== 'score-partwise' ||
    doc.querySelector('parsererror') ||
    !doc.querySelector('part > measure > note')
  )
    throw Error('Cal una partitura MusicXML en format score-partwise.')
  if (doc.querySelectorAll('note').length > 30000) throw Error('La partitura supera les 30.000 notes.')
  doc.querySelectorAll('image,link,bookmark,credit').forEach((e) => e.remove())
  return doc
}
const val = (e: ParentNode, s: string) => e.querySelector(s)?.textContent?.trim() || ''
export function readScore(xml: string): Piece {
  const d = documentOf(xml)
  const minor = val(d, 'key mode') === 'minor',
    key = mod(+val(d, 'key fifths') * 7 + (minor ? 9 : 0))
  const tempo =
    Number(d.querySelector('sound[tempo]')?.getAttribute('tempo') || val(d, 'metronome per-minute')) || 84
  const bpm = Math.round(Math.max(25, Math.min(240, tempo)))
  const lengths: number[] = [],
    events: (Tone & { bar: number; voice: string; start: boolean; stop: boolean })[] = []
  const parts = Array.from(d.querySelectorAll('score-partwise > part'))
  const names = new Map(
    Array.from(
      d.querySelectorAll('part-list > score-part'),
      (item) => [item.id, val(item, 'part-name')] as const,
    ),
  )
  // On a separate voice + two-staff keyboard score the hands belong to the keyboard.
  const organ = parts.find(
    (part) =>
      /^(orgue|organ|piano)\b/i.test(names.get(part.id) || '') &&
      part.querySelector('note > pitch') &&
      Array.from(part.querySelectorAll('staves')).some((s) => s.textContent === '2'),
  )
  parts.forEach((part, pi) => {
    let div = 1
    part.querySelectorAll('measure').forEach((measure, bar) => {
      let t = 0,
        last = 0,
        len = 0
      for (const e of measure.children) {
        if (e.tagName === 'attributes') {
          div = +val(e, 'divisions') || div
          continue
        }
        const duration = +val(e, 'duration') / div
        if (!Number.isFinite(duration) || duration < 0 || duration > 1024)
          throw Error('Durada de nota no vàlida.')
        if (e.tagName === 'backup') t = Math.max(0, t - duration)
        if (e.tagName === 'forward') t += duration
        if (e.tagName === 'note' && !e.querySelector('grace')) {
          if (!e.querySelector('chord')) {
            last = t
            t += duration
          }
          const pitch = e.querySelector('pitch')
          if (pitch && duration && (!organ || part === organ)) {
            const midi =
              12 * (1 + Number(val(pitch, 'octave'))) +
              natural[letters.indexOf(val(pitch, 'step'))] +
              Number(val(pitch, 'alter'))
            if (!Number.isFinite(midi) || midi < 0 || midi > 127)
              throw Error('Altura fora del registre MIDI.')
            const hand = Number(val(e, 'staff')) > 1 || (!organ && pi > 0) ? 2 : 1
            events.push({
              bar,
              at: last,
              len: duration,
              midi,
              hand,
              voice: pi + '-' + val(e, 'voice'),
              start: !!e.querySelector('tie[type="start"],tied[type="start"]'),
              stop: !!e.querySelector('tie[type="stop"],tied[type="stop"]'),
            })
          }
          len = Math.max(len, last + duration)
        }
        len = Math.max(len, t)
      }
      lengths[bar] = Math.max(lengths[bar] || 0, len)
    })
  })
  let end = 0
  const bars = lengths.map((n) => {
    const t = end
    end += n || 1
    return t
  })
  if (!events.length || end > 50000)
    throw Error('No hi ha notes reproduïbles o la partitura és massa llarga.')
  const tones: Tone[] = [],
    ties = new Map<string, Tone>()
  for (const n of events) {
    const id = [n.hand, n.voice, n.midi].join('/'),
      at = bars[n.bar] + n.at
    let note = n.stop ? ties.get(id) : undefined
    if (note && Math.abs(note.at + note.len - at) < 0.001) note.len += n.len
    else {
      note = { at, len: n.len, midi: n.midi, hand: n.hand }
      tones.push(note)
    }
    if (n.start) ties.set(id, note)
    else ties.delete(id)
  }
  tones.sort((a, b) => a.at - b.at)
  return {
    tones,
    bars,
    end,
    key,
    minor,
    bpm,
    chords: !!d.querySelector('harmony'),
    left: tones.some((n) => n.hand === 2),
    right: tones.some((n) => n.hand === 1),
  }
}
// Canvia l'armadura, les octaves, les alteracions i el baix de les inversions conjuntament.
export function transpose(xml: string, shift: number, chords = true) {
  const d = documentOf(xml)
  organEdition(xml, d)
  if (!chords) d.querySelectorAll('harmony').forEach((n) => n.remove())
  if (shift) {
    let delta = 0
    function setKey(fifths: number) {
      const target = mod(fifths + shift * 7 + 5) - 5
      delta = mod((target - fifths) * 4, 7)
      return target
    }
    d.querySelectorAll('part').forEach((part) => {
      const first = part.querySelector('measure')
      if (first && !first.querySelector('key')) {
        let a = first.querySelector('attributes')
        if (!a) {
          a = d.createElement('attributes')
          first.prepend(a)
        }
        const k = d.createElement('key'),
          f = d.createElement('fifths')
        f.textContent = '0'
        k.append(f)
        a.prepend(k)
      }
      setKey(0)
      for (const e of part.querySelectorAll('key > fifths,pitch,root,bass')) {
        if (e.tagName === 'fifths') {
          e.textContent = String(setKey(Number(e.textContent)))
          continue
        }
        const pre = e.tagName === 'pitch' ? '' : e.tagName + '-'
        const step = e.querySelector(pre + 'step'),
          old = e.querySelector(pre + 'alter'),
          oct = e.querySelector('octave')
        if (!step) continue
        const index = letters.indexOf(step.textContent || '')
        const dest = mod(index + delta, 7)
        const height = natural[index] + Number(old?.textContent || 0) + shift
        const diff = mod(height - natural[dest] + 6) - 6
        step.textContent = letters[dest]
        step.removeAttribute('text')
        old?.remove()
        if (diff) {
          const a = d.createElement(pre + 'alter')
          a.textContent = String(diff)
          step.after(a)
        }
        if (oct) oct.textContent = String(Number(oct.textContent) + (height - natural[dest] - diff) / 12)
      }
    })
    d.querySelectorAll('accidental,accidental-mark').forEach((n) => n.remove())
  }
  completeBeams(d)
  return new XMLSerializer().serializeToString(d.documentElement)
}
export function fromXML(xml: string, filename: string): Song {
  const doc = documentOf(xml),
    p = readScore(xml)
  const title = val(doc, 'work-title') || val(doc, 'movement-title') || filename
  return { ...blank(title), xml, author: val(doc, 'creator[type="composer"]'), bpm: p.bpm }
}
export const uid = () => crypto.randomUUID()
export function blank(title: string): Song {
  return {
    id: uid(),
    title,
    author: '',
    moment: 'Altres',
    season: 'Tot l’any',
    ref: '',
    notes: '',
    favorite: false,
    shift: 0,
    bpm: 84,
    art: Math.floor(Math.random() * 8),
  }
}
export function barAt(bars: number[], t: number) {
  return Math.max(
    0,
    bars.findLastIndex((b) => b <= t + 0.00001),
  )
}

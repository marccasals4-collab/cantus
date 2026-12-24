import type { Song } from './music.ts'

// One event of the sung line, in the order of the score.
export type Token = {
  bar: number
  verse: number
  text: string
  /** The word continues in the next syllable. */
  open?: boolean
  /** A second or later ending. */
  later?: boolean
  mark?: string
}
export type Sung = { tokens: Token[]; blocks: string[] }
export type Lyrics = { text: string; doubt: boolean }

const tidy = (s: string) => s.normalize('NFC').replace(/[\s\u00a0‿]+/gu, ' ').trim()
const bare = (s: string) => s.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '')
const plain = (s: string) => s.toLowerCase().replaceAll('’', "'").replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '')
const numbered = /^(\d+)[a-z]?[.)]\s*/
const section = /^(tornada|resposta|antífona|estrof|vers\b|introducció|pont|pregària|coda|santa maria)/i
const everybody = /^(tots|poble|assemblea|[rt]\.)/i
const somebody = /^(solista|petit cor|cor\b|cantor|salmista|recitat$|celebrant|[sv]\.|\d\. ?(cantor|salmista))/i
const remarks = /^\(?(estrofes? |versos? |les estrofes \d|la mateixa música|quan tothom|nota editorial|coda: tornar|lletra (completa|addicional)|text (català|llatí|original)|després de cada|tornada després|repetiu |la font )/i

/** The words of the main voice, its other verses and the text blocks under the score. */
export function readSung(doc: Document): Sung {
  const parts = [...doc.querySelectorAll('part')]
  const amount = (e: Element) => e.querySelectorAll('note > lyric').length
  const part = parts.sort((a, b) => amount(b) - amount(a))[0]
  const tokens: Token[] = []
  if (part && amount(part)) {
    const bars = [...part.querySelectorAll('measure')]
    const child = (e: Element, name: string) => [...e.children].find((c) => c.localName === name)
    const voiceOf = (n: Element) => child(n, 'voice')?.textContent?.trim() || '1'
    const voices = new Map<string, number>()
    for (const n of part.querySelectorAll('note'))
      if (child(n, 'lyric')) voices.set(voiceOf(n), (voices.get(voiceOf(n)) || 0) + 1)
    const main = [...voices].sort((a, b) => b[1] - a[1])[0][0]
    const numbers: string[] = []
    let later = false
    bars.forEach((m, bar) => {
      const notes = [...m.children].filter((n) => n.localName === 'note' && child(n, 'lyric'))
      const own = notes.some((n) => voiceOf(n) === main)
      const start = m.querySelector('ending[type="start"]')
      if (start) later = !/\b1\b/.test(start.getAttribute('number') || '1')
      for (const e of m.children) {
        if (e.localName === 'direction') {
          for (const w of e.querySelectorAll('words')) {
            const mark = tidy(w.textContent || '')
            if (section.test(mark) || everybody.test(mark) || somebody.test(mark))
              if (!/després|repetiu/i.test(mark)) tokens.push({ bar, verse: 1, text: '', mark })
          }
        } else if (notes.includes(e) && (voiceOf(e) === main) === own) {
          for (const l of [...e.children].filter((c) => c.localName === 'lyric')) {
            const number = l.getAttribute('number') || '1'
            if (own && !numbers.includes(number)) numbers.push(number)
            const text = tidy([...l.children]
              .map((c) => (c.localName === 'text' ? c.textContent : c.localName === 'elision' ? ' ' : '')).join(''))
            if (text) tokens.push({
              bar, text, later,
              verse: own ? numbers.indexOf(number) + 1 : 1,
              open: /^(begin|middle)$/.test(child(l, 'syllabic')?.textContent?.trim() || ''),
            })
          }
        }
      }
      if (m.querySelector('ending[type="stop"],ending[type="discontinue"]')) later = false
    })
  }
  const blocks = new Set<string>()
  for (const m of doc.querySelectorAll('measure')) {
    const texts = [...m.querySelectorAll('direction[placement="below"] direction-type > words')]
      .map((w) => (w.textContent || '').normalize('NFC').trim()).filter(Boolean)
    // Some editions write every printed line as a separate direction.
    if (texts.length > 1 && numbered.test(texts[0]) && !texts.some((t) => t.includes('\n')))
      blocks.add(texts.join(' ').replace(/ (?=\d+[.] )/g, '\n\n'))
    else for (const t of texts)
      if (t.length >= 60 || t.includes('\n') || numbered.test(t)) blocks.add(t)
  }
  return { tokens, blocks: [...blocks] }
}

/** Joins the lines cut by the width of the page and keeps the lines of the verses. */
function stanzas(block: string): string[] {
  const result: string[] = []
  for (const paragraph of block.split(/\n\s*\n|\n(?=\s*\d+[.)]\s)/)) {
    const lines: string[] = []
    let long = false
    for (const raw of paragraph.split('\n')) {
      const line = raw.trim()
      if (!line) continue
      const previous = lines[lines.length - 1]
      if (long && !(/[.!?:»”]$/.test(previous) && /^[«“¡¿]?\p{Lu}/u.test(line))) lines[lines.length - 1] += ' ' + line
      else lines.push(line)
      long = raw.trimEnd().length >= 60 && !line.endsWith('/')
    }
    // Directions for the organist: a heading, or everything after the last verse.
    const note = lines.findIndex((l, i) => i > 0 && remarks.test(l) && !remarks.test(lines[i - 1]))
    const text = (note > 0 ? lines.slice(0, note) : lines).filter((l) => !remarks.test(l))
      .flatMap((l) => l.replace(/\s*\([^()]*\b(salm|lluc|mateu|marc|joan|isaïes|advent)\b[^()]*\)/gi, '').split(/\s+\/\s*|\s*\/$/))
      .map(tidy).filter(Boolean)
      .flatMap((l) => (l.length > 64 ? breakLines(l.split(' ')) : [l]))
    if (text.length) result.push(text.join('\n'))
  }
  return result
}

// Capital letters that do not start a sentence.
const names = /^\P{L}*(d['’]|l['’])?(déu|dios|senyor|señor|jes|crist|mar[ií]a|pare|padre|fill|esperit|sant|verge|josep|rei|tu\b|vós|ell\b|regne|nadal|israel|papá|abbá|amor|església|pilat)/iu
const links = /(^|\s)(de|del|dels|el|els|la|les|a|al|als|en|i|y|amb|per|don|sant|santa|l['’]únic)$/i
/** A score has no line ends: use the punctuation, as printed song sheets do. */
function breakLines(words: string[]) {
  const lines: string[] = []
  let line = ''
  for (const w of words) {
    if (line.length >= 25 && /^[«“¡¿]?\p{Lu}/u.test(w) && !names.test(w) && !links.test(line)) {
      lines.push(line)
      line = ''
    }
    line += (line && ' ') + w
    if ((/[.!?;:…][”»’")]*$/.test(w) && line.length >= 12) || (/,[”»’"]*$/.test(w) && line.length >= 20)) {
      lines.push(line)
      line = ''
    }
  }
  if (line) {
    if (lines.length && line.length < 8) lines[lines.length - 1] += ' ' + line
    else lines.push(line)
  }
  return lines
}

// Pronouns lose their hyphen when each syllable is written under its own note.
const pronouns = (w: string) => w
  .replace(/^(\P{L}*\p{L}+[eiï]u)(nos|vos|me|lo|la|los|les|li|hi|ho|ne)(en)?(?=\P{L}*$)/u,
    (_, a, b, c) => a + '-' + b + (c ? '-' + c : ''))
  .replace(/^(\P{L}*\p{L}+[ei]m)(lo|los|la|les|ho|hi|li|nos)(?=\P{L}*$)/u, '$1-$2')
  .replace(/^(\P{L}*\p{L}+[aei]r)(ho|hi|vos)(?=\P{L}*$)/u, '$1-$2')

type Word = { text: string; bar: number; later: boolean; marks: string[] }
function wordsOf(tokens: Token[], verse: number) {
  const words: Word[] = []
  let open = false, marks: string[] = []
  for (const t of tokens) {
    if (t.mark) { if (verse === 1) marks.push(t.mark); continue }
    if (t.verse !== verse) continue
    // A lyric may hold the end of a word and the beginning of the next one.
    const text = t.text.replace(/(\p{L})- (nos|vos|me|lo|la|los|les|li|hi|ho|ne|en)(?!\p{L})/gu, '$1-$2')
      .replace(/(\p{L})- (?=\p{L})/gu, '$1')
    if (open && words.length) words[words.length - 1].text += text
    else {
      words.push({ text, bar: t.bar, later: !!t.later, marks })
      marks = []
    }
    open = !!t.open || /\p{L}-$/u.test(text)
    if (open) words[words.length - 1].text = words[words.length - 1].text.replace(/-$/, '')
  }
  return words
}

/** A direction is printed over the bar, but the voices change between two phrases. */
function align(words: Word[]) {
  const ends = (i: number) => i < 0 || /[.,;:!?…][”»’")]*$/.test(words[i]?.text ?? '.')
  words.forEach((w, i) => {
    if (!w.marks.length || ends(i - 1) || numbered.test(w.text)) return
    const to = ends(i) ? i + 1 : ends(i - 2) ? i - 1 : ends(i + 1) ? i + 2 : ends(i - 3) ? i - 2 : i
    if (to === i || !words[to]) return
    words[to].marks = to > i ? [...w.marks, ...words[to].marks] : [...words[to].marks, ...w.marks]
    w.marks = []
  })
  return words
}

/** Imported scores sometimes lack the marks that join syllables into words. */
const loose = (tokens: Token[]) => {
  const sung = tokens.filter((t) => t.text)
  return sung.length >= 12 && !sung.some((t) => t.open) &&
    sung.reduce((n, t) => n + t.text.length, 0) / sung.length < 5.5
}

export type Vocabulary = Map<string, number>
export function vocabulary(all: Sung[]): Vocabulary {
  const known: Vocabulary = new Map()
  const add = (text: string) => {
    for (const raw of text.split(/[\s/-]+/)) {
      const w = plain(raw).replace(/^[ldmnst]'/, '')
      if (w) known.set(w, (known.get(w) || 0) + 1)
    }
  }
  for (const { tokens, blocks } of all) {
    blocks.forEach(add)
    if (loose(tokens)) continue
    for (const v of new Set(tokens.map((t) => t.verse))) wordsOf(tokens, v).forEach((w) => add(w.text))
  }
  return known
}

function repair(words: Word[], known: Vocabulary): Word[] {
  // The same lyric can hold several syllables, sometimes with loose hyphens.
  const bits = words.flatMap((w) => w.text.split(' ').map((text, i) => ({ ...w, text, marks: i ? [] : w.marks })))
  const total = [...known.values()].reduce((a, b) => a + b, 0) + 1
  const best: { cost: number; from: number }[] = [{ cost: 0, from: 0 }]
  for (let end = 1; end <= bits.length; end++) {
    best[end] = { cost: Infinity, from: end - 1 }
    for (let from = end - 1; from >= Math.max(0, end - 7); from--) {
      if (from < end - 1 && (/[^\p{L}'’·-]$/u.test(bits[from].text) || bits[from + 1].marks.length)) break
      const word = plain(bits.slice(from, end).map((b) => b.text).join('')).replace(/^[ldmnst]'/, '')
      const count = known.get(word)
      if (!count && from < end - 1) continue
      const cost = best[from].cost + (count ? Math.log(total / count) + 1 : 16)
      if (cost < best[end].cost) best[end] = { cost, from }
    }
  }
  const result: Word[] = []
  for (let end = bits.length; end > 0; end = best[end].from)
    result.unshift({ ...bits[best[end].from], text: bits.slice(best[end].from, end).map((b) => b.text).join('') })
  return result
}

type Part = { number: string; refrain: string; lines: string[]; words: string[]; from: number }

/** Builds the text of the assembly. Lines starting with T. or R. belong to everybody. */
export function compose({ tokens, blocks }: Sung, known?: Vocabulary): Lyrics {
  const complete = blocks.filter((b) => /^lletra completa/i.test(b))
  const extra = (complete.length ? complete : blocks).flatMap(stanzas)
  if (complete.length || !tokens.some((t) => t.text)) return { text: extra.join('\n\n'), doubt: false }
  const doubt = loose(tokens)
  const read = (verse: number) => {
    const list = wordsOf(tokens, verse)
    return doubt && known ? repair(list, known) : list
  }
  const others = [...new Set(tokens.map((t) => t.verse))].filter((v) => v > 1).sort((a, b) => a - b)
  const bars = tokens.filter((t) => t.verse > 1).map((t) => t.bar)
  const first = Math.min(...bars), last = Math.max(...bars)

  const parts: Part[] = []
  let part: Part | undefined, inside = false, voices = new Set<string>()
  const flush = () => {
    if (part) part.lines.push(...breakLines(part.words))
    if (part) part.words = []
  }
  const begin = (bar: number, number = '', refrain = '') => {
    flush()
    part = { number, refrain, lines: [], words: [], from: bar }
    parts.push(part)
  }
  const words = align(read(1))
  // The second ending usually repeats the last words of the first one.
  for (let i = 0; i < words.length; i++) {
    if (!words[i].later || words[i - 1]?.later) continue
    let end = i
    while (words[end]?.later) end++
    const text = (from: number, to: number) => bare(words.slice(from, to).map((w) => w.text).join(''))
    // The bracket may cover only the first bar of the ending.
    for (let to = end; to <= Math.min(words.length, end + 5); to++)
      if (text(0, i).endsWith(text(i, to))) { words.splice(i, to - i); break }
  }
  for (const w of words) {
    const label = w.text.match(numbered)
    const within = !!bars.length && w.bar >= first && w.bar <= last
    const mark = w.marks.filter((m) => section.test(m) || /^tots.*tornada/i.test(m)).pop()
    if (label) begin(w.bar, label[1])
    else if (mark) begin(w.bar, '', /^(tots|tornada|antífona)/i.test(mark) ? 'T. ' : /^resposta/i.test(mark) ? 'R. ' : '')
    else if (!part || within !== inside) begin(w.bar)
    inside = within
    const who = w.marks.filter((m) => everybody.test(m) || somebody.test(m)).pop()
    let text = pronouns(label ? w.text.slice(label[0].length) : w.text)
    if (who && !part!.refrain) {
      flush()
      const sign = everybody.test(who) ? 'T. ' : 'S. '
      voices.add(sign)
      text = sign + text
    }
    if (text) part!.words.push(text)
  }
  flush()
  if (others.length) {
    const own = parts.find((p) => !p.number && !p.refrain && p.from >= first && p.from <= last)
    if (own) own.number = '1'
    let at = parts.findIndex((p) => p.from > last && p.number)
    if (at < 0) at = parts.length
    parts.splice(at, 0, ...others.flatMap((v) => {
      const own: Part[] = []
      for (const { text } of read(v)) {
        const label = text.match(numbered)
        if (label || !own.length)
          own.push({ number: label?.[1] || String(v), refrain: '', lines: [], words: [], from: last })
        const word = pronouns(label ? text.slice(label[0].length) : text)
        if (word) own[own.length - 1].words.push(word)
      }
      return own.map((p) => ({ ...p, lines: breakLines(p.words) }))
    }))
  }
  const seen = new Set<string>()
  const text: string[] = []
  for (const p of parts) {
    if (!p.lines.length) continue
    // Marks are useful only when the assembly alternates with somebody else.
    const alone = voices.size < 2 || (p.number && !p.lines.some((l) => l.startsWith('T. ')))
    const lines = alone ? p.lines.map((l) => l.replace(/^[ST]\. /, '')) : p.lines
    const key = bare(lines.join(''))
    if (seen.has(key)) continue
    seen.add(key)
    text.push((p.number ? p.number + '. ' : p.refrain) + lines.join('\n'))
  }
  // A single paragraph for everybody needs no mark.
  if (text.length === 1 && !extra.length) text[0] = text[0].replace(/^[RT]\. (?![\s\S]*\nS\. )/, '')
  const cut = text.some((t) => /^(\d+\. )?-/.test(t) || t.split('\n').some((l) => l.length > 110))
  return { text: [...text, ...extra].join('\n\n'), doubt: doubt || cut }
}

/** Reads each score once. Song objects are never modified in place. */
const cache = new WeakMap<Song, Sung>()
export function sungOf(song: Song, parse: (xml: string) => Document): Sung {
  let sung = cache.get(song)
  if (!sung) {
    try {
      sung = song.xml ? readSung(parse(song.xml)) : { tokens: [], blocks: [] }
    } catch {
      sung = { tokens: [], blocks: [] }
    }
    cache.set(song, sung)
  }
  return sung
}

/** The words of some songs. The rest of the repertoire helps to join loose syllables. */
export function lyricsOf(chosen: Song[], repertoire: Song[], parse: (xml: string) => Document) {
  let known: Vocabulary | undefined
  return new Map(chosen.map((s) => {
    const sung = sungOf(s, parse)
    if (loose(sung.tokens)) known ??= vocabulary(repertoire.map((x) => sungOf(x, parse)))
    return [s.id, compose(sung, known)] as const
  }))
}

import type { Piece, Tone } from './music'

// Què diu cada compàs sobre l’ordre de lectura.
export type Mark = {
  forward?: boolean
  back?: number // Vegades en total. Zero si la partitura no ho diu.
  volta?: number[]
  segno?: boolean
  coda?: boolean
  toCoda?: boolean
  fine?: boolean
  double?: boolean
  words?: string[]
  dc?: boolean
  ds?: boolean
}
export type Plan = { marks: Mark[]; verses: number }

const daCapo = /(^|[\s(])D\.\s?C\.|da capo/i
const dalSegno = /(^|[\s(])D\.\s?S\.|dal segno|al signe|𝄋|al §|tornar als compassos/i
const refrain = /tornada|al·leluia|resposta|antífona/i
const goBack =
  /(repeti[ru]|torn(a|ar|eu) a) (la |l’)(tornada|al·leluia|resposta|antífona)|tornada després de/i
const each = /després de cada|després, repetir/i
const verse = /^(\d+\.\s*salmista|estrof|vers\b|versos|verset|salmodiant|cor · estrof)/i
const numbers = (s: string) =>
  [...s.matchAll(/(\d+)(?:\s*[-–]\s*(\d+))?/g)].flatMap(([, a, b]) =>
    Array.from({ length: Math.min(20, Math.max(1, +(b || a) - +a + 1)) }, (_, i) => +a + i),
  )

export function readPlan(doc: Document): Plan {
  const marks: Mark[] = []
  let verses = 1
  for (const part of doc.querySelectorAll('score-partwise > part')) {
    let volta: Element | undefined
    part.querySelectorAll('measure').forEach((bar, i) => {
      const m = (marks[i] ||= {})
      for (const l of bar.querySelectorAll('lyric')) {
        const n = Number(l.getAttribute('number'))
        if (Number.isInteger(n) && n <= 20) verses = Math.max(verses, n)
      }
      for (const e of bar.querySelectorAll('words')) {
        const text = e.textContent?.trim() || ''
        if (!text || m.words?.includes(text)) continue
        ;(m.words ||= []).push(text)
        for (const [, n] of text.matchAll(/(?:^|\n)\s*(\d{1,2})\.\s/g))
          if (+n <= 20) verses = Math.max(verses, +n)
      }
      for (const e of bar.querySelectorAll('sound')) {
        if (e.hasAttribute('dacapo')) m.dc = true
        if (e.hasAttribute('dalsegno')) m.ds = true
        if (e.hasAttribute('tocoda')) m.toCoda = true
        if (e.hasAttribute('fine')) m.fine = true
        if (e.hasAttribute('segno')) m.segno = true
        if (e.hasAttribute('coda')) m.coda = true
      }
      if (bar.querySelector('segno')) m.segno = true
      if (bar.querySelector('coda')) m.coda = true
      for (const e of bar.querySelectorAll('barline')) {
        const style = e.querySelector('bar-style')?.textContent
        if (e.getAttribute('location') !== 'left' && (style === 'light-heavy' || style === 'light-light'))
          m.double = true
        const repeat = e.querySelector('repeat')
        if (repeat?.getAttribute('direction') === 'forward') m.forward = true
        if (repeat?.getAttribute('direction') === 'backward')
          m.back = Math.min(20, Number(repeat.getAttribute('times')) || m.back || 0)
        const ending = e.querySelector('ending')
        if (ending?.getAttribute('type') === 'start') volta = ending
        if (volta) m.volta = numbers(volta.getAttribute('number') || volta.textContent || '')
        if (ending && ending.getAttribute('type') !== 'start') volta = undefined
      }
      if (volta) m.volta = numbers(volta.getAttribute('number') || volta.textContent || '')
    })
  }
  return { marks, verses }
}

// Ordre dels compassos quan es respecten repeticions, voltes, D.C. i D.S.
// Una indicació de tornar després de cada estrofa es fa tantes vegades com estrofes hi ha.
export function barOrder({ marks, verses }: Plan): number[] {
  const count = marks.length,
    last = count - 1
  const says = (i: number, r: RegExp) => !!marks[i].words?.some((w) => r.test(w))
  const find = (f: (i: number) => boolean, from = 0, to = last) => {
    for (let i = from; i <= to; i++) if (f(i)) return i
    return -1
  }
  const order: number[] = []
  // Darrera volta del grup de caselles on és el compàs.
  const lastVolta = (i: number) => {
    let a = i,
      b = i
    while (marks[a - 1]?.volta) a--
    while (marks[b + 1]?.volta) b++
    return Math.max(...marks.slice(a, b + 1).flatMap((m) => m.volta || []))
  }
  const single = marks.filter((m) => m.back !== undefined).length === 1
  function play(from: number, to: number, repeats = true) {
    let start = from,
      pass = 1,
      i = from
    while (i <= to && order.length < 5000) {
      const m = marks[i]
      if (m.forward && i !== start) {
        start = i
        pass = 1
      }
      const leaving = !!m.volta && !marks[i + 1]?.volta
      if (m.volta && !m.volta.includes(repeats ? pass : lastVolta(i))) {
        i++
      } else {
        order.push(i)
        if (repeats && m.back !== undefined) {
          const strophic = single && start === 0 && !marks[0].forward ? verses : 2
          const total = m.back || (m.volta ? lastVolta(i) : Math.max(2, strophic))
          if (pass < total) {
            pass++
            i = start
            continue
          }
        }
        i++
        if (m.back !== undefined) {
          start = i
          pass = 1
        }
      }
      if (leaving) {
        start = i
        pass = 1
      }
    }
  }

  const dc = marks.findLastIndex((_, i) => !!marks[i].dc || says(i, daCapo))
  // El signe del començament marca on es torna. Els següents fan tornar.
  const sign = find((i) => !!marks[i].segno && !marks[i].ds && !says(i, dalSegno))
  const everyVerse = find((i) => says(i, goBack) && says(i, each))
  const jumps = marks.flatMap((m, i) => {
    const text = says(i, dalSegno) || (says(i, goBack) && !says(i, each))
    return m.ds || text || (m.segno && sign >= 0 && i > sign) ? [i] : []
  })
  const isFine = (i: number) => !!marks[i].fine || says(i, /^fi(ne)?\b(?! de)/i)
  // Si les barres ja repeteixen tornada i estrofa, el text només ho recorda.
  const enclosed = marks.some((m, i) => (m.back || 0) > 2 && jumps.every((j) => j <= i) && sign >= 0)
  if (enclosed || (!jumps.length && everyVerse < 0)) {
    const fine = find(isFine)
    if (dc >= 0 && fine >= 0 && fine < dc) {
      // Amb diverses estrofes, el fragment fins a «Fi» fa de tornada.
      play(0, dc)
      for (let n = 1; n < verses; n++) {
        play(0, fine, false)
        play(fine + 1, dc)
      }
      play(0, fine, false)
    } else if (dc >= 0) {
      const coda = find((i) => !!marks[i].coda || says(i, /^coda\b/i), dc + 1)
      const out = find((i) => !!marks[i].toCoda || says(i, /^(to|al|a la) coda/i), 0, dc)
      play(0, dc)
      if (coda >= 0 && out >= 0) {
        play(0, out, false)
        play(coda, last)
      } else {
        for (let n = 1; n < Math.max(2, verses); n++) play(0, dc)
        play(dc + 1, last)
      }
    } else {
      play(0, last)
      // «Fi» dins d’una repetició: acaba amb la tornada.
      if (fine >= 0 && find((i) => marks[i].back !== undefined, fine + 1) >= 0)
        play(Math.max(0, sign), fine, false)
    }
    return order
  }

  // Tornada i estrofes.
  const range = marks.flatMap((m) =>
    (m.words || []).flatMap((w) => {
      const r = w.match(/tornar als compassos (\d+)\s*[-–]\s*(\d+)/i)
      return r ? [[+r[1] - 1, +r[2] - 1]] : []
    }),
  )[0]
  const labelled = find((i) => says(i, /^(tots · )?(tornada|resposta|antífona)/i))
  const target = Math.min(range?.[0] ?? (sign >= 0 ? sign : Math.max(0, labelled)), last)
  const firstJump = jumps[0] ?? last
  const fine = find(isFine, target)
  const label = find((i) => says(i, verse) && !says(i, refrain), target + 1)
  const double = find((i) => !!marks[i].double, target)
  const ends = [label - 1, double].filter((i) => i >= target && i < firstJump)
  const end = range?.[1] ?? (fine >= 0 ? fine : ends.length ? Math.min(...ends) : -1)
  const coda = find((i) => !!marks[i].coda || says(i, /^coda\b/i), firstJump + 1)
  const out = find((i) => !!marks[i].toCoda || says(i, /^(to|al|a la) coda/i), target, firstJump)
  if (coda >= 0) {
    play(0, firstJump)
    for (let n = 2; n < verses; n++) play(target, firstJump, false)
    play(target, out >= 0 ? out : firstJump, false)
    play(coda, last)
    return order
  }
  if (end < 0) {
    play(0, firstJump)
    for (let n = 1; n < Math.max(2, verses); n++) play(target, firstJump, false)
    play(firstJump + 1, last)
    return order
  }
  // Cada estrofa escrita comença després d’un salt o amb el seu títol.
  const body = Math.max(end + 1, 0)
  const starts = [body]
  for (let i = body + 1; i <= last; i++)
    if (jumps.includes(i - 1) || (says(i, /^(\d+\.\s*salmista|estrofa \d)/i) && !starts.includes(i))) starts.push(i)
  play(0, end)
  if (body > last) return order
  const times = starts.length > 1 ? 1 : verses
  for (let n = 0; n < times; n++)
    starts.forEach((from, k) => {
      const to = (starts[k + 1] ?? count) - 1
      play(from, to)
      // Una coda escrita després del darrer salt no torna enrere.
      if (everyVerse >= 0 || jumps.some((j) => j >= from && j <= to)) play(target, end, false)
    })
  return order
}

export type Route = {
  tones: Tone[]
  end: number
  order: number[]
  starts: number[]
  written: (t: number) => number
  played: (t: number, near?: number) => number
}

// Desplega les notes en l’ordre de lectura. Un salt no allarga les notes lligades.
export function unfold(piece: Pick<Piece, 'tones' | 'bars' | 'end'>, order: number[]): Route {
  const { bars } = piece
  const until = (b: number) => bars[b + 1] ?? piece.end
  const starts: number[] = [],
    tones: Tone[] = []
  let end = 0
  for (let i = 0; i < order.length; ) {
    let j = i
    while (order[j + 1] === order[j] + 1) j++
    const from = bars[order[i]],
      to = until(order[j])
    for (let k = i; k <= j; k++) starts.push(end + bars[order[k]] - from)
    for (const n of piece.tones) {
      if (n.at >= to) break
      const a = Math.max(from, n.at),
        b = Math.min(to, n.at + n.len)
      if (b - a > 0.0001) tones.push({ ...n, at: end + a - from, len: b - a })
    }
    end += to - from
    i = j + 1
  }
  tones.sort((a, b) => a.at - b.at)
  const index = (t: number) => Math.max(0, starts.findLastIndex((s) => s <= t + 0.00001))
  return {
    tones,
    end,
    order,
    starts,
    written(t) {
      const i = index(t)
      return Math.min(until(order[i]), bars[order[i]] + Math.max(0, t - starts[i]))
    },
    // La mateixa nota pot sonar més d’un cop: tria la passada més propera.
    played(t, near = 0) {
      const bar = Math.max(0, bars.findLastIndex((b) => b <= t + 0.00001))
      let best = 0,
        distance = Infinity
      order.forEach((b, i) => {
        const d = Math.abs(starts[i] - near)
        if (b === bar && d < distance) {
          best = starts[i] + t - bars[bar]
          distance = d
        }
      })
      return Math.min(end, best)
    },
  }
}

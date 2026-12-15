import { mod, type Tone } from './music.ts'

export const patterns = [
  { name: 'Enllaç IV–V–I', use: 'Per tancar una estrofa', steps: [0, 3, 4, 0] },
  { name: 'Cadència plagal', use: 'Per a un amén breu', steps: [0, 3, 0] },
  { name: 'Introducció', use: 'Per donar l’entrada al cor', steps: [0, 5, 1, 4] },
  { name: 'Interludi', use: 'Per enllaçar dues estrofes', steps: [0, 4, 5, 2, 3, 0, 1, 4] },
  { name: 'Final solemne', use: 'Per acabar el cant', steps: [0, 5, 3, 1, 4, 0] },
]
export const pitchName = (n: number, flats: boolean) =>
  (flats ? 'C Db D Eb E F Gb G Ab A Bb B' : 'C C# D D# E F F# G G# A A# B').split(' ')[mod(n)]
export function closeVoicing(root: number, minor: boolean, prev: number[] = [], dim = false) {
  const triad = [0, minor || dim ? 3 : 4, dim ? 6 : 7].map((x) => mod(x + root))
  const options: number[][] = []
  for (let n = 43; n <= 55; n++)
    if (triad.includes(n % 12)) {
      const a = triad.map((x) => n + mod(x - n)).sort((a, b) => a - b)
      if (a[2] <= 62) options.push(a)
    }
  const score = (a: number[]) => a.reduce((s, n, i) => s + Math.abs(n - (prev[i] ?? [47, 51, 55][i])), 0)
  return options.sort((a, b) => score(a) - score(b))[0]
}
export function generate(key: number, minor: boolean, pattern: number, beats: number) {
  const mode = minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11]
  const roman = minor
    ? ['i', 'ii°', 'III', 'iv', 'V', 'VI', 'VII']
    : ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°']
  const names = minor
    ? ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B']
    : ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
  const letters = 'CDEFGAB'
  const tonicLetter = letters.indexOf(names[key][0])
  function spelling(pitch: number, degree: number) {
    const l = letters[mod(tonicLetter + degree, 7)]
    const delta = mod(pitch - 'C D EF G A B'.indexOf(l) + 6) - 6
    return l + (delta < 0 ? '♭' : '♯').repeat(Math.abs(delta))
  }
  let prev: number[] = []
  const tones: Tone[] = []
  const list = patterns[pattern].steps.map((s, i) => {
    const root = mod(key + mode[s]),
      suffix = roman[s].includes('°') ? 'dim' : roman[s].toLowerCase() === roman[s] ? 'm' : ''
    const notes = (prev = closeVoicing(root, suffix === 'm', prev, suffix === 'dim'))
    notes.forEach((midi) => tones.push({ midi, at: i * beats, len: beats, hand: 2 }))
    const label = (n: number) =>
      spelling(
        n,
        s +
          [0, 2, 4][
            [0, suffix === 'm' || suffix === 'dim' ? 3 : 4, suffix === 'dim' ? 6 : 7].indexOf(mod(n - root))
          ],
      )
    return {
      name: label(root) + suffix,
      degree: roman[s],
      notes,
      labels: notes.map(label),
      bass: root === mod(notes[0]) ? '' : '/' + label(notes[0]),
    }
  })
  return { list, tones, end: beats * list.length }
}

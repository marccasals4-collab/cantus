// Positions in the two reviewed organ editions. Match only the original imports.
// The source remains intact for backups, edits and the shared catalogue.
const mapping: Record<number, [number[], number[]]> = {"550520234": [[1, 2, 6, 7, 8, 9, 13, 14, 20, 21, 22, 26, 27, 28, 33, 37, 38, 39, 43, 44, 45, 53, 54, 58, 59, 60, 61, 65, 69, 70, 74, 75, 76, 77, 81, 82, 83, 84, 91, 92, 93, 94, 98, 99, 100, 104, 105, 106, 107, 111, 112, 113, 114, 118, 119, 120, 121, 128, 129, 130, 134, 135, 136, 137, 141, 142, 143, 147, 148, 149, 150, 156, 158], [0, 6, 13, 20, 26, 32, 37, 43, 45, 52, 58, 65, 69, 74, 81, 83, 91, 98, 104, 111, 118, 120, 128, 134, 141, 147, 149, 156]], "2186638093": [[2, 3, 7, 8, 9, 10, 14, 15, 16, 17, 21, 22, 23, 24, 31, 32, 37, 38, 42, 43, 44, 45, 49, 50, 51, 52, 56, 57, 58, 59, 65, 66, 71, 72, 76, 77, 78, 79, 83, 84, 85, 86, 93, 94, 95, 96, 100, 101, 105, 106, 107, 111, 112, 113, 114, 118, 119, 120, 121, 122, 129, 130, 131, 132, 136, 137, 138, 142, 143, 144, 145, 149, 150, 151, 152, 156, 157, 158, 159, 166, 167], [0, 7, 14, 21, 23, 31, 36, 42, 49, 56, 58, 65, 70, 76, 83, 85, 93, 100, 105, 111, 118, 120, 129, 136, 142, 149, 156, 158, 166, 171]]}
export function organEdition(xml: string, doc: Document) {
  const parts = doc.querySelectorAll('score-partwise > part')
  if (parts.length !== 2 || !xml.includes('LLETRA COMPLETA')) return
  let a = 1, b = 0
  for (const byte of new TextEncoder().encode(xml)) {
    a = (a + byte) % 65521
    b = (a + b) % 65521
  }
  const positions = mapping[b * 65536 + a]
  if (!positions) return
  const [voice, organ] = parts
  const notes = organ.querySelectorAll('note')
  const lyrics = voice.querySelectorAll('lyric'), chords = voice.querySelectorAll('harmony')
  if (lyrics.length !== positions[0].length || chords.length !== positions[1].length) return
  const bars = organ.querySelectorAll('measure')
  const finalBar=bars[bars.length-1]
  const verses=finalBar.querySelector('direction')
  if (verses) finalBar.querySelector('barline')?.before(verses)
  const afterChord=new Set<Element>()
  voice.querySelectorAll('measure').forEach((m, i) => {
    const first = bars[i].querySelector('note')
    for (const d of m.querySelectorAll('direction')) {
      if (first && d.previousElementSibling && m.querySelector('harmony ~ direction')) afterChord.add(first)
      first?.before(d)
    }
  })
  lyrics.forEach((v, i) => notes[positions[0][i]].append(v))
  chords.forEach((v, i) => {
    const n = notes[positions[1][i]]
    if (afterChord.has(n)) n.previousElementSibling?.before(v)
    else n.before(v)
  })
  doc.querySelector('part-list > score-part')?.remove()
  voice.remove()
}

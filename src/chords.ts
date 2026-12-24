type Event = { at: number; staff: number; main: boolean }

// Index of the note a chord symbol belongs to. Prefer the melody staff, and a
// note starting on the beat over the last one before it.
export function chordNote(notes: Event[], at: number, staff: number) {
  let best = -1
  const rank = (n: Event) => [Math.min(n.at, at), Number(n.staff === staff), Number(n.main)]
  notes.forEach((n, i) => {
    if (n.at > at + 0.0001) return
    if (best < 0) { best = i; return }
    const a = rank(n), b = rank(notes[best])
    const k = a.findIndex((v, j) => Math.abs(v - b[j]) > 0.0001)
    if (k >= 0 && a[k] > b[k]) best = i
  })
  return best
}

// The renderer ignores harmony offsets and stacks those chords on the first
// beat. Move each symbol next to its own note. The stored score is untouched.
export function placeChords(doc: Document) {
  for (const measure of doc.querySelectorAll('part > measure')) {
    const delayed: { chord: Element; at: number; staff: number }[] = []
    const notes: (Event & { node: Element })[] = []
    const number = (e: Element, tag: string) => Number(e.querySelector(':scope > ' + tag)?.textContent || 0)
    let at = 0
    for (const e of measure.children) {
      if (e.tagName === 'backup') at -= number(e, 'duration')
      else if (e.tagName === 'forward') at += number(e, 'duration')
      else if (e.tagName === 'harmony') {
        const offset = number(e, 'offset')
        if (offset) delayed.push({ chord: e, at: at + offset, staff: number(e, 'staff') || 1 })
      } else if (e.tagName === 'note' && !e.querySelector(':scope > chord, :scope > grace')) {
        notes.push({
          node: e, at, staff: number(e, 'staff') || 1,
          main: !notes.some((n) => n.staff === (number(e, 'staff') || 1) && n.at > at),
        })
        at += number(e, 'duration')
      }
    }
    for (const { chord, at, staff } of delayed) {
      const i = chordNote(notes, at, staff)
      if (i < 0) continue
      chord.querySelector(':scope > offset')!.remove()
      notes[i].node.before(chord)
    }
  }
}

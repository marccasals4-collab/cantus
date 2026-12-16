// Quarter-note units. Keep the two halves of common time distinct, and
// subdivide compound metres by dotted beats (3+3, 3+3+3, ...).
export type Meter = { beats: number; unit: number }
export type Pulse = {
  start: number
  length: number
  level: number
  tuplet: string
  opens: boolean
  closes: boolean
}
const epsilon = 1e-6

export function beamGroups(events: Pulse[], meter: Meter): number[][] {
  const { beats, unit } = meter
  const compound = beats % 3 === 0 && (beats >= 6 || (beats === 3 && unit >= 8))
  const beat = (compound ? 12 : 4) / unit
  const span = unit === 4 && (beats === 2 || beats === 4) ? 2 : beat
  const groups: number[][] = []
  let run: number[] = []
  function finish() {
    if (run.length > 1) groups.push(run)
    run = []
  }
  for (const [index, n] of events.entries()) {
    if (!n.level || !n.length) {
      finish()
      continue
    }
    const prev = events[index - 1]
    if (
      run.length &&
      (n.opens ||
        prev.closes ||
        n.tuplet !== prev.tuplet ||
        Math.abs(prev.start + prev.length - n.start) > epsilon)
    )
      finish()
    const first = events[run[0]]
    if (first) {
      const size = n.tuplet ? beat : span
      const end = (Math.floor((first.start + epsilon) / size) + 1) * size
      if (n.start + n.length > end + epsilon) finish()
    }
    run.push(index)
    if (n.closes) finish()
  }
  finish()
  // In simple time keep fast subdivisions within a single beat.
  return groups.flatMap((group) => {
    if (span === beat || !group.some((i) => events[i].level > 1)) return [group]
    const sub: number[][] = []
    for (const i of group) {
      const last = sub.at(-1)
      if (!last || Math.floor(events[last[0]].start + epsilon) !== Math.floor(events[i].start + epsilon))
        sub.push([i])
      else last.push(i)
    }
    return sub.filter((g) => g.length > 1)
  })
}

const levels = ['', 'eighth', '16th', '32nd', '64th', '128th', '256th', '512th', '1024th']
const get = (e: Element, selector: string) => e.querySelector(selector)?.textContent?.trim() || ''
type Entry = Pulse & { note: Element }
function join(notes: Entry[]) {
  for (const [i, n] of notes.entries()) {
    const before = n.note.querySelector('notations, lyric, play, listen')
    for (let depth = 1; depth <= n.level; depth++) {
      const left = notes[i - 1]?.level >= depth
      const right = notes[i + 1]?.level >= depth
      const beam = n.note.ownerDocument.createElementNS(n.note.namespaceURI, 'beam')
      beam.setAttribute('number', String(depth))
      beam.textContent = left
        ? right
          ? 'continue'
          : 'end'
        : right
          ? 'begin'
          : i === 0
            ? 'forward hook'
            : 'backward hook'
      n.note.insertBefore(beam, before)
    }
  }
}

// Work exclusively on the engraving copy. Existing beam notation is
// authoritative for that voice, including any cross-staff groups.
export function completeBeams(doc: Document) {
  for (const part of doc.querySelectorAll('score-partwise > part')) {
    let divisions = 1
    let meter: Meter | undefined
    for (const bar of part.querySelectorAll('measure')) {
      const time = bar.querySelector('attributes > time')
      if (time) {
        const beats = Number(get(time, 'beats')),
          unit = Number(get(time, 'beat-type'))
        meter =
          beats > 0 && unit > 0 && time.querySelectorAll('beats').length === 1 ? { beats, unit } : undefined
      }
      divisions = Number(get(bar, 'attributes > divisions')) || divisions
      if (!meter || bar.querySelectorAll('attributes > time').length > 1) continue
      const voices = new Map<string, Entry[]>()
      const marked = new Set<string>()
      let position = 0,
        extent = 0
      for (const node of bar.children) {
        const tag = node.localName
        if (tag !== 'note' && tag !== 'backup' && tag !== 'forward') continue
        const length = Number(get(node, 'duration')) / divisions
        if (tag !== 'note') {
          position += tag === 'backup' ? -length : length
          extent = Math.max(extent, position)
          continue
        }
        const voice = get(node, 'voice') || '1'
        if (node.querySelector('beam')) marked.add(voice)
        if (node.querySelector('chord')) continue
        const key = voice + '/' + (get(node, 'staff') || '1')
        if (!voices.has(key)) voices.set(key, [])
        const level =
          node.querySelector('rest, grace, cue') ||
          node.getAttribute('print-object') === 'no' ||
          get(node, 'stem') === 'none'
            ? 0
            : Math.max(0, levels.indexOf(get(node, 'type')))
        voices
          .get(key)!
          .push({
            note: node,
            start: position,
            length,
            level,
            tuplet: get(node, 'time-modification > actual-notes'),
            opens: !!node.querySelector('tuplet[type="start"]'),
            closes: !!node.querySelector('tuplet[type="stop"]'),
          })
        position += length
        extent = Math.max(extent, position)
      }
      // An incomplete final bar starts on beat one even when marked implicit.
      const pickup =
        !bar.previousElementSibling &&
        (bar.getAttribute('implicit') === 'yes' || bar.getAttribute('number') === '0')
      const offset = pickup ? Math.max(0, (meter.beats * 4) / meter.unit - extent) : 0
      for (const [key, events] of voices) {
        if (marked.has(key.split('/')[0])) continue
        if (offset) for (const e of events) e.start += offset
        for (const group of beamGroups(events, meter)) join(group.map((i) => events[i]))
      }
    }
  }
}

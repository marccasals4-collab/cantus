import { blank, esc, type Library } from './music.ts'
import { closeVoicing, pitchName } from './harmony.ts'

// Miniatures pròpies. Cada unitat de durada és una corxera.
const samples: [string, string, string, number, number, string, string, string][] = [
  [
    'Obriu les portes',
    'Entrada',
    'Temps ordinari',
    1,
    88,
    'G2 A2 B3 c1|d4 B2 A2|G2 E2 D2 E2|G6 B2|c2 B2 A2 G2|A4 F2 D2|E2 F2 G2 A2|B8|d2 d2 e3 d1|B4 A2 G2|c2 B2 A2 G2|F6 D2|G2 A2 B2 c2|d4 B2 G2|A2 G2 F2 E2|G8',
    'G D-G Em-C G C-G Am-D C-D G G-C G-D C-Am D G-C G Am-D G',
    'O- briu les por- tes, ve- niu, can- teu amb a- mor. La llum del ma- tí des- vet- lla el nos- tre nou cant. Junts ce- le- brem la jo- ia que neix al nos- tre cor. A- vui la pau de Crist ens gui- a vers la llum.',
  ],
  [
    'Al·leluia pasqual',
    'Al·leluia',
    'Pasqua',
    2,
    108,
    'D2 F2 A2 A2|B4 A4|G2 F2 E2 D2|E8|F2 A2 B2 c2|d4 B4|A2 G2 F2 E2|D8',
    'D G-D G-D A D-G D-G D-A D',
    'Al- le- lu- ia, can- tem, Crist ha res- sus- ci- tat. Al- le- lu- ia, al- le- lu- ia, a- mén.',
  ],
  [
    'El meu pastor',
    'Salm',
    'Tot l’any',
    0,
    72,
    'E2 F2 G4|A4 G2|F2 E2 D2|E6|G2 A2 c2|B4 A2|G2 F2 D2|C6',
    'C F G C Am Em Dm C',
    'Tu ets el meu bon pas- tor, Se- nyor, res no em man- ca al teu cos- tat.',
  ],
  [
    'Pa de vida',
    'Comunió',
    'Tot l’any',
    -1,
    76,
    'F2 G2 A4|c4 A2 G2|F2 E2 D4|C8|A2 G2 F2 A2|B4 A4|G2 F2 E4|F8',
    'F F-C Dm C F Bb-F Gm F',
    'Pa de vi- da, llum del món, do- neu- nos pau. Feu que si- guem u- na fa- mí- lia.',
  ],
  [
    'Veniu, Senyor',
    'Entrada',
    'Advent',
    0,
    68,
    'A4 G2|E4 E2|F2 G2 A2|G6|E2 G2 c2|B4 A2|G2 E2 D2|C6',
    'Am C F G C Em G C',
    'Ve- niu, Se- nyor, ve- niu a- vui. El món us es- pe- ra amb a- mor.',
  ],
  [
    'Sant de la llum',
    'Sant',
    'Tot l’any',
    1,
    92,
    'G4 B4|d4 d2 c2|B2 A2 G2 E2|D8|G2 A2 B2 G2|c4 B2 A2|G2 A2 F4|G8',
    'G D G-C D G C-D G-D G',
    'Sant, Sant, Sant és el Se- nyor, Déu de tot. El cel i la ter- ra can- ten la glò- ria.',
  ],
  [
    'Pregària del vespre',
    'Ofertori',
    'Quaresma',
    -1,
    62,
    'D2 E2 F2|A4 G2|F2 E2 D2|C6|F2 G2 A2|G4 E2|D2 E2 G2|F6',
    'Dm Am Dm C F C Gm F',
    'Quan cau la nit, res- teu amb mi, Déu meu, i feu del meu si- len- ci pau.',
  ],
  [
    'Caminem en pau',
    'Final',
    'Tot l’any',
    2,
    100,
    'D2 E2 F2 G2|A4 F4|G2 A2 B2 A2|E8|A2 B2 c2 d2|B4 A4|G2 F2 E4|D8',
    'D-G D G A D-A G-D G-A D',
    'A- nem en pau, ger- mans, se- guim el seu ca- mí. Por- tem al món la pau de Je- sús.',
  ],
]
function create(
  [title, moment, season, fifths, bpm, melody, changes, text]: (typeof samples)[number],
  art: number,
) {
  const words = text.split(' '),
    chords = changes.split(' '),
    bars = melody.split('|')
  let prev: number[] = [],
    mid = false
  const type: Record<number, string> = {
    1: 'eighth',
    2: 'quarter',
    3: 'quarter',
    4: 'half',
    6: 'half',
    8: 'whole',
  }
  const pitch = (n: number) => {
    const name = pitchName(n, fifths < 0)
    return (
      '<pitch><step>' +
      name[0] +
      '</step>' +
      (name[1] ? '<alter>' + (name[1] === 'b' ? -1 : 1) + '</alter>' : '') +
      '<octave>' +
      (Math.floor(n / 12) - 1) +
      '</octave></pitch>'
    )
  }
  const stem = (l: number, staff: number) =>
    '<duration>' +
    l +
    '</duration><voice>' +
    staff +
    '</voice><type>' +
    type[l] +
    '</type>' +
    ([3, 6].includes(l) ? '<dot/>' : '') +
    '<staff>' +
    staff +
    '</staff>'
  const music = bars
    .map((bar, i) => {
      const melody = bar.split(' '),
        len = melody.reduce((s, n) => s + Number(n[1]), 0)
      const harmony = chords[i].split('-')
      let t = 0,
        bass = ''
      const top = melody
        .map((n) => {
          const letter = n[0].toUpperCase(),
            l = Number(n[1])
          const offset =
            (letter === 'F' && fifths > 0) || (letter === 'C' && fifths === 2)
              ? 1
              : letter === 'B' && fifths === -1
                ? -1
                : 0
          const midi = 60 + 'C D EF G A B'.indexOf(letter) + offset + (letter === n[0] ? 0 : 12)
          const h = harmony[t / (len / harmony.length)]
          let label = ''
          if (h) {
            const root = 'C D EF G A B'.indexOf(h[0]) - (h[1] === 'b' ? 1 : 0)
            label =
              '<harmony><root><root-step>' +
              h[0] +
              '</root-step>' +
              (h[1] === 'b' ? '<root-alter>-1</root-alter>' : '') +
              '</root><kind>' +
              (h.endsWith('m') ? 'minor' : 'major') +
              '</kind><staff>1</staff></harmony>'
            prev = closeVoicing(root, h.endsWith('m'), prev)
            bass += prev
              .map(
                (m, j) =>
                  '<note>' + (j ? '<chord/>' : '') + pitch(m) + stem(len / harmony.length, 2) + '</note>',
              )
              .join('')
          }
          t += l
          const w = words.shift() || '',
            ends = w.endsWith('-'),
            syll = mid ? (ends ? 'middle' : 'end') : ends ? 'begin' : 'single'
          mid = ends
          return (
            label +
            '<note>' +
            pitch(midi) +
            stem(l, 1) +
            (w
              ? '<lyric><syllabic>' + syll + '</syllabic><text>' + esc(w.replace('-', '')) + '</text></lyric>'
              : '') +
            '</note>'
          )
        })
        .join('')
      const start =
        '<attributes><divisions>2</divisions><key><fifths>' +
        fifths +
        '</fifths></key><time><beats>' +
        len / 2 +
        '</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes><sound tempo="' +
        bpm +
        '"/>'
      return (
        '<measure number="' +
        (i + 1) +
        '">' +
        (!i ? start : i % 4 === 0 ? '<print new-system="yes"/>' : '') +
        top +
        '<backup><duration>' +
        len +
        '</duration></backup>' +
        bass +
        (i === bars.length - 1
          ? '<barline location="right"><bar-style>light-heavy</bar-style></barline>'
          : '') +
        '</measure>'
      )
    })
    .join('')
  const xml =
    '<score-partwise version="4.0"><work><work-title>' +
    esc(title) +
    '</work-title></work><part-list><score-part id="P1"><part-name>Orgue</part-name></score-part></part-list><part id="P1">' +
    music +
    '</part></score-partwise>'
  return {
    ...blank(title),
    id: 'ex' + art,
    moment,
    season,
    author: 'Cantus',
    art,
    bpm,
    xml,
    favorite: [0, 3].includes(art),
    demo: true,
  }
}
export function initial(): Library {
  return { songs: samples.map(create), masses: [], selected: 'ex0', mass: '' }
}

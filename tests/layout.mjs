// Draw made-up scores in the real browser and measure the result.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 5198 }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM })
const p = await browser.newPage()
const errors = []
p.on('pageerror', (e) => errors.push(e))
await p.goto('http://127.0.0.1:5198/')

const note = (step, octave, duration, extra = '', voice = 1, staff = 1) =>
  `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>${duration}</duration><voice>${voice}</voice>` +
  `<type>${{ 1: 'quarter', 2: 'half', 4: 'whole' }[duration]}</type><staff>${staff}</staff>${extra}</note>`
const lyric = (text, syllabic = 'single') => `<lyric number="1"><syllabic>${syllabic}</syllabic><text>${text}</text></lyric>`
const chord = (step) => `<harmony><root><root-step>${step}</root-step></root><kind>major</kind></harmony>`
const score = (time, bars) =>
  `<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Orgue</part-name></score-part></part-list><part id="P1">` +
  bars.map((bar, i) => `<measure number="${bar.n ?? i + 1}"${bar.implicit ? ' implicit="yes"' : ''}>` +
    (i ? '' : `<attributes><divisions>1</divisions><key><fifths>0</fifths></key>${time}<staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>`) +
    bar.xml + '</measure>').join('') + '</part></score-partwise>'
const low = (n) => `<backup><duration>${n}</duration></backup>` + note('C', 3, n, '', 2, 2)
const bar = (text = 'la') => ({ xml: chord('C') + note('C', 4, 2, lyric(text)) + note('G', 4, 2, lyric('la')) + low(4) })
const four = '<time><beats>4</beats><beat-type>4</beat-type></time>'

const draw = (xml, width = 1100) => p.evaluate(async ({ xml, width }) => {
  const { engrave } = await import('/src/Score.tsx')
  const { readScore } = await import('/src/music.ts')
  const el = document.createElement('div')
  el.style.cssText = 'position:absolute;left:0;top:0;width:' + width + 'px'
  document.body.append(el)
  const score = await engrave(el, xml, readScore(xml), 1)
  const box = (n) => { const b = n.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom } }
  const texts = (s) => [...el.querySelectorAll(s)].map((t) => ({ text: t.textContent, size: parseFloat(t.getAttribute('font-size')), ...box(t) }))
  const out = {
    bars: score.bars,
    times: el.querySelectorAll('.vf-timesignature path').length,
    numbers: texts('.measure-number text').map((t) => t.text),
    voltas: texts('.vf-measure > text[font-size="9pt"]').map((t) => t.text),
    all: texts('text'),
    lyrics: texts('.lyrics text'),
    dashes: texts('.dash text'),
    barlines: [...el.querySelectorAll('.vf-measure > path:first-of-type')].map((n) => box(n).l),
    chords: texts('.vf-text text[font-size="21px"]'),
    moved: [...el.querySelectorAll('[data-dx]')].map(box),
    stems: [...el.querySelectorAll('.vf-stem path')].map(box),
  }
  el.remove()
  return out
}, { xml, width })

try {
  // Free rhythm: no invented 4/4.
  assert.equal((await draw(score('<time><senza-misura/></time>', [bar(), bar()]))).times, 0)
  assert.equal((await draw(score('', [bar(), bar()]))).times, 0)
  assert.ok((await draw(score(four, [bar(), bar()]))).times > 0)

  // After a pickup, the first system has no number.
  const pickup = { n: 0, implicit: true, xml: note('G', 4, 1, lyric('Oh')) + low(1).replaceAll('whole', 'quarter') }
  const long = await draw(score(four, [pickup, ...Array.from({ length: 16 }, (_, i) => ({ ...bar(), n: i + 1 }))]))
  assert.ok(long.bars.length > 1)
  assert.equal(long.numbers.length, long.bars.length - 1)

  // A shared ending shows all of its numbers.
  const start = (n) => `<barline location="left"><ending number="${n}" type="start"/></barline>`
  const stop = (n) => `<barline location="right"><ending number="${n}" type="stop"/>${n === '3' ? '' : '<repeat direction="backward"/>'}</barline>`
  const ending = (n) => ({ xml: start(n) + bar().xml + stop(n) })
  assert.deepEqual((await draw(score(four, [bar(), ending('1,2'), ending('3')]))).voltas, ['1, 2', '3'])

  // The segno stands beside the chord symbol, and the words stay clear of the stems.
  const segno = '<direction placement="above"><direction-type><segno/></direction-type></direction>'
  const sign = await draw(score(four, [{ xml: segno + bar().xml }, bar()]))
  assert.equal(sign.moved.length, 1)
  assert.ok(sign.chords.every((c) => c.l >= sign.moved[0].r || c.r <= sign.moved[0].l || c.t >= sign.moved[0].b))
  const down = await draw(score(four, [
    { xml: note('B', 4, 2, lyric('cant')) + note('C', 5, 2, lyric('nou')) + '<backup><duration>4</duration></backup>' + note('A', 3, 4, '', 3).replace('whole', 'half').replace('<staff>', '<stem>down</stem><staff>') + low(4) },
    bar(),
  ]))
  for (const t of down.lyrics) for (const s of down.stems)
    assert.ok(s.l > t.r || s.r < t.l || s.b < t.t + 5 || s.t > t.b, t.text)

  // A long recited text starts a new system instead of becoming tiny.
  const recited = 'Aquest text de prova és molt llarg i es recita tot sobre una sola nota'
  const reciting = await draw(score(four, [bar(), bar(), bar(), bar(), bar(), bar(recited), bar()]), 900)
  assert.ok(reciting.lyrics.every((t) => t.size >= 16), JSON.stringify(reciting.lyrics.map((t) => t.size)))

  // Every word split between notes shows its hyphen: in a crowded bar, across
  // a barline and beside two joined syllables.
  const eighths = (list) => list.map(([text, mark]) => note('E', 4, 1, lyric(text, mark))).join('')
  const two = '<lyric number="1"><syllabic>end</syllabic><text>da</text><elision>‿</elision><syllabic>begin</syllabic><text>e</text></lyric>'
  for (const width of [420, 1100]) {
    const split = await draw(score(four, [
      { xml: eighths([['trans', 'begin'], ['fron', 'middle'], ['terers', 'end'], ['can', 'begin']]) + low(4) },
      { xml: eighths([['tem', 'end'], ['plens', 'single'], ['vi', 'begin']]) + note('E', 4, 1, two) + low(4) },
      { xml: eighths([['ter', 'middle'], ['na', 'end'], ['pau', 'single'], ['ja', 'single']]) + low(4) },
    ]), width)
    for (const [a, b] of [['trans', 'fron'], ['fron', 'terers'], ['can', 'tem'], ['ter', 'na'], ['da‿e', 'ter']]) {
      const from = split.lyrics.find((t) => t.text === a), to = split.lyrics.find((t) => t.text === b)
      const sameLine = Math.abs(from.t - to.t) < 9
      const dash = split.dashes.filter((d) => Math.abs(d.b - from.b) < 9 && d.l >= from.r - 1 && (!sameLine || d.r <= to.l + 1))
      assert.ok(dash.some((d) => !split.barlines.some((x) => x > d.l && x < d.r)), width + ' ' + a + '-' + b)
    }
    assert.ok(!split.dashes.some((d) => split.lyrics.some((t) => Math.abs(t.b - d.b) < 9 && d.l < t.r - 1 && d.r > t.l + 1)))
  }

  // Symbols missing from the PDF fonts keep their size.
  const pages = await p.evaluate(async (xml) => {
    const { scorePDF } = await import('/src/scorePDF.ts')
    const { PDFDocument } = await import('/node_modules/pdf-lib/dist/pdf-lib.esm.js')
    const file = await scorePDF({ id: 'x', ref: 'X 1', title: 'Prova', author: '', xml, shift: 0, bpm: 80 })
    return (await PDFDocument.load(await file.arrayBuffer())).getPageCount()
  }, score(four, [bar('ri‿a'), bar()]))
  assert.equal(pages, 1)
  assert.deepEqual(errors, [])
  console.log('Maquetació correcta.')
} finally {
  await browser.close()
  await server.close()
}

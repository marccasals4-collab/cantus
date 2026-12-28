import { placeChords } from './chords'
import { indications, spaceMusic, tidy } from './notation'
import { margins } from './margins'
import { android, saveDocument } from './device'
import { useEffect, useRef, useState } from 'react'
import { transpose, readScore, keyLabel, type Piece, type Song } from './music'
import worker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'

type Marker = { x: number; y: number; h: number; t: number }
let roomy = false
export async function engrave(
  el: HTMLElement,
  xml: string,
  piece: Piece,
  zoom: number,
  example = false,
  breakAt = 0,
): Promise<{ marks: Marker[]; systems: { top: number; bottom: number }[]; bars: number[] }> {
  const { OpenSheetMusicDisplay, SkyBottomLineCalculator } = await import('opensheetmusicdisplay')
  if (!roomy) {
    // The renderer looks for free space only right below each syllable, and
    // misses the note stem at its edge. Look a little further to each side.
    roomy = true
    const lines = SkyBottomLineCalculator.prototype
    const lowest = lines.getBottomLineMaxInRange
    lines.getBottomLineMaxInRange = function (from, to) {
      return lowest.call(this, from - 0.9, to + 0.4)
    }
  }
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  tidy(doc)
  placeChords(doc)
  const signs = indications(doc)
  const { christmas } = signs
  if (breakAt) {
    doc.querySelectorAll('print[new-system]').forEach((p) => p.removeAttribute('new-system'))
    for (const part of doc.querySelectorAll('score-partwise > part')) {
      const start = doc.createElement('print')
      start.setAttribute('new-system', 'yes')
      part.querySelectorAll(':scope > measure')[breakAt]?.prepend(start)
    }
  }
  const osmd = new OpenSheetMusicDisplay(el, {
    backend: 'svg',
    autoResize: false,
    drawTitle: false,
    drawComposer: false,
    drawLyricist: false,
    drawCredits: false,
    drawPartNames: false,
    drawPartAbbreviations: false,
    drawMeasureNumbers: true,
    drawMeasureNumbersOnlyAtSystemStart: true,
    drawMetronomeMarks: false,
    disableCursor: true,
    newSystemFromXML: !!breakAt || ((christmas || example) && el.clientWidth / zoom > 830),
    defaultColorMusic: '#19201e',
  })
  Object.assign(osmd.EngravingRules, {
    PageTopMargin: 1.9,
    PageBottomMargin: 2,
    PageLeftMargin: 1.2,
    PageRightMargin: 1.3,
    ChordSymbolTextHeight: 2.1,
    ChordSymbolYAlignment: true,
    ChordSymbolYOffset: 0.8,
    LyricsHeight: 2,
    HorizontalBetweenLyricsDistance: .55,
    LyricsXPaddingForLastNoteInMeasure: false,
    LyricsUseXPaddingForLongLyrics: true,
    MaximumLyricsElongationFactor: 4,
    LyricsXPaddingFactorForLongLyrics: 1.15,
    VerticalBetweenLyricsDistance: .68,
    MinimumDistanceBetweenSystems: 8,
    MinSkyBottomDistBetweenSystems: 5,
  })
  await osmd.load(doc)
  osmd.Zoom = zoom
  osmd.render()
  const marks: Marker[] = []
  const systems: { top: number; bottom: number }[] = []
  const anchors: {row:number;x:number}[] = []
  const scale = zoom * 10
  osmd.GraphicSheet.MeasureList.forEach((staffs, i) => {
    const rows = staffs?.filter(Boolean)
    if (!rows?.length || piece.bars[i] === undefined) return
    const y = rows[0].PositionAndShape.AbsolutePosition.y * scale
    const bottom = (rows.at(-1)!.PositionAndShape.AbsolutePosition.y + 4) * scale
    if (y !== systems.at(-1)?.top) systems.push({ top: y, bottom })
    anchors[i]={row:systems.length-1,x:rows[0].PositionAndShape.AbsolutePosition.x*10}
    const times = new Set<number>()
    for (const row of rows)
      for (const e of row.staffEntries) {
        const t = piece.bars[i] + (e.relInMeasureTimestamp?.RealValue || 0) * 4
        if (times.has(t)) continue
        times.add(t)
        marks.push({
          t,
          x: e.PositionAndShape.AbsolutePosition.x * scale,
          y: y - scale * 0.9,
          h: bottom - y + 1.8 * scale,
        })
      }
  })
  const tops = systems.map(s=>s.top)
  const svg=el.querySelector('svg')
  if(svg){
    // Mark the syllables that need a hyphen, whether or not there is room yet.
    for (const line of osmd.GraphicSheet.MusicPages.flatMap((p) => p.MusicSystems).flatMap((s) => s.StaffLines))
      for (const measure of line.Measures)
        for (const entry of measure.staffEntries)
          for (const lyric of entry.LyricsEntries) {
            const node = lyric.GraphicalLabel.SVGNode as Element | undefined
            const text = node?.matches?.('text') ? node : node?.querySelector?.('text')
            if (text && lyric.hasDashFromLyricWord()) (text as SVGTextElement).dataset.join = '1'
          }
    const offsets=spaceMusic(svg,systems,zoom,anchors,signs)
    // A long recited text squeezed into the end of a system starts a new one.
    const small = breakAt || christmas || example ? undefined
      : Array.from(svg.querySelectorAll<SVGTextElement>('.lyrics text')).find((t) => parseFloat(t.getAttribute('font-size') || '20') < 16)
    const bar = small ? anchors.findLastIndex((a) => a?.row === Number(small.dataset.row) && a.x <= Number(small.getAttribute('x'))) : 0
    if (bar > 0 && anchors[bar - 1]?.row === anchors[bar].row) {
      el.replaceChildren()
      return engrave(el, xml, piece, zoom, example, bar)
    }
    for (const mark of marks) {
      const i=tops.findIndex(y=>Math.abs(mark.y+scale*.9-y)<.01)
      mark.y+=offsets[i]||0
    }
  }
  marks.sort((a, b) => a.t - b.t)
  // How many bars each system holds, so the PDF can avoid a lonely last bar.
  const bars = systems.map((_, i) => anchors.filter((a) => a?.row === i).length)
  return { marks, systems, bars }
}

async function renderPdf(el: HTMLElement, pdf: Blob, cancelled: () => boolean, printing = false) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  pdfjs.GlobalWorkerOptions.workerSrc = worker
  const doc = await pdfjs.getDocument({ data: await pdf.arrayBuffer(), isEvalSupported: false }).promise
  try {
    if (doc.numPages > 60) throw Error('El visor admet PDF de fins a 60 pàgines. Descarrega’l per obrir-lo.')
    for (let i = 1; i <= doc.numPages && !cancelled(); i++) {
      const page = await doc.getPage(i),
        canvas = document.createElement('canvas')
      const view = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({
        scale: Math.min(printing ? 300 / 72 : 1800 / view.width, Math.sqrt(100e6 / doc.numPages / view.width / view.height)),
      })
      canvas.width = viewport.width
      canvas.height = viewport.height
      el.append(canvas)
      await page.render({ canvas, viewport }).promise
      page.cleanup()
      if (android && !printing && localStorage.getItem('cantus:crop')!=='0' && !cancelled()){
        const {x,y,w,h}=margins(canvas)
        if(w<1||h<1){
          const frame=document.createElement('div')
          frame.style.cssText='position:relative;overflow:hidden;width:100%;aspect-ratio:'+canvas.width*w/(canvas.height*h)
          canvas.replaceWith(frame)
          frame.appendChild(canvas)
          canvas.style.cssText='position:absolute;width:'+100/w+'%;height:'+100/h+'%;left:'+(-100*x/w)+'%;top:'+(-100*y/h)+'%'
        }
      }
    }
  } finally {
    await doc.destroy()
  }
}
type Props = {
  song: Song
  piece?: Piece
  zoom: number
  chords: boolean
  pos: number
  playing: boolean
  seek: (t: number) => void
}
export function Score({ song, piece, zoom, chords, pos, playing, seek }: Props) {
  const host = useRef<HTMLDivElement>(null),
    line = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0),
    [marks, setMarks] = useState<Marker[]>([])
  const [status, setStatus] = useState('Preparant la partitura…')
  useEffect(() => {
    const observer = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)))
    observer.observe(host.current!)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (!width) return
    let disposed = false
    const canvas = document.createElement('div')
    const area = host.current!
    area.replaceChildren(canvas)
    setMarks([])
    setStatus('Preparant la partitura…')
    async function run() {
      if (song.xml && piece) {
        canvas.style.width = Math.max(android ? 240 : 340, width) + 'px'
        const scale = (Math.min(1.05, Math.max(0.7, width / 900)) * zoom) / 100
        const score = await engrave(
          canvas,
          transpose(song.xml, song.shift, chords),
          piece,
          scale,
          !!song.demo,
        )
        if (!disposed) setMarks(score.marks)
      } else if (song.pdf) {
        canvas.style.width = zoom + '%'
        await renderPdf(canvas, song.pdf, () => disposed)
      }
      if (!disposed) setStatus('')
    }
    run().catch((e) => {
      if (!disposed) {
        console.error(e)
        setStatus('No s’ha pogut dibuixar la partitura. Comprova el fitxer original.')
      }
    })
    return () => {
      disposed = true
      canvas.remove()
    }
  }, [song.xml, song.pdf, song.shift, piece, zoom, chords, width])
  const marker = marks.findLast((m) => m.t <= pos + 0.001) || marks[0]
  useEffect(() => {
    if (!line.current || !playing) return
    const scroller = line.current.closest('.sheetScroll')!
    const a = scroller.getBoundingClientRect(),
      b = line.current.getBoundingClientRect()
    if (b.bottom > a.bottom - 8 || b.top < a.top + 8 || b.right > a.right || b.left < a.left)
      line.current.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
  }, [marker, playing])
  return (
    <div
      className="engraving"
      onClick={(e) => {
        if (!marks.length) return
        const rect = e.currentTarget.getBoundingClientRect(),
          x = e.clientX - rect.left,
          y = e.clientY - rect.top
        const dist = (m: Marker) => Math.abs(m.x - x) + Math.max(m.y - y, y - m.y - m.h, 0) * 5
        seek(marks.reduce((best, m) => (dist(m) < dist(best) ? m : best)).t)
      }}
    >
      <div ref={host} className="notation" />
      {status && <p className="loading">{status}</p>}
      {marker && (
        <div className="cursor" ref={line} style={{ left: marker.x, top: marker.y, height: marker.h }} />
      )}
    </div>
  )
}
// The score PDF already includes its own margins, heading and page numbers.
// Render it locally so printing works even when Firefox downloads PDF links.
export async function printScore(song: Song, chords = true) {
  const { scorePDF } = await import('./scorePDF')
  const file = await scorePDF(song, chords)
  if (android) return saveDocument(file, song.title + '.pdf', true)
  const out = document.createElement('article')
  out.id = 'printout'
  out.className = 'scorePages'
  await renderPdf(out, file, () => false, true)
  const style = document.createElement('style')
  style.textContent = '@media print { @page { size: A4; margin: 0 } }'
  out.append(style)
  const old = document.title
  const cleanup = () => {
    window.removeEventListener('afterprint', cleanup)
    out.remove()
    document.title = old
  }
  document.body.append(out)
  document.title = [song.ref, song.title].filter(Boolean).join(' - ')
  window.addEventListener('afterprint', cleanup)
  try {
    window.print()
  } catch (error) {
    cleanup()
    throw error
  }
}

// Preparar sistemes sencers perquè el navegador no talli pentagrames entre pàgines.
export async function dossier(
  title: string,
  items: { song: Song; moment: string; note: string }[],
  chords = true,
) {
  if (android) {
    const { PDFDocument } = await import('pdf-lib')
    const { scorePDF } = await import('./scorePDF')
    const book = await PDFDocument.create()
    for (const { song } of items) {
      if (!song.xml && !song.pdf) continue
      const part = await PDFDocument.load(await (await scorePDF(song, chords)).arrayBuffer())
      for (const page of await book.copyPages(part, part.getPageIndices())) book.addPage(page)
    }
    if (!book.getPageCount()) throw Error('Aquesta missa només conté àudio.')
    return saveDocument(new Blob([await book.save() as BlobPart], { type:'application/pdf' }), title + '.pdf', true)
  }
  const out = document.createElement('article')
  out.id = 'printout'
  document.body.appendChild(out)
  function label(parent: HTMLElement, tag: string, text: string) {
    const e = document.createElement(tag)
    e.textContent = text
    parent.append(e)
  }
  const old = document.title
  try {
    for (const { song, moment, note } of items) {
      const part = document.createElement('section')
      out.append(part)
      label(part, 'small', title + '   /   ' + moment)
      label(part, 'h1', song.title)
      const piece = song.xml ? readScore(song.xml) : undefined
      label(
        part,
        'p',
        [song.ref, song.author, piece && keyLabel(piece, song.shift), piece && '♩ = ' + song.bpm, note]
          .filter(Boolean)
          .join('   ·   '),
      )
      const tmp = document.createElement('div')
      part.append(tmp)
      if (song.xml && piece) {
        const { systems } = await engrave(tmp, transpose(song.xml, song.shift, chords), piece, 0.9, song.demo)
        const svg = tmp.querySelector('svg')!
        const height = svg.getBoundingClientRect().height,
          w = svg.getBoundingClientRect().width
        let start = 0
        if (systems.length && w && height) {
          systems.forEach((s, i) => {
            const next = systems[i + 1],
              end = next ? (s.bottom + next.top) / 2 : height
            if (next && (next.bottom + 60 - start) / w < 1.28) return
            const k = svg.viewBox.baseVal.width / w || 1
            const clone = svg.cloneNode(true) as SVGSVGElement
            clone.setAttribute('viewBox', '0 ' + start * k + ' ' + w * k + ' ' + (end - start) * k)
            clone.setAttribute('width', '100%')
            clone.removeAttribute('height')
            clone.style.cssText = 'display:block;width:100%;height:auto;overflow:hidden;break-inside:avoid'
            part.append(clone)
            start = end
          })
          tmp.remove()
        }
      } else if (song.pdf) await renderPdf(tmp, song.pdf, () => false)
      else label(part, 'p', 'Enregistrament d’àudio')
    }
    await document.fonts.ready
    document.title = title
    window.print()
  } finally {
    out.remove()
    document.title = old
  }
}

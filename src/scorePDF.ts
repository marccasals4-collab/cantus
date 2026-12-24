import { paginate } from './pagination'
import { PDFDocument, PageSizes, StandardFonts, degrees, rgb, type PDFPage, type PDFFont } from 'pdf-lib'
import { documentOf, readScore, transpose, type Song } from './music'
import { engrave } from './Score'
import { reflow } from './notation'

const [width, height] = PageSizes.A4
const margin = 39,
  inner = width - 2 * margin,
  bottom = height - 55
const ink = rgb(0.08, 0.22, 0.19),
  muted = rgb(0.25, 0.3, 0.28),
  gold = rgb(0.67, 0.52, 0.25),
  black = rgb(0, 0, 0)
type System = { top: number; bottom: number; nodes: SVGGraphicsElement[] }
type Layout = { systems: System[]; left: number; span: number; scale: number; ends: number[] }

function arrange(
  svg: SVGSVGElement,
  staves: { top: number; bottom: number }[],
  header: number,
  extra: number[],

): Layout {
  const systems: System[] = staves.map(() => ({ top: Infinity, bottom: -Infinity, nodes: [] }))
  let left = Infinity,
    right = -Infinity
  const boundaries = staves.slice(1).map((s, i) => (s.top + staves[i].bottom) / 2)
  // Use the actual ink bounds including lyrics, braces, ties and high chord symbols.
  for (const node of svg.querySelectorAll<SVGGraphicsElement>(
    'path,rect,text,line,circle,ellipse,polygon,polyline',
  )) {
    if (node.tagName === 'text' && node.textContent?.trim() === 'generated') continue
    const b = node.getBBox()
    if (!b.width && !b.height) continue
    const dy = Number(node.dataset.dy || 0)
    let index = Number(node.dataset.row || 0)
    while (!node.dataset.row && index < boundaries.length && b.y + b.height / 2 > boundaries[index]) index++
    const system = systems[index]
    system.nodes.push(node)
    system.top = Math.min(system.top, b.y + dy)
    system.bottom = Math.max(system.bottom, b.y + dy + b.height)
    left = Math.min(left, b.x)
    right = Math.max(right, b.x + b.width)
  }
  if (!systems.length || systems.some((s) => !s.nodes.length) || !(right > left))
    throw Error('No s’han pogut distribuir els pentagrames.')
  const sizes = systems.map((s) => s.bottom - s.top)
  const scale = Math.min(inner / (right - left), 0.58, (bottom - header) / Math.max(...sizes))
  const pages = (ratio: number) =>
    paginate(sizes.map((h) => h * ratio).concat(extra), bottom - header, bottom - 67, 14)
  const ends = pages(scale)
  // A small reduction can save a page, keeping the staff at a readable size.
  for (let i = 1; i <= 13; i++) {
    const ratio = scale * (1 - i / 100)
    if (ratio < 0.419) break
    const compact = pages(ratio)
    if (compact.length < ends.length) return { systems, left, span: right - left, scale: ratio, ends: compact }
  }
  return { systems, left, span: right - left, scale, ends }
}

export async function scorePDF(song: Song, chords = true) {
  const pdf = await PDFDocument.create()
  const [bold, regular, italic, sans] = await Promise.all(
    [
      StandardFonts.TimesRomanBold,
      StandardFonts.TimesRoman,
      StandardFonts.TimesRomanItalic,
      StandardFonts.Helvetica,
    ].map((f) => pdf.embedFont(f)),
  )
  const name = [song.ref, song.title].filter(Boolean).join(' · ')
  pdf.setTitle(name)
  pdf.setCreator('Cantus')
  if (song.author) pdf.setAuthor(song.author)
  const clean = (s: string) => s.replace(/\s+/gu, ' ').trim()
  const face = (font: PDFFont, size: number) =>
    (font === italic ? 'italic ' : '') +
    (font === bold ? 'bold ' : '') +
    size +
    'px ' +
    (font === sans ? 'Arial' : '"Times New Roman",serif')
  const ruler = document.createElement('canvas').getContext('2d')!
  function measure(font: PDFFont, text: string, size: number) {
    try {
      return font.widthOfTextAtSize(text, size)
    } catch {
      // Drawn with the browser's fonts below, so measure it with them too.
      ruler.font = face(font, 100)
      return (ruler.measureText(text).width * size) / 100
    }
  }
  // The standard PDF fonts cover Catalan. Render unsupported symbols (e.g. elisions)
  // with the browser's fonts without rasterising the rest of the system.
  async function text(
    page: PDFPage,
    value: string,
    font: PDFFont,
    size: number,
    x: number,
    y: number,
    color = black,
    limit = Infinity,
  ) {
    if (!value || !(size > 0) || !(limit > 0)) return
    const fs = Math.min(size, (size * limit) / Math.max(0.01, measure(font, value, size)))
    try {
      font.encodeText(value)
      page.drawText(value, { font, size: fs, x, y: height - y, color })
    } catch {
      const canvas = document.createElement('canvas'),
        ctx = canvas.getContext('2d')!
      const style = face(font, fs * 6)
      ctx.font = style
      canvas.width = Math.ceil(ctx.measureText(value).width + fs * 3)
      canvas.height = Math.ceil(fs * 12)
      ctx.font = style
      ctx.fillStyle =
        'rgb(' + [color.red, color.green, color.blue].map((c) => Math.round(c * 255)).join(',') + ')'
      ctx.fillText(value, fs, fs * 8)
      const image = await pdf.embedPng(canvas.toDataURL())
      page.drawImage(image, {
        x: x - fs / 6,
        y: height - y - (canvas.height - fs * 8) / 6,
        width: canvas.width / 6,
        height: canvas.height / 6,
      })
    }
  }
  const ref = clean(song.ref),
    title = clean(song.title),
    author = clean(song.author)
  const separator = margin + Math.min(126, measure(bold, ref, 20)) + 14
  const offset = ref ? separator + 15 : margin
  const available = width - margin - offset
  const titleSize = Math.max(20, Math.min(24, (24 * available) / measure(bold, title, 24)))
  const lines: string[] = []
  let line = ''
  for (const word of title.split(' ')) {
    const candidate = [line, word].filter(Boolean).join(' ')
    if (line && measure(bold, candidate, titleSize) > available + 0.01) {
      lines.push(line)
      line = word
    } else line = candidate
  }
  if (line) lines.push(line)
  const rule = 60 + 26 * (lines.length - 1) + (author ? 20 : 0) + 10
  const header = rule + 23
  const frame = async (index: number, count: number) => {
    const page = pdf.addPage(PageSizes.A4)
    const stroke = (x: number, y: number, x2: number, y2: number, thickness = 0.5, color = gold) =>
      page.drawLine({ start: { x, y: height - y }, end: { x: x2, y: height - y2 }, thickness, color })
    if (!index) {
      if (ref) {
        await text(page, ref, bold, 20, margin, 56, ink, 126)
        stroke(separator, 36, separator, rule - 11, 1.1)
      }
      for (const [i, t] of lines.entries())
        await text(page, t, bold, titleSize, offset, 56 + i * 26, ink, available)
      if (author) await text(page, author, italic, 11.5, offset, rule - 13, muted, available)
      stroke(margin, rule, width - margin, rule, 0.7)
    } else {
      await text(page, name, bold, 13, margin, 37, ink, inner)
      stroke(margin, 46, width - margin, 46)
    }
    const base = height - 27
    stroke(margin, base - 14, width - margin, base - 14, 0.4, rgb(0.72, 0.76, 0.73))
    for (let j = 0; j < 7; j++) {
      const x = margin + j * 1.95
      stroke(x, base - 10 + Math.abs(3 - j) * 1.8, x, base - Math.abs(3 - j) * 0.55, 1.2, ink)
    }
    await text(page, 'Cantus', bold, 10, margin + 17, base, ink)
    const number = index + 1 + ' / ' + count
    await text(page, number, sans, 9, width - margin - measure(sans, number, 9), base, muted)
    return page
  }
  if (song.xml) {
    const box = document.createElement('div')
    box.style.cssText =
      'position:fixed;left:-20000px;top:0;visibility:hidden;pointer-events:none;width:1100px'
    document.body.append(box)
    try {
      const piece = readScore(song.xml)
      const doc = documentOf(transpose(song.xml, song.shift, chords))
      // Long MusicXML directions are often the remaining verses. Set them in
      // columns, instead of squeezing the entire block underneath a single bar.
      const verses = new Set<string>()
      // Some editions encode every printed line as a separate direction.
      if (song.ref === 'MD 522' || song.ref === 'MD 537') {
        for (const bar of doc.querySelectorAll('measure')) {
          const lines = Array.from(bar.querySelectorAll('direction[placement="below"] direction-type > words'))
          if (lines.length < 2 || !/^2[.] /.test(lines[0].textContent?.trim() || '')) continue
          const paragraph = lines.map(n => n.textContent?.trim()).join(' ').replace(/ (?=\d+[.] )/g, '\n')
          verses.add(paragraph)
          for (const line of lines) line.closest('direction')?.remove()
        }
      }
      for (const words of doc.querySelectorAll('direction-type > words')) {
        const value = words.textContent?.trim() || ''
        if ((words.closest("direction")?.getAttribute("placement") === "below" && (value.length >= 60 || value.includes("\n") || /^\d+[.] /.test(value))) || value.length > 90 || value.split('\n').length >= 4) {
          verses.add(value)
          const parent = words.parentElement!
          words.remove()
          if (!parent.childElementCount) {
            const direction = parent.parentElement!
            parent.remove()
            if (!direction.querySelector('direction-type, sound')) direction.remove()
          }
        }
      }
      const xml = new XMLSerializer().serializeToString(doc)
      const column = (inner - 25) / 2,
        leading = 13.2,
        fs = 10.75
      const stanzas: string[][] = []
      for (const verse of verses) {
        for (const block of reflow(verse).split(/\n\s*\n|\n(?=\d+[.)]\s)/)) {
          const rows: string[] = []
          for (const sentence of block.split(/\n(?!\s)/)) {
            let running = ''
            for (const word of clean(sentence).split(' ')) {
              const trial = [running, word].filter(Boolean).join(' ')
              if (running && measure(regular, trial, fs) > column) {
                rows.push(running)
                running = word
              } else running = trial
            }
            if (running) rows.push(running)
          }
          while (rows.length) stanzas.push(rows.splice(0, 39))
        }
      }
      const amount = (group: string[][]) => group.reduce((sum, row) => sum + leading * row.length + 7, 0)
      function balance(group: string[][]) {
        let split = 1,
          best = Infinity
        for (let i = 1; i <= group.length; i++) {
          const h = Math.max(amount(group.slice(0, i)), amount(group.slice(i)))
          if (h < best) {
            best = h
            split = i
          }
        }
        return { height: best + 10, columns: [group.slice(0, split), group.slice(split)] }
      }
      const blocks: ReturnType<typeof balance>[] = []
      while (stanzas.length) {
        let count = 1
        while (count < stanzas.length && balance(stanzas.slice(0, count + 1)).height < bottom - 75) count++
        blocks.push(balance(stanzas.splice(0, count)))
      }
      const josep = xml.includes("Estrofes 1, 3, 5 i 7")
      const compose = async (w: number) => {
        const target = document.createElement('div')
        box.append(target)
        target.style.width = w + 'px'
        let score = await engrave(target, xml, piece, 1)
        // Do not leave the last bar alone in its own system.
        const [before = 0, last] = score.bars.slice(-2)
        if (!josep && last === 1 && before > 3) {
          const total = score.bars.reduce((a, b) => a + b, 0)
          target.replaceChildren()
          score = await engrave(target, xml, piece, 1, false, total - (before > 6 ? 3 : 2))
        }
        return arrange(
          target.querySelector('svg')!,
          score.systems,
          header,
          blocks.map((b) => b.height),

        )
      }
      let layout = await compose(josep ? 1300 : 1100)
      if (!josep && layout.ends.length > 1) {
        const compact = await compose(1280)
        if (compact.ends.length < layout.ends.length && compact.scale >= 0.404) layout = compact
      }
      const { scale, systems, left, span, ends } = layout
      // Enlarge evenly without moving any page turns or crowding the verses.
      // Keep at least 9 mm at each side and 14 pt between blocks.
      let k = Math.min(scale * 1.06, (width - 52) / span)
      let from = 0
      for (const [i, end] of ends.entries()) {
        const music = systems.slice(from, end).reduce((a, s) => a + s.bottom - s.top, 0)
        const verses = blocks.slice(Math.max(0, from - systems.length), Math.max(0, end - systems.length))
        const room = bottom - (i ? 67 : header) - 14 * (end - from - 1)
        if (music) k = Math.min(k, (room - verses.reduce((a, b) => a + b.height, 0)) / music)
        from = end
      }
      const musicMargin = Math.max(26, margin - (k - scale) * span / 2)
      let start = 0
      for (const [i, end] of ends.entries()) {
        const page = await frame(i, ends.length)
        const section = systems.slice(start, end)
        const extras = blocks.slice(Math.max(0, start - systems.length), Math.max(0, end - systems.length))
        let y = i ? 67 : header
        const spare =
          bottom -
          y -
          extras.reduce((a, b) => a + b.height, 0) -
          section.reduce((a, s) => a + (s.bottom - s.top) * k, 0)
        const gap = Math.min(53, spare / Math.max(1, section.length + extras.length - 1))
        const x = musicMargin - left * k
        for (const s of section) {
          for (const node of s.nodes) {
            const origin = y - s.top * k + Number(node.dataset.dy || 0) * k
            const attr = (name: string) => node.getAttribute(name) || ''
            const n = (name: string) => parseFloat(attr(name)) || 0
            if (node.tagName === 'text') {
              const font =
                attr('font-style') === 'italic' ? italic : attr('font-weight') === 'bold' ? bold : regular
              const val = node.textContent || ''
              const w = (node as SVGTextElement).getComputedTextLength() || node.getBBox().width
              await text(
                page,
                val,
                font,
                n('font-size') * (attr('font-size').endsWith('pt') ? 4/3 : 1) * k,
                x + n('x') * k,
                origin + n('y') * k,
                black,
                w * k * 1.03,
              )
              continue
            }
            const color = (s: string) =>
              s === 'none' || s === 'transparent'
                ? undefined
                : s === '#ffffff' || s === 'white'
                  ? rgb(1, 1, 1)
                  : black
            const fill = color(attr('fill')),
              border = attr('stroke') ? color(attr('stroke')) : undefined
            const sw = border ? n('stroke-width') || 1 : 0
            if (!fill && !border) continue
            if (node.tagName === 'rect') {
              page.drawRectangle({
                x: x + n('x') * k,
                y: height - origin - (n('y') + n('height')) * k,
                width: n('width') * k,
                height: n('height') * k,
                color: fill,
                borderColor: border,
                borderWidth: sw * k,
              })
            } else if (node.tagName === 'circle' || node.tagName === 'ellipse') {
              page.drawEllipse({
                x: x + n('cx') * k,
                y: height - origin - n('cy') * k,
                xScale: (n('rx') || n('r')) * k,
                yScale: (n('ry') || n('r')) * k,
                color: fill,
                borderColor: border,
                borderWidth: sw * k,
              })
            } else {
              const path =
                attr('d') ||
                (node.tagName === 'line'
                  ? 'M' + n('x1') + ' ' + n('y1') + 'L' + n('x2') + ' ' + n('y2')
                  : 'M' + attr('points') + (node.tagName === 'polygon' ? 'Z' : ''))
              page.drawSvgPath(path, {
                x: x + Number(node.dataset.dx || 0) * k,
                y: height - origin,
                scale: k,
                color: fill,
                borderColor: border,
                borderWidth: sw,
              })
            }
          }
          y += (s.bottom - s.top) * k + gap
        }
        for (const block of extras) {
          page.drawLine({
            start: { x: margin, y: height - y },
            end: { x: width - margin, y: height - y },
            color: gold,
            thickness: 0.45,
          })
          for (const [j, group] of block.columns.entries()) {
            let baseline = y + 17
            for (const rows of group) {
              for (const line of rows) {
                await text(page, line, regular, fs, margin + j * (column + 25), baseline, black, column)
                baseline += leading
              }
              baseline += 7
            }
          }
          y += block.height + gap
        }
        start = end
      }
    } finally {
      box.remove()
    }
  } else if (song.pdf) {
    const original = await PDFDocument.load(await song.pdf.arrayBuffer())
    for (const [i, src] of original.getPages().entries()) {
      const rotation = ((src.getRotation().angle % 360) + 360) % 360
      const page = await frame(i, original.getPageCount())
      if (!src.node.Contents()) continue
      const crop = src.getCropBox()
      const embed = await pdf.embedPage(src, {
        left: crop.x,
        bottom: crop.y,
        right: crop.x + crop.width,
        top: crop.y + crop.height,
      })
      const top = i ? 55 : header - 10
      const w = rotation % 180 ? embed.height : embed.width,
        h = rotation % 180 ? embed.width : embed.height
      const scale = Math.min(inner / w, (bottom - top) / h)
      const x = (width - w * scale) / 2 + (rotation >= 180 ? w * scale : 0)
      const y = height - top - (rotation === 0 || rotation === 270 ? h * scale : 0)
      page.drawPage(embed, { x, y, xScale: scale, yScale: scale, rotate: degrees(-rotation) })
    }
  } else throw Error('Aquest cant no té partitura.')
  return new Blob([(await pdf.save()) as BlobPart], { type: 'application/pdf' })
}

import { PDFDocument, PageSizes, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib'

export type SheetItem = { moment: string; title: string; ref: string; text: string }
export const sheetSizes = { Compacta: 10, Normal: 11.5, Gran: 14 }
export type SheetSize = keyof typeof sheetSizes

const [width, height] = PageSizes.A4
const margin = 42,
  gutter = 28,
  column = (width - 2 * margin - gutter) / 2,
  bottom = height - 46
const ink = rgb(0.08, 0.22, 0.19),
  muted = rgb(0.25, 0.3, 0.28),
  gold = rgb(0.67, 0.52, 0.25),
  black = rgb(0, 0, 0)

type Row = {
  text: string
  font: PDFFont
  size: number
  color: ReturnType<typeof rgb>
  indent: number
  before: number
  height: number
  /** Must stay in the same column as the next row. */
  keep: boolean
}

/** The words of the mass in two columns. A verse is never cut unless it is very long. */
export async function sheetPDF(title: string, date: string, items: SheetItem[], size: SheetSize = 'Normal') {
  const pdf = await PDFDocument.create()
  const [regular, bold, italic] = await Promise.all(
    [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold, StandardFonts.TimesRomanItalic].map((f) => pdf.embedFont(f)),
  )
  pdf.setTitle(title)
  pdf.setCreator('Cantus')
  // The standard fonts cover Catalan, Spanish and Latin. Keep the closest letter of any other text.
  const clean = (s: string) => [...s.normalize('NFC').replaceAll('ŀ', 'l·').replaceAll('Ŀ', 'L·').replace(/[\s\u00a0‿]+/gu, ' ')]
    .map((c) => {
      for (const v of [c, c.normalize('NFD').replace(/\p{M}/gu, '')])
        try { regular.encodeText(v); return v } catch { /* Try without its accent. */ }
      return ''
    }).join('').trim()
  const wrap = (text: string, font: PDFFont, fs: number, first: number, later = first) => {
    const lines: string[] = []
    let line = ''
    for (let word of clean(text).split(' ')) {
      const room = () => (lines.length ? later : first)
      if (line && font.widthOfTextAtSize(line + ' ' + word, fs) > room()) { lines.push(line); line = '' }
      // Something without spaces, such as a web address.
      while (!line && font.widthOfTextAtSize(word, fs) > room() && word.length > 1) {
        let n = word.length - 1
        while (n > 1 && font.widthOfTextAtSize(word.slice(0, n), fs) > room()) n--
        lines.push(word.slice(0, n))
        word = word.slice(n)
      }
      line = line ? line + ' ' + word : word
    }
    if (line) lines.push(line)
    return lines
  }

  const fs = sheetSizes[size]
  const rows: Row[] = []
  const add = (lines: string[], style: Partial<Row> & { font: PDFFont; size: number }, before = 0) =>
    lines.forEach((text, i) => rows.push({
      color: black, indent: 0, keep: true, ...style, text, before: i ? 0 : before, height: style.size * 1.22,
    }))
  const printed = new Map<string, string>()
  for (const item of items) {
    add([clean(item.moment).toUpperCase()], { font: bold, size: 8, color: gold }, 20)
    add(wrap([item.ref, item.title].filter(Boolean).join(' · '), bold, fs + 2.5, column),
      { font: bold, size: fs + 2.5, color: ink }, 1)
    const again = printed.get(item.text)
    if (again) {
      add(wrap('La mateixa lletra que a «' + again + '».', italic, fs, column), { font: italic, size: fs, color: muted }, 4)
      rows[rows.length - 1].keep = false
      continue
    }
    printed.set(item.text, item.moment)
    item.text.trim().split(/\n\s*\n/).forEach((stanza, i) => {
      const from = rows.length
      let all = false
      stanza.split('\n').filter((l) => l.trim()).forEach((raw, j) => {
        const sign = raw.trim().match(/^(?:\d+\. )?([TRSV])\. /)
        if (sign) all = /[TR]/.test(sign[1])
        const font = all ? bold : regular
        wrap(raw, font, fs, column, column - fs).forEach((text, k) =>
          add([text], { font, size: fs, indent: k ? fs : 0 }, !j && !k ? (i ? fs * 0.62 : 4) : 0))
      })
      const n = rows.length - from
      for (let k = from; k < rows.length; k++)
        rows[k].keep = k < rows.length - 1 && (n <= 14 || k - from < 2 || rows.length - k < 4)
    })
  }

  const top = (page: number) => (page ? margin + 6 : head)
  const heading = wrap(title, bold, 21, width - 2 * margin)
  const head = 40 + heading.length * 25 + (date ? 16 : 0) + 14
  /** Places rows from one position in two columns of a given height. */
  function fill(from: number, room: number) {
    const columns: [number, number][] = []
    let at = from
    for (let c = 0; c < 2 && at < rows.length; c++) {
      let used = 0, end = at, safe = at
      while (end < rows.length) {
        const next = rows[end].height + (end === at ? 0 : rows[end].before)
        if (used + next > room) break
        used += next
        end++
        if (!rows[end - 1].keep) safe = end
      }
      const stop = end === rows.length ? end : safe > at ? safe : Math.max(end, at + 1)
      columns.push([at, stop])
      at = stop
    }
    return { columns, at }
  }
  const pages: PDFPage[] = []
  for (let at = 0; at < rows.length || !pages.length; ) {
    const page = pdf.addPage(PageSizes.A4)
    const y0 = top(pages.length)
    if (!pages.length) {
      heading.forEach((line, i) => page.drawText(line, { x: margin, y: height - 56 - i * 25, font: bold, size: 21, color: ink }))
      if (date) page.drawText(clean(date), { x: margin, y: height - 56 - heading.length * 25 + 7, font: italic, size: 12, color: muted })
      page.drawLine({ start: { x: margin, y: height - head + 14 }, end: { x: width - margin, y: height - head + 14 }, thickness: 0.8, color: gold })
    }
    pages.push(page)
    let room = bottom - y0
    let placed = fill(at, room)
    // Leave both columns of the last page at a similar height.
    if (placed.at === rows.length)
      for (let less = room - 6; less > 60; less -= 6) {
        const shorter = fill(at, less)
        if (shorter.at < rows.length) break
        placed = shorter
        room = less
      }
    placed.columns.forEach(([from, to], c) => {
      let y = y0
      for (let i = from; i < to; i++) {
        const r = rows[i]
        y += r.height + (i === from ? 0 : r.before)
        page.drawText(r.text, {
          x: margin + c * (column + gutter) + r.indent, y: height - y + r.size * 0.22,
          font: r.font, size: r.size, color: r.color,
        })
      }
    })
    if (placed.columns.length > 1)
      page.drawLine({
        start: { x: width / 2, y: height - y0 }, end: { x: width / 2, y: height - y0 - room },
        thickness: 0.4, color: rgb(0.78, 0.8, 0.77),
      })
    at = placed.at
  }
  if (pages.length > 1)
    pages.forEach((page, i) => {
      const number = i + 1 + ' / ' + pages.length
      page.drawText(number, { x: width / 2 - regular.widthOfTextAtSize(number, 9) / 2, y: 24, font: regular, size: 9, color: muted })
    })
  return { file: new Blob([(await pdf.save()) as BlobPart], { type: 'application/pdf' }), pages: pages.length }
}

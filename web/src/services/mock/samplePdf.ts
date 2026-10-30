/**
 * A one-page PDF written by hand, so the sample report can be downloaded
 * without a library (CP-10). The real report comes from the worker with
 * ReportLab (objective 6). Text is set in Helvetica with WinAnsi encoding,
 * which carries Spanish accents, ñ, ° and ².
 */

const WIN_ANSI_EXTRA: Record<string, number> = { '–': 0x96, '—': 0x97, '“': 0x93, '”': 0x94, '·': 0xb7, '−': 0x2d }

function encode(text: string): number[] {
  return [...text].map((char) => {
    if (WIN_ANSI_EXTRA[char] !== undefined) return WIN_ANSI_EXTRA[char]
    const code = char.charCodeAt(0)
    return code < 256 ? code : 0x3f // "?" for anything WinAnsi lacks
  })
}

function escapePdf(text: string): string {
  return text.replace(/[\\()]/g, (char) => `\\${char}`)
}

export interface PdfLine {
  text: string
  size?: number
  bold?: boolean
  /** Extra space above the line, in points. */
  gap?: number
}

export function buildPdf(lines: PdfLine[]): Blob {
  const pageHeight = 842
  const left = 56
  let y = pageHeight - 64
  const content: string[] = []
  for (const line of lines) {
    const size = line.size ?? 10
    y -= (line.gap ?? 0) + size * 1.45
    if (y < 48) break
    content.push(`BT /${line.bold ? 'F2' : 'F1'} ${size} Tf ${left} ${y.toFixed(1)} Td (${escapePdf(line.text)}) Tj ET`)
  }
  const stream = content.join('\n')

  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    `<< /Length ${encode(stream).length} >>\nstream\n${stream}\nendstream`,
  ]

  const bytes: number[] = []
  const push = (text: string) => bytes.push(...encode(text))
  const offsets: number[] = []
  push('%PDF-1.4\n')
  objects.forEach((body, i) => {
    offsets.push(bytes.length)
    push(`${i + 1} 0 obj\n${body}\nendobj\n`)
  })
  const xref = bytes.length
  push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`)
  offsets.forEach((offset) => push(`${String(offset).padStart(10, '0')} 00000 n \n`))
  push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)

  return new Blob([new Uint8Array(bytes)], { type: 'application/pdf' })
}

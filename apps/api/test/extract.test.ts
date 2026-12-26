import { deflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { extractTextFromBytes, readZipEntries } from '../src/extract.ts'

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff
  for (const byte of buffer) {
    crc ^= byte
    for (let i = 0; i < 8; i += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
    }
  }
  return (crc ^ 0xffffffff) >>> 0
}

function makeZip(files: Record<string, string>): Buffer {
  const locals: Buffer[] = []
  const centrals: Buffer[] = []
  let offset = 0
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text, 'utf8')
    const nameBuf = Buffer.from(name, 'utf8')
    const crc = crc32(data)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    locals.push(local, nameBuf, data)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(data.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(nameBuf.length, 28)
    central.writeUInt32LE(offset, 42)
    centrals.push(central, nameBuf)
    offset += 30 + nameBuf.length + data.length
  }
  const centralBuf = Buffer.concat(centrals)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(Object.keys(files).length, 8)
  eocd.writeUInt16LE(Object.keys(files).length, 10)
  eocd.writeUInt32LE(centralBuf.length, 12)
  eocd.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, centralBuf, eocd])
}

function makePdf(contentStream: string, compress = false): Buffer {
  const raw = Buffer.from(contentStream, 'latin1')
  const data = compress ? deflateSync(raw) : raw
  const dict = compress
    ? `<< /Filter /FlateDecode /Length ${data.length} >>`
    : `<< /Length ${data.length} >>`
  return Buffer.concat([
    Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n2 0 obj\n', 'latin1'),
    Buffer.from(`${dict}\nstream\n`, 'latin1'),
    data,
    Buffer.from('\nendstream\nendobj\n%%EOF\n', 'latin1'),
  ])
}

describe('content text extraction', () => {
  it('indexes plain text and strips HTML scripts/tags', () => {
    expect(extractTextFromBytes(Buffer.from('Quarterly roadmap ZEBRA-QUARTZ'), 'text/plain', 'notes.txt')).toContain(
      'ZEBRA-QUARTZ',
    )
    const html = '<html><head><script>alert("no")</script><style>.x{}</style></head><body><h1>Hello &amp; welcome</h1><p>Needle body</p></body></html>'
    const text = extractTextFromBytes(Buffer.from(html), 'text/html', 'page.html')
    expect(text).toContain('Hello & welcome')
    expect(text).toContain('Needle body')
    expect(text).not.toContain('alert')
  })

  it('extracts PDF text from uncompressed and FlateDecode content streams', () => {
    const stream = 'BT /F1 12 Tf 72 720 Td (Needle in PDF content) Tj ET'
    expect(extractTextFromBytes(makePdf(stream), 'application/pdf', 'doc.pdf')).toContain('Needle in PDF content')
    const compressed = extractTextFromBytes(makePdf(stream, true), 'application/pdf', 'doc.pdf')
    expect(compressed).toContain('Needle in PDF content')
  })

  it('reads stored ZIP entries and extracts DOCX/XLSX/PPTX text', () => {
    const entries = readZipEntries(makeZip({ 'word/document.xml': '<w:document/>' }))
    expect(entries.map((entry) => entry.name)).toEqual(['word/document.xml'])

    const docx = makeZip({
      'word/document.xml':
        '<w:document><w:body><w:p><w:r><w:t>Project</w:t></w:r><w:r><w:t>Lantern</w:t></w:r></w:p><w:p><w:r><w:t>Second &amp; line</w:t></w:r></w:p></w:body></w:document>',
    })
    const docText = extractTextFromBytes(
      docx,
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'plan.docx',
    )
    expect(docText).toContain('Project Lantern')
    expect(docText).toContain('Second & line')

    const xlsx = makeZip({
      'xl/sharedStrings.xml': '<sst><si><t>Budget</t></si><si><t>Travel</t></si></sst>',
      'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row><c><is><t>Inline Cell</t></is></c></row></sheetData></worksheet>',
    })
    const sheetText = extractTextFromBytes(
      xlsx,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'sheet.xlsx',
    )
    expect(sheetText).toContain('Budget')
    expect(sheetText).toContain('Inline Cell')

    const pptx = makeZip({
      'ppt/slides/slide2.xml': '<p:sld><a:t>Second Slide</a:t></p:sld>',
      'ppt/slides/slide1.xml': '<p:sld><a:t>First Slide</a:t></p:sld>',
    })
    const slideText = extractTextFromBytes(
      pptx,
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'deck.pptx',
    )
    expect(slideText.indexOf('First Slide')).toBeLessThan(slideText.indexOf('Second Slide'))
  })

  it('returns empty text for unsupported binary content and caps huge text', () => {
    expect(extractTextFromBytes(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 3]), 'image/png', 'x.png')).toBe('')
    const huge = 'a'.repeat(300_000)
    const text = extractTextFromBytes(Buffer.from(huge), 'text/plain', 'huge.txt')
    expect(text.length).toBeLessThanOrEqual(200_000)
  })
})

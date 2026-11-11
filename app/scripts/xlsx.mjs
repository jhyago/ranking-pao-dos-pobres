// Minimal .xlsx reader (no dependencies): enough for the plain reports Kahoot exports.
// An .xlsx is a zip of XML files; we read the zip directory, inflate the parts we need
// and turn each worksheet into an array of rows (arrays of strings).
import { inflateRawSync } from 'node:zlib'

const MAX_PART_BYTES = 50 * 1024 * 1024 // refuse absurdly large parts (zip bombs)

function unzip(buf) {
  // End of central directory: signature 0x06054b50, within the last 64 KB + 22 bytes.
  let eocd = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) throw new Error('not a zip file')
  const count = buf.readUInt16LE(eocd + 10)
  let p = buf.readUInt32LE(eocd + 16)
  const files = new Map()
  for (let n = 0; n < count; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new Error('corrupt or truncated zip directory')
    const method = buf.readUInt16LE(p + 10)
    const compressed = buf.readUInt32LE(p + 20)
    const nameLen = buf.readUInt16LE(p + 28)
    const extraLen = buf.readUInt16LE(p + 30)
    const commentLen = buf.readUInt16LE(p + 32)
    const local = buf.readUInt32LE(p + 42)
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen)
    files.set(name, { method, compressed, local })
    p += 46 + nameLen + extraLen + commentLen
  }
  return (name) => {
    const f = files.get(name)
    if (!f) return null
    if (f.local + 30 > buf.length || buf.readUInt32LE(f.local) !== 0x04034b50) throw new Error(`corrupt zip entry ${name}`)
    const start = f.local + 30 + buf.readUInt16LE(f.local + 26) + buf.readUInt16LE(f.local + 28)
    const data = buf.subarray(start, start + f.compressed)
    if (f.method === 0) return data.toString('utf8')
    if (f.method === 8) return inflateRawSync(data, { maxOutputLength: MAX_PART_BYTES }).toString('utf8')
    throw new Error(`unsupported zip compression ${f.method} in ${name}`)
  }
}

const decode = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)))
    return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e.toLowerCase()]
  })

const attr = (attrs, name) => {
  const m = attrs.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))
  return m ? decode(m[1]) : null
}

// Concatenated text of the <t> runs inside an element (shared string or inline string).
const textOf = (xml) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => decode(m[1])).join('')

const columnIndex = (ref) => [...ref.match(/^[A-Z]+/)[0]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1

/** Reads an .xlsx buffer into { [sheetName]: string[][] } (empty cells are ''). */
export function readXlsx(buf) {
  const part = unzip(buf)
  const required = (name) => {
    const xml = part(name)
    if (xml === null) throw new Error(`not a spreadsheet: missing ${name}`)
    return xml
  }
  const shared = [...(part('xl/sharedStrings.xml') ?? '').matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map((m) => textOf(m[1] ?? ''))
  const rels = new Map(
    [...required('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\b([^>]*)\/?>/g)].map((m) => [attr(m[1], 'Id'), attr(m[1], 'Target')]),
  )
  const sheets = {}
  for (const [, attrs] of required('xl/workbook.xml').matchAll(/<sheet\b([^>]*)\/?>/g)) {
    const rel = rels.get(attr(attrs, 'r:id'))
    if (!rel) throw new Error(`sheet "${attr(attrs, 'name')}" has no target`)
    const target = rel.replace(/^\//, '')
    const xml = part(target.startsWith('xl/') ? target : `xl/${target}`) ?? ''
    const rows = []
    for (const [, , rowBody = ''] of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const row = []
      for (const [, cAttrs, , cBody = ''] of rowBody.matchAll(/<c\b([^>]*?)(\/>|>([\s\S]*?)<\/c>)/g)) {
        const type = attr(cAttrs, 't')
        const v = cBody.match(/<v>([\s\S]*?)<\/v>/)
        let value = ''
        if (type === 's' && v) value = shared[Number(v[1])] ?? ''
        else if (type === 'inlineStr') value = textOf(cBody)
        else if (v) value = decode(v[1])
        const ref = attr(cAttrs, 'r')
        const i = ref ? columnIndex(ref) : row.length
        while (row.length < i) row.push('')
        row[i] = value
      }
      rows.push(row)
    }
    sheets[attr(attrs, 'name')] = rows
  }
  return sheets
}

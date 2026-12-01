import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deflateRawSync } from 'node:zlib'
import { readXlsx } from './xlsx.mjs'

// Builds a minimal zip (deflated entries, no CRC check needed by the reader).
function zip(files) {
  const locals = []
  const central = []
  let offset = 0
  for (const [name, text] of Object.entries(files)) {
    const nameBuf = Buffer.from(name)
    const data = deflateRawSync(Buffer.from(text))
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(8, 8)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt16LE(nameBuf.length, 26)
    locals.push(local, nameBuf, data)
    const dir = Buffer.alloc(46)
    dir.writeUInt32LE(0x02014b50, 0)
    dir.writeUInt16LE(8, 10)
    dir.writeUInt32LE(data.length, 20)
    dir.writeUInt16LE(nameBuf.length, 28)
    dir.writeUInt32LE(offset, 42)
    central.push(dir, nameBuf)
    offset += 30 + nameBuf.length + data.length
  }
  const dirBuf = Buffer.concat(central)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(Object.keys(files).length, 10)
  eocd.writeUInt32LE(dirBuf.length, 12)
  eocd.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, dirBuf, eocd])
}

const workbook = (sheetXml, sharedXml) => zip({
  'xl/workbook.xml': '<workbook><sheets><sheet name="Final Scores" r:id="rId1"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
  'xl/worksheets/sheet1.xml': sheetXml,
  'xl/sharedStrings.xml': sharedXml,
})

test('reads shared strings, entities, numbers, gaps and empty <si/>', () => {
  const sheets = readXlsx(workbook(
    '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="n"><v>4501</v></c></row><row r="2"/></sheetData></worksheet>',
    '<sst><si><t>&lt;h1&gt;DEV_CSS/h1&gt; &amp; co</t></si><si/><si><r><t>kel</t></r><r><t>🦆</t></r></si></sst>',
  ))
  assert.deepEqual(sheets['Final Scores'], [['<h1>DEV_CSS/h1> & co', '', 'kel🦆', '4501'], []])
})

test('rejects files that are not spreadsheets', () => {
  assert.throws(() => readXlsx(Buffer.from('not a zip at all, just text')), /not a zip/)
  assert.throws(() => readXlsx(zip({ 'hello.txt': 'hi' })), /missing xl\/_rels\/workbook\.xml\.rels/)
})

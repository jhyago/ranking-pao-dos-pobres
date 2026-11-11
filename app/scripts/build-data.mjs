// Reads ../dados and writes src/data/data.json for the app:
//  - every .xlsx is an official Kahoot report (one match), used exactly as Kahoot exports it;
//  - equipes.csv maps students to teams and nicknames (headers in Portuguese: the teacher edits it).
// Full names and e-mails are never exported: only the name the student wrote in the team form.
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readXlsx } from './xlsx.mjs'
import { parseKahootReport } from './kahoot.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const dataDir = join(here, '..', '..', 'dados')
const outFile = join(here, '..', 'src', 'data', 'data.json')

// Minimal CSV parser with quote support.
function parseCsv(text) {
  const t = text.replace(/^﻿/, '')
  const rows = []
  let field = ''
  let row = []
  let quoted = false
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if (quoted) {
      if (c === '"' && t[i + 1] === '"') { field += '"'; i++ }
      else if (c === '"') quoted = false
      else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++
      row.push(field); field = ''
      if (row.some((x) => x !== '')) rows.push(row)
      row = []
    } else field += c
  }
  if (field !== '' || row.length) { row.push(field); if (row.some((x) => x !== '')) rows.push(row) }
  const [header, ...rest] = rows
  return rest.map((r) => Object.fromEntries(header.map((name, i) => [name.trim(), (r[i] ?? '').trim()])))
}

const splitList = (s) => (s ? s.split(';').map((x) => x.trim()).filter(Boolean) : [])

// Every .xlsx in dados/ is an official Kahoot report, exactly as downloaded. Order: date played, then title.
const reports = readdirSync(dataDir)
  .filter((f) => f.toLowerCase().endsWith('.xlsx') && !f.startsWith('~$'))
  .map((file) => {
    try {
      return { file, ...parseKahootReport(readXlsx(readFileSync(join(dataDir, file)))) }
    } catch (err) {
      throw new Error(`${file}: ${err.message}`)
    }
  })
  .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, 'pt', { numeric: true }))

const seen = new Map()
for (const r of reports) {
  const key = `${r.date} ${r.title}`
  if (seen.has(key)) throw new Error(`same Kahoot twice: "${seen.get(key)}" and "${r.file}"`)
  seen.set(key, r.file)
}

const shortDate = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

const matches = reports.map((r, i) => ({
  id: `${r.date}-${i + 1}`,
  date: r.date,
  label: `${shortDate(r.date)} · ${r.title}`,
  players: r.players,
}))

const teams = []
for (const r of parseCsv(readFileSync(join(dataDir, 'equipes.csv'), 'utf8'))) {
  let team = teams.find((t) => t.id === r.equipe_id)
  if (!team) { team = { id: r.equipe_id, name: r.equipe, members: [] }; teams.push(team) }
  team.members.push({
    name: r.membro,
    confirmed: splitList(r.apelidos_confirmados),
    guesses: splitList(r.apelidos_sugeridos_a_confirmar),
  })
}

mkdirSync(dirname(outFile), { recursive: true })
writeFileSync(outFile, JSON.stringify({ matches, teams }, null, 2))
console.log(`data.json: ${matches.length} matches, ${teams.length} teams`)

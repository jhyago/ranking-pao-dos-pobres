// Turns the sheets of an official Kahoot report (.xlsx) into one match for the app.
// Pure function, covered by kahoot.test.mjs.

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 }

/** "7 Oct 2026" -> "2026-10-07" */
export function parsePlayedOn(text) {
  const m = String(text).trim().match(/^(\d{1,2}) ([A-Za-z]{3})[a-z]* (\d{4})$/)
  const month = m && MONTHS[m[2].toLowerCase()]
  if (!month) throw new Error(`unexpected "Played on" date: ${text}`)
  return `${m[3]}-${String(month).padStart(2, '0')}-${m[1].padStart(2, '0')}`
}

function headerRow(rows, first, sheet) {
  const i = rows.findIndex((r) => r[0] === first)
  if (i < 0) throw new Error(`"${sheet}" has no header row starting with "${first}"`)
  return i
}

function columns(header, names, sheet) {
  return names.map((name) => {
    const i = header.findIndex((h) => h === name || h.startsWith(`${name} (`))
    if (i < 0) throw new Error(`"${sheet}" has no "${name}" column (report layout changed?)`)
    return i
  })
}

/**
 * sheets: { [name]: string[][] } as returned by readXlsx.
 * Returns { title, date, players: [{ nickname, score, correctPct }] }.
 * Players who left every question unanswered ("Missing") are dropped: they joined but did not play.
 */
export function parseKahootReport(sheets) {
  const overview = sheets['Overview']
  const finals = sheets['Final Scores']
  const raw = sheets['Raw Report Data']
  if (!overview || !finals || !raw) throw new Error('not a Kahoot report (missing Overview, Final Scores or Raw Report Data)')

  const title = (overview[0]?.[0] ?? '').trim()
  if (!title) throw new Error('"Overview" has no title in its first cell')
  const playedOn = overview.find((r) => r[0] === 'Played on')
  if (!playedOn) throw new Error('Kahoot report without "Played on"')

  const rh = headerRow(raw, 'Question Number', 'Raw Report Data')
  const [playerCol, statusCol] = columns(raw[rh], ['Player', 'Answer Status'], 'Raw Report Data')
  const answered = new Set(
    raw.slice(rh + 1).filter((r) => r[statusCol] && r[statusCol] !== 'Missing').map((r) => r[playerCol]),
  )

  const fh = headerRow(finals, 'Rank', 'Final Scores')
  const [nickCol, scoreCol, okCol, badCol] = columns(
    finals[fh], ['Player', 'Total score', 'Correct Answers', 'Incorrect Answers'], 'Final Scores',
  )
  const listed = finals.slice(fh + 1).filter((r) => r[nickCol])
  const players = listed
    .filter((r) => answered.has(r[nickCol]))
    .map((r) => {
      const correct = Number(r[okCol]) || 0
      const total = correct + (Number(r[badCol]) || 0)
      return {
        nickname: r[nickCol].trim(),
        score: Number(r[scoreCol]) || 0,
        correctPct: total ? Math.round((correct / total) * 100) : 0,
      }
    })
  // Guard against a silent empty match (e.g. a status value Kahoot renamed): someone always answers.
  if (listed.length && !players.length) throw new Error('no player answered any question (report layout changed?)')

  return { title, date: parsePlayedOn(playedOn[1]), players }
}

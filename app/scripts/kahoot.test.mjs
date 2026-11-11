import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseKahootReport, parsePlayedOn } from './kahoot.mjs'

const RAW_HEADER = ['Question Number', 'Question', 'Player', 'Answer', 'Answer Status']

function report({ finals, raw }) {
  return {
    Overview: [['Aula 1 - Quizz 1'], ['Played on', '7 Oct 2026'], ['Hosted by', 'someone']],
    'Final Scores': [['Aula 1 - Quizz 1'], ['Final Scores'], ['Rank', 'Player', 'Total score (points)', 'Correct Answers', 'Incorrect Answers'], ...finals],
    'Raw Report Data': [RAW_HEADER, ...raw.map(([q, player, status]) => [q, '', player, '', status])],
  }
}

test('parses title, date and final scores', () => {
  const m = parseKahootReport(report({
    finals: [['1', 'ana', '900', '2', '1'], ['2', '<b>x</b>', '400', '1', '2']],
    raw: [['1', 'ana', 'Correct'], ['1', '<b>x</b>', 'Incorrect'], ['2', '<b>x</b>', 'Correct']],
  }))
  assert.equal(m.title, 'Aula 1 - Quizz 1')
  assert.equal(m.date, '2026-10-07')
  assert.deepEqual(m.players, [
    { nickname: 'ana', score: 900, correctPct: 67 },
    { nickname: '<b>x</b>', score: 400, correctPct: 33 },
  ])
})

test('drops players who answered no question, keeps those who answered and got 0', () => {
  const m = parseKahootReport(report({
    finals: [['1', 'ana', '900', '1', '1'], ['2', 'wrong', '0', '0', '2'], ['3', 'ghost', '0', '0', '2']],
    raw: [
      ['1', 'ana', 'Correct'], ['2', 'ana', 'Missing'],
      ['1', 'wrong', 'Incorrect'], ['2', 'wrong', 'Missing'],
      ['1', 'ghost', 'Missing'], ['2', 'ghost', 'Missing'],
    ],
  }))
  assert.deepEqual(m.players.map((p) => p.nickname), ['ana', 'wrong'])
})

test('fails loudly when the report layout changes instead of dropping everyone', () => {
  const r = report({ finals: [['1', 'ana', '900', '1', '0']], raw: [['1', 'ana', 'Correct']] })
  r['Raw Report Data'][0] = ['Question Number', 'Question', 'Player', 'Answer', 'Status da resposta']
  assert.throws(() => parseKahootReport(r), /Answer Status/)
  // A scored player marked "Missing" everywhere means the status column no longer means what we expect.
  const r2 = report({ finals: [['1', 'ana', '900', '1', '0']], raw: [['1', 'ana', 'Missing']] })
  assert.throws(() => parseKahootReport(r2), /no player answered/)
})

test('parsePlayedOn rejects unexpected formats', () => {
  assert.equal(parsePlayedOn('17 Nov 2026'), '2026-11-17')
  assert.throws(() => parsePlayedOn('2026-11-17'))
})

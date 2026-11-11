# Ranking Pão dos Pobres

Ranking of a class's Kahoot quizzes: a team ranking (fair across team sizes and absences) and an individual overall ranking, shown in a small React app.

## Layout

- `dados/` — all source data, in one folder. Headers stay in Portuguese.
  - `*.xlsx` — official Kahoot reports, one match per file, exactly as downloaded from Kahoot (never edited by hand). Label = "dd/mm · <Kahoot title>"; matches are ordered by the "Played on" date, then title.
  - `equipes.csv` — one row per student: team, name, `apelidos_confirmados`, `apelidos_sugeridos_a_confirmar` (`;`-separated).
  - `equipes-formulario-original.csv` — raw Google Forms export. Do not edit.
- `app/` — React + Vite frontend.
  - `scripts/build-data.mjs` — turns `dados/*.xlsx` + `equipes.csv` into `src/data/data.json` (generated, git-ignored). Runs before `dev` and `build`.
  - `scripts/xlsx.mjs` (dependency-free .xlsx reader) and `scripts/kahoot.mjs` (Kahoot report → match, covered by `kahoot.test.mjs`).
  - `src/lib/ranking.js` — all ranking rules. Pure functions, covered by `ranking.test.js`.
  - `src/views/` — `TeamsView`, `OverallView`, `RulesView`.

## Commands (run inside `app/`)

```
npm run dev     # data + dev server on http://localhost:5173
npm test        # node:test, ranking rules + Kahoot report parsing
npm run build   # data + production build in dist/
```

Always run `npm test` and `npm run build` after changing code.

## Conventions

- **Code in English** (identifiers, comments, file names, tests). **UI text in Brazilian Portuguese** (the audience is the students). Talk to the user in Portuguese.
- Match the existing style: function components, no extra libraries unless clearly needed, plain CSS with tokens in `:root` and a dark-mode override.
- Keep the UI usable on phones (16px gutters, no horizontal scroll) and accessible (labels, `aria-*`, focus styles).

## Ranking rules (decided with the teacher — do not change without asking)

1. Each score is normalized to % of the match winner's score.
2. A team's score in a match = mean of the members who played, only if at least 2 played (`MIN_PRESENT`).
3. A team's final score = mean over the matches in which it scored.
4. Same person with two accounts in one match: only the best counts.
5. Overall ranking = sum of raw Kahoot points (no normalization).
6. A nickname not mapped to anyone is "sem dono" (some student of the class, we just do not know who; not necessarily new): shown alone in the overall ranking, never counted for a team.
7. Guessed nicknames only count when the "Previsão" toggle is on (off by default).
8. A player who answered no question (every answer "Missing" in the report) did not play and is dropped. Answered and got everything wrong = played, with 0 points. Applied in `scripts/kahoot.mjs`.

If the rules change, update `ranking.js` (or `kahoot.mjs` for rule 8), its tests and `RulesView.jsx` together.

## Data and privacy

- Students are likely minors. Never put e-mails or full names in the app, the generated JSON or commits. Only the `membro` column is exported.
- Nickname → student mapping is confirmed by the teacher. Never move a nickname to `apelidos_confirmados` on your own guess; propose it and ask.
- Aula 4 had no quiz. There are 20 matches (10 dates) as of 2026-12-01.

## Review

Use the `code-reviewer` agent (`.claude/agents/code-reviewer.md`) before considering a change done.

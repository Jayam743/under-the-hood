# Decision log

Append-only. Each entry: decision, why, what we rejected.

## 2026-12-12: Foundations

| # | Decision | Why | Rejected |
|---|---|---|---|
| 1 | **Name: under-the-hood** | "How systems actually work"; fits the URL-flow origin. | teachback, first-principles |
| 2 | **Vite + React + TS + Tailwind PWA** | Installs to the home screen, no app store, fastest iteration, free hosting. | Next.js (server not needed), Expo (build/store friction) |
| 3 | **FSRS via `ts-fsrs`** | Beats SM-2 on the open-spaced-repetition benchmark; MIT, maintained. Node 26 locally satisfies v6. | SM-2 |
| 4 | **Grading: rubric matcher → user confirms → optional AI (v2)** | Free, offline, deterministic, and keeps the human as judge. AI (Claude Haiku 5.5, ~$0.0003/answer, bring your own key) is added later for follow-up questions. | AI-only from day 1 (needs a server and a key) |
| 5 | **Progress on the device first** | Zero backend for v1. Sync and accounts come later, together with the friends streak competition. | Backend from day 1 |
| 6 | **Content as files in `content/`** | Topics added by PR; diff-reviewable for accuracy; sources cited per concept. | CMS, database |
| 7 | **Public, MIT, from day one** | Open source is a goal; build in the open. | Private until v1 |

## Landscape (research, 2026-12-12)

Closest: Brilliant, Sololearn, Exponent, Educative/Grokking (closed, $120–250/yr); Feynman-style AI apps (general, not CS-interview); recallmd, interview-flashcard (OSS, no gamification/grading).
**Our gap:** teach-it-back graded against curated CS key points + short follow-up chains on a spaced-repetition schedule + a prerequisite concept graph + step-ordering drills, all free and open source.

## 2026-12-12: Visual direction

| # | Decision | Why | Rejected |
|---|---|---|---|
| 8 | **Direction: Hum** (card stock that presses down: warm paper, bright yellow/mint/red tiles, chunky 0-blur bottom shadows, Fredoka, a winding track path). Preview kept in `docs/design/directions-preview.html`. | Friendly and game-like, fits a daily streak habit. The user picked it from three previewed directions. | Wayfind (editorial/quiet), Vantage (dark instrument) |
| 9 | **Interaction set for v1 UI**: swipeable question-card carousel, up-next concept carousel, tap-to-order step tiles, streak calendar strip. Kept straightforward, no gimmicks. | Requested by the user alongside the direction pick. | Heavier gamification (XP shop, leagues) until accounts exist |

# Season Statistics & Awards Engine

The Season Hub keeps schedule, lineup readiness and standings and adds statistics,
award races, historical rankings and final award winners. Statistics include all
league teams. Exhibition games never contribute.

## Data and updates

Apply migration `0029_season-statistics` using the existing migration runner before
starting the updated server. No production database migration is performed by the
implementation or tests.

Completed `my_league_games.result` box scores are the source of truth. At every
final buzzer the existing league/game transaction saves one versioned ranking
snapshot in `my_league_rankings`. League row locking serializes completion, profile
edits and backfill. Unique league/game numbers prevent duplicate history. If saving
rankings fails, the game completion rolls back too. Retrying a completed game never
counts it again. Final winners are part of the final immutable snapshot.

The first statistics request for an older season backfills missing snapshots from
its saved box scores. Later requests and game completions read only the required
snapshot documents, plus history game numbers. History is scoped to each existing
league season: the current app stores a season as one league schedule, rather than
reusing one league ID for multiple seasons.

## Rules (engine version 1)

All scoring averages use actual appearances with positive minutes. Shooting
percentages use cumulative makes divided by attempts; zero attempts display as
unavailable. Zero-minute players remain searchable but do not gain appearances.
All player leaderboards support search, every displayed column can be sorted, and
users can switch between totals and per-game averages. Top-five category leaders
and award candidates apply eligibility, while the full player table includes all
players without qualification filters.

Leader and award eligibility: at least 70% of the team's completed games (rounded
up), at least one appearance and 10 minutes per appearance. Shooting leaders also
need attempts per team game: 5 FGA, 2 three-point attempts, or 2 FTA. Attendance
scales to short schedules. Awards are provisional until every scheduled game ends.
Ties break by player UUID to keep retries deterministic. These are GameOver rules,
not a claim to reproduce official real-world award voting.

Per-game performance score:
`PTS + 1.2 REB + 1.5 AST + 2 STL + 2 BLK - 1.5 TO`.

- MVP: performance + 10 × wins in appearances / appearances.
- DPOY: 3 STL + 3 BLK + 0.8 REB + 2 × win rate.
- Sixth Man: MVP scoring, with more bench appearances than starts. Starts come
  from the first five slots of the saved tip-off lineup, never a later lineup edit.
- ROY: MVP scoring, with confirmed zero prior years of experience.
- MIP: positive change in performance from previous-season per-game averages;
  requires at least one prior year of experience and at least five previous games.
- Scoring Champion: points per game.

Missing rookie or prior-season data never implies eligibility. The league owner
can supply profiles through the preseason UI before the first tip-off. These
profiles lock once any game is live or completed. Existing seasons without those
profiles still have other awards; ROY/MIP show no eligible candidates.

Rank movement compares each top-five/top-ten list with the previous completed
game's list. Positive movement means a higher rank; an absent prior entry shows
“New”. A final award with no eligible candidates has no winner. Historical views
retain the names, teams, scores, eligibility results and winners saved at that time.

## API

All endpoints inherit season authentication and league membership checks.
Profile writes additionally require league ownership (or admin authorization).

- `GET /api/v1/myleague/:id/season/statistics`
- `GET /api/v1/myleague/:id/season/statistics?throughGame=1`
- `GET /api/v1/myleague/:id/season/award-profiles`
- `PUT /api/v1/myleague/:id/season/award-profiles/:playerId`
  with `{ experience: number | null, previous: null | { games, points, rebounds,
  assists, steals, blocks, turnovers } }`. Previous values are per-game averages;
  experience and games are integers. Unknown history can be cleared with null.

The latest Season Hub rankings refresh on focus and every 30 seconds. The backend
writes immediately at completion; polling retains search and sort state. Historical
views stay fixed until the user selects another snapshot.

## Verification

Use the pinned Node 24.2.0 runtime. Backend checks: `npm run build`,
`npm run test:unit`, and `npm run test:postgres`. The PostgreSQL runner creates and
removes its own disposable Docker database. Never run destructive tests against
configured development or production databases.

The sibling client supports `npm run build`, `npm run lint`, `npm run test:unit`
and `npm run test:e2e`. Its end-to-end runner creates another isolated database and
runs the actual frontend/backend flow, including mobile overflow checks and season
awards screenshots. No deploy is part of these commands.

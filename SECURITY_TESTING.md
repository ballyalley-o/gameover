# GameOver verification

Use Node 24.2.0 (`nvm use`). The client and backend declare the same supported major.

## Isolated security tests

`npm test` and `npm run test:watch` run isolated regression tests with mocked persistence. They do not access a database. HTTP tests open temporary local listeners.

## Disposable PostgreSQL tests

Run `npm run test:postgres` with Docker running. The runner creates a uniquely named PostgreSQL 16 container, database, password and loopback port for each run. It mounts database storage in tmpfs, mounts no host data, applies the complete saved migration history, runs the real services against PostgreSQL, and removes its own container in a finally block. It does not use a URL from .env or reuse an existing database. PostgreSQL's image must be cached or Docker will download it.

The suite covers league creation/draft rollback, concurrent and repeated drafts, membership capacity at acceptance and capacity reduction, competing team selections, database uniqueness, cross-league foreign keys and query scoping, real private-league membership checks, repeated trades, simultaneous exception spending, hard caps, trade rollback, single-refund history resets, migration replay and checksum checks. Only the runtime adapter bypasses application/AWS startup; persistence, Drizzle, SQL constraints, locks and domain services are real.

`App.createApp()` builds Express without listening or checking DB health. Feed credentials are now resolved lazily only on a feed request, so normal authentication/league startup does not contact AWS. Database tests use a real DB adapter, and the client browser suite also boots the full Express app against disposable PostgreSQL.

## Legacy integration tests

`npm run test:integration` is a separate legacy suite. Setup requires NODE_ENV=test, an explicit TEST_DATABASE_URL, GAMEOVER_TEST_DB_RESET=allow and database name gameover_test or gameover_test_<suffix>. These suites delete users in the selected disposable database. They were not run in this pass. Use the automatic PostgreSQL runner above for integrity checks.

## Build and migrations

`npm run build` compiles the backend. `npm run db:migrate` first builds, then migrates only the database explicitly selected by DB_URI; the migration CLI does not load .env. Do not run it against an existing database until the changes and preflight results are reviewed.

The repository's older enum migration adds a value used by a later migration. PostgreSQL requires an intervening commit. The migration runner therefore commits each saved migration separately, records the usual Drizzle migration ledger, verifies existing checksums, and holds a migration advisory lock. Earlier successful migrations stay committed if a later migration fails; the failing migration and its ledger entry roll back together. Historical SQL files were not edited.

Migration 0022 adds one-owner-per-league team uniqueness and composite foreign keys ensuring that a roster, its team and its player belong to the same league. Before applying it to existing data, review the SELECT-only checks in cli/league-integrity-preflight.sql. Resolve returned conflicts deliberately; the migration does not silently delete or reassign data. The migration was applied only inside disposable test databases in this pass.

## Access policy

User management and shared base-NBA trade/simulation/lineup operations require an administrator. Profile updates accept only profile fields; generic password and privilege changes are rejected. League snapshot reads require an accepted membership, ownership or administrator role. Draft/update requires target-league ownership or administrator role.

Membership acceptance, team selection, draft planning/writes and capacity changes serialize on the target league. Database uniqueness also protects one team per member from other writers. Trades lock the involved teams and rosters and recompute the preview inside the write transaction. A shared transaction advisory lock serializes trade execution with history reversal to prevent duplicate refunds. This conservatively serializes the shared NBA trade ledger; parallel independent-league trade processing is separate future work.

## Remaining verification

Existing database compatibility/preflight and actual migration deployment remain unverified. Provider configuration/sync, frontend API integration, full browser/device review and deployed connectivity remain separate tasks.

## Account-to-roster browser flow

The client npm run test:e2e runner creates a separate disposable PostgreSQL instance and runs full browser/HTTP tests. Its guarded backend fixture server is cli/serve-test-flow.mjs; it requires an explicit test flag, a loopback PostgreSQL URL and a generated gameover_test_<hex> database name. It never seeds the application database. See the client FRONTEND_FLOW.md for local API/proxy configuration and test commands.

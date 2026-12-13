# GameOver verification

Use the pinned Node 24.2.0 runtime (`nvm use`). Both package manifests declare the same supported major.

`npm test` and `npm run test:watch` run only isolated regression tests. Persistence is mocked; these tests do not read or mutate a database. HTTP tests open temporary local listeners.

`npm run build` compiles the backend. The application factory `App.createApp()` builds Express middleware/routes without opening an HTTP listener or checking database health. Importing the existing configuration/route graph still initializes AWS feed configuration, so isolated tests mock that boundary. Provider configuration needs a separate follow-up.

Legacy database integration tests run only through `npm run test:integration`. They remain destructive within the selected disposable test database. The setup refuses to proceed unless NODE_ENV is test, TEST_DATABASE_URL is explicitly provided, GAMEOVER_TEST_DB_RESET is allow, and the database name is gameover_test or gameover_test_<suffix>. It does not load .env. Use a disposable database with least-privilege credentials; never point it at existing application data. Integration tests have not been run during this change.

User management endpoints and shared NBA trade/simulation/lineup operations require an administrator. Member-facing profile updates accept only profile fields. Password changes require a separate deliberate flow and are rejected by generic updates. League snapshot reads require an accepted membership, league ownership or administrator role. Draft/update requires target-league ownership or administrator role.

No database migration is included. Remaining work includes real-database rollback/concurrency tests, membership-capacity and single-team uniqueness enforcement, trade revalidation under concurrency, provider configuration/synchronization, frontend API integration, browser review and deployment verification.

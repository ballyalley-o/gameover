// Integration tests must explicitly target a disposable database; never load .env here.
const raw = process.env.TEST_DATABASE_URL
if (process.env.NODE_ENV !== 'test' || process.env.GAMEOVER_TEST_DB_RESET !== 'allow' || !raw) {
  throw new Error('Integration tests require NODE_ENV=test, TEST_DATABASE_URL and GAMEOVER_TEST_DB_RESET=allow')
}
const target = new URL(raw)
const database = decodeURIComponent(target.pathname.slice(1))
if (!/^gameover_test(?:_[a-z0-9_]+)?$/.test(database)) {
  throw new Error('Refusing tests: database name must be gameover_test or gameover_test_<suffix>')
}
process.env.DB_PROTOCOL = target.protocol.slice(0, -1)
process.env.DB_USER = decodeURIComponent(target.username)
process.env.DB_PASSWORD = decodeURIComponent(target.password)
process.env.DB_HOST = target.host
process.env.DB_NAME = database
process.env.DB_URI = raw
process.env.JWT_SECRET = 'gameover-disposable-test-secret'
process.env.COOKIE_NAME = 'token'

/// <reference types="jest" />
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'

const code = ts.transpileModule(readFileSync(resolve(__dirname, '../../../jest.setup.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
const run = (env: Record<string, string>) => { runInNewContext(code, { process: { env }, URL }); return env }
it('refuses default, production-named and unconfirmed integration databases', () => {
  expect(() => run({ NODE_ENV: 'test' })).toThrow()
  expect(() => run({ NODE_ENV: 'test', TEST_DATABASE_URL: 'postgres://test:test@localhost/gameover', GAMEOVER_TEST_DB_RESET: 'allow' })).toThrow()
  expect(() => run({ NODE_ENV: 'test', TEST_DATABASE_URL: 'postgres://test:test@localhost/gameover_test' })).toThrow()
})
it('overrides inherited database settings only for an explicitly selected disposable test database', () => {
  const env = run({ NODE_ENV: 'test', DB_URI: 'postgres://existing/database', TEST_DATABASE_URL: 'postgres://test:test@localhost:5433/gameover_test_security', GAMEOVER_TEST_DB_RESET: 'allow' })
  expect(env.DB_URI).toBe(env.TEST_DATABASE_URL)
  expect(env.DB_NAME).toBe('gameover_test_security')
  expect(env.DB_HOST).toBe('localhost:5433')
})

import { spawnSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const id = randomBytes(8).toString('hex')
const name = `gameover-test-${id}`
const database = `gameover_test_${id}`
const password = randomBytes(24).toString('hex')
let created = false
const docker = (args, options = {}) => {
  const result = spawnSync('docker', args, { encoding: 'utf8', ...options })
  if (result.error || result.status !== 0) throw new Error(`Docker ${args[0]} failed: ${result.error?.message || result.stderr.trim()}`)
  return result.stdout.trim()
}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
let child
let interrupted = false
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { interrupted = true; child?.kill(signal) })
try {
  docker(['info', '--format', '{{.ServerVersion}}'])
  // No volume or host data mount; the runner always creates its own fresh container.
  docker(['run', '--detach', '--rm', '--name', name, '--label', 'gameover.disposable-test=true',
    '--publish', '127.0.0.1::5432', '--tmpfs', '/var/lib/postgresql/data:rw', '--env', 'POSTGRES_USER=gameover_test', '--env', `POSTGRES_DB=${database}`,
    '--env', 'POSTGRES_PASSWORD', 'postgres:16'], { env: { ...process.env, POSTGRES_PASSWORD: password } })
  created = true
  const port = docker(['port', name, '5432/tcp']).split(':').at(-1)
  let ready = false
  for (let attempt = 0; attempt < 100; attempt++) {
    if (interrupted) throw new Error('Test run interrupted')
    const probe = spawnSync('docker', ['exec', name, 'pg_isready', '-U', 'gameover_test', '-d', database], { stdio: 'ignore' })
    if (probe.status === 0) { ready = true; break }
    await wait(250)
  }
  if (!ready) throw new Error('Disposable PostgreSQL did not become ready')
  console.log('Running real PostgreSQL integrity tests in a newly created disposable container.')
  const code = await new Promise((resolve, reject) => {
    child = spawn(process.execPath, ['node_modules/jest/bin/jest.js', '--config', 'jest.postgres.config.cjs', '--runInBand'], {
      cwd: root, stdio: 'inherit', env: { ...process.env, NODE_ENV: 'test', GAMEOVER_TEST_DB_RESET: 'allow',
        TEST_DATABASE_URL: `postgresql://gameover_test:${password}@127.0.0.1:${port}/${database}` }
    })
    child.once('error', reject)
    child.once('exit', code => resolve(code ?? 1))
  })
  process.exitCode = code
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  if (created) {
    // Remove exactly this invocation's container; no other Docker resources are touched.
    docker(['rm', '--force', '--volumes', name])
    console.log('Removed the disposable PostgreSQL container and its test data.')
  }
}

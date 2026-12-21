import { Pool } from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migratePostgres } from '../dist/db/migrate.js'
import * as schema from '../dist/db/schema.js'
import { fileURLToPath } from 'node:url'

const target = new URL(process.env.DB_URI || 'http://invalid')
if (!['postgres:', 'postgresql:'].includes(target.protocol) || process.env.NODE_ENV !== 'test' || process.env.GAMEOVER_FLOW_TEST !== 'allow' || !/^gameover_test_[a-f0-9]+$/.test(target.pathname.slice(1)) || target.hostname !== '127.0.0.1') {
  throw new Error('Browser fixture server requires the automatically created disposable database')
}
const pool = new Pool({ connectionString: target.href })
await migratePostgres(pool, fileURLToPath(new URL('../drizzle/', import.meta.url)))
const db = drizzle(pool)
await db.insert(schema.teams).values([
  { teamId: 'fixture-sharks', key: 'SHK', city: 'Harbor', name: 'Sharks', headcoach: 'Fixture coach' },
  { teamId: 'fixture-rangers', key: 'RNG', city: 'North', name: 'Rangers', headcoach: 'Fixture coach' },
])
await db.insert(schema.players).values(Array.from({ length: 24 }, (_, index) => ({
  playerId: `fixture-${index}`, firstname: `Player ${String(index + 1).padStart(2, '0')}`, lastname: 'Fixture',
  positions: ['PG', 'SG', 'SF', 'PF', 'C'], overall: 70 + index % 20, offense: 72 + index % 15, defense: 65 + index % 20, passing: 60 + index % 25, rebounding: 68 + index % 18, stamina: 80, iq: 75, heightInches: 78, weightLbs: 220,
})))
// Full real Express app, routes, auth and services. No request/persistence mocks.
const { default: App } = await import('../dist/config/server.config.js')
const { pool: applicationPool } = await import('../dist/config/db.config.js')
const server = App.createApp().listen(Number(process.env.PORT), '127.0.0.1', () => process.send?.({ ready: true }))
server.on('error', error => { console.error(error.message); process.exit(1) })
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => {
  server.close(() => { void Promise.all([pool.end(), applicationPool.end()]).finally(() => process.exit(0)) })
})

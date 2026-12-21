import { Pool } from 'pg'
import { fileURLToPath } from 'node:url'
import { migratePostgres } from '../dist/db/migrate.js'

// Deliberately require explicit environment configuration; do not load application .env files.
if (!process.env.DB_URI) throw new Error('Set DB_URI explicitly before running migrations')
const pool = new Pool({ connectionString: process.env.DB_URI })
try {
  await migratePostgres(pool, fileURLToPath(new URL('../drizzle/', import.meta.url)))
  console.log('PostgreSQL migrations completed.')
} finally {
  await pool.end()
}

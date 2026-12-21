import type { Pool } from 'pg'
import { readMigrationFiles } from 'drizzle-orm/migrator'

/** Commit each historical migration before the next can use newly added enum values. */
export const migratePostgres = async (pool: Pool, migrationsFolder: string) => {
  const migrations = readMigrationFiles({ migrationsFolder })
  const client = await pool.connect()
  let locked = false
  try {
    await client.query('SELECT pg_advisory_lock(71024292)')
    locked = true
    await client.query('CREATE SCHEMA IF NOT EXISTS drizzle')
    await client.query('CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint)')
    const existing = await client.query('SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at')
    const applied = new Map(existing.rows.map(row => [Number(row.created_at), row.hash]))
    for (const migration of migrations) {
      if (applied.has(migration.folderMillis)) {
        if (applied.get(migration.folderMillis) !== migration.hash) throw new Error('Applied migration checksum differs from the saved SQL; review migration history before proceeding')
        continue
      }
      await client.query('BEGIN')
      try {
        for (const statement of migration.sql) {
          if (statement.trim()) await client.query(statement)
        }
        await client.query('INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ($1, $2)', [migration.hash, migration.folderMillis])
        await client.query('COMMIT')
      } catch (error) {
        await client.query('ROLLBACK')
        throw error
      }
    }
  } finally {
    try { if (locked) await client.query('SELECT pg_advisory_unlock(71024292)') } finally { client.release() }
  }
}

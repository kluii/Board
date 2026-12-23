import { migrate } from 'drizzle-orm/postgres-js/migrator'
import { db, sql } from './index'

/**
 * Run all pending Drizzle migrations from the `drizzle/` directory.
 *
 * Designed to be executed at container startup (see `docker/entrypoint.sh`)
 * before the app begins serving traffic. Safe to run concurrently — Drizzle
 * tracks applied migrations in the `__drizzle_migrations` table.
 *
 * Usage:
 *   tsx src/db/migrate.ts
 *   # or via npm script:
 *   npm run db:migrate
 */
async function runMigrations(): Promise<void> {
  console.log('[db] Running migrations from ./drizzle ...')
  await migrate(db, { migrationsFolder: './drizzle' })
  console.log('[db] Migrations complete.')
  await sql.end({ timeout: 5 })
}

runMigrations().catch((err) => {
  console.error('[db] Migration failed:', err)
  process.exit(1)
})

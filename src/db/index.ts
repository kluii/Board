import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from './schema'

/**
 * Database connection URL. Falls back to a local default for development.
 * In production this is always provided via the `DATABASE_URL` env var.
 */
const DATABASE_URL =
  process.env.DATABASE_URL ??
  'postgres://postgres:postgres@localhost:5432/klui_board'

/**
 * Raw postgres.js client. Used for LISTEN/NOTIFY in `src/lib/events.ts`
 * and for running migrations in `src/db/migrate.ts`.
 */
export const sql = postgres(DATABASE_URL, { max: 10 })

/**
 * Drizzle ORM instance bound to the full schema.
 * Use this for all typed queries throughout the app.
 *
 * @example
 *   import { db } from '~/db'
 *   const allBoards = await db.select().from(schema.boards)
 */
export const db = drizzle(sql, { schema })

export { schema }

import { betterAuth, APIError } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { tanstackStartCookies } from 'better-auth/tanstack-start'
import { apiKey } from '@better-auth/api-key'
import { eq, sql as drizzleSql } from 'drizzle-orm'
import { db } from '~/db'
import * as schema from '~/db/schema'
import { assertPassword } from '~/lib/password'

/**
 * Runtime feature flags read from the environment.
 */

/** When 'false', new signups are rejected once at least one user exists. */
const ALLOW_SIGNUP = process.env.ALLOW_SIGNUP ?? 'true'

/** Base URL of the deployment, used by Better Auth for callbacks. */
const BETTER_AUTH_URL =
  process.env.BETTER_AUTH_URL ?? 'http://localhost:3000'

/** Secret used to sign session tokens. Change in production. */
const BETTER_AUTH_SECRET =
  process.env.BETTER_AUTH_SECRET ??
  'dev-only-secret-change-me-in-production'

/**
 * Count the number of rows in the `user` table.
 * Used to determine first-user-admin and signup eligibility.
 */
async function countUsers(): Promise<number> {
  const result = await db.execute<{ count: number }>(
    drizzleSql`SELECT count(*)::int AS count FROM "user"`,
  )
  const row = Array.isArray(result) ? result[0] : (result as unknown as { rows: { count: number }[] }).rows?.[0]
  return Number(row?.count ?? 0)
}

/**
 * Better Auth server instance.
 *
 * Configures:
 * - Email + password authentication (signup collects name, email, password)
 * - Drizzle adapter backed by PostgreSQL
 * - API key plugin for programmatic access
 * - TanStack Start cookie integration (must be the last plugin)
 * - First-user-admin promotion via `databaseHooks.user.create.before`
 * - `ALLOW_SIGNUP` enforcement in the same hook
 * - Server-side password policy enforcement
 */
export const auth = betterAuth({
  appName: 'Klui Board',
  baseURL: BETTER_AUTH_URL,
  secret: BETTER_AUTH_SECRET,

  database: drizzleAdapter(db, {
    provider: 'pg',
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
      apikey: schema.apikey,
    },
  }),

  emailAndPassword: {
    enabled: true,
    /** Signup collects display name, email, and password. */
    requireEmailVerification: false,
    minPasswordLength: 10,
    maxPasswordLength: 128,
  },

  user: {
    additionalFields: {
      role: {
        type: 'string',
        required: true,
        defaultValue: 'user',
        input: false,
      },
      avatarSeed: {
        type: 'string',
        required: false,
        input: false,
      },
    },
  },

  databaseHooks: {
    user: {
      create: {
        /**
         * Before a user row is inserted:
         * 1. Enforce the server-side password policy.
         * 2. Reject signups when `ALLOW_SIGNUP=false` and users already exist.
         * 3. Promote the very first user to `admin`; everyone else is `user`.
         */
        before: async (user) => {
          // 1. Password policy — `password` is on the user payload during
          //    email/password signup; it lives on the account row otherwise.
          const password = (user as Record<string, unknown>).password
          if (typeof password === 'string' && password.length > 0) {
            try {
              assertPassword(password)
            } catch (err) {
              throw new APIError('BAD_REQUEST', {
                message: err instanceof Error ? err.message : 'Weak password',
              })
            }
          }

          // 2 & 3. Count existing users to decide role and signup eligibility.
          const existing = await countUsers()

          if (ALLOW_SIGNUP === 'false' && existing > 0) {
            throw new APIError('FORBIDDEN', {
              message:
                'Signups are disabled on this instance. Contact an administrator.',
            })
          }

          if (existing === 0) {
            return {
              data: {
                ...user,
                role: 'admin',
              },
            }
          }

          return {
            data: {
              ...user,
              role: 'user',
            },
          }
        },
      },
    },
  },

  plugins: [
    apiKey({
      rateLimit: {
        enabled: true,
        timeWindow: 60_000,
        maxRequests: 100,
      },
    }),
    /** Must be the last plugin — handles cookie setting for TanStack Start. */
    tanstackStartCookies(),
  ],
})

export type Auth = typeof auth

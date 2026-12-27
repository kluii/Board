import {
  boolean,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core'

/* -------------------------------------------------------------------------- */
/*  Better Auth core tables                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Application user account.
 *
 * Extends Better Auth's default `user` model with:
 * - `role` — server-wide role (`admin` | `user`). The very first registered
 *   user is promoted to `admin` automatically (see `src/lib/auth.ts`).
 * - `avatarSeed` — optional override for the generated avatar seed. When null,
 *   the user id or email is used as the seed.
 */
export const user = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  role: text('role', { enum: ['admin', 'user'] })
    .notNull()
    .default('user'),
  avatarSeed: text('avatar_seed'),
  slug: text('slug'),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})

/**
 * Better Auth session table. Each row is an active login session tied to a
 * user via `userId`. Sessions expire at `expiresAt`.
 */
export const session = pgTable(
  'session',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    token: text('token').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index('session_user_id_idx').on(t.userId)],
)

/**
 * Better Auth account table. Stores OAuth provider links and credential
 * (email/password) accounts. Password hashes live here when `providerId` is
 * `credential`.
 */
export const account = pgTable(
  'account',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    providerId: text('provider_id').notNull(),
    accountId: text('account_id').notNull(),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at', {
      withTimezone: true,
    }),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at', {
      withTimezone: true,
    }),
    scope: text('scope'),
    password: text('password'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index('account_user_id_idx').on(t.userId)],
)

/**
 * Better Auth verification table. Holds email-verification and
 * password-reset tokens keyed by `identifier`.
 */
export const verification = pgTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})

/**
 * API keys created by users via the Better Auth API key plugin
 * (`@better-auth/api-key`). Each key belongs to a user (`referenceId`) and
 * stores only the hashed key value — the plaintext is shown once at creation.
 */
export const apikey = pgTable(
  'apikey',
  {
    id: text('id').primaryKey(),
    configId: text('config_id').notNull(),
    referenceId: text('reference_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text('name'),
    start: text('start'),
    prefix: text('prefix'),
    key: text('key').notNull(),
    refillInterval: integer('refill_interval'),
    refillAmount: integer('refill_amount'),
    lastRefillAt: timestamp('last_refill_at', { withTimezone: true }),
    enabled: boolean('enabled').notNull().default(true),
    rateLimitEnabled: boolean('rate_limit_enabled').notNull().default(true),
    rateLimitTimeWindow: integer('rate_limit_time_window'),
    rateLimitMax: integer('rate_limit_max'),
    requestCount: integer('request_count').notNull().default(0),
    remaining: integer('remaining'),
    lastRequest: timestamp('last_request', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    permissions: text('permissions'),
    metadata: text('metadata'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('apikey_reference_id_idx').on(t.referenceId),
    index('apikey_key_idx').on(t.key),
  ],
)

/* -------------------------------------------------------------------------- */
/*  Kanban domain tables                                                       */
/* -------------------------------------------------------------------------- */

/**
 * A Kanban board. Top-level container for columns, cards, and tags.
 * `createdBy` references the user who created the board.
 */
export const boards = pgTable(
  'boards',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    description: text('description'),
    slug: text('slug'),
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index('boards_created_by_idx').on(t.createdBy)],
)

/**
 * Board membership. Composite primary key on (boardId, userId).
 * `role` controls what the member can do:
 * - `owner`  — full control including board settings and member management
 * - `member` — read and write cards/columns
 * - `viewer` — read-only access
 */
export const boardMembers = pgTable(
  'board_members',
  {
    boardId: text('board_id')
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    role: text('role', { enum: ['owner', 'member', 'viewer'] })
      .notNull()
      .default('member'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.boardId, t.userId] }),
    index('board_members_user_id_idx').on(t.userId),
  ],
)

/**
 * A column within a board (e.g. "To Do", "In Progress", "Done").
 * `position` uses fractional ranking (see `src/lib/lexorank.ts`) so columns
 * can be reordered without rewriting every row.
 */
export const columns = pgTable(
  'columns',
  {
    id: text('id').primaryKey(),
    boardId: text('board_id')
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    position: text('position').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('columns_board_id_idx').on(t.boardId),
    index('columns_board_position_idx').on(t.boardId, t.position),
  ],
)

/**
 * A card within a column. `description` is Markdown text.
 * `position` uses fractional ranking within the column.
 * `createdBy` references the user who created the card.
 */
export const cards = pgTable(
  'cards',
  {
    id: text('id').primaryKey(),
    boardId: text('board_id')
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    columnId: text('column_id')
      .notNull()
      .references(() => columns.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description'),
    position: text('position').notNull(),
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('cards_board_id_idx').on(t.boardId),
    index('cards_column_id_idx').on(t.columnId),
    index('cards_column_position_idx').on(t.columnId, t.position),
    index('cards_created_by_idx').on(t.createdBy),
  ],
)

/**
 * A tag that can be attached to cards within a board.
 * `pattern` provides a monochrome visual distinction (`solid`, `dashed`,
 * `dotted`, `outline`). `color` is an optional accent from the curated
 * TAG_COLORS palette — null means monochrome (the default).
 * Tag names are unique per board.
 */
export const tags = pgTable(
  'tags',
  {
    id: text('id').primaryKey(),
    boardId: text('board_id')
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    pattern: text('pattern', {
      enum: ['solid', 'dashed', 'dotted', 'outline'],
    })
      .notNull()
      .default('solid'),
    color: text('color'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex('tags_board_id_name_unique').on(t.boardId, t.name),
    index('tags_board_id_idx').on(t.boardId),
  ],
)

/**
 * Join table linking cards to tags. Composite primary key on (cardId, tagId).
 */
export const cardTags = pgTable(
  'card_tags',
  {
    cardId: text('card_id')
      .notNull()
      .references(() => cards.id, { onDelete: 'cascade' }),
    tagId: text('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.cardId, t.tagId] }),
    index('card_tags_tag_id_idx').on(t.tagId),
  ],
)

/**
 * Join table linking cards to assigned users. Composite primary key on
 * (cardId, userId). `assignedAt` records when the assignment was made.
 */
export const cardAssignees = pgTable(
  'card_assignees',
  {
    cardId: text('card_id')
      .notNull()
      .references(() => cards.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    assignedAt: timestamp('assigned_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.cardId, t.userId] }),
    index('card_assignees_user_id_idx').on(t.userId),
  ],
)

/**
 * A board activity entry — an append-only changelog of everything that
 * happens on a board. Each mutation (board/column/card/tag/member) records
 * one row here with a human-readable summary. `viaMcp` tags actions performed
 * through the MCP server (AI agents) so they can be distinguished in the UI.
 */
export const boardActivities = pgTable(
  'board_activities',
  {
    id: text('id').primaryKey(),
    boardId: text('board_id')
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    actorId: text('actor_id').references(() => user.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    summary: text('summary').notNull(),
    viaMcp: boolean('via_mcp').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('board_activities_board_created_idx').on(t.boardId, t.createdAt),
  ],
)

/**
 * A board invite link. One active invite per board (unique on `boardId`).
 * The `token` is a cryptographically random URL-safe string embedded in the
 * invite URL (`/invite/<token>`). `role` is the role granted on accept.
 * `expiresAt` null means never expires; `maxUses` null means unlimited.
 */
export const boardInvites = pgTable(
  'board_invites',
  {
    id: text('id').primaryKey(),
    boardId: text('board_id')
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    token: text('token').notNull().unique(),
    role: text('role', { enum: ['member', 'viewer'] })
      .notNull()
      .default('member'),
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    maxUses: integer('max_uses'),
    useCount: integer('use_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex('board_invites_board_id_unique').on(t.boardId),
    index('board_invites_token_idx').on(t.token),
  ],
)

/* -------------------------------------------------------------------------- */
/*  Exported schema aggregate (for Better Auth Drizzle adapter)                */
/* -------------------------------------------------------------------------- */

export const schema = {
  user,
  session,
  account,
  verification,
  apikey,
  boards,
  boardMembers,
  columns,
  cards,
  tags,
  cardTags,
  cardAssignees,
  boardActivities,
  boardInvites,
}

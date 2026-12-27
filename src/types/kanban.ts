/**
 * Shared domain contracts for Klui Board.
 *
 * These types are the frozen interface between Wave 1 (scaffold) and
 * Wave 2 (feature workers). Do not change them without coordinating with
 * all parallel workers.
 */

// ---------------------------------------------------------------------------
// User & Auth
// ---------------------------------------------------------------------------

/** Server-wide user role. */
export type UserRole = 'admin' | 'user'

/** Public user DTO — safe to expose to any authenticated client. */
export interface UserDTO {
  id: string
  name: string
  email: string
  role: UserRole
  avatarSeed: string | null
  /** URL-safe slug derived from display name, used in board URLs. */
  slug: string | null
  /** Custom uploaded profile picture as a validated data URL, or null. */
  image: string | null
  createdAt: string
}

/** Result of resolving a request to its owning user (session or API key). */
export interface ResolvedUser {
  id: string
  name: string
  email: string
  role: UserRole
  avatarSeed: string | null
  /** URL-safe slug derived from display name, used in board URLs. */
  slug: string | null
  image: string | null
}

// ---------------------------------------------------------------------------
// Board
// ---------------------------------------------------------------------------

/** Per-board membership role. */
export type BoardRole = 'owner' | 'member' | 'viewer'

export interface BoardDTO {
  id: string
  title: string
  description: string | null
  createdBy: string
  /** URL-safe slug derived from the board title, unique per owner. */
  slug: string
  /** URL-safe slug of the board owner (user.slug), used in board URLs. */
  ownerSlug: string
  createdAt: string
  updatedAt: string
}

/** Board summary for list views — includes the caller's role and counts. */
export interface BoardSummary extends BoardDTO {
  /** The calling user's role on this board. */
  role: BoardRole
  /** Number of columns on the board. */
  columnCount: number
  /** Number of cards on the board. */
  cardCount: number
  /** Number of members on the board. */
  memberCount: number
  /** Board members, populated by list queries for avatar stacks. */
  members?: BoardMemberDTO[]
}

/** Full board detail — board plus all columns, cards, tags, and members. */
export interface BoardDetail extends BoardDTO {
  /** The calling user's role on this board. */
  role: BoardRole
  columns: ColumnDTO[]
  cards: CardDTO[]
  tags: TagDTO[]
  members: BoardMemberDTO[]
}

export interface BoardMemberDTO {
  boardId: string
  userId: string
  role: BoardRole
  createdAt: string
  /** Joined user display name. */
  userName?: string
  /** Joined user email. */
  userEmail?: string
  /** Joined user custom profile picture (data URL), or null. */
  image?: string | null
}

// ---------------------------------------------------------------------------
// Column
// ---------------------------------------------------------------------------

export interface ColumnDTO {
  id: string
  boardId: string
  title: string
  /** Fractional rank for ordering within the board. */
  position: string
  createdAt: string
  updatedAt: string
}

// ---------------------------------------------------------------------------
// Card
// ---------------------------------------------------------------------------

export interface CardDTO {
  id: string
  boardId: string
  columnId: string
  title: string
  /** Markdown body. */
  description: string | null
  /** Fractional rank for ordering within the column. */
  position: string
  createdBy: string
  createdAt: string
  updatedAt: string
  /** Attached tags (populated by queries that join). */
  tags?: TagDTO[]
  /** Assigned user ids (populated by queries that join). */
  assigneeIds?: string[]
}

// ---------------------------------------------------------------------------
// Tag
// ---------------------------------------------------------------------------

/** Monochrome pattern used to distinguish tags without accent colors. */
export type TagPattern = 'solid' | 'dashed' | 'dotted' | 'outline'

/**
 * Curated accent colors for tag pills. Each preset is tuned to stay legible
 * in both dark and light mode: a translucent tint background, a crisp tinted
 * border, and readable tinted text. `null` means monochrome (the default).
 */
export const TAG_COLORS = [
  'red',
  'orange',
  'amber',
  'emerald',
  'teal',
  'sky',
  'indigo',
  'violet',
  'pink',
] as const

export type TagColor = (typeof TAG_COLORS)[number]

export interface TagDTO {
  id: string
  boardId: string
  name: string
  pattern: TagPattern
  /** Optional accent color — null renders the monochrome default. */
  color: TagColor | null
  createdAt: string
}

// ---------------------------------------------------------------------------
// Board Activity (changelog)
// ---------------------------------------------------------------------------

/** Actor info attached to a board activity entry. Null when the actor was deleted. */
export interface BoardActivityActor {
  id: string
  name: string
  image: string | null
  avatarSeed: string | null
}

/** A single entry in the board activity changelog. */
export interface BoardActivityDTO {
  id: string
  boardId: string
  action: string
  summary: string
  viaMcp: boolean
  createdAt: string
  actor: BoardActivityActor | null
}

// ---------------------------------------------------------------------------
// API Key
// ---------------------------------------------------------------------------

export interface ApiKeyDTO {
  id: string
  name: string | null
  /** First few characters of the key, for identification in the UI. */
  start: string | null
  prefix: string | null
  enabled: boolean
  expiresAt: string | null
  createdAt: string
  lastRequest: string | null
}

/** API key summary returned by list endpoints (no secret). */
export type ApiKeySummary = ApiKeyDTO

/** API key creation response — includes the plaintext secret (shown once). */
export interface ApiKeyWithSecret extends ApiKeySummary {
  /** Plaintext API key. Only returned at creation time. */
  secret: string
}

// ---------------------------------------------------------------------------
// SSE Events
// ---------------------------------------------------------------------------

/** Discriminated union of all real-time board events. */
export type BoardEventPayload =
  | { type: 'board.updated'; data: { board: BoardDTO } }
  | { type: 'board.deleted'; data: { boardId: string } }
  | { type: 'column.created'; data: { column: ColumnDTO } }
  | { type: 'column.updated'; data: { column: ColumnDTO } }
  | { type: 'column.deleted'; data: { columnId: string } }
  | { type: 'card.created'; data: { card: CardDTO } }
  | { type: 'card.updated'; data: { card: CardDTO } }
  | { type: 'card.moved'; data: { cardId: string; fromColumnId: string; toColumnId: string; position: string } }
  | { type: 'card.deleted'; data: { cardId: string; columnId: string } }
  | { type: 'tag.created'; data: { tag: TagDTO } }
  | { type: 'tag.updated'; data: { tag: TagDTO } }
  | { type: 'tag.deleted'; data: { tagId: string } }
  | { type: 'member.added'; data: { member: BoardMemberDTO } }
  | { type: 'member.updated'; data: { member: BoardMemberDTO } }
  | { type: 'member.removed'; data: { userId: string } }

/** Envelope pushed over SSE and PostgreSQL NOTIFY. */
export interface BoardEventEnvelope {
  boardId: string
  event: BoardEventPayload & { at: string }
}

// ---------------------------------------------------------------------------
// Board Invite Links
// ---------------------------------------------------------------------------

/** Role granted by an invite link (subset of BoardRole — never owner). */
export type InviteRole = 'member' | 'viewer'

/** Expiration preset for invite creation. */
export type InviteExpiration = '24h' | '7d' | '30d' | 'never'

/** Active invite link DTO returned to board owners. */
export interface BoardInviteDTO {
  id: string
  boardId: string
  token: string
  role: InviteRole
  expiresAt: string | null
  maxUses: number | null
  useCount: number
  createdAt: string
  updatedAt: string
}

/** Public-safe invite preview — no private board data leaked. */
export type InvitePreviewDTO =
  | { valid: false; reason: 'invalid' | 'expired' | 'exhausted' }
  | {
      valid: true
      boardTitle: string
      ownerName: string
      ownerAvatarUrl: string | null
      role: InviteRole
      alreadyMember: boolean
      boardUrl?: string
    }

/** Result of accepting an invite. */
export interface AcceptInviteResult {
  alreadyMember: boolean
  boardUrl: string
}

// ---------------------------------------------------------------------------
// API: public config
// ---------------------------------------------------------------------------

/** Response shape of `GET /api/config`. */
export interface PublicConfigDTO {
  allowSignup: boolean
  hasUsers: boolean
  /** Whether Klui Auth OIDC SSO is enabled (all 3 KLUI_AUTH_* env vars set). */
  kluiAuthEnabled: boolean
  /** Klui Auth issuer URL (no trailing slash) when SSO is enabled, else null. */
  kluiAuthIssuer: string | null
}

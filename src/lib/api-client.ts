/**
 * Typed API client for Klui Board REST endpoints.
 *
 * All functions are thin wrappers around `fetch` with JSON encoding/decoding
 * and credentials included. Errors are thrown as `ApiError` with the HTTP
 * status and server-provided message.
 *
 * The backend (Worker 2A) implements these routes under `/api/*`.
 * Request/response shapes are defined here as the frontend contract.
 */

import type {
  ApiKeyDTO,
  BoardDTO,
  BoardMemberDTO,
  BoardRole,
  BoardActivityDTO,
  BoardInviteDTO,
  AcceptInviteResult,
  InvitePreviewDTO,
  InviteRole,
  InviteExpiration,
  CardDTO,
  ColumnDTO,
  PublicConfigDTO,
  TagDTO,
  TagPattern,
  TagColor,
  UserDTO,
} from '~/types/kanban'

// ---------------------------------------------------------------------------
// Extended DTOs (frontend contract — composed from frozen types)
// ---------------------------------------------------------------------------

/** A board summary as returned by `GET /api/boards`. */
export interface BoardSummaryDTO {
  id: string
  title: string
  description: string | null
  createdBy: string
  /** URL-safe slug derived from the board title, unique per owner. */
  slug: string
  /** URL-safe slug of the board owner, used in board URLs. */
  ownerSlug: string
  createdAt: string
  updatedAt: string
  /** Current user's role on this board. */
  role: BoardRole
  /** Number of cards across all columns. */
  cardCount: number
  /** Members for avatar stack display. */
  members: BoardMemberSummaryDTO[]
}

/** Lightweight member info for avatar stacks and lists. */
export interface BoardMemberSummaryDTO {
  userId: string
  userName: string
  userEmail: string
  avatarSeed: string | null
  image: string | null
  role: BoardRole
}

/** Full board detail as returned by `GET /api/boards/:boardId`. */
export interface BoardDetailDTO {
  board: BoardDTO
  columns: ColumnDTO[]
  cards: CardDTO[]
  tags: TagDTO[]
  members: BoardMemberDTO[]
  /** Current user's role on this board. */
  currentUserRole: BoardRole
}

/** Response of `POST /api/keys` — includes the plaintext key (shown once). */
export interface CreateApiKeyResponse {
  key: ApiKeyDTO
  /** Plaintext key value — only returned at creation time. */
  keyValue: string
}

// ---------------------------------------------------------------------------
// Wire shapes (what the backend actually sends)
// ---------------------------------------------------------------------------

/** Board summary as serialised by `GET /api/boards`. */
interface WireBoardSummary extends BoardDTO {
  role: BoardRole
  columnCount: number
  cardCount: number
  memberCount: number
  members?: BoardMemberDTO[]
}

/** Board detail as serialised by `GET /api/boards/:boardId`. */
interface WireBoardDetail extends BoardDTO {
  role: BoardRole
  columns: ColumnDTO[]
  cards: CardDTO[]
  tags: TagDTO[]
  members: BoardMemberDTO[]
}

/** Envelope returned by API key creation. */
interface WireCreatedKey extends ApiKeyDTO {
  secret: string
}

/** Pick the plain board fields out of a board-carrying payload. */
function toBoardDTO(input: BoardDTO): BoardDTO {
  return {
    id: input.id,
    title: input.title,
    description: input.description,
    createdBy: input.createdBy,
    slug: input.slug,
    ownerSlug: input.ownerSlug,
    createdAt: input.createdAt,
    updatedAt: input.updatedAt,
  }
}

/** Map a wire board summary onto the UI summary contract. */
function toBoardSummaryDTO(summary: WireBoardSummary): BoardSummaryDTO {
  return {
    ...toBoardDTO(summary),
    role: summary.role,
    cardCount: summary.cardCount,
    members: (summary.members ?? []).map((m) => ({
      userId: m.userId,
      userName: m.userName ?? m.userEmail ?? 'Unknown',
      userEmail: m.userEmail ?? '',
      avatarSeed: null,
      image: m.image ?? null,
      role: m.role,
    })),
  }
}

/** Map a wire board detail onto the UI detail contract. */
function toBoardDetailDTO(detail: WireBoardDetail): BoardDetailDTO {
  return {
    board: toBoardDTO(detail),
    columns: detail.columns,
    cards: detail.cards,
    tags: detail.tags,
    members: detail.members,
    currentUserRole: detail.role,
  }
}

// ---------------------------------------------------------------------------
// Error type
// ---------------------------------------------------------------------------

/** Error thrown when an API call fails. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

// ---------------------------------------------------------------------------
// Fetch wrapper
// ---------------------------------------------------------------------------

async function request<T>(
  path: string,
  options: {
    method?: string
    body?: unknown
    headers?: Record<string, string>
  } = {},
): Promise<T> {
  const { method = 'GET', body, headers = {} } = options

  const init: RequestInit = {
    method,
    credentials: 'include',
    headers: {
      ...headers,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  }

  const res = await fetch(path, init)

  if (!res.ok) {
    let message = `Request failed with status ${res.status}`
    try {
      const data = (await res.json()) as { message?: string; error?: string }
      message = data.message ?? data.error ?? message
    } catch {
      // Non-JSON error body — keep default message.
    }
    throw new ApiError(res.status, message)
  }

  // 204 No Content
  if (res.status === 204) return undefined as T

  return (await res.json()) as T
}

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

/** GET /api/config — public runtime configuration. */
export function getConfig(): Promise<PublicConfigDTO> {
  return request<PublicConfigDTO>('/api/config')
}

// ---------------------------------------------------------------------------
// Current user
// ---------------------------------------------------------------------------

/** GET /api/me — authenticated user profile. */
export async function getMe(): Promise<UserDTO> {
  const { user } = await request<{ user: UserDTO }>('/api/me')
  return user
}

/** PATCH /api/me — update display name. */
export async function updateMe(patch: {
  name?: string
}): Promise<UserDTO> {
  const { user } = await request<{ user: UserDTO }>('/api/me', {
    method: 'PATCH',
    body: patch,
  })
  return user
}

/** POST /api/me/avatar — upload a custom profile picture (data URL). */
export async function uploadAvatar(dataUrl: string): Promise<UserDTO> {
  const { user } = await request<{ user: UserDTO }>('/api/me/avatar', {
    method: 'POST',
    body: { dataUrl },
  })
  return user
}

/** DELETE /api/me/avatar — remove custom PFP, revert to generated avatar. */
export async function removeAvatar(): Promise<UserDTO> {
  const { user } = await request<{ user: UserDTO }>('/api/me/avatar', {
    method: 'DELETE',
  })
  return user
}

// ---------------------------------------------------------------------------
// API Keys
// ---------------------------------------------------------------------------

/** GET /api/keys — list the current user's API keys. */
export async function listApiKeys(): Promise<ApiKeyDTO[]> {
  const { keys } = await request<{ keys: ApiKeyDTO[] }>('/api/keys')
  return keys
}

/** POST /api/keys — create a named API key. Returns the plaintext key once. */
export async function createApiKey(name: string): Promise<CreateApiKeyResponse> {
  const { key } = await request<{ key: WireCreatedKey }>('/api/keys', {
    method: 'POST',
    body: { name },
  })
  const { secret, ...summary } = key
  return { key: summary, keyValue: secret }
}

/** DELETE /api/keys/:keyId — revoke an API key. */
export async function revokeApiKey(keyId: string): Promise<void> {
  await request<{ ok: true }>(`/api/keys/${encodeURIComponent(keyId)}`, {
    method: 'DELETE',
  })
}

// ---------------------------------------------------------------------------
// Boards
// ---------------------------------------------------------------------------

/** GET /api/boards — list boards the current user is a member of. */
export async function listBoards(): Promise<BoardSummaryDTO[]> {
  const { boards } = await request<{ boards: WireBoardSummary[] }>('/api/boards')
  return boards.map(toBoardSummaryDTO)
}

/** POST /api/boards — create a new board. */
export async function createBoard(input: {
  title: string
  description?: string
}): Promise<BoardDTO> {
  const { board } = await request<{ board: WireBoardDetail }>('/api/boards', {
    method: 'POST',
    body: input,
  })
  return toBoardDTO(board)
}

/** GET /api/boards/:boardId — full board detail with columns, cards, tags, members. */
export async function getBoard(boardId: string): Promise<BoardDetailDTO> {
  const { board } = await request<{ board: WireBoardDetail }>(
    `/api/boards/${encodeURIComponent(boardId)}`,
  )
  return toBoardDetailDTO(board)
}

/** GET /api/boards/by-slug/:ownerSlug/:boardSlug — full board detail by human-readable slugs. */
export async function getBoardBySlug(
  ownerSlug: string,
  boardSlug: string,
): Promise<BoardDetailDTO> {
  const { board } = await request<{ board: WireBoardDetail }>(
    `/api/boards/by-slug/${encodeURIComponent(ownerSlug)}/${encodeURIComponent(boardSlug)}`,
  )
  return toBoardDetailDTO(board)
}

/** PATCH /api/boards/:boardId — update board title/description. */
export async function updateBoard(
  boardId: string,
  patch: { title?: string; description?: string | null },
): Promise<BoardDTO> {
  const { board } = await request<{ board: BoardDTO }>(
    `/api/boards/${encodeURIComponent(boardId)}`,
    { method: 'PATCH', body: patch },
  )
  return board
}

/** DELETE /api/boards/:boardId — delete a board. */
export async function deleteBoard(boardId: string): Promise<void> {
  await request<{ ok: true }>(`/api/boards/${encodeURIComponent(boardId)}`, {
    method: 'DELETE',
  })
}

// ---------------------------------------------------------------------------
// Board Members
// ---------------------------------------------------------------------------

/** POST /api/boards/:boardId/members — add a member by email. */
export async function addBoardMember(
  boardId: string,
  input: { email: string; role: BoardRole },
): Promise<BoardMemberDTO> {
  const { member } = await request<{ member: BoardMemberDTO }>(
    `/api/boards/${encodeURIComponent(boardId)}/members`,
    { method: 'POST', body: input },
  )
  return member
}

/** PATCH /api/boards/:boardId/members/:userId — change a member's role. */
export async function updateBoardMember(
  boardId: string,
  userId: string,
  patch: { role: BoardRole },
): Promise<BoardMemberDTO> {
  const { member } = await request<{ member: BoardMemberDTO }>(
    `/api/boards/${encodeURIComponent(boardId)}/members/${encodeURIComponent(userId)}`,
    { method: 'PATCH', body: patch },
  )
  return member
}

/** DELETE /api/boards/:boardId/members/:userId — remove a member. */
export async function removeBoardMember(
  boardId: string,
  userId: string,
): Promise<void> {
  await request<{ ok: true }>(
    `/api/boards/${encodeURIComponent(boardId)}/members/${encodeURIComponent(userId)}`,
    { method: 'DELETE' },
  )
}

// ---------------------------------------------------------------------------
// Columns
// ---------------------------------------------------------------------------

/** POST /api/boards/:boardId/columns — create a column. */
export async function createColumn(
  boardId: string,
  input: { title: string; position?: string },
): Promise<ColumnDTO> {
  const { column } = await request<{ column: ColumnDTO }>(
    `/api/boards/${encodeURIComponent(boardId)}/columns`,
    { method: 'POST', body: input },
  )
  return column
}

/** PATCH /api/boards/:boardId/columns/:columnId — rename or reorder a column. */
export async function updateColumn(
  boardId: string,
  columnId: string,
  patch: { title?: string; position?: string },
): Promise<ColumnDTO> {
  const { column } = await request<{ column: ColumnDTO }>(
    `/api/boards/${encodeURIComponent(boardId)}/columns/${encodeURIComponent(columnId)}`,
    { method: 'PATCH', body: patch },
  )
  return column
}

/** DELETE /api/boards/:boardId/columns/:columnId — delete a column. */
export async function deleteColumn(
  boardId: string,
  columnId: string,
): Promise<void> {
  await request<{ ok: true }>(
    `/api/boards/${encodeURIComponent(boardId)}/columns/${encodeURIComponent(columnId)}`,
    { method: 'DELETE' },
  )
}

// ---------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------

/** POST /api/boards/:boardId/cards — create a card in a column. */
export async function createCard(
  boardId: string,
  input: {
    columnId: string
    title: string
    description?: string
    position?: string
  },
): Promise<CardDTO> {
  const { card } = await request<{ card: CardDTO }>(
    `/api/boards/${encodeURIComponent(boardId)}/cards`,
    { method: 'POST', body: input },
  )
  return card
}

/** PATCH /api/boards/:boardId/cards/:cardId — update a card. */
export async function updateCard(
  boardId: string,
  cardId: string,
  patch: {
    title?: string
    description?: string | null
    columnId?: string
    position?: string
    tagIds?: string[]
    assigneeIds?: string[]
  },
): Promise<CardDTO> {
  const { card } = await request<{ card: CardDTO }>(
    `/api/boards/${encodeURIComponent(boardId)}/cards/${encodeURIComponent(cardId)}`,
    { method: 'PATCH', body: patch },
  )
  return card
}

/** DELETE /api/boards/:boardId/cards/:cardId — delete a card. */
export async function deleteCard(boardId: string, cardId: string): Promise<void> {
  await request<{ ok: true }>(
    `/api/boards/${encodeURIComponent(boardId)}/cards/${encodeURIComponent(cardId)}`,
    { method: 'DELETE' },
  )
}

// ---------------------------------------------------------------------------
// Tags
// ---------------------------------------------------------------------------

/** POST /api/boards/:boardId/tags — create a board tag. */
export async function createTag(
  boardId: string,
  input: { name: string; pattern: TagPattern; color?: TagColor | null },
): Promise<TagDTO> {
  const { tag } = await request<{ tag: TagDTO }>(
    `/api/boards/${encodeURIComponent(boardId)}/tags`,
    { method: 'POST', body: input },
  )
  return tag
}

/** PATCH /api/boards/:boardId/tags/:tagId — update a tag. */
export async function updateTag(
  boardId: string,
  tagId: string,
  patch: { name?: string; pattern?: TagPattern; color?: TagColor | null },
): Promise<TagDTO> {
  const { tag } = await request<{ tag: TagDTO }>(
    `/api/boards/${encodeURIComponent(boardId)}/tags/${encodeURIComponent(tagId)}`,
    { method: 'PATCH', body: patch },
  )
  return tag
}

/** DELETE /api/boards/:boardId/tags/:tagId — delete a tag. */
export async function deleteTag(boardId: string, tagId: string): Promise<void> {
  await request<{ ok: true }>(
    `/api/boards/${encodeURIComponent(boardId)}/tags/${encodeURIComponent(tagId)}`,
    { method: 'DELETE' },
  )
}

// ---------------------------------------------------------------------------
// Board Activity
// ---------------------------------------------------------------------------

/** GET /api/boards/:boardId/activity — list board activity entries. */
export async function listBoardActivities(
  boardId: string,
): Promise<BoardActivityDTO[]> {
  const { activities } = await request<{ activities: BoardActivityDTO[] }>(
    `/api/boards/${encodeURIComponent(boardId)}/activity`,
  )
  return activities
}

// ---------------------------------------------------------------------------
// Board Export / Import
// ---------------------------------------------------------------------------

/** GET /api/boards/:boardId/export — download board as JSON file. */
export async function exportBoard(boardId: string): Promise<void> {
  const res = await fetch(`/api/boards/${encodeURIComponent(boardId)}/export`, {
    credentials: 'include',
  })
  if (!res.ok) {
    let message = `Export failed with status ${res.status}`
    try {
      const data = (await res.json()) as { message?: string; error?: string }
      message = data.message ?? data.error ?? message
    } catch {
      // Non-JSON error body.
    }
    throw new ApiError(res.status, message)
  }

  const blob = await res.blob()
  const disposition = res.headers.get('Content-Disposition') ?? ''
  const match = disposition.match(/filename="([^"]+)"/)
  const filename = match?.[1] ?? 'board.json'

  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

/** POST /api/boards/import — import a board from a JSON payload. */
export async function importBoard(payload: unknown): Promise<BoardDetailDTO> {
  const { board } = await request<{ board: WireBoardDetail }>(
    '/api/boards/import',
    { method: 'POST', body: payload },
  )
  return toBoardDetailDTO(board)
}

// ---------------------------------------------------------------------------
// Board Invite Links
// ---------------------------------------------------------------------------

/** GET /api/boards/:boardId/invite — get active invite (owner-only). */
export async function getBoardInvite(
  boardId: string,
): Promise<BoardInviteDTO | null> {
  const { invite } = await request<{ invite: BoardInviteDTO | null }>(
    `/api/boards/${encodeURIComponent(boardId)}/invite`,
  )
  return invite
}

/** POST /api/boards/:boardId/invite — create/regenerate invite (owner-only). */
export async function createBoardInvite(
  boardId: string,
  input: {
    role?: InviteRole
    expiresIn?: InviteExpiration
    maxUses?: number | null
  },
): Promise<BoardInviteDTO> {
  const { invite } = await request<{ invite: BoardInviteDTO }>(
    `/api/boards/${encodeURIComponent(boardId)}/invite`,
    { method: 'POST', body: input },
  )
  return invite
}

/** DELETE /api/boards/:boardId/invite — revoke invite (owner-only). */
export async function revokeBoardInvite(boardId: string): Promise<void> {
  await request<{ ok: true }>(
    `/api/boards/${encodeURIComponent(boardId)}/invite`,
    { method: 'DELETE' },
  )
}

/** GET /api/invite/:token — public-safe invite preview. */
export async function getInvitePreview(
  token: string,
): Promise<InvitePreviewDTO> {
  const { preview } = await request<{ preview: InvitePreviewDTO }>(
    `/api/invite/${encodeURIComponent(token)}`,
  )
  return preview
}

/** POST /api/invite/:token — accept invite (authenticated). */
export async function acceptInvite(
  token: string,
): Promise<AcceptInviteResult> {
  const { result } = await request<{ result: AcceptInviteResult }>(
    `/api/invite/${encodeURIComponent(token)}`,
    { method: 'POST' },
  )
  return result
}

// ---------------------------------------------------------------------------
// SSE Events
// ---------------------------------------------------------------------------

/**
 * Subscribe to board events via SSE.
 *
 * @param boardId - The board to subscribe to.
 * @param onEvent - Callback invoked for each event.
 * @param onStatusChange - Callback for connection status changes.
 * @returns Cleanup function that closes the connection.
 */
export function subscribeBoardEvents(
  boardId: string,
  onEvent: (event: { type: string; at: string; data?: Record<string, unknown> }) => void,
  onStatusChange?: (connected: boolean) => void,
): () => void {
  const url = `/api/boards/${encodeURIComponent(boardId)}/events`
  const es = new EventSource(url, { withCredentials: true })

  es.onopen = () => onStatusChange?.(true)
  es.onerror = () => onStatusChange?.(false)

  es.onmessage = (msg) => {
    try {
      const parsed = JSON.parse(msg.data)
      onEvent(parsed)
    } catch {
      // Ignore malformed events.
    }
  }

  return () => {
    es.close()
    onStatusChange?.(false)
  }
}

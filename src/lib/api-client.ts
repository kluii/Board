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
  CardDTO,
  ColumnDTO,
  PublicConfigDTO,
  TagDTO,
  TagPattern,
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
export function getMe(): Promise<UserDTO> {
  return request<UserDTO>('/api/me')
}

/** PATCH /api/me — update display name and/or avatar seed. */
export function updateMe(patch: {
  name?: string
  avatarSeed?: string | null
}): Promise<UserDTO> {
  return request<UserDTO>('/api/me', { method: 'PATCH', body: patch })
}

// ---------------------------------------------------------------------------
// API Keys
// ---------------------------------------------------------------------------

/** GET /api/keys — list the current user's API keys. */
export function listApiKeys(): Promise<ApiKeyDTO[]> {
  return request<ApiKeyDTO[]>('/api/keys')
}

/** POST /api/keys — create a named API key. Returns the plaintext key once. */
export function createApiKey(name: string): Promise<CreateApiKeyResponse> {
  return request<CreateApiKeyResponse>('/api/keys', {
    method: 'POST',
    body: { name },
  })
}

/** DELETE /api/keys/:keyId — revoke an API key. */
export function revokeApiKey(keyId: string): Promise<void> {
  return request<void>(`/api/keys/${encodeURIComponent(keyId)}`, {
    method: 'DELETE',
  })
}

// ---------------------------------------------------------------------------
// Boards
// ---------------------------------------------------------------------------

/** GET /api/boards — list boards the current user is a member of. */
export function listBoards(): Promise<BoardSummaryDTO[]> {
  return request<BoardSummaryDTO[]>('/api/boards')
}

/** POST /api/boards — create a new board. */
export function createBoard(input: {
  title: string
  description?: string
}): Promise<BoardDTO> {
  return request<BoardDTO>('/api/boards', { method: 'POST', body: input })
}

/** GET /api/boards/:boardId — full board detail with columns, cards, tags, members. */
export function getBoard(boardId: string): Promise<BoardDetailDTO> {
  return request<BoardDetailDTO>(`/api/boards/${encodeURIComponent(boardId)}`)
}

/** PATCH /api/boards/:boardId — update board title/description. */
export function updateBoard(
  boardId: string,
  patch: { title?: string; description?: string | null },
): Promise<BoardDTO> {
  return request<BoardDTO>(`/api/boards/${encodeURIComponent(boardId)}`, {
    method: 'PATCH',
    body: patch,
  })
}

/** DELETE /api/boards/:boardId — delete a board. */
export function deleteBoard(boardId: string): Promise<void> {
  return request<void>(`/api/boards/${encodeURIComponent(boardId)}`, {
    method: 'DELETE',
  })
}

// ---------------------------------------------------------------------------
// Board Members
// ---------------------------------------------------------------------------

/** POST /api/boards/:boardId/members — add a member by email. */
export function addBoardMember(
  boardId: string,
  input: { email: string; role: BoardRole },
): Promise<BoardMemberDTO> {
  return request<BoardMemberDTO>(
    `/api/boards/${encodeURIComponent(boardId)}/members`,
    { method: 'POST', body: input },
  )
}

/** PATCH /api/boards/:boardId/members/:userId — change a member's role. */
export function updateBoardMember(
  boardId: string,
  userId: string,
  patch: { role: BoardRole },
): Promise<BoardMemberDTO> {
  return request<BoardMemberDTO>(
    `/api/boards/${encodeURIComponent(boardId)}/members/${encodeURIComponent(userId)}`,
    { method: 'PATCH', body: patch },
  )
}

/** DELETE /api/boards/:boardId/members/:userId — remove a member. */
export function removeBoardMember(
  boardId: string,
  userId: string,
): Promise<void> {
  return request<void>(
    `/api/boards/${encodeURIComponent(boardId)}/members/${encodeURIComponent(userId)}`,
    { method: 'DELETE' },
  )
}

// ---------------------------------------------------------------------------
// Columns
// ---------------------------------------------------------------------------

/** POST /api/boards/:boardId/columns — create a column. */
export function createColumn(
  boardId: string,
  input: { title: string; position?: string },
): Promise<ColumnDTO> {
  return request<ColumnDTO>(
    `/api/boards/${encodeURIComponent(boardId)}/columns`,
    { method: 'POST', body: input },
  )
}

/** PATCH /api/boards/:boardId/columns/:columnId — rename or reorder a column. */
export function updateColumn(
  boardId: string,
  columnId: string,
  patch: { title?: string; position?: string },
): Promise<ColumnDTO> {
  return request<ColumnDTO>(
    `/api/boards/${encodeURIComponent(boardId)}/columns/${encodeURIComponent(columnId)}`,
    { method: 'PATCH', body: patch },
  )
}

/** DELETE /api/boards/:boardId/columns/:columnId — delete a column. */
export function deleteColumn(
  boardId: string,
  columnId: string,
): Promise<void> {
  return request<void>(
    `/api/boards/${encodeURIComponent(boardId)}/columns/${encodeURIComponent(columnId)}`,
    { method: 'DELETE' },
  )
}

// ---------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------

/** POST /api/boards/:boardId/cards — create a card in a column. */
export function createCard(
  boardId: string,
  input: {
    columnId: string
    title: string
    description?: string
    position?: string
  },
): Promise<CardDTO> {
  return request<CardDTO>(`/api/boards/${encodeURIComponent(boardId)}/cards`, {
    method: 'POST',
    body: input,
  })
}

/** PATCH /api/boards/:boardId/cards/:cardId — update a card. */
export function updateCard(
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
  return request<CardDTO>(
    `/api/boards/${encodeURIComponent(boardId)}/cards/${encodeURIComponent(cardId)}`,
    { method: 'PATCH', body: patch },
  )
}

/** DELETE /api/boards/:boardId/cards/:cardId — delete a card. */
export function deleteCard(boardId: string, cardId: string): Promise<void> {
  return request<void>(
    `/api/boards/${encodeURIComponent(boardId)}/cards/${encodeURIComponent(cardId)}`,
    { method: 'DELETE' },
  )
}

// ---------------------------------------------------------------------------
// Tags
// ---------------------------------------------------------------------------

/** POST /api/boards/:boardId/tags — create a board tag. */
export function createTag(
  boardId: string,
  input: { name: string; pattern: TagPattern },
): Promise<TagDTO> {
  return request<TagDTO>(`/api/boards/${encodeURIComponent(boardId)}/tags`, {
    method: 'POST',
    body: input,
  })
}

/** PATCH /api/boards/:boardId/tags/:tagId — update a tag. */
export function updateTag(
  boardId: string,
  tagId: string,
  patch: { name?: string; pattern?: TagPattern },
): Promise<TagDTO> {
  return request<TagDTO>(
    `/api/boards/${encodeURIComponent(boardId)}/tags/${encodeURIComponent(tagId)}`,
    { method: 'PATCH', body: patch },
  )
}

/** DELETE /api/boards/:boardId/tags/:tagId — delete a tag. */
export function deleteTag(boardId: string, tagId: string): Promise<void> {
  return request<void>(
    `/api/boards/${encodeURIComponent(boardId)}/tags/${encodeURIComponent(tagId)}`,
    { method: 'DELETE' },
  )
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

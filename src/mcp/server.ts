import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { z } from 'zod'
import { resolveRequestUser } from '~/lib/auth-helpers'
import { ServiceError } from '~/services/errors'
import * as boardService from '~/services/board.service'
import * as cardService from '~/services/card.service'
import * as columnService from '~/services/column.service'
import * as memberService from '~/services/member.service'
import * as tagService from '~/services/tag.service'
import type { ResolvedUser } from '~/types/kanban'

/**
 * Native MCP server for Klui Board.
 *
 * Exposes full-control tools over Streamable HTTP at `/api/mcp`.
 * Every request is authenticated via `resolveRequestUser` — API keys
 * (`Authorization: Bearer <key>`) resolve to the owning user and inherit
 * their exact board permissions.
 *
 * Tools call `src/services/*` directly so permission checks and SSE
 * broadcasts work identically to the REST API.
 */

/** Server metadata reported to MCP clients during initialization. */
const SERVER_INFO = {
  name: 'klui-board',
  version: '1.0.0',
} as const

/**
 * Wrap an MCP tool callback so errors surface cleanly to the client.
 * `ServiceError` messages are returned as tool error results; unexpected
 * internal/DB errors are logged server-side and answered with a generic
 * message — raw SQL/DB errors must never reach the MCP client.
 */
function safeToolHandler<Args>(
  fn: (args: Args) => Promise<{
    content: { type: 'text'; text: string }[]
    isError?: boolean
  }>,
): (args: Args) => Promise<{
  content: { type: 'text'; text: string }[]
  isError?: boolean
}> {
  return async (args: Args) => {
    try {
      return await fn(args)
    } catch (err) {
      if (err instanceof ServiceError) {
        return {
          content: [{ type: 'text' as const, text: err.message }],
          isError: true,
        }
      }
      console.error('[mcp] Unexpected tool error:', err)
      return {
        content: [{ type: 'text' as const, text: 'Internal server error' }],
        isError: true,
      }
    }
  }
}

/**
 * Build a new MCP server instance with all tools registered.
 * Each HTTP request gets a fresh stateless server + transport pair.
 *
 * @param user - The authenticated user making the request.
 * @returns A configured McpServer ready to connect to a transport.
 */
export function createMcpServer(user: ResolvedUser): McpServer {
  const server = new McpServer(SERVER_INFO)

  // -------------------------------------------------------------------------
  // Board tools
  // -------------------------------------------------------------------------

  server.registerTool(
    'list_boards',
    {
      description: 'List all boards the current user is a member of.',
      inputSchema: {},
    },
    safeToolHandler(async () => {
      const boards = await boardService.listBoardsForUser(user)
      return {
        content: [{ type: 'text', text: JSON.stringify({ boards }, null, 2) }],
      }
    }),
  )

  server.registerTool(
    'get_board',
    {
      description:
        'Get full details of a board including columns, cards, tags, and members.',
      inputSchema: {
        boardId: z.string().describe('The board ID'),
      },
    },
    safeToolHandler(async ({ boardId }) => {
      const board = await boardService.getBoardDetail(boardId, user)
      return {
        content: [{ type: 'text', text: JSON.stringify({ board }, null, 2) }],
      }
    }),
  )

  server.registerTool(
    'create_board',
    {
      description:
        'Create a new board. You become the owner. Three default columns (To Do, In Progress, Done) are created automatically.',
      inputSchema: {
        title: z.string().describe('Board title'),
        description: z.string().optional().describe('Optional description'),
      },
    },
    safeToolHandler(async ({ title, description }) => {
      const board = await boardService.createBoard(user, { title, description, viaMcp: true })
      return {
        content: [{ type: 'text', text: JSON.stringify({ board }, null, 2) }],
      }
    }),
  )

  server.registerTool(
    'update_board',
    {
      description: 'Update a board title or description. Requires owner role.',
      inputSchema: {
        boardId: z.string().describe('The board ID'),
        title: z.string().optional().describe('New title'),
        description: z
          .string()
          .nullable()
          .optional()
          .describe('New description (null clears it)'),
      },
    },
    safeToolHandler(async ({ boardId, title, description }) => {
      const board = await boardService.updateBoard(boardId, user, {
        title,
        description,
        viaMcp: true,
      })
      return {
        content: [{ type: 'text', text: JSON.stringify({ board }, null, 2) }],
      }
    }),
  )

  server.registerTool(
    'delete_board',
    {
      description: 'Delete a board and all its content. Requires owner role.',
      inputSchema: {
        boardId: z.string().describe('The board ID'),
      },
    },
    safeToolHandler(async ({ boardId }) => {
      await boardService.deleteBoard(boardId, user, true)
      return {
        content: [{ type: 'text', text: JSON.stringify({ ok: true }) }],
      }
    }),
  )

  // -------------------------------------------------------------------------
  // Column tools
  // -------------------------------------------------------------------------

  server.registerTool(
    'create_column',
    {
      description: 'Create a new column on a board.',
      inputSchema: {
        boardId: z.string().describe('The board ID'),
        title: z.string().describe('Column title'),
        position: z
          .string()
          .optional()
          .describe('Optional fractional rank position'),
      },
    },
    safeToolHandler(async ({ boardId, title, position }) => {
      const column = await columnService.createColumn(boardId, user, {
        title,
        position,
        viaMcp: true,
      })
      return {
        content: [{ type: 'text', text: JSON.stringify({ column }, null, 2) }],
      }
    }),
  )

  server.registerTool(
    'update_column',
    {
      description: 'Update a column title or position.',
      inputSchema: {
        boardId: z.string().describe('The board ID'),
        columnId: z.string().describe('The column ID'),
        title: z.string().optional().describe('New title'),
        position: z.string().optional().describe('New fractional rank position'),
      },
    },
    safeToolHandler(async ({ boardId, columnId, title, position }) => {
      const column = await columnService.updateColumn(boardId, columnId, user, {
        title,
        position,
        viaMcp: true,
      })
      return {
        content: [{ type: 'text', text: JSON.stringify({ column }, null, 2) }],
      }
    }),
  )

  server.registerTool(
    'move_column',
    {
      description:
        'Move a column to a new position. Provide beforeColumnId, afterColumnId, or an explicit position rank.',
      inputSchema: {
        boardId: z.string().describe('The board ID'),
        columnId: z.string().describe('The column ID to move'),
        beforeColumnId: z
          .string()
          .optional()
          .describe('Place this column before the given column'),
        afterColumnId: z
          .string()
          .optional()
          .describe('Place this column after the given column'),
        position: z
          .string()
          .optional()
          .describe('Explicit fractional rank position'),
      },
    },
    safeToolHandler(async ({ boardId, columnId, beforeColumnId, afterColumnId, position }) => {
      const column = await columnService.moveColumn(boardId, columnId, user, {
        beforeColumnId,
        afterColumnId,
        position,
        viaMcp: true,
      })
      return {
        content: [{ type: 'text', text: JSON.stringify({ column }, null, 2) }],
      }
    }),
  )

  server.registerTool(
    'delete_column',
    {
      description: 'Delete a column and all its cards.',
      inputSchema: {
        boardId: z.string().describe('The board ID'),
        columnId: z.string().describe('The column ID'),
      },
    },
    safeToolHandler(async ({ boardId, columnId }) => {
      await columnService.deleteColumn(boardId, columnId, user, true)
      return {
        content: [{ type: 'text', text: JSON.stringify({ ok: true }) }],
      }
    }),
  )

  // -------------------------------------------------------------------------
  // Card tools
  // -------------------------------------------------------------------------

  server.registerTool(
    'create_card',
    {
      description: 'Create a new card in a column.',
      inputSchema: {
        boardId: z.string().describe('The board ID'),
        columnId: z.string().describe('The column ID'),
        title: z.string().describe('Card title'),
        description: z.string().optional().describe('Markdown description'),
        position: z
          .string()
          .optional()
          .describe('Optional fractional rank position'),
        tagIds: z
          .array(z.string())
          .optional()
          .describe('Tag IDs to attach (must belong to the board)'),
        assigneeIds: z
          .array(z.string())
          .optional()
          .describe('User IDs to assign (must be board members)'),
      },
    },
    safeToolHandler(async (args) => {
      const card = await cardService.createCard(args.boardId, user, { ...args, viaMcp: true })
      return {
        content: [{ type: 'text', text: JSON.stringify({ card }, null, 2) }],
      }
    }),
  )

  server.registerTool(
    'update_card',
    {
      description: 'Update a card title, description, column, position, tags, or assignees.',
      inputSchema: {
        boardId: z.string().describe('The board ID'),
        cardId: z.string().describe('The card ID'),
        title: z.string().optional().describe('New title'),
        description: z
          .string()
          .nullable()
          .optional()
          .describe('New markdown description (null clears it)'),
        columnId: z.string().optional().describe('Move to a different column'),
        position: z.string().optional().describe('New fractional rank position'),
        tagIds: z
          .array(z.string())
          .optional()
          .describe('Replace tag associations'),
        assigneeIds: z
          .array(z.string())
          .optional()
          .describe('Replace assignee associations'),
      },
    },
    safeToolHandler(async ({ boardId, cardId, ...rest }) => {
      const card = await cardService.updateCard(boardId, cardId, user, { ...rest, viaMcp: true })
      return {
        content: [{ type: 'text', text: JSON.stringify({ card }, null, 2) }],
      }
    }),
  )

  server.registerTool(
    'move_card',
    {
      description:
        'Move a card to a different column and/or position. Provide targetColumnId and optionally beforeCardId, afterCardId, or an explicit position rank.',
      inputSchema: {
        boardId: z.string().describe('The board ID'),
        cardId: z.string().describe('The card ID to move'),
        targetColumnId: z.string().describe('The destination column ID'),
        beforeCardId: z
          .string()
          .optional()
          .describe('Place this card before the given card'),
        afterCardId: z
          .string()
          .optional()
          .describe('Place this card after the given card'),
        position: z
          .string()
          .optional()
          .describe('Explicit fractional rank position'),
      },
    },
    safeToolHandler(async ({ boardId, cardId, targetColumnId, beforeCardId, afterCardId, position }) => {
      const card = await cardService.moveCard(boardId, cardId, user, {
        targetColumnId,
        beforeCardId,
        afterCardId,
        position,
        viaMcp: true,
      })
      return {
        content: [{ type: 'text', text: JSON.stringify({ card }, null, 2) }],
      }
    }),
  )

  server.registerTool(
    'delete_card',
    {
      description: 'Delete a card.',
      inputSchema: {
        boardId: z.string().describe('The board ID'),
        cardId: z.string().describe('The card ID'),
      },
    },
    safeToolHandler(async ({ boardId, cardId }) => {
      await cardService.deleteCard(boardId, cardId, user, true)
      return {
        content: [{ type: 'text', text: JSON.stringify({ ok: true }) }],
      }
    }),
  )

  server.registerTool(
    'assign_card',
    {
      description: 'Set the assignees on a card (replaces existing assignees).',
      inputSchema: {
        boardId: z.string().describe('The board ID'),
        cardId: z.string().describe('The card ID'),
        assigneeIds: z
          .array(z.string())
          .describe('User IDs to assign (must be board members)'),
      },
    },
    safeToolHandler(async ({ boardId, cardId, assigneeIds }) => {
      const card = await cardService.assignCard(boardId, cardId, user, {
        assigneeIds,
        viaMcp: true,
      })
      return {
        content: [{ type: 'text', text: JSON.stringify({ card }, null, 2) }],
      }
    }),
  )

  // -------------------------------------------------------------------------
  // Tag tools
  // -------------------------------------------------------------------------

  server.registerTool(
    'create_tag',
    {
      description: 'Create a new tag on a board. Tag names are unique per board.',
      inputSchema: {
        boardId: z.string().describe('The board ID'),
        name: z.string().describe('Tag name'),
        pattern: z
          .enum(['solid', 'dashed', 'dotted', 'outline'])
          .optional()
          .describe('Visual pattern (default: solid)'),
        color: z
          .enum(['red', 'orange', 'amber', 'emerald', 'teal', 'sky', 'indigo', 'violet', 'pink'])
          .nullable()
          .optional()
          .describe('Optional accent color (null = monochrome)'),
      },
    },
    safeToolHandler(async ({ boardId, name, pattern, color }) => {
      const tag = await tagService.createTag(boardId, user, { name, pattern, color, viaMcp: true })
      return {
        content: [{ type: 'text', text: JSON.stringify({ tag }, null, 2) }],
      }
    }),
  )

  server.registerTool(
    'update_tag',
    {
      description: 'Update a tag name, pattern, or color.',
      inputSchema: {
        boardId: z.string().describe('The board ID'),
        tagId: z.string().describe('The tag ID'),
        name: z.string().optional().describe('New name'),
        pattern: z
          .enum(['solid', 'dashed', 'dotted', 'outline'])
          .optional()
          .describe('New visual pattern'),
        color: z
          .enum(['red', 'orange', 'amber', 'emerald', 'teal', 'sky', 'indigo', 'violet', 'pink'])
          .nullable()
          .optional()
          .describe('New accent color (null clears to monochrome)'),
      },
    },
    safeToolHandler(async ({ boardId, tagId, name, pattern, color }) => {
      const tag = await tagService.updateTag(boardId, tagId, user, {
        name,
        pattern,
        color,
        viaMcp: true,
      })
      return {
        content: [{ type: 'text', text: JSON.stringify({ tag }, null, 2) }],
      }
    }),
  )

  server.registerTool(
    'delete_tag',
    {
      description: 'Delete a tag.',
      inputSchema: {
        boardId: z.string().describe('The board ID'),
        tagId: z.string().describe('The tag ID'),
      },
    },
    safeToolHandler(async ({ boardId, tagId }) => {
      await tagService.deleteTag(boardId, tagId, user, true)
      return {
        content: [{ type: 'text', text: JSON.stringify({ ok: true }) }],
      }
    }),
  )

  // -------------------------------------------------------------------------
  // Member tools
  // -------------------------------------------------------------------------

  server.registerTool(
    'list_board_members',
    {
      description: 'List all members of a board with their roles.',
      inputSchema: {
        boardId: z.string().describe('The board ID'),
      },
    },
    safeToolHandler(async ({ boardId }) => {
      const members = await boardService.listBoardMembers(boardId, user)
      return {
        content: [{ type: 'text', text: JSON.stringify({ members }, null, 2) }],
      }
    }),
  )

  return server
}

/**
 * Close the MCP server once the response body has been fully consumed.
 *
 * The streamable transport replies with a `text/event-stream` body that is
 * still being produced when `handleRequest` resolves. Closing the server in a
 * `finally` block would terminate that stream before the client reads it, so
 * the close is deferred until the body ends or the client disconnects.
 *
 * @param response - The transport response to wrap.
 * @param close - Cleanup callback invoked exactly once.
 * @returns A response whose body closes the server on completion.
 */
function closeAfterResponse(
  response: Response,
  close: () => void,
): Response {
  if (!response.body) {
    close()
    return response
  }

  const reader = response.body.getReader()
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read()
        if (done) {
          controller.close()
          close()
          return
        }
        controller.enqueue(value)
      } catch (err) {
        controller.error(err)
        close()
      }
    },
    cancel(reason) {
      void reader.cancel(reason).finally(close)
    },
  })

  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  })
}

/**
 * Handle an incoming MCP HTTP request.
 *
 * Authenticates via `resolveRequestUser`, creates a stateless MCP server
 * and transport, and delegates to the transport's `handleRequest`.
 *
 * @param request - The incoming Fetch API request.
 * @returns The HTTP response from the MCP transport, or 401 if unauthenticated.
 */
export async function handleMcpRequest(request: Request): Promise<Response> {
  const user = await resolveRequestUser(request)
  if (!user) {
    return Response.json(
      { error: 'Authentication required. Provide a valid API key via Authorization: Bearer <key>.' },
      { status: 401 },
    )
  }

  const server = createMcpServer(user)
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless mode
  })

  try {
    await server.connect(transport)
    const response = await transport.handleRequest(request)
    return closeAfterResponse(response, () => {
      void server.close().catch(() => {})
    })
  } catch (err) {
    void server.close().catch(() => {})
    if (err instanceof ServiceError) {
      return Response.json(
        { error: err.message },
        { status: err.status },
      )
    }
    // Log the real error server-side; never leak raw DB/SQL messages.
    console.error('[mcp] Unexpected error:', err)
    return Response.json({ error: 'Internal server error' }, { status: 500 })
  }
}

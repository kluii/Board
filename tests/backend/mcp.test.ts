import { describe, expect, it } from 'vitest'
import { createMcpServer } from '~/mcp/server'
import type { ResolvedUser } from '~/types/kanban'

/**
 * MCP server tool registration tests.
 *
 * Verifies that all expected tools are registered on the MCP server
 * and that the server can be constructed without errors.
 */

const mockUser: ResolvedUser = {
  id: 'user-1',
  name: 'Test User',
  email: 'test@example.com',
  role: 'user',
  avatarSeed: null,
  slug: null,
  image: null,
}

const EXPECTED_TOOLS = [
  'list_boards',
  'get_board',
  'create_board',
  'update_board',
  'delete_board',
  'create_column',
  'update_column',
  'move_column',
  'delete_column',
  'create_card',
  'update_card',
  'move_card',
  'delete_card',
  'assign_card',
  'create_tag',
  'update_tag',
  'delete_tag',
  'list_board_members',
]

describe('MCP server tool registration', () => {
  it('creates a server without throwing', () => {
    expect(() => createMcpServer(mockUser)).not.toThrow()
  })

  it('registers all expected tools', () => {
    const server = createMcpServer(mockUser)
    // Access the underlying Server's registered tools via the private field.
    // The McpServer stores tools in _registeredTools.
    const registeredTools = (server as unknown as {
      _registeredTools: Record<string, unknown>
    })._registeredTools

    const toolNames = Object.keys(registeredTools)

    for (const expected of EXPECTED_TOOLS) {
      expect(toolNames).toContain(expected)
    }
  })

  it('registers exactly the expected number of tools', () => {
    const server = createMcpServer(mockUser)
    const registeredTools = (server as unknown as {
      _registeredTools: Record<string, unknown>
    })._registeredTools

    expect(Object.keys(registeredTools).length).toBe(EXPECTED_TOOLS.length)
  })

  it('each tool has a description', () => {
    const server = createMcpServer(mockUser)
    const registeredTools = (server as unknown as {
      _registeredTools: Record<string, { description?: string }>
    })._registeredTools

    for (const [name, tool] of Object.entries(registeredTools)) {
      expect(tool.description, `Tool ${name} should have a description`).toBeTruthy()
    }
  })
})

describe('MCP server info', () => {
  it('reports correct server name and version', () => {
    const server = createMcpServer(mockUser)
    const info = (server as unknown as {
      server: { _serverInfo: { name: string; version: string } }
    }).server._serverInfo

    expect(info.name).toBe('klui-board')
    expect(info.version).toBe('1.0.0')
  })
})

# MCP Server

Klui Board ships a **native Model Context Protocol server** at `/api/mcp` using Streamable HTTP. Point any MCP-compatible client (Claude Desktop, Cursor, custom agents) at it with a per-user API key.

Every user generates their own API keys. Every agent inherits its owner's **exact identity and permissions**. No shared service accounts, no privilege escalation.

## 1. Generate an API Key

Log into the web UI, go to **Settings → API Keys**, and create a key. Or via curl:

```bash
# Sign in to get a session cookie
curl -c cookies.txt -X POST http://localhost:3000/api/auth/sign-in/email \
  -H 'Content-Type: application/json' \
  -d '{"email":"you@example.com","password":"Str0ng!Pass"}'

# Create an API key
curl -b cookies.txt -X POST http://localhost:3000/api/auth/api-key/create \
  -H 'Content-Type: application/json' \
  -d '{"name":"my-agent"}'
```

## 2. Configure Your MCP Client

```json
{
  "mcpServers": {
    "klui-board": {
      "url": "http://localhost:3000/api/mcp",
      "type": "streamable-http",
      "headers": {
        "Authorization": "Bearer <YOUR_API_KEY>"
      }
    }
  }
}
```

The agent now operates **as you** — same boards, same permissions, same identity. If you're a `viewer` on a board, your agent is too.

## 3. The 18 MCP Tools

| Group | Tools |
|---|---|
| **Boards** (5) | `list_boards` · `get_board` · `create_board` · `update_board` · `delete_board` |
| **Columns** (4) | `create_column` · `update_column` · `move_column` · `delete_column` |
| **Cards** (5) | `create_card` · `update_card` · `move_card` · `delete_card` · `assign_card` |
| **Tags** (3) | `create_tag` · `update_tag` · `delete_tag` |
| **Members** (1) | `list_board_members` |

Every tool call goes through the same service layer as the REST API — permission checks and SSE broadcasts work identically.

## Authentication

Agents authenticate with `Authorization: Bearer <api_key>`. The same `resolveRequestUser()` function (`src/lib/auth-helpers.ts`) resolves both session cookies (for the web UI) and Bearer API keys (for agents) to the same user identity.

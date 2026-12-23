<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/logos/klui-white.svg" />
  <source media="(prefers-color-scheme: light)" srcset="public/logos/klui-dark.svg" />
  <img alt="Klui Board" src="public/logos/klui-dark.svg" width="280" />
</picture>

### The open-source Kanban board with a native MCP server.

**Drag, drop, and let your AI agents do the same — with your exact permissions.**

[English](./README.md) · [Français](./LISEZMOI.md)

<img src="https://img.shields.io/badge/License-MIT-blue" alt="MIT License" />
<img src="https://img.shields.io/badge/TanStack-Start-FF4154?logo=tanstack&logoColor=white" alt="TanStack Start" />
<img src="https://img.shields.io/badge/PostgreSQL-17-336791?logo=postgresql&logoColor=white" alt="PostgreSQL" />
<img src="https://img.shields.io/badge/MCP-Native-6B46C1" alt="MCP Native" />
<img src="https://img.shields.io/badge/Docker-Ready-2496ED?logo=docker&logoColor=white" alt="Docker" />

</div>

---

![Klui Board — Dark Mode](docs/screenshots/board-dark.png)

## Why Klui Board?

Most Kanban tools lock you into their cloud. Most AI integrations bolt on as an afterthought. **Klui Board** is different: it's a self-hosted, monochrome-first Kanban board where **AI agents are first-class citizens** — not a plugin, not a webhook, but a native [Model Context Protocol](https://modelcontextprotocol.io) server baked into the core.

Every user generates their own API keys. Every agent inherits its owner's **exact identity and permissions**. No shared service accounts, no privilege escalation, no Redis required.

## Screenshots

| Board — Light Mode | Card Detail Modal |
|:---:|:---:|
| ![Board Light](docs/screenshots/board-light.png) | ![Card Modal](docs/screenshots/card-modal.png) |
| Clean monochrome Kanban with dark wordmark | Markdown preview, tags & assignees |

| Dashboard | Activity Sidebar |
|:---:|:---:|
| ![Dashboard](docs/screenshots/dashboard.png) | _See hero screenshot above_ |
| All your boards, readable slugs, one-click import | Collapsible changelog with `MCP` badges for agent actions |

## Features

- **Tactile drag-and-drop** — Powered by [`@dnd-kit`](https://dndkit.com). Smooth cross-column glide, Trello-style click-and-drag horizontal canvas panning, and a minimal pinned scrollbar. Reordering updates a single row via fractional ranking.
- **Native MCP Server** — A full [Model Context Protocol](https://modelcontextprotocol.io) server at `/api/mcp` (Streamable HTTP) with **18 full-control tools**. Each user generates their own API keys; agents inherit the user's exact identity & permissions. No shared tokens, no admin backdoors.
- **Real-time collaboration, zero Redis** — PostgreSQL `LISTEN/NOTIFY` powers SSE updates out of the box. Open the same board in two browsers and watch changes stream in live.
- **Activity sidebar** — A collapsible roadmap/changelog panel on every board. Agent actions carry an `MCP` badge so you always know what came from a human and what came from an agent.
- **Quick Search & Filters** — `Cmd/Ctrl+K` to jump anywhere. Filter popover for tags, assignees, and unassigned cards.
- **Tags your way** — Optional colored tag pills or 4 monochrome patterns (`solid`, `dashed`, `dotted`, `outline`). Markdown card descriptions. Human-readable URLs like `/boards/alice/product-roadmap`.
- **Versioned JSON Export & Import** — Snapshot any board to a portable, versioned JSON file. Import recreates everything in a single transaction with fresh ordering — import data can never corrupt your board.
- **Self-hosted auth** — [Better Auth](https://better-auth.com) with a strong password policy (10+ chars, upper, lower, digit, symbol). The **first account becomes Server Admin**. Flip `ALLOW_SIGNUP=false` to lock the doors.
- **Winkfold avatars** — Generated monochrome avatars in 8 style packs (`WINKFOLD_STYLE` in `.env`), with custom PFP upload override per user.

## Architecture

```mermaid
flowchart LR
    subgraph Clients
        B["🌐 Browser"]
        A["🤖 MCP Agent"]
    end

    subgraph Server["TanStack Start"]
        SSR["React 19 SSR<br/>TanStack Router · Query"]
        AUTH["Better Auth<br/>Sessions · API Keys"]
        MCP["/api/mcp<br/>18 MCP Tools"]
        API["/api/*<br/>REST Routes"]
    end

    subgraph Data["PostgreSQL"]
        DB[("Tables<br/>boards · cards · tags · users")]
        LN["LISTEN/NOTIFY<br/>→ SSE real-time"]
    end

    B -->|HTTPS| SSR
    B -->|Session cookie| AUTH
    A -->|Bearer API key| MCP
    A -->|Bearer API key| API
    SSR --> DB
    AUTH --> DB
    MCP --> DB
    API --> DB
    DB -->|NOTIFY| LN
    LN -->|SSE stream| B
```

**Key design decisions:**

| Decision | Why |
|---|---|
| **Monochrome by default** | No accent-color chaos. Tags use border patterns; dark mode is the default, light mode via class toggle. |
| **Fractional ranking** | Columns and cards use lexicographic string positions (`src/lib/lexorank.ts`) — reordering touches one row, not the whole column. |
| **Zero-Redis real-time** | PostgreSQL `LISTEN/NOTIFY` on channel `klui_board_events` powers SSE (`src/lib/events.ts`). One less service to run. |
| **Dual auth, one identity** | Session cookies for the UI, `Authorization: Bearer <api_key>` for agents. Both resolve to the same user via `resolveRequestUser()` (`src/lib/auth-helpers.ts`). |
| **First-user-admin** | The very first registered account is promoted to `admin` atomically in a Better Auth `databaseHooks` hook. |

## Quick Start

### Docker Compose (recommended)

```bash
# 1. Copy the environment template
cp .env.example .env

# 2. Generate a secret for Better Auth
openssl rand -hex 32
#    ↑ paste the output as BETTER_AUTH_SECRET in .env

# 3. Launch
docker compose up -d
```

Open **http://localhost:3000**. The first registered account becomes the server admin.

### Local Development

```bash
# Start PostgreSQL
docker run -d --name klui-postgres \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=klui_board \
  -p 5432:5432 postgres:17-alpine

# Install & configure
npm install
cp .env.example .env

# Database
npm run db:generate   # generate migrations from schema
npm run db:migrate    # run pending migrations

# Go
npm run dev           # http://localhost:3000
npm test              # run Vitest unit tests
npm run build         # production build
```

## Configuration (`.env`)

| Variable | Default | Description |
|---|---|---|
| `DATABASE_URL` | `postgres://postgres:postgres@localhost:5432/klui_board` | PostgreSQL connection string |
| `BETTER_AUTH_SECRET` | `dev-secret-change-me-in-production` | Session signing secret. **Generate with `openssl rand -hex 32` in production.** |
| `BETTER_AUTH_URL` | `http://localhost:3000` | Public base URL for auth callbacks |
| `ALLOW_SIGNUP` | `true` | Set to `false` to disable new signups once at least one user exists |
| `WINKFOLD_STYLE` | `stamps` | Avatar style pack — see all 8 below |
| `PORT` | `3000` | HTTP port |
| `HOST` | `0.0.0.0` | Bind address |

### Winkfold avatar packs

Set `WINKFOLD_STYLE` to any of these 8 packs:

| Pack | Vibe |
|---|---|
| `all` | Mixed bag — a bit of everything |
| `doodles` | Hand-drawn sketches |
| `blocks` | Geometric color blocks |
| `profiles` | Abstract profile silhouettes |
| `bloom` | Organic floral shapes |
| `stamps` | Rubber-stamp textures *(default)* |
| `pixels` | 8-bit pixel art |
| `blots` | Ink blots & splatters |

Individual users can override their avatar with a custom PFP upload at any time.

## Connecting an AI Agent (MCP)

Klui Board ships a **native MCP server** at `/api/mcp` using Streamable HTTP. Point any MCP-compatible client (Claude Desktop, Cursor, custom agents) at it with a per-user API key.

### 1. Generate an API key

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

### 2. Configure your MCP client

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

### 3. The 18 MCP tools

| Group | Tools |
|---|---|
| **Boards** (5) | `list_boards` · `get_board` · `create_board` · `update_board` · `delete_board` |
| **Columns** (4) | `create_column` · `update_column` · `move_column` · `delete_column` |
| **Cards** (5) | `create_card` · `update_card` · `move_card` · `delete_card` · `assign_card` |
| **Tags** (3) | `create_tag` · `update_tag` · `delete_tag` |
| **Members** (1) | `list_board_members` |

Every tool call goes through the same service layer as the REST API — permission checks and SSE broadcasts work identically.

## Roles & Permissions

| Role | Read | Write | Manage Board | Manage Members |
|:---:|:---:|:---:|:---:|:---:|
| **owner** | ✅ | ✅ | ✅ | ✅ |
| **member** | ✅ | ✅ | ❌ | ❌ |
| **viewer** | ✅ | ❌ | ❌ | ❌ |

Server-wide `admin` (the first registered user) implicitly has owner-level access to every board.

## API Endpoints

| Endpoint | Method | Auth | Description |
|---|---|---|---|
| `/api/health` | GET | None | Liveness probe → `{ ok: true }` |
| `/api/config` | GET | None | Public config → `{ allowSignup, winkfoldStyle, hasUsers }` |
| `/api/auth/*` | ALL | — | Better Auth handler (sign-in, sign-up, sign-out, API keys) |
| `/api/boards` | GET/POST | Session/Bearer | List & create boards |
| `/api/boards/:id` | GET/PATCH/DELETE | Session/Bearer | Board detail, update, delete |
| `/api/boards/:id/events` | GET | Session/Bearer | SSE real-time event stream |
| `/api/boards/:id/activity` | GET | Session/Bearer | Activity changelog |
| `/api/boards/by-slug/:owner/:board` | GET | Session/Bearer | Board lookup by human-readable slug |
| `/api/mcp` | POST | Bearer | Native MCP server (Streamable HTTP) |

## Project Structure

```
src/
├── db/
│   ├── schema.ts        # Drizzle table definitions
│   ├── index.ts         # DB connection + Drizzle instance
│   └── migrate.ts       # Migration runner
├── lib/
│   ├── auth.ts          # Better Auth server config
│   ├── auth-helpers.ts  # resolveRequestUser (session or API key)
│   ├── password.ts      # Password policy validator
│   ├── avatar.ts        # Winkfold avatar URL builder
│   ├── permissions.ts   # Board role permission helpers
│   ├── lexorank.ts      # Fractional ranking
│   ├── slug.ts          # Human-readable URL slugs
│   └── events.ts        # PostgreSQL LISTEN/NOTIFY bus
├── mcp/
│   └── server.ts        # Native MCP server (18 tools)
├── services/            # Business logic (boards, cards, tags, …)
├── routes/              # TanStack Router file-based routes
│   ├── index.tsx        # Dashboard
│   ├── boards/$ownerSlug.$boardSlug.tsx  # Kanban board view
│   └── api/             # API routes
├── components/          # React components (KanbanBoard, CardModal, …)
└── styles/              # Monochrome design tokens

drizzle/                 # Generated SQL migrations
tests/                   # Vitest unit tests
docker/                  # Container entrypoint
```

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start dev server on `:3000` |
| `npm run build` | Build for production |
| `npm run start` | Start production server |
| `npm run typecheck` | Run `tsc --noEmit` |
| `npm test` | Run Vitest unit tests |
| `npm run db:generate` | Generate Drizzle migrations from schema |
| `npm run db:migrate` | Run pending migrations |
| `npm run db:studio` | Open Drizzle Studio |

## License

MIT — see [LICENSE](./LICENSE).

---

<div align="center">

**Built with** [TanStack Start](https://tanstack.com/start) · [Better Auth](https://better-auth.com) · [Drizzle ORM](https://orm.drizzle.team) · [PostgreSQL](https://postgresql.org) · [@dnd-kit](https://dndkit.com) · [MCP SDK](https://modelcontextprotocol.io)

</div>

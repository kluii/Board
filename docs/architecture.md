# Architecture

Technical deep-dive into how Klui Board works under the hood.

## Overview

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

## Key Design Decisions

| Decision | Why |
|---|---|
| **Monochrome by default** | No accent-color chaos. Tags use border patterns; dark mode is the default, light mode via class toggle. |
| **Fractional ranking** | Columns and cards use lexicographic string positions (`src/lib/lexorank.ts`) — reordering touches one row, not the whole column. |
| **Zero-Redis real-time** | PostgreSQL `LISTEN/NOTIFY` on channel `klui_board_events` powers SSE (`src/lib/events.ts`). One less service to run. |
| **Dual auth, one identity** | Session cookies for the UI, `Authorization: Bearer <api_key>` for agents. Both resolve to the same user via `resolveRequestUser()` (`src/lib/auth-helpers.ts`). |
| **First-user-admin** | The very first registered account is promoted to `admin` atomically in a Better Auth `databaseHooks` hook. |

## Real-Time Collaboration

Klui Board uses PostgreSQL `LISTEN/NOTIFY` on the channel `klui_board_events` to power Server-Sent Events (SSE) — no Redis required. Open the same board in two browsers and watch changes stream in live.

The SSE endpoint is `GET /api/boards/:id/events` (authenticated via session cookie or Bearer API key).

## JSON Export & Import

Snapshot any board to a portable, versioned JSON file. Import recreates everything in a single transaction with fresh ordering — import data can never corrupt your board.

## Screenshots

| Board — Light Mode | Card Detail Modal |
|:---:|:---:|
| ![Board Light](screenshots/board-light.png) | ![Card Modal](screenshots/card-modal.png) |
| Clean monochrome Kanban with dark wordmark | Markdown preview, tags & assignees |

| Dashboard | Board — Dark Mode |
|:---:|:---:|
| ![Dashboard](screenshots/dashboard.png) | ![Board Dark](screenshots/board-dark.png) |
| All your boards, readable slugs, one-click import | Default dark monochrome theme |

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
| `/api/config` | GET | None | Public config → `{ allowSignup, hasUsers }` |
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
│   ├── avatar.ts        # Minidenticon avatar URL builder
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

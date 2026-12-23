# Klui Board

Open-source, self-hosted Kanban board. Built with TanStack Start, PostgreSQL, Drizzle ORM, Better Auth, and a native MCP server. Strictly monochrome UI with Winkfold-generated avatars.

## Quick Start

### Docker (recommended)

```bash
cp .env.example .env
# Edit .env: set BETTER_AUTH_SECRET to a random value (openssl rand -hex 32)
docker compose up --build
```

Open http://localhost:3000. The first registered account becomes the server admin.

### Local development

```bash
# Start PostgreSQL (e.g. via Docker)
docker run -d --name klui-postgres \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=klui_board \
  -p 5432:5432 postgres:17-alpine

# Install dependencies
npm install

# Copy and configure environment
cp .env.example .env

# Generate and run migrations
npm run db:generate
npm run db:migrate

# Start dev server
npm run dev
```

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `DATABASE_URL` | `postgres://postgres:postgres@localhost:5432/klui_board` | PostgreSQL connection string |
| `BETTER_AUTH_SECRET` | `dev-secret-change-me-in-production` | Session signing secret. **Change in production.** |
| `BETTER_AUTH_URL` | `http://localhost:3000` | Public base URL for auth callbacks |
| `ALLOW_SIGNUP` | `true` | Set to `false` to disable new signups once at least one user exists |
| `WINKFOLD_STYLE` | `stamps` | Avatar style pack: `all`, `doodles`, `blocks`, `profiles`, `bloom`, `stamps`, `pixels`, `blots` |
| `PORT` | `3000` | HTTP port |
| `HOST` | `0.0.0.0` | Bind address |

## Architecture

```
┌─────────────────────────────────────────┐
│         TanStack Start (SSR)            │
│  React 19 · TanStack Router · Query     │
│  Tailwind CSS v4 (monochrome tokens)    │
├─────────────────────────────────────────┤
│  API Routes (/api/*)                    │
│  ├── /api/auth/*  → Better Auth         │
│  ├── /api/config  → public runtime cfg  │
│  ├── /api/health  → liveness probe      │
│  └── /api/mcp     → native MCP server   │
│              (Wave 2)                   │
├─────────────────────────────────────────┤
│  Better Auth                            │
│  ├── Email+password (strong policy)     │
│  ├── API keys (per-user, bearer)        │
│  └── First user → server admin          │
├─────────────────────────────────────────┤
│  Drizzle ORM → PostgreSQL               │
│  ├── user, session, account,            │
│  │   verification, apikey               │
│  ├── boards, board_members, columns,    │
│  │   cards, tags, card_tags,            │
│  │   card_assignees                     │
│  └── LISTEN/NOTIFY → SSE real-time      │
└─────────────────────────────────────────┘
```

### Key design decisions

- **Monochrome by design** — no accent colors. Tags are distinguished by border pattern (`solid`, `dashed`, `dotted`, `outline`). Dark mode is the default; light mode via class toggle.
- **Fractional ranking** — columns and cards use lexicographic string positions (`src/lib/lexorank.ts`) so reordering updates a single row.
- **Zero-Redis real-time** — PostgreSQL `LISTEN/NOTIFY` on channel `klui_board_events` powers SSE updates (`src/lib/events.ts`).
- **Dual auth** — session cookies for the UI, `Authorization: Bearer <api_key>` for agents/MCP. Both resolve to the same user via `resolveRequestUser()` (`src/lib/auth-helpers.ts`).
- **First-user-admin** — the very first registered account is promoted to `admin` atomically in a Better Auth `databaseHooks.user.create.before` hook.

## API Endpoints

| Endpoint | Method | Auth | Description |
|---|---|---|---|
| `/api/health` | GET | None | Liveness probe → `{ ok: true }` |
| `/api/config` | GET | None | Public config → `{ allowSignup, winkfoldStyle, hasUsers }` |
| `/api/auth/*` | ALL | — | Better Auth handler (sign-in, sign-up, sign-out, API keys) |
| `/api/mcp` | POST | Bearer | Native MCP server (Wave 2) |

### Authentication

**UI (session cookie):**
```bash
curl -c cookies.txt -X POST http://localhost:3000/api/auth/sign-in/email \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@example.com","password":"Str0ng!Pass"}'
```

**Agents (API key):**
```bash
# Create a key (authenticated)
curl -b cookies.txt -X POST http://localhost:3000/api/auth/api-key/create \
  -H 'Content-Type: application/json' \
  -d '{"name":"my-agent"}'

# Use the key
curl http://localhost:3000/api/boards \
  -H 'Authorization: Bearer <your_api_key>'
```

### Password policy

Minimum 10 characters, at least 1 uppercase, 1 lowercase, 1 digit, 1 symbol. Enforced server-side on signup and password change. The pure validator (`validatePassword` in `src/lib/password.ts`) returns structured per-rule results for live UI checklists.

## MCP Server (Wave 2 preview)

A native MCP server will be exposed at `/api/mcp`. Agents authenticate with per-user API keys and operate strictly under their owning user's identity and board permissions. Tools will cover boards, columns, cards, tags, and members.

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start dev server on :3000 |
| `npm run build` | Build for production |
| `npm run start` | Start production server |
| `npm run typecheck` | Run `tsc --noEmit` |
| `npm test` | Run Vitest unit tests |
| `npm run db:generate` | Generate Drizzle migrations from schema |
| `npm run db:migrate` | Run pending migrations |
| `npm run db:studio` | Open Drizzle Studio |

## Project Structure

```
src/
├── db/
│   ├── schema.ts        # Drizzle table definitions (JSDoc-documented)
│   ├── index.ts         # DB connection + Drizzle instance
│   └── migrate.ts       # Migration runner (tsx)
├── lib/
│   ├── auth.ts          # Better Auth server config
│   ├── auth-client.ts   # Better Auth React client
│   ├── auth-helpers.ts  # resolveRequestUser (session or API key)
│   ├── password.ts      # Password policy validator
│   ├── avatar.ts        # Winkfold avatar URL builder
│   ├── permissions.ts   # Board role permission helpers
│   ├── lexorank.ts      # Fractional ranking
│   └── events.ts        # PostgreSQL LISTEN/NOTIFY bus
├── routes/
│   ├── __root.tsx       # Root layout (dark mode default)
│   ├── index.tsx        # Home page
│   └── api/
│       ├── auth/$.ts    # Better Auth catch-all
│       ├── config.ts    # Public runtime config
│       └── health.ts    # Health check
├── styles/
│   └── app.css          # Monochrome design tokens
├── types/
│   └── kanban.ts        # Shared DTOs and contracts
└── router.tsx           # Router with QueryClient integration

drizzle/                 # Generated SQL migrations
tests/                   # Vitest unit tests
scripts/
└── migrate.mjs          # Standalone migration runner (Docker)
docker/
└── entrypoint.sh        # Container startup (migrations + server)
```

## License

MIT — see [LICENSE](./LICENSE).

# Setup Guide

Detailed installation and configuration instructions for Klui Board.

## Docker Compose (Recommended)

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

## Local Development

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
| `PORT` | `3000` | HTTP port |
| `HOST` | `0.0.0.0` | Bind address |
| `NODE_ENV` | `development` | Runtime environment |

### Klui Auth OIDC SSO (Optional)

When all three variables below are set, Klui Auth SSO is enabled and the local email/password login is replaced by "Continue with Klui". Leave all three empty to use standalone email/password auth.

| Variable | Description |
|---|---|
| `KLUI_AUTH_ISSUER` | OIDC issuer URL (e.g. `https://auth.klui.fr`) |
| `KLUI_AUTH_CLIENT_ID` | OAuth client ID |
| `KLUI_AUTH_CLIENT_SECRET` | OAuth client secret |

## Admin & Signup

- The **first registered account** is atomically promoted to `admin` via a Better Auth `databaseHooks` hook.
- Server-wide `admin` implicitly has owner-level access to every board.
- Set `ALLOW_SIGNUP=false` to lock the doors once at least one user exists.
- Individual users can override their avatar with a custom PFP upload at any time.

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

<div align="center">

[![Klui Board — Kanban](./docs/banner.png)](https://board.klui.fr)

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

## Overview

Klui Board is a self-hosted, monochrome-first Kanban board where **AI agents are first-class citizens** — not a plugin, but a native [Model Context Protocol](https://modelcontextprotocol.io) server baked into the core. Every user generates their own API keys; every agent inherits its owner's exact identity and permissions.

![Klui Board](./docs/screenshots/board-dark.png)

## Key Features

- **Native MCP Server** — 18 full-control tools at `/api/mcp`. Agents operate as you, with your exact permissions.
- **Real-time, zero Redis** — PostgreSQL `LISTEN/NOTIFY` powers live SSE updates out of the box.
- **Tactile drag-and-drop** — Smooth cross-column glide powered by [`@dnd-kit`](https://dndkit.com) with fractional ranking.
- **Versioned JSON Export & Import** — Snapshot any board to a portable file; import recreates everything in one transaction.
- **Self-hosted auth** — [Better Auth](https://better-auth.com) with strong password policy. First account becomes admin.

## Quick Start

```bash
cp .env.example .env
# Set BETTER_AUTH_SECRET to: openssl rand -hex 32
docker compose up -d
```

Open **http://localhost:3000**. The first registered account becomes the server admin.

## Documentation

| Guide | Description |
|---|---|
| [Setup](./docs/setup.md) | Installation, Docker, env vars, admin config |
| [Architecture](./docs/architecture.md) | Technical deep-dive, API, real-time, screenshots |
| [MCP Server](./docs/mcp.md) | AI agent integration, API keys, tools reference |
| [Credits](./docs/credits.md) | Open-source libraries and tools |

## License

MIT — see [LICENSE](./LICENSE).

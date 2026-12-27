<div align="center">

[![Klui Board — Kanban](./docs/banner.png)](https://board.klui.fr)

### Le Kanban open-source avec un serveur MCP natif.

**Glissez, déposez, et laissez vos agents IA faire pareil — avec vos permissions exactes.**

[English](./README.md) · [Français](./LISEZMOI.md)

<img src="https://img.shields.io/badge/Licence-MIT-blue" alt="Licence MIT" />
<img src="https://img.shields.io/badge/TanStack-Start-FF4154?logo=tanstack&logoColor=white" alt="TanStack Start" />
<img src="https://img.shields.io/badge/PostgreSQL-17-336791?logo=postgresql&logoColor=white" alt="PostgreSQL" />
<img src="https://img.shields.io/badge/MCP-Natif-6B46C1" alt="MCP Natif" />
<img src="https://img.shields.io/badge/Docker-Prêt-2496ED?logo=docker&logoColor=white" alt="Docker" />

</div>

---

## Aperçu

Klui Board est un tableau Kanban auto-hébergé, monochrome par design, où **les agents IA sont des citoyens de première classe** — pas un plugin, mais un serveur [Model Context Protocol](https://modelcontextprotocol.io) natif intégré au cœur du produit. Chaque utilisateur génère ses propres clés API ; chaque agent hérite de l'identité et des permissions exactes de son propriétaire.

![Klui Board](./docs/screenshots/board-dark.png)

## Fonctionnalités clés

- **Serveur MCP natif** — 18 outils full-control à `/api/mcp`. Les agents opèrent en tant que vous, avec vos permissions exactes.
- **Temps réel, zéro Redis** — `LISTEN/NOTIFY` de PostgreSQL alimente les mises à jour SSE dès l'installation.
- **Glisser-déposer tactile** — Glissement fluide entre colonnes propulsé par [`@dnd-kit`](https://dndkit.com) avec classement fractionnaire.
- **Export & import JSON versionné** — Snapshot de n'importe quel tableau dans un fichier portable ; l'import recrée tout en une transaction.
- **Auth auto-hébergée** — [Better Auth](https://better-auth.com) avec politique de mot de passe forte. Le premier compte devient admin.

## Démarrage rapide

```bash
cp .env.example .env
# Définissez BETTER_AUTH_SECRET avec : openssl rand -hex 32
docker compose up -d
```

Ouvrez **http://localhost:3000**. Le premier compte enregistré devient l'administrateur serveur.

## Documentation

| Guide | Description |
|---|---|
| [Installation](./docs/setup.md) | Installation, Docker, variables d'environnement, config admin |
| [Architecture](./docs/architecture.md) | Plongée technique, API, temps réel, captures d'écran |
| [Serveur MCP](./docs/mcp.md) | Intégration agents IA, clés API, référence des outils |
| [Crédits](./docs/credits.md) | Bibliothèques et outils open-source |

## Licence

MIT — voir [LICENSE](./LICENSE).

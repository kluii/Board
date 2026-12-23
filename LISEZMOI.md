<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/logos/klui-white.svg" />
  <source media="(prefers-color-scheme: light)" srcset="public/logos/klui-dark.svg" />
  <img alt="Klui Board" src="public/logos/klui-dark.svg" width="280" />
</picture>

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

![Klui Board — Mode sombre](docs/screenshots/board-dark.png)

## Pourquoi Klui Board ?

La plupart des outils Kanban vous enferment dans leur cloud. La plupart des intégrations IA sont ajoutées après coup. **Klui Board** est différent : c'est un tableau Kanban auto-hébergé, monochrome par design, où **les agents IA sont des citoyens de première classe** — pas un plugin, pas un webhook, mais un serveur [Model Context Protocol](https://modelcontextprotocol.io) natif intégré au cœur du produit.

Chaque utilisateur génère ses propres clés API. Chaque agent hérite de l'**identité et des permissions exactes** de son propriétaire. Pas de comptes de service partagés, pas d'escalade de privilèges, pas de Redis requis.

## Captures d'écran

| Tableau — Mode clair | Fenêtre de détail de carte |
|:---:|:---:|
| ![Tableau clair](docs/screenshots/board-light.png) | ![Fenêtre carte](docs/screenshots/card-modal.png) |
| Kanban monochrome épuré avec wordmark sombre | Aperçu Markdown, tags et assignés |

| Tableau de bord | Barre latérale Activity |
|:---:|:---:|
| ![Tableau de bord](docs/screenshots/dashboard.png) | _Voir la capture hero ci-dessus_ |
| Tous vos tableaux, slugs lisibles, import en un clic | Changelog repliable avec badges `MCP` pour les actions d'agents |

## Fonctionnalités

- **Glisser-déposer tactile** — Propulsé par [`@dnd-kit`](https://dndkit.com). Glissement fluide entre colonnes, panoramique horizontal du canvas à la Trello (clic-glisser), et scrollbar épinglée minimaliste. La réorganisation ne met à jour qu'une seule ligne grâce au classement fractionnaire.
- **Serveur MCP natif** — Un serveur [Model Context Protocol](https://modelcontextprotocol.io) complet à `/api/mcp` (Streamable HTTP) avec **18 outils full-control**. Chaque utilisateur génère ses propres clés API ; les agents héritent de l'identité et des permissions exactes de l'utilisateur. Pas de tokens partagés, pas de portes dérobées admin.
- **Collaboration temps réel, zéro Redis** — `LISTEN/NOTIFY` de PostgreSQL alimente les mises à jour SSE dès l'installation. Ouvrez le même tableau dans deux navigateurs et regardez les changements arriver en direct.
- **Barre latérale Activity** — Un panneau roadmap/changelog repliable sur chaque tableau. Les actions d'agents portent un badge `MCP` pour savoir ce qui vient d'un humain et ce qui vient d'un agent.
- **Recherche rapide & filtres** — `Cmd/Ctrl+K` pour sauter partout. Popover de filtres pour les tags, les assignés et les cartes non assignées.
- **Tags à votre façon** — Pills de tags colorés optionnels ou 4 motifs monochromes (`solid`, `dashed`, `dotted`, `outline`). Descriptions de cartes en Markdown. URLs lisibles comme `/boards/alice/feuille-de-route`.
- **Export & import JSON versionné** — Snapshot de n'importe quel tableau dans un fichier JSON portable et versionné. L'import recrée tout en une seule transaction avec un nouvel ordre — les données importées ne peuvent jamais corrompre votre tableau.
- **Auth auto-hébergée** — [Better Auth](https://better-auth.com) avec politique de mot de passe forte (10+ caractères, majuscule, minuscule, chiffre, symbole). Le **premier compte devient administrateur serveur**. Passez `ALLOW_SIGNUP=false` pour verrouiller les portes.
- **Avatars Winkfold** — Avatars monochromes générés en 8 packs de styles (`WINKFOLD_STYLE` dans `.env`), avec override par upload de PFP personnalisé par utilisateur.

## Architecture

```mermaid
flowchart LR
    subgraph Clients
        B["🌐 Navigateur"]
        A["🤖 Agent MCP"]
    end

    subgraph Server["TanStack Start"]
        SSR["React 19 SSR<br/>TanStack Router · Query"]
        AUTH["Better Auth<br/>Sessions · Clés API"]
        MCP["/api/mcp<br/>18 outils MCP"]
        API["/api/*<br/>Routes REST"]
    end

    subgraph Data["PostgreSQL"]
        DB[("Tables<br/>boards · cards · tags · users")]
        LN["LISTEN/NOTIFY<br/>→ SSE temps réel"]
    end

    B -->|HTTPS| SSR
    B -->|Cookie de session| AUTH
    A -->|Clé API Bearer| MCP
    A -->|Clé API Bearer| API
    SSR --> DB
    AUTH --> DB
    MCP --> DB
    API --> DB
    DB -->|NOTIFY| LN
    LN -->|Flux SSE| B
```

**Décisions de conception clés :**

| Décision | Pourquoi |
|---|---|
| **Monochrome par défaut** | Pas de chaos de couleurs d'accent. Les tags utilisent des motifs de bordure ; le mode sombre est le défaut, le mode clair via toggle de classe. |
| **Classement fractionnaire** | Les colonnes et cartes utilisent des positions de chaînes lexicographiques (`src/lib/lexorank.ts`) — réorganiser ne touche qu'une ligne, pas toute la colonne. |
| **Temps réel zéro Redis** | `LISTEN/NOTIFY` de PostgreSQL sur le canal `klui_board_events` alimente le SSE (`src/lib/events.ts`). Un service de moins à faire tourner. |
| **Double auth, une identité** | Cookies de session pour l'UI, `Authorization: Bearer <clé_api>` pour les agents. Les deux résolvent le même utilisateur via `resolveRequestUser()` (`src/lib/auth-helpers.ts`). |
| **Premier-utilisateur-admin** | Le tout premier compte enregistré est promu `admin` atomiquement dans un hook `databaseHooks` de Better Auth. |

## Démarrage rapide

### Docker Compose (recommandé)

```bash
# 1. Copier le template d'environnement
cp .env.example .env

# 2. Générer un secret pour Better Auth
openssl rand -hex 32
#    ↑ coller le résultat dans BETTER_AUTH_SECRET du .env

# 3. Lancer
docker compose up -d
```

Ouvrez **http://localhost:3000**. Le premier compte enregistré devient l'administrateur serveur.

### Développement local

```bash
# Démarrer PostgreSQL
docker run -d --name klui-postgres \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=klui_board \
  -p 5432:5432 postgres:17-alpine

# Installer & configurer
npm install
cp .env.example .env

# Base de données
npm run db:generate   # générer les migrations depuis le schéma
npm run db:migrate    # exécuter les migrations en attente

# C'est parti
npm run dev           # http://localhost:3000
npm test              # lancer les tests unitaires Vitest
npm run build         # build de production
```

## Configuration (`.env`)

| Variable | Défaut | Description |
|---|---|---|
| `DATABASE_URL` | `postgres://postgres:postgres@localhost:5432/klui_board` | Chaîne de connexion PostgreSQL |
| `BETTER_AUTH_SECRET` | `dev-secret-change-me-in-production` | Secret de signature de session. **Générez avec `openssl rand -hex 32` en production.** |
| `BETTER_AUTH_URL` | `http://localhost:3000` | URL de base publique pour les callbacks d'auth |
| `ALLOW_SIGNUP` | `true` | Passez à `false` pour désactiver les nouvelles inscriptions une fois qu'au moins un utilisateur existe |
| `WINKFOLD_STYLE` | `stamps` | Pack de style d'avatar — voir les 8 ci-dessous |
| `PORT` | `3000` | Port HTTP |
| `HOST` | `0.0.0.0` | Adresse de binding |

### Packs d'avatars Winkfold

Définissez `WINKFOLD_STYLE` sur l'un de ces 8 packs :

| Pack | Ambiance |
|---|---|
| `all` | Mélange — un peu de tout |
| `doodles` | Croquis dessinés à la main |
| `blocks` | Blocs de couleurs géométriques |
| `profiles` | Silhouettes de profil abstraites |
| `bloom` | Formes organiques florales |
| `stamps` | Textures de tampon encreur *(défaut)* |
| `pixels` | Pixel art 8-bit |
| `blots` | Taches d'encre & éclaboussures |

Chaque utilisateur peut remplacer son avatar par un upload de PFP personnalisé à tout moment.

## Connecter un agent IA (MCP)

Klui Board embarque un **serveur MCP natif** à `/api/mcp` utilisant Streamable HTTP. Pointez n'importe quel client compatible MCP (Claude Desktop, Cursor, agents personnalisés) dessus avec une clé API par utilisateur.

### 1. Générer une clé API

Connectez-vous à l'UI web, allez dans **Paramètres → Clés API**, et créez une clé. Ou via curl :

```bash
# Se connecter pour obtenir un cookie de session
curl -c cookies.txt -X POST http://localhost:3000/api/auth/sign-in/email \
  -H 'Content-Type: application/json' \
  -d '{"email":"vous@exemple.com","password":"Str0ng!Pass"}'

# Créer une clé API
curl -b cookies.txt -X POST http://localhost:3000/api/auth/api-key/create \
  -H 'Content-Type: application/json' \
  -d '{"name":"mon-agent"}'
```

### 2. Configurer votre client MCP

```json
{
  "mcpServers": {
    "klui-board": {
      "url": "http://localhost:3000/api/mcp",
      "type": "streamable-http",
      "headers": {
        "Authorization": "Bearer <VOTRE_CLE_API>"
      }
    }
  }
}
```

L'agent opère maintenant **en tant que vous** — mêmes tableaux, mêmes permissions, même identité. Si vous êtes `viewer` sur un tableau, votre agent l'est aussi.

### 3. Les 18 outils MCP

| Groupe | Outils |
|---|---|
| **Tableaux** (5) | `list_boards` · `get_board` · `create_board` · `update_board` · `delete_board` |
| **Colonnes** (4) | `create_column` · `update_column` · `move_column` · `delete_column` |
| **Cartes** (5) | `create_card` · `update_card` · `move_card` · `delete_card` · `assign_card` |
| **Tags** (3) | `create_tag` · `update_tag` · `delete_tag` |
| **Membres** (1) | `list_board_members` |

Chaque appel d'outil passe par la même couche de services que l'API REST — les vérifications de permissions et les broadcasts SSE fonctionnent à l'identique.

## Rôles & permissions

| Rôle | Lecture | Écriture | Gérer le tableau | Gérer les membres |
|:---:|:---:|:---:|:---:|:---:|
| **owner** | ✅ | ✅ | ✅ | ✅ |
| **member** | ✅ | ✅ | ❌ | ❌ |
| **viewer** | ✅ | ❌ | ❌ | ❌ |

L'`admin` serveur (le premier utilisateur enregistré) a implicitement un accès niveau owner sur chaque tableau.

## Endpoints API

| Endpoint | Méthode | Auth | Description |
|---|---|---|---|
| `/api/health` | GET | Aucune | Sonde de vie → `{ ok: true }` |
| `/api/config` | GET | Aucune | Config publique → `{ allowSignup, winkfoldStyle, hasUsers }` |
| `/api/auth/*` | ALL | — | Handler Better Auth (connexion, inscription, déconnexion, clés API) |
| `/api/boards` | GET/POST | Session/Bearer | Lister & créer des tableaux |
| `/api/boards/:id` | GET/PATCH/DELETE | Session/Bearer | Détail, mise à jour, suppression de tableau |
| `/api/boards/:id/events` | GET | Session/Bearer | Flux d'événements SSE temps réel |
| `/api/boards/:id/activity` | GET | Session/Bearer | Changelog d'activité |
| `/api/boards/by-slug/:owner/:board` | GET | Session/Bearer | Recherche de tableau par slug lisible |
| `/api/mcp` | POST | Bearer | Serveur MCP natif (Streamable HTTP) |

## Structure du projet

```
src/
├── db/
│   ├── schema.ts        # Définitions de tables Drizzle
│   ├── index.ts         # Connexion DB + instance Drizzle
│   └── migrate.ts       # Runner de migrations
├── lib/
│   ├── auth.ts          # Config serveur Better Auth
│   ├── auth-helpers.ts  # resolveRequestUser (session ou clé API)
│   ├── password.ts      # Validateur de politique de mot de passe
│   ├── avatar.ts        # Builder d'URL d'avatar Winkfold
│   ├── permissions.ts   # Helpers de permissions de rôles de tableau
│   ├── lexorank.ts      # Classement fractionnaire
│   ├── slug.ts          # Slugs d'URL lisibles
│   └── events.ts        # Bus LISTEN/NOTIFY PostgreSQL
├── mcp/
│   └── server.ts        # Serveur MCP natif (18 outils)
├── services/            # Logique métier (boards, cards, tags, …)
├── routes/              # Routes file-based TanStack Router
│   ├── index.tsx        # Tableau de bord
│   ├── boards/$ownerSlug.$boardSlug.tsx  # Vue tableau Kanban
│   └── api/             # Routes API
├── components/          # Composants React (KanbanBoard, CardModal, …)
└── styles/              # Tokens de design monochrome

drizzle/                 # Migrations SQL générées
tests/                   # Tests unitaires Vitest
docker/                  # Entrypoint container
```

## Scripts

| Commande | Description |
|---|---|
| `npm run dev` | Démarrer le serveur de dev sur `:3000` |
| `npm run build` | Build de production |
| `npm run start` | Démarrer le serveur de production |
| `npm run typecheck` | Lancer `tsc --noEmit` |
| `npm test` | Lancer les tests unitaires Vitest |
| `npm run db:generate` | Générer les migrations Drizzle depuis le schéma |
| `npm run db:migrate` | Exécuter les migrations en attente |
| `npm run db:studio` | Ouvrir Drizzle Studio |

## Licence

MIT — voir [LICENSE](./LICENSE).

---

<div align="center">

**Construit avec** [TanStack Start](https://tanstack.com/start) · [Better Auth](https://better-auth.com) · [Drizzle ORM](https://orm.drizzle.team) · [PostgreSQL](https://postgresql.org) · [@dnd-kit](https://dndkit.com) · [SDK MCP](https://modelcontextprotocol.io)

</div>

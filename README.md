# Void Layer

Void Layer is a web game: an idle expedition game with MMORPG foundations. The
player is a soul that arrives in a place gathering lost souls, and sends a party
up a tower of 100 floors. The player reads a chapter, chooses a route, prepares
the party, fights a turn-based battle and decides what to do next. A battle is
automatic by default and the player can take control of its turns at any time.
An expedition has no fixed wait: it stays as it was left while the game is
closed. The current prototype keeps an expedition in the browser only.

The vision and the decisions for the first prototype are in
[game design](docs/game-design.md).

## Current state

The game is an early prototype.

- `apps/web/game` is built with Pixora on PixiJS and served at `/play/`. It has
  a first playable scene: choose a route and a preparation, fight a turn-based
  battle, automatic unless the player takes control, and get a result. The figures are mock values and the text is
  provisional.
- The rest of the repository is the runtime inherited from Visomi Stack: public
  site, authentication, account application, API, realtime, worker and
  deployment definitions. It works, and it still carries the template's names,
  copy and examples in many places.

See [roadmap and where to help](docs/game-design.md#roadmap-and-where-to-help)
for the planned work. The author's issue tracker is private, so that section is
the public list.

## Run it locally

Use Node from `.node-version` and pnpm from `package.json#devEngines`. Install
the dependencies from the repository root:

```sh
pnpm install --frozen-lockfile
```

### Game only

```sh
NX_DAEMON=false pnpm nx serve web-game
pnpm ports
```

Open `http://127.0.0.1:<game-port>/play/` with the `game` port printed by
`pnpm ports`. This needs no database and no containers.

### Full runtime

The site, authentication, account application, API and game run together behind
the gateway. PostgreSQL, Redis and MinIO run in containers through
`pnpm dev:compose`, a wrapper around `podman compose` that assigns a Compose
project and loopback ports to this checkout.

Copy `.env.example` to a private `.env` and set a high-entropy `SESSION_SECRET`
of at least 32 bytes. Then start the dependencies, apply the migrations and
start the live-reload supervisor on the host:

```sh
pnpm dev:compose up -d postgres redis minio minio-init
pnpm dev:compose run --rm database-init
pnpm dev
```

The site is at `http://site.stack.localhost:<dev-port>` and the game at
`/play/` on the same host. Print the port with `pnpm --silent ports dev`. Auth,
the account application and the vault example use the `auth.`, `app.` and
`vault.` hosts on the same port.

To run the applications from the container image instead of the host
supervisor:

```sh
pnpm dev:compose up --build app
```

This builds and starts the gateway image, and brings up PostgreSQL and the
database initialization with it. Redis and MinIO are separate services; start
them as shown above when you need them. The mail worker is optional and sits
behind the `mail-worker` Compose profile.

If the ports are occupied, export `DEV_PORT_BASE` with the start of a free
block. [Development](docs/development.md) covers ports, live reload, database
initialization and the Compose-backed tests.

## Repository layout

```text
apps/
  web/
    game/        # web-game: the Pixora game, served at /play/
    game-e2e/    # web-game-e2e: browser tests for the game
    site/        # web-site: Astro public website
    auth/        # web-auth: Angular sign-in and account ceremonies
    app/         # web-app: Angular account application
    vault/       # web-vault: Angular vault example from the template
    api/         # web-api: Express API with authentication
    gateway/     # web-gateway: serves the compiled applications by host
    realtime/    # web-realtime: Socket.IO
    edge/        # web-edge: Cloudflare malformed-path guard
  jobs/
    worker/      # jobs-worker: BullMQ consumer for mail
libs/            # shared backend, frontend, persistence, testing and tooling
tools/           # development, deployment, branding and E2E selection scripts
docs/            # architecture, development, deployment and game design
assets/brand/    # brand sources
.railway/        # deployment definitions
```

[Architecture](docs/architecture.md) describes the runtime boundaries. The
[origin layout proposal](docs/architecture/adr/origin-layout.md) describes how
the site, the game, the account pages and authentication are meant to share
hosts.

## Origin: Visomi Stack

This repository was initialized from Visomi Stack, a reusable Nx and pnpm
application foundation, at commit `61ee116`. Everything in that commit is
inherited:

- the Nx workspace, toolchain, lint rules, hooks and CI;
- the Astro site, the Angular auth, account and vault applications, and the
  shared UI library;
- the Express API with passkey, password, Google, email code and TOTP
  authentication, sessions and recovery;
- the gateway, the Socket.IO realtime service and the BullMQ worker;
- PostgreSQL persistence with Drizzle migrations, and the browser vault example;
- observability, visit analytics with consent, and localization in English and
  Spanish;
- Compose files, the container image and the Railway definitions;
- the `nx-stack` conformance tooling and `stack.json`.

Internal package names keep the `@visomi-stack/*` scope, and local hosts use
`*.stack.localhost`. The game keeps the full runtime because accounts and
multiplayer are part of its foundations. Which inherited parts will be removed
is an open decision recorded in [game design](docs/game-design.md#open-questions).

Most documents under `docs/` were written for the template and still describe
it under that name. They remain the reference for the inherited runtime.

## Documentation

- [Game design](docs/game-design.md): vision, first prototype, open questions and roadmap.
- [Contributing](CONTRIBUTING.md): how to propose changes and which checks to run.
- [Development](docs/development.md): project discovery, ports, live reload, tests and conventions.
- [Architecture](docs/architecture.md): runtime structure and boundaries.
- [Origin layout proposal](docs/architecture/adr/origin-layout.md): hosts and paths for the site, game, account and auth.
- [Deployment and telemetry](docs/deployment.md): build artifacts, CI checks and capture policies.
- [API authentication and persistence](apps/web/api/README.md): schema, migrations and endpoints.
- [Agent guidance](AGENTS.md): repository instructions for coding agents.

## Licence

`package.json` declares `MIT`. The repository has no root licence file yet;
the only one is `libs/tooling/nx-stack/LICENSE`, for that package. The author
has not yet decided the licence text for the code or the licence of the art and
story.

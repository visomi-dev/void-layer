# Contributing to Void Layer

Void Layer is developed in the open so that anyone can pick it up or help. The
author's issue tracker and design notes are private. Everything a contributor
needs is meant to be in this repository; if something is missing, open an issue
and ask.

## Where the open work is

[Roadmap and where to help](docs/game-design.md#roadmap-and-where-to-help) lists
the work fronts. [Open questions](docs/game-design.md#open-questions) lists the
decisions the author has not made yet. Do not settle an open question in a pull
request; raise it in an issue first.

## Proposing a change

1. Open an issue that describes the problem or the proposal before starting
   consequential work. Small fixes can go straight to a pull request.
2. Create a branch from `main` and keep the change small and reviewable.
3. Run the checks relevant to the change and list them, with their results and
   limits, in the pull request.
4. Update the documentation when behavior changes.

Keep one concern per pull request. Report unrelated bugs separately instead of
fixing them in passing. Do not add dependencies, layers or configuration for
needs that do not exist yet.

## Setup

Follow [Run it locally](README.md#run-it-locally). Use Node from `.node-version`
and pnpm from `package.json#devEngines`. Run Nx through pnpm.

Local dependency services (PostgreSQL, Redis, MinIO) run in containers through
`pnpm dev:compose`. The Compose-backed tests default to `podman compose`; see
[Compose-backed tests](docs/development.md#compose-backed-tests).

## Checks

List the projects and inspect their targets before choosing commands:

```sh
NX_DAEMON=false pnpm nx show projects --json
NX_DAEMON=false pnpm nx show project web-game --json
```

Checks for the projects affected by your branch:

```sh
pnpm nx affected -t lint typecheck typecheck-tests
pnpm nx affected -t build test
pnpm nx format:check
```

Use `pnpm nx run-many -t <targets> -p <projects>` to check named projects
instead.

Guards that CI runs on every pull request:

```sh
pnpm nx run nx-stack:stack-check
pnpm nx run web-app-e2e:e2e-impact-check
```

`stack-check` verifies conformance with the inherited Stack rules described in
`stack.json` and the [tooling README](libs/tooling/nx-stack/README.md).
`e2e-impact-check` validates the workspace's E2E tags and the mappings from
source paths to those tags. It does not prove that browser specs cover a change,
and Markdown files are excluded from the mapping; see
[affected end-to-end specs](docs/development.md#affected-end-to-end-specs).

Browser and request suites:

```sh
NX_DAEMON=false pnpm nx e2e web-game-e2e
pnpm nx e2e web-api
pnpm nx e2e web-gateway
pnpm exec tsx tools/e2e-impact/cli.ts run web-app-e2e
```

For Markdown-only changes:

```sh
pnpm exec prettier --check README.md CONTRIBUTING.md docs/game-design.md
git diff --check origin/main...HEAD
```

Some unit suites enforce a coverage gate of 100% statements, branches, functions
and lines per source file. The gate is set in the Vitest configuration of
`apps/web/{api,gateway,edge}`, `libs/backend/{db,shared}`,
`libs/web/backend/shared` and `libs/development/testing`. Other suites,
including `apps/web/game`, configure no coverage threshold.
[Verification](docs/development.md#verification) describes the gate and what
each suite covers.

Never report a check as passed without running it. If you skip a check, say so.

## Hooks

Husky installs three hooks with the dependencies:

- pre-commit runs lint-staged, which formats and lints the staged files;
- commit-msg runs Commitlint;
- pre-push runs the affected `lint` and `typecheck` targets for the commits
  being pushed.

## Commit messages

Use [Conventional Commits](https://www.conventionalcommits.org/), enforced by
Commitlint with `@commitlint/config-conventional`. The header is at most 120
characters and each body line at most 240.

```text
feat(game): add the route comparison screen
fix(gateway): redirect /play to /play/
docs: describe the first prototype loop
```

## Language

Write code, comments, documentation, commit messages and development artifacts
in English. Comments explain intent or constraints that are not obvious from the
code, not the editing history. Player-facing text is localized in English and
Spanish.

## Architecture

- Organize features around game and business capabilities, not global
  controller, service or repository folders. Put only cross-cutting
  infrastructure in shared libraries.
- Keep game rules separate from the reusable Stack runtime.
- The gateway consumes compiled application output. It does not import
  application source or an entrypoint that starts a listener.

[Architecture](docs/architecture.md) and [AGENTS.md](AGENTS.md) hold the full
working agreement. It applies to people as well as to coding agents.

## Privacy and data

- Use synthetic fixtures in tests, examples, screenshots and documentation.
  Never commit customer or player data.
- Keep credentials, tokens, private environment values and `.env` files out of
  source, documentation, logs and reports.
- Telemetry uses allowlisted fields and controlled values. Do not record
  request or response bodies, cookies, tokens, IP addresses, user agents, player
  or customer identifiers (including hashes), raw URLs or query strings,
  database values, or raw exception messages and stacks.
- Inspect screenshots, traces, HAR files, logs and reports before attaching
  them to an issue or pull request.
- Do not enable third-party instrumentation, exporters or external data
  transmission without an explicit capture policy agreed in an issue.

## Art, story and licence

`package.json` declares `MIT`. The licence text for the code and the licence of
the art and story have not been decided by the author. Ask in an issue before
contributing art or story material, and contribute only work you have the right
to share.

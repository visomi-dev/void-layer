---
title: Origin layout for Void Layer
status: Proposed
date: 2026-12-24
owners: Product owner
related: [VIS-460]
---

# Origin layout for Void Layer

## Context

The proposed public entry point is `https://void-layer.visomi.dev`, with the
site at `/`, the game at `/play/`, account pages under a dedicated path,
HTTP APIs at `/api`, and realtime at `/socket.io`. Sign-in and account
verification would stay at `https://auth-void-layer.visomi.dev`. The game needs
the account session, authorized API calls, and realtime multiplayer.

Today the gateway requires distinct site, auth, app, and vault hosts. It
selects a surface by exact host and the site rejects application API requests.
The site serves a public game placeholder under `/play/`. The existing
split-host Socket.IO endpoint belongs to vault. Account management and the
Cloud Example belong to app. The app and vault hosts are interim while this
proposal is evaluated.
[Origin validation](../../../apps/web/gateway/src/web-origins.ts#L8),
[gateway dispatch](../../../apps/web/gateway/src/app.ts#L235),
[site API rejection](../../../apps/web/gateway/src/app.ts#L138),
[realtime composition](../../../apps/web/gateway/src/main.ts#L309).

## Proposed decision

Build the authenticated game on the app host first and keep the public entry
point at `/play/`. Consolidate app and site only after the product owner
accepts the shared browser trust boundary and the migration gates pass.
Keep auth on its dedicated host. Decide vault retirement separately after
checking for credentials, provisioned devices, pending writes, and retained
Vault data.

### Routing and handoff on the main origin

- Define an explicit route ownership table. Keep Astro at `/` and its existing
  localized URLs, keep game assets under `/play/assets/`, reserve
  `/account/{locale}/` for Angular documents and bundles, and dispatch
  `/api`, the session continuation endpoints, and approved telemetry paths
  before Astro. Adjust Angular locale base paths, SSR asset handling and
  navigation, and update Astro links. Route by validated host and reserved path
  before selecting authentication or CSP. Preserve method/path allowlists,
  localized 404s, source-map blocking, legacy document redirects, and the
  closed game namespace. Keep actual auth-only APIs on auth.
  [Gateway routing](../../../apps/web/gateway/src/app.ts#L55),
  [API allowlists](../../../apps/web/gateway/src/surface-api.ts#L47),
  [Angular locale bases](../../../apps/web/app/project.json#L75),
  [transferred host configuration](../../../libs/web/frontend/angular/src/app/hosts.ts#L13).
- Model main as one host with public and session-bearing routes. The current
  four-origin validator rejects duplicate hosts and host dispatch would select
  the app router ahead of the site. Update the topology contract, route
  ownership and readiness checks together. Retain single `Host` validation,
  matching forwarded authority, exact configured origins and RP ID checks.
  Add explicit continuation targets for the game and prefixed account pages.
  The current allowlist expects localized paths and resolves ownership to app
  or vault. Update Angular's auth-return navigation along with that contract.
  [Origin validation](../../../apps/web/gateway/src/web-origins.ts#L8),
  [target allowlist](../../../apps/web/gateway/src/web-origins.ts#L150),
  [destination links](../../../libs/web/frontend/angular/src/app/auth/shared/navigation.ts#L107).
- Point the logical app destination at main. Keep the destination-host proof
  cookie and the browser-bound 60-second code that auth issues for a full
  session. Exchange once on main, strip the exchange parameters by redirect,
  and use the resulting session for game, account, and API access. The
  exchange signs the same database session ID with the destination's signing
  key. Visits from the old app host need a fresh handoff. Keep the auth cookie
  separate and preserve shared revocation, logout, and step-up across hosts.
  Keep session and continuation responses out of caches and referrers.
  [Continuation endpoints](../../../apps/web/gateway/src/session-continuation.ts#L23),
  [issue and exchange](../../../apps/web/api/src/auth/sessions/handoff.ts#L15),
  [session middleware](../../../apps/web/api/src/auth/runtime.ts#L112).
- Use the existing host-only app cookie on main with `Secure`, `HttpOnly`,
  `SameSite=Lax`, `Path=/`, and no `Domain`. The `__Host-` prefix requires
  host-wide path scope. The cookie will accompany requests for public pages
  and game assets on main. Keep public pages and asset serving independent
  of session state and keep personalized HTML and API responses out of shared
  caches. For mutations retain the exact configured `Origin` check and
  session CSRF token, including game endpoints. Apply authorization and
  validation server-side for every account and multiplayer action. Keep CORS
  closed to other origins.
  [Cookie scope](../../../apps/web/api/src/auth/shared/config.ts#L83),
  [gateway origin check](../../../apps/web/gateway/src/web-origins.ts#L71),
  [CSRF middleware](../../../apps/web/api/src/auth/shared/security.ts#L11),
  [cookie requirements](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie).

### Document policy, realtime, and telemetry

- Keep response-specific CSP and nonce ownership. Angular's SSR response
  substitutes the gateway nonce into bootstrap and hydration markup. Astro
  uses its nonce for article JSON-LD. The static game uses local compiled assets
  and the PixiJS CSP-compatible shader binding. Keep general `unsafe-eval`
  absent and GIS directives confined to auth. Keep the game index revalidated
  and fingerprinted assets immutable. Test the exact allowed WebSocket endpoint
  in `connect-src` on supported browsers and add only that endpoint if needed.
  [Header policy](../../../libs/web/backend/shared/src/lib/http/security-headers.ts#L10),
  [Angular nonce substitution](../../../libs/web/frontend/angular/src/server.ts#L195),
  [Astro article nonce](../../../apps/web/site/src/blog/blog-post.astro#L63),
  [game entry](../../../apps/web/game/src/main.ts#L1),
  [game router](../../../apps/web/gateway/src/game/router.ts#L7).
- Add an app/game realtime entry with a host-to-session binding. In split
  mode, Engine.IO currently checks the vault host, forwarded host, and exact
  Origin before reading the vault session cookie. The HTTP gateway router
  cannot authorize an upgrade because Engine.IO handles it first. Apply the
  same checks to the game host and select the app cookie middleware and
  full-session principal there. Retain WebSocket-only transport and connection
  limits. Define game events and room authorization with per-action access,
  revocation and reconnect tests. Keep vault events confined to vault for as
  long as it operates. Retain the Redis transport and test delivery across
  gateway instances.
  [Upgrade and cookie handling](../../../apps/web/realtime/src/app.ts#L20),
  [exact handshake check](../../../apps/web/realtime/src/app.ts#L99),
  [session selection](../../../apps/web/api/src/auth/runtime.ts#L173),
  [session channel](../../../apps/web/realtime/src/session/channel.ts#L9).
- Give the shared origin one explicit intake mapping for
  `/telemetry` and `/telemetry/visits`. The gateway currently registers
  separate site and app asset manifests and visit allowlists. Combine their
  approved entries and keep auth's intake separate. Add controlled game
  operation names and build assets only after a capture policy is approved.
  Consent is stored in origin-local storage, so site and app would share the
  main host's decision. Confirm that the notice covers the new purposes
  before reusing a grant. Obtain fresh consent for expanded capture and
  preserve withdrawal, GPC and DNT. Verify that cookies, bodies, user or
  room identifiers, raw URLs and exception details stay out of telemetry.
  [Visit and browser telemetry setup](../../../apps/web/gateway/src/main.ts#L212),
  [browser intake](../../../libs/web/backend/shared/src/lib/observability/browser/intake.ts#L212),
  [consent storage](../../../libs/web/shared/observability/src/lib/consent.ts#L1),
  [visit policy](../../visit-analytics.md#L10).

## Consequences and alternatives

Consolidating app and site provides a single URL for account and play, and
lets the game use same-origin cookies, API calls, and sockets. The browser
treats all main-origin documents as one security principal. A compromised
site, game dependency, or account script can make authenticated requests, read
responses, obtain a CSRF token and use shared browser storage. A service
worker with broad scope can control other surfaces. Path routing, CSP, and
HttpOnly cookies lower exposure while the browser origin defines the trust
boundary.

Serve only reviewed executable code on main. Host untrusted uploads, user
HTML, and third-party widgets on a separate, cookieless origin. Require
strict per-document CSP, constrain any service worker to the smallest
necessary scope, maintain dependency review, and require server-side
authorization and auth-host step-up for sensitive changes. If marketing or
game scripts require broader trust than account pages, retain separate
origins. [Same-origin policy](https://developer.mozilla.org/en-US/docs/Web/Security/Same-origin_policy).

### Authenticated game on app first

Link the public entry point to `https://app-void-layer.visomi.dev/play/` when
a player chooses to sign in or play. Extend the app router and continuation
allowlist to serve that route, and add app-bound realtime as described above.
The game shares the app cookie and API immediately after handoff and keeps
site scripts outside the account origin. Game and account scripts share trust
on app. This approach adds a visible host transition and keeps the app host
operational. It also gives the main-origin migration working reference tests.
[App surface router](../../../apps/web/gateway/src/app.ts#L269),
[session document handling](../../../apps/web/gateway/src/app.ts#L360).

### Auth as a path on main

Keep auth separate. Moving it under `/auth/` would grant same-origin scripts
access to auth responses and ceremonies. Google Identity's client script would
execute with main-origin privileges on the auth page. Its configuration and
CSP allowances currently belong on auth. Moving it would also require changing
Google's authorized JavaScript origin and the app's cookie and continuation
model. The account passkey RP ID and expected origin are the auth host.
Changing the RP ID would require users to enroll replacement credentials
after verifying access through the original auth host or an existing recovery
method. Existing credentials stay scoped to the RP ID they were registered
with. Keep the exact-origin rule and plan enrollment before any auth move.
[Google script loader](../../../libs/web/frontend/angular/src/app/auth/google/google.ts#L235),
[Google setup](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid),
[passkey verification](../../../apps/web/api/src/auth/passkeys/service.ts#L273),
[WebAuthn RP ID](https://www.w3.org/TR/webauthn-2/#relying-party-identifier).

### Retiring vault

Inventory vault users, passkey purpose/RP IDs, browser custody and unsynced
outboxes, pairing and recovery state, and encrypted backups and PostgreSQL
references. If data exists, freeze new enrollment at a defined point, give
owners time to sync and use an approved export or migration flow from the
original host, and test restore before closing access. Local IndexedDB and
wrappers are origin-bound. Moving records and changing DNS alone cannot make
the existing keys usable on another host. Keep the old host available for
authorized recovery until the retention decision is complete. With retirement
approved, remove vault navigation, handoff destination, cookie, route/API
allowlists, vault Socket.IO and restore machinery in dependency order. Retire
vault-specific credential and storage records under the approved policy.
Preserve account credentials and shared Postgres, Redis, worker, tracing,
and any other consumers of the private bucket.
[Vault custody and backups](../../persistence-examples.md#L57),
[recovery and deletion](../../persistence-examples.md#L88),
[deployment resources](../../../.railway/railway.ts#L52).

## Migration gates

1. Establish the four-host baseline. Exercise registration, sign-in, step-up,
   logout, handoff, vault restore, and worker mail delivery. Verify the public
   game, static cache behavior and host isolation using the existing smoke and
   Playwright suites. [Smoke probes](../../../tools/deployment/smoke.mjs#L52).
2. Ship the authenticated game on app. Test return to play after registration or
   sign-in, expired and replayed handoffs, API CSRF and authorization, two-player
   realtime, room isolation, invalid upgrade authorities, and revocation across
   reconnects. Keep public play on site as the entry point.
3. Stage the proposed main router with the separate auth origin. Test Astro
   locale URLs, account deep links and assets, game rendering under CSP,
   nonce matching, API and socket denials, cache isolation, and consent
   acceptance and withdrawal across tabs. Verify auth passkeys still work on
   the existing RP ID. Keep app available until the new host passes the same
   authenticated scenarios and a rollback back to app has been exercised.
4. Promote main and redirect legacy app documents after the staged checks.
   Keep auth and reject obsolete API and socket routes. Retire vault only
   after the inventory, recovery and retention work has been approved and
   verified.

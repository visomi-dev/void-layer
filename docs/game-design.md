# Game design

This document records the vision for Void Layer and the decisions taken for its
first prototype. It states only what has been decided. Anything not written here
is undecided; the known gaps are listed under [open questions](#open-questions).

## Premise

The player is a soul. It arrives, as if reincarnated, in a place that gathers
the lost souls that never found a new body. The place grows as more souls
arrive.

A soul may live there as it wishes. Great rewards are said to await whoever
explores up to the last floor of the tower.

## The tower

Seen from outside, the tower is a floating monolith of 100 floors. Inside it is
a whole universe.

## Characters

- The main character is the player's own, and it is customizable.
- There are several races: humans, elves, goblins and others.
- The player recruits followers along the way. They form the party.

## Multiplayer

Void Layer is an MMORPG. Accounts, registration and multiplayer are part of the
foundations of the first scene, not a later addition. This is why the full
runtime inherited from Visomi Stack is kept: authentication, realtime and the
worker.

## Core loop of the first prototype

1. Read a chapter.
2. Compare two routes.
3. Prepare the party.
4. Fight a turn-based battle: automatic by default, and the player can take
   control of its turns at any time.
5. On victory, receive an item and a clue.
6. Make the next decision.

An expedition has no fixed wait: it is played as soon as the party sets out, and
stays as it was left while the game is closed. The current prototype keeps an
expedition in the browser only.

## Art direction

- Mature and painterly, in the spirit of Fable or Tanoth. Not anime.
- 2D throughout.
- Isometric view in towns and exploration.
- Front or side view in combat and dialogue.
- Final art is delivered as SVG.

## Technology

- The game is validated first on the web.
- It is built with Pixora, on PixiJS, in `apps/web/game`.
- It is served at `/play/`.

### Origins

The target is one domain with each surface on its own path: the site at `/`,
the game at `/play/`, account pages under `/account/{locale}/`, the HTTP API at
`/api` and realtime at `/socket.io`. Authentication stays on a dedicated host.

In the interim, the authenticated application and authentication live on their
own hosts. The proposal is to build the authenticated game on the application
host first, keep the public entry point at `/play/`, and merge the application
into the main origin only after the shared browser trust boundary is accepted
and the migration checks pass. Authentication stays on its dedicated host.

The [origin layout proposal](architecture/adr/origin-layout.md) has the full
reasoning, the alternatives and the migration gates. Its status is Proposed.

## Open questions

These are not decided. Do not treat any answer as settled until it is recorded
here.

- The definitive story text of the first scene.
- How many races and customization options enter the first scene.
- Whether the first follower is recruited in the first scene.
- Which inherited Stack parts will be removed.
- The licence text for the code, and the licence of the art and story.

## Roadmap and where to help

The work fronts, in no committed order:

- **Expedition simulation.** Turn-based combat that is reproducible: the same
  inputs and the same decisions produce the same result. It is automatic by
  default, and the player can take control.
- **First playable scene.** The core loop above, playable from start to finish.
- **Character art.** Characters drawn in all views: isometric, front and side.
- **Marketing site.** The public website that presents the game.
- **Persistence.** Stored expeditions and offline progress.
- **Deployment.** The game and its runtime running in a hosted environment.

See [CONTRIBUTING.md](../CONTRIBUTING.md) for how to propose a change.

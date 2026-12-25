import './screen.css';
// Install PixiJS's CSP-compatible shader binding before creating its renderer.
import 'pixi.js/unsafe-eval';

import { firstScene, startingParty } from './content/first-scene';
import { texts } from './content/texts';
import { simulateExpedition } from './expedition';
import { progress } from './expedition/journey';
import { resolveLocale } from './messages';
import { SAVE_KEY, createSaveSlot, createSaveStore } from './save';
import { clockTime, untilNextSecond } from './scene/countdown';
import { randomSeed, seedFromSearch } from './scene/seed';
import { createShell } from './scene/shell';
import { createStage } from './scene/stage';
import { attackPlayed, combatSnapshot, reduce } from './scene/state';
import { createView } from './scene/view';
import type { Stage } from './scene/stage';
import type { SceneAction, SceneState } from './scene/state';
import type { Intent } from './scene/view';

/** The whole combat plays back in about this long, within the per-tick limits below. */
const PLAYBACK_MS = 6000;
const MIN_TICK_MS = 120;
const MAX_TICK_MS = 350;

/**
 * The one clock of the game. The rules never read it: every time they need is passed in from
 * here, already a time they accept, so an odd device clock cannot make painting throw.
 */
const now = () => clockTime(Date.now());
const mount = document.querySelector<HTMLElement>('#game')!;
const locale = resolveLocale(navigator.language);
const cast = { chapter: firstScene, party: startingParty };
// `?seed=<n>` fixes the expeditions that set out from now on. It does not replace a saved
// game: a restored result keeps the seed it was fought with.
const fixedSeed = seedFromSearch(location.search);
const slot = createSaveSlot(
  cast,
  createSaveStore(() => window.localStorage),
);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const view = createView({
  step: document.querySelector<HTMLElement>('#step')!,
  status: document.querySelector<HTMLElement>('#status')!,
  controls: document.querySelector<HTMLElement>('#controls')!,
  texts: texts[locale],
  chapter: firstScene,
  onIntent,
});
const shell = createShell({
  nav: document.querySelector<HTMLElement>('#views')!,
  step: document.querySelector<HTMLElement>('#step')!,
  panel: document.querySelector<HTMLElement>('#panel')!,
  texts: texts[locale],
  cast,
});
/** About the saved game: it was rejected, or could not be erased. Shown until the next action. */
let notice = '';
let state = restore();
let stage: Stage | undefined;
let timer: number | undefined;

function restore(): SceneState {
  const loaded = slot.load();

  notice = loaded.rejected ? texts[locale].ui.saveRejected : '';

  return loaded.state;
}

/** Draws the current state and returns how far the party of the away step is. */
function paint() {
  const snapshot = combatSnapshot(cast, state);
  const journey = state.step === 'away' && state.journey ? progress(state.journey, now()) : null;

  view.render(state, snapshot, journey, notice);
  shell.render(state);
  // The stage is empty while the party is out and shows it again once it is back.
  stage?.show(journey && !journey.done ? [] : snapshot.standings);

  return journey;
}

/**
 * Paints and keeps the away step ticking. `timer` is the only timer, so replacing it stops
 * the wait. It goes on after the party is back: a clock moved backwards then takes the
 * receive action away and resumes the countdown, instead of leaving an action that refuses.
 */
function show() {
  window.clearTimeout(timer);

  const journey = paint();

  if (journey) {
    timer = window.setTimeout(show, untilNextSecond(journey.remainingMs));
  }
}

/** Takes over the saved game as the store holds it now. */
function adopt() {
  state = restore();
  show();
}

function apply(action: SceneAction) {
  const before = state;

  state = reduce(state, action);
  // A progress that could not be saved is tried again on the next action and needs no message.
  // Receiving the party saves its claimed journey and outcome here, before any playback is scheduled.
  // The playback runs even when that write fails, because the game must stay playable without
  // storage. That is safe only while rewards are idempotent: the journey fixes the outcome and
  // a clue is kept once, so claiming again after a reload pays nothing more. Revisit this when
  // a reward exists that can be counted twice.
  notice = slot.save(state) === 'not-erased' ? texts[locale].ui.saveNotErased : '';
  show();

  if (state.step !== 'combat' || !state.result) {
    return;
  }

  // Only an attack played by this very action lunges: a tick that merely ends the
  // encounter still shows the last attack. Reduced motion keeps the steps but drops the lunge.
  const attack = attackPlayed(before, state);

  if (attack && !reducedMotion.matches) {
    stage?.strike(attack.actorId);
  }

  const tickMs = Math.min(MAX_TICK_MS, Math.max(MIN_TICK_MS, PLAYBACK_MS / state.result.ticks));

  timer = window.setTimeout(() => apply({ type: 'advance' }), tickMs);
}

function onIntent(intent: Intent) {
  // Another tab changed the saved game and its `storage` event has not arrived yet. Acting on
  // what this tab still shows could claim a journey twice or bring back an erased game, so the
  // intent is dropped and the stored game shown instead. Nothing here is atomic: two tabs
  // acting at the same instant can still both write, and rewards stay deduplicated then.
  if (slot.stale()) {
    adopt();
    // The game on screen is another one now; the expeditions show where it is.
    shell.open('expeditions');

    return;
  }

  if (intent.type === 'depart') {
    apply({ type: 'depart', preparationId: intent.preparationId, seed: fixedSeed ?? randomSeed(), now: now() });

    return;
  }

  if (intent.type !== 'receive') {
    apply(intent);

    // Starting over is asked from any view and lands on the intro, which the expeditions view shows.
    if (intent.type === 'start-over') {
      shell.open('expeditions');
    }

    return;
  }

  if (state.step !== 'away' || !state.journey) {
    return;
  }

  // The journey decides the expedition: its choices and seed tell the same outcome on any device clock.
  const { routeId, preparationId, seed } = state.journey;

  apply({ type: 'receive', now: now(), result: simulateExpedition({ ...cast, routeId, preparationId, seed }) });
}

async function startStage() {
  const created = await createStage(mount);

  stage = created;
  mount.parentElement!.dataset['rendered'] = '';
  paint();
}

// Another tab saved or erased the game. This tab takes it over instead of going on from
// what it had and overwriting it. `key` is null when the whole storage was cleared.
window.addEventListener('storage', (event) => {
  if (event.key !== SAVE_KEY && event.key !== null) {
    return;
  }

  adopt();
});

document.documentElement.lang = locale;
show();
// The DOM view is the whole game; without a supported renderer only the picture is missing.
void startStage().catch(() => {
  mount.hidden = true;
});

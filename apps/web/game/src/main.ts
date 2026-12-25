import './screen.css';
// Install PixiJS's CSP-compatible shader binding before creating its renderer.
import 'pixi.js/unsafe-eval';

import { equipment, firstScene, skills, startingParty } from './content/first-scene';
import { texts } from './content/texts';
import { resolveLocale } from './messages';
import { SAVE_KEY, createSaveSlot, createSaveStore } from './save';
import { clockTime } from './scene/clock';
import { randomSeed, seedFromSearch } from './scene/seed';
import { createShell } from './scene/shell';
import { createStage } from './scene/stage';
import { attackPlayed, battleConfig, combatSnapshot, isPlaying, reduce } from './scene/state';
import { createView } from './scene/view';
import type { Stage } from './scene/stage';
import type { SceneAction, SceneState } from './scene/state';
import type { Intent } from './scene/view';

/**
 * The one clock of the game. The rules never read it: every time they need is passed in from
 * here, already a time they accept, so an odd device clock cannot make painting throw.
 */
const now = () => clockTime(Date.now());
const mount = document.querySelector<HTMLElement>('#game')!;
const locale = resolveLocale(navigator.language);
const cast = { chapter: firstScene, party: startingParty, skills, equipment };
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
  cast,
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

function paint() {
  const snapshot = combatSnapshot(cast, state);

  view.render(state, snapshot, notice);
  shell.render(state);
  stage?.show(snapshot.standings);
}

/**
 * Paints and keeps the combat going. `timer` is the only timer, so replacing it stops what was
 * scheduled. A combat goes on by itself while it has something to play back or the party
 * fights alone; in the hands of the player it waits on their turn, for as long as it takes.
 */
function show() {
  window.clearTimeout(timer);
  paint();

  if (isPlaying(state)) {
    timer = window.setTimeout(tick, battleConfig.tickMs);
  }
}

/** Takes over the saved game as the store holds it now. */
function adopt() {
  state = restore();
  show();
}

function apply(action: SceneAction) {
  const before = state;

  state = reduce(state, action, cast);
  // A progress that could not be saved is tried again on the next action and needs no message.
  // Every turn of the party is saved here as it is decided, and the turn that ends the battle
  // is saved with its claimed journey and outcome, before the rest is played back.
  // The game goes on even when that write fails, because it must stay playable without
  // storage. That is safe only while rewards are idempotent: the journey fixes the outcome and
  // a clue is kept once, so claiming again after a reload pays nothing more. Revisit this when
  // a reward exists that can be counted twice.
  notice = slot.save(state) === 'not-erased' ? texts[locale].ui.saveNotErased : '';
  show();

  // Only an attack played by this very action lunges: a tick that merely ends the
  // encounter still shows the last attack. Reduced motion keeps the steps but drops the lunge.
  const attack = attackPlayed(before, state);

  if (state.step === 'combat' && attack && !reducedMotion.matches) {
    stage?.strike(attack.actorId);
  }
}

/**
 * Whether another tab changed the saved game and its `storage` event has not arrived yet.
 * Going on from what this tab still shows could claim a journey twice, fight on a battle that
 * moved on or bring back an erased game, so the stored game is shown instead. Nothing here is
 * atomic: two tabs acting at the same instant can still both write, and rewards stay
 * deduplicated then.
 */
function adoptIfStale() {
  if (!slot.stale()) {
    return false;
  }

  adopt();

  return true;
}

/** The combat moves on by itself. A battle that another tab took over is left to that tab. */
function tick() {
  if (!adoptIfStale()) {
    apply({ type: 'advance', now: now() });
  }
}

function onIntent(intent: Intent) {
  if (adoptIfStale()) {
    // The game on screen is another one now; the expeditions show where it is.
    shell.open('expeditions');

    return;
  }

  if (intent.type === 'depart') {
    apply({ ...intent, seed: fixedSeed ?? randomSeed(), now: now() });

    return;
  }

  if (intent.type === 'decide' || intent.type === 'skip') {
    // The decision that ends a battle claims its journey, so it carries the time.
    apply({ ...intent, now: now() });

    return;
  }

  apply(intent);

  // Starting over is asked from any view and lands on the intro, which the expeditions view shows.
  if (intent.type === 'start-over') {
    shell.open('expeditions');
  }
}

async function startStage() {
  const created = await createStage(mount);

  stage = created;
  mount.parentElement!.dataset['rendered'] = '';
  paint();
}

// Another tab saved or erased the game. This tab takes it over instead of going on from
// what it had and overwriting it: a battle taken over this way waits on its turn, so two tabs
// do not fight the same one on by themselves. `key` is null when the whole storage was cleared.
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

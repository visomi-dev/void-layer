import './screen.css';
// Install PixiJS's CSP-compatible shader binding before creating its renderer.
import 'pixi.js/unsafe-eval';

import { firstScene, startingParty } from './content/first-scene';
import { texts } from './content/texts';
import { simulateExpedition } from './expedition';
import { resolveLocale } from './messages';
import { createSaveStore, decode, encode } from './save';
import { randomSeed, seedFromSearch } from './scene/seed';
import { createStage } from './scene/stage';
import { attackPlayed, combatSnapshot, initialState, reduce } from './scene/state';
import { createView } from './scene/view';
import type { Stage } from './scene/stage';
import type { SceneAction, SceneState } from './scene/state';
import type { Intent } from './scene/view';

/** The whole combat plays back in about this long, within the per-tick limits below. */
const PLAYBACK_MS = 6000;
const MIN_TICK_MS = 120;
const MAX_TICK_MS = 350;

const mount = document.querySelector<HTMLElement>('#game')!;
const locale = resolveLocale(navigator.language);
const cast = { chapter: firstScene, party: startingParty };
// `?seed=<n>` fixes the expeditions that set out from now on. It does not replace a saved
// game: a restored result keeps the seed it was fought with.
const fixedSeed = seedFromSearch(location.search);
const store = createSaveStore(() => window.localStorage);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const view = createView({
  step: document.querySelector<HTMLElement>('#step')!,
  status: document.querySelector<HTMLElement>('#status')!,
  controls: document.querySelector<HTMLElement>('#controls')!,
  texts: texts[locale],
  chapter: firstScene,
  onIntent,
});
let saved = store.read();
/** Shown until the first action when the saved game was rejected. */
let notice = '';
let state = restore();
let stage: Stage | undefined;
let timer: number | undefined;

function restore(): SceneState {
  if (saved === null) {
    return initialState;
  }

  const loaded = decode(cast, saved);

  if (loaded.ok) {
    return loaded.state;
  }

  // A save that cannot be used is dropped, so the new game is the one kept from here on.
  store.clear();
  saved = null;
  notice = texts[locale].ui.saveRejected;

  return initialState;
}

/** Saves after a transition, only when the durable progress changed. A new game needs no save. */
function persist() {
  const text = state === initialState ? null : encode(cast, state);

  if (text === saved) {
    return;
  }

  if (text === null) {
    store.clear();
  } else {
    store.write(text);
  }

  saved = text;
}

function paint() {
  const snapshot = combatSnapshot(cast, state);

  view.render(state, snapshot, notice);
  stage?.show(snapshot.standings);

  return snapshot;
}

function apply(action: SceneAction) {
  const before = state;

  state = reduce(state, action);
  notice = '';
  persist();
  window.clearTimeout(timer);
  paint();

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
  if (intent.type !== 'depart') {
    apply(intent);

    return;
  }

  if (state.routeId === null) {
    return;
  }

  const { preparationId } = intent;
  const seed = fixedSeed ?? randomSeed();
  const result = simulateExpedition({ ...cast, routeId: state.routeId, preparationId, seed });

  apply({ type: 'depart', preparationId, seed, result });
}

async function startStage() {
  const created = await createStage(mount);

  stage = created;
  mount.parentElement!.dataset['rendered'] = '';
  paint();
}

document.documentElement.lang = locale;
paint();
// The DOM view is the whole game; without a supported renderer only the picture is missing.
void startStage().catch(() => {
  mount.hidden = true;
});

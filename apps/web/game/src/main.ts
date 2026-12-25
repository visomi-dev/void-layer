import './screen.css';
// Install PixiJS's CSP-compatible shader binding before creating its renderer.
import 'pixi.js/unsafe-eval';

import { firstScene, startingParty } from './content/first-scene';
import { texts } from './content/texts';
import { simulateExpedition } from './expedition';
import { resolveLocale } from './messages';
import { randomSeed, seedFromSearch } from './scene/seed';
import { createStage } from './scene/stage';
import { combatSnapshot, initialState, reduce } from './scene/state';
import { createView } from './scene/view';
import type { Stage } from './scene/stage';
import type { SceneAction } from './scene/state';
import type { Intent } from './scene/view';

/** The whole combat plays back in about this long, within the per-tick limits below. */
const PLAYBACK_MS = 6000;
const MIN_TICK_MS = 120;
const MAX_TICK_MS = 350;

const mount = document.querySelector<HTMLElement>('#game')!;
const locale = resolveLocale(navigator.language);
const cast = { chapter: firstScene, party: startingParty };
const fixedSeed = seedFromSearch(location.search);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const view = createView({
  step: document.querySelector<HTMLElement>('#step')!,
  status: document.querySelector<HTMLElement>('#status')!,
  texts: texts[locale],
  chapter: firstScene,
  onIntent,
});
let state = initialState;
let stage: Stage | undefined;
let timer: number | undefined;

function paint() {
  const snapshot = combatSnapshot(cast, state);

  view.render(state, snapshot);
  stage?.show(snapshot.standings);

  return snapshot;
}

function apply(action: SceneAction) {
  state = reduce(state, action);
  window.clearTimeout(timer);

  const { lastAttack } = paint();

  if (state.step !== 'combat' || !state.result) {
    return;
  }

  // Reduced motion keeps the steps of the combat but drops the lunge animation.
  if (action.type === 'advance' && lastAttack && !reducedMotion.matches) {
    stage?.strike(lastAttack.actorId);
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

  const result = simulateExpedition({
    ...cast,
    routeId: state.routeId,
    preparationId: intent.preparationId,
    seed: fixedSeed ?? randomSeed(),
  });

  apply({ type: 'depart', preparationId: intent.preparationId, result });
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

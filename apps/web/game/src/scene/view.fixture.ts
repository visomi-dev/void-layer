import { equipment, firstScene, skills, startingParty } from '../content/first-scene';
import { texts } from '../content/texts';
import type { PartyLoadout } from '../expedition';
import type { Locale } from '../messages';

import { combatSnapshot, initialState, reduce as reduceWith } from './state';
import type { SceneAction, SceneState } from './state';
import { createView } from './view';
import type { Intent } from './view';

export const cast = { chapter: firstScene, party: startingParty, skills, equipment };
export const loadout: PartyLoadout = [
  { memberId: 'traveller', skillIds: ['steady-guard'], equipmentIds: [] },
  { memberId: 'elf', skillIds: [], equipmentIds: ['charm'] },
];
export const toPreparation: readonly SceneAction[] = [
  { type: 'begin' },
  { type: 'choose-route', routeId: 'bell-gallery' },
];
export const advance: SceneAction = { type: 'advance', now: 2000 };

export function reduce(state: SceneState, action: SceneAction) {
  return reduceWith(state, action, cast);
}

/** The scene view on the page of index.html, showing the state these actions lead to. */
export function mount(actions: readonly SceneAction[], locale: Locale = 'en') {
  document.body.innerHTML = '<p id="status"></p><section id="step"></section><footer id="controls" hidden></footer>';

  const [status, step, controls] = ['status', 'step', 'controls'].map((id) =>
    document.querySelector<HTMLElement>(`#${id}`)!,
  );
  const intents: Intent[] = [];
  const view = createView({
    step,
    status,
    controls,
    texts: texts[locale],
    chapter: firstScene,
    cast,
    onIntent: (intent) => intents.push(intent),
  });
  const state = actions.reduce(reduce, initialState);

  view.render(state, combatSnapshot(cast, state));

  return { step, intents, form: step.querySelector('form') };
}

export function give(form: HTMLFormElement, id: string, memberId: string) {
  const select = form.querySelector<HTMLSelectElement>(`#${id}`)!;

  select.value = memberId;
  select.dispatchEvent(new Event('change', { bubbles: true }));

  return select;
}

/** The result step of the risky route with seed 2 and the loadout, as it is after a combat nobody steered. */
export function resultStep(preparationId: string | null, taken: PartyLoadout, locale: Locale) {
  const { step } = mount(
    [
      ...toPreparation,
      { type: 'depart', preparationId, loadout: taken, seed: 2, now: 1000 },
      { type: 'skip', now: 2000 },
    ],
    locale,
  );

  return {
    // The paragraphs of the step, apart from the story fragment of the reward.
    paragraphs: [...step.querySelectorAll(':scope > p:not(.fragment)')].map((node) => node.textContent),
    effects: [...step.querySelectorAll('.effects li')].map((node) => node.textContent),
    list: step.querySelector('.effects'),
  };
}

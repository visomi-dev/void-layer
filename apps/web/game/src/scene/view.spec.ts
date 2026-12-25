// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import { equipment, firstScene, skills, startingParty } from '../content/first-scene';
import { fill, texts } from '../content/texts';
import { simulateExpedition } from '../expedition';
import type { PartyLoadout } from '../expedition';
import type { Locale } from '../messages';

import { combatSnapshot, expeditionOf, initialState, reduce } from './state';
import type { SceneAction } from './state';
import { createView } from './view';
import type { Intent } from './view';

const cast = { chapter: firstScene, party: startingParty, skills, equipment };
const loadout: PartyLoadout = [
  { memberId: 'traveller', skillIds: ['steady-guard'], equipmentIds: [] },
  { memberId: 'elf', skillIds: [], equipmentIds: ['charm'] },
];
const toPreparation: readonly SceneAction[] = [{ type: 'begin' }, { type: 'choose-route', routeId: 'bell-gallery' }];

/** The scene view on the page of index.html, showing the state these actions lead to. */
function mount(actions: readonly SceneAction[], locale: Locale = 'en') {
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

  view.render(state, combatSnapshot(cast, state), null);

  return { step, intents, form: step.querySelector('form') };
}

function give(form: HTMLFormElement, id: string, memberId: string) {
  const select = form.querySelector<HTMLSelectElement>(`#${id}`)!;

  select.value = memberId;
  select.dispatchEvent(new Event('change', { bubbles: true }));

  return select;
}

/** The result step of the risky route with seed 2 and the loadout, as it is after the combat. */
function resultStep(preparationId: string | null, taken: PartyLoadout, locale: Locale) {
  const away = [
    ...toPreparation,
    { type: 'depart', preparationId, loadout: taken, seed: 2, now: 1000 } as const,
  ].reduce(reduce, initialState);
  const journey = away.journey!;
  const result = simulateExpedition(expeditionOf(cast, journey));
  const { step } = mount(
    [
      ...toPreparation,
      { type: 'depart', preparationId, loadout: taken, seed: 2, now: 1000 },
      { type: 'receive', now: 1000 + journey.durationMs, result },
      { type: 'skip' },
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

describe('loadout on the preparation step', () => {
  it('offers each item and skill in a native select, labelled, described and given to nobody', () => {
    const form = mount(toPreparation).form!;
    const selects = [...form.querySelectorAll('select')];

    expect(selects.map((select) => form.querySelector(`label[for="${select.id}"]`)?.textContent)).toEqual([
      'Shield',
      'Charm',
      'Steady guard',
      'Mend',
      'Heavy strike',
    ]);
    expect(selects.map((select) => select.value)).toEqual(['', '', '', '', '']);
    expect([...selects[0].options].map((option) => option.textContent)).toEqual(['Nobody', 'The Traveller', 'The Elf']);
    expect(
      selects.map((select) => form.querySelector(`#${select.getAttribute('aria-describedby')}`)?.textContent),
    ).toEqual([
      ...equipment.map(({ id }) => texts.en.equipment[id].description),
      ...skills.map(({ id }) => texts.en.skills[id].description),
    ]);
    // The preparation comes first and the button that sets out last, in the same form.
    expect(form.firstElementChild?.querySelectorAll('input[type="radio"]')).toHaveLength(4);
    expect(form.lastElementChild?.textContent).toBe('Set out');
  });

  it('sets out with the chosen preparation and what each member was given', () => {
    const { form, intents } = mount(toPreparation);

    give(form!, 'skill-steady-guard', 'traveller');
    give(form!, 'equipment-charm', 'elf');
    form!.requestSubmit();

    expect(intents).toEqual([{ type: 'depart', preparationId: 'bind-wounds', loadout }]);
  });

  it('sets out with nothing taken when every select is left on nobody', () => {
    const { form, intents } = mount(toPreparation);

    form!.querySelector<HTMLInputElement>('input[type="radio"][value=""]')!.checked = true;
    form!.requestSubmit();

    expect(intents).toEqual([{ type: 'depart', preparationId: null, loadout: [] }]);
  });

  it('holds the form back, naming the member, while one is given more than it may take', () => {
    const { form, intents } = mount(toPreparation, 'es');

    give(form!, 'skill-steady-guard', 'traveller');
    give(form!, 'skill-mend', 'traveller');

    expect(form!.checkValidity()).toBe(true);

    const third = give(form!, 'skill-heavy-strike', 'traveller');

    expect(form!.checkValidity()).toBe(false);
    expect(third.validationMessage).toBe('El Viajero puede llevar como máximo 2 habilidades.');
    // The items of the same member are not what is wrong.
    expect(give(form!, 'equipment-shield', 'traveller').validationMessage).toBe('');

    form!.requestSubmit();

    expect(intents).toEqual([]);

    give(form!, 'skill-mend', 'elf');

    expect(form!.checkValidity()).toBe(true);
    expect(third.validationMessage).toBe('');
  });
});

describe('loadout on the result step', () => {
  // The very lines the E2E reads, in both locales.
  it.each<[Locale, string[], string]>([
    [
      'en',
      [
        'Steady guard: The Traveller used it 3×. Guarded hits taken: 2, for 2 damage in total.',
        'Charm: it left The Elf standing at 1 health after a hit that would have been the last.',
      ],
      'Without any of this, the same expedition would have been lost.',
    ],
    [
      'es',
      [
        'Guardia firme: El Viajero usó esta habilidad 3×. Golpes recibidos con guardia: 2, con 2 de daño en total.',
        'Amuleto: dejó a El Elfo en pie con 1 de salud tras un golpe que habría sido el último.',
      ],
      'Sin nada de esto, la misma expedición se habría perdido.',
    ],
  ])('tells in %s what each thing did and that it changed the outcome', (locale, effects, verdict) => {
    const shown = resultStep(null, loadout, locale);

    expect(shown.effects).toEqual(effects);
    // No reason is left: the two the simulation gives here are worded for a party that took nothing.
    expect(shown.paragraphs).toEqual([verdict]);
    expect(shown.list?.getAttribute('aria-labelledby')).toBe('loadout-heading');
  });

  it.each<[Locale, string[], string[]]>([
    [
      'en',
      [
        'Steady guard: The Traveller used it 3×. Guarded hits taken: 2, for 2 damage in total.',
        'Charm: The Elf never needed it.',
      ],
      [texts.en.reasons['preparation-held'], 'The party would have won this expedition without any of this as well.'],
    ],
    [
      'es',
      [
        'Guardia firme: El Viajero usó esta habilidad 3×. Golpes recibidos con guardia: 2, con 2 de daño en total.',
        'Amuleto: El Elfo no llegó a necesitar este objeto.',
      ],
      [texts.es.reasons['preparation-held'], 'El grupo habría ganado esta expedición también sin nada de esto.'],
    ],
  ])('keeps in %s the reason that holds and says the loadout was not needed', (locale, effects, paragraphs) => {
    const shown = resultStep('bind-wounds', loadout, locale);

    expect(shown.effects).toEqual(effects);
    expect(shown.paragraphs).toEqual(paragraphs);
  });

  it('shows the reasons alone, as before, when nothing was taken', () => {
    const shown = resultStep(null, [], 'en');

    expect(shown.list).toBeNull();
    expect(shown.paragraphs).toEqual([
      texts.en.reasons['route-too-dangerous'],
      texts.en.reasons.unprepared,
      texts.en.ui.nothingGained,
    ]);
  });
});

describe('combat step', () => {
  const taken: PartyLoadout = [
    { memberId: 'traveller', skillIds: ['steady-guard', 'heavy-strike'], equipmentIds: [] },
    { memberId: 'elf', skillIds: ['mend'], equipmentIds: ['charm'] },
  ];

  /** The action line after each turn of the unprepared risky route with seed 2, and the events of that turn. */
  function turns(locale: Locale, carried: PartyLoadout) {
    document.body.innerHTML = '<p id="status"></p><section id="step"></section><footer id="controls" hidden></footer>';

    const [status, step, controls] = ['status', 'step', 'controls'].map((id) =>
      document.querySelector<HTMLElement>(`#${id}`)!,
    );
    const view = createView({
      step,
      status,
      controls,
      texts: texts[locale],
      chapter: firstScene,
      cast,
      onIntent: () => undefined,
    });
    const away = [
      ...toPreparation,
      { type: 'depart', preparationId: null, loadout: carried, seed: 2, now: 1000 } as const,
    ].reduce(reduce, initialState);
    const result = simulateExpedition(expeditionOf(cast, away.journey!));
    let state = reduce(away, { type: 'receive', now: 1000 + away.journey!.durationMs, result });
    const lines: { readonly types: string; readonly text: string; readonly health: string }[] = [];

    while (state.step === 'combat') {
      const snapshot = combatSnapshot(cast, state);

      view.render(state, snapshot, null);
      lines.push({
        types: snapshot.lastAction.map(({ type }) => type).join('+'),
        text: step.querySelector('.action')!.textContent,
        health: [...step.querySelectorAll('.standings li')].map((item) => item.textContent).join('; '),
      });
      state = reduce(state, { type: 'advance' });
    }

    return lines;
  }

  function first(lines: ReturnType<typeof turns>, types: string) {
    return lines.find((line) => line.types === types);
  }

  it('tells a plain fight exactly as before: one attack on each turn', () => {
    const lines = turns('en', []);

    expect(new Set(lines.map(({ types }) => types))).toEqual(new Set(['', 'attack']));
    expect(
      lines.filter(({ types }) => types === 'attack').every(({ text }) => / strikes .+ for \d+\.$/.test(text)),
    ).toBe(true);
    // Only the start of an encounter has nothing to tell.
    expect(lines.filter(({ types }) => types === '').every(({ text }) => text === '')).toBe(true);
  });

  it.each<[Locale, RegExp, RegExp, RegExp, RegExp]>([
    [
      'en',
      /^The Traveller uses Steady guard on (The Traveller|The Elf)\.$/,
      /^The Elf uses Mend on (The Traveller|The Elf)\. (The Traveller|The Elf) recovers \d+ health\.$/,
      /^The Traveller uses Heavy strike on .+\. The Traveller strikes .+ for \d+\.$/,
      /^.+ strikes? The Elf.* for \d+\. Charm leaves The Elf at 1 health\.$/,
    ],
    [
      'es',
      /^El Viajero usa Guardia firme sobre (El Viajero|El Elfo)\.$/,
      /^El Elfo usa Curar sobre (El Viajero|El Elfo)\. (El Viajero|El Elfo) recupera \d+ de salud\.$/,
      /^El Viajero usa Golpe fuerte sobre .+\. El Viajero golpea .+ y le quita \d+\.$/,
      /^.+ golpea .*a El Elfo y le quita \d+\. Amuleto deja a El Elfo con 1 de salud\.$/,
    ],
  ])(
    'tells in %s the skill used and what it did, and the ward with the hit it answers',
    (locale, guard, heal, strike, ward) => {
      const lines = turns(locale, taken);

      // A guard causes no attack: its turn shows the guard, not the attack of the turn before.
      expect(first(lines, 'skill-used')?.text).toMatch(guard);
      expect(first(lines, 'skill-used+healed')?.text).toMatch(heal);
      expect(first(lines, 'skill-used+attack')?.text).toMatch(strike);
      expect(first(lines, 'attack+warded')?.text).toMatch(ward);
      // The health beside the warded hit agrees with it.
      expect(first(lines, 'attack+warded')?.health).toContain(
        `${texts[locale].combatants['elf']}${fill(texts[locale].ui.health, { health: 1, max: 20 })}`,
      );
    },
  );
});

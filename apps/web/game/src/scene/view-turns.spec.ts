// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import { firstScene } from '../content/first-scene';
import { fill, texts } from '../content/texts';
import type { PartyLoadout } from '../expedition';
import type { Locale } from '../messages';

import { combatSnapshot, initialState, isPlaying, reduce as reduceWith } from './state';
import type { SceneAction, SceneState } from './state';
import { createView } from './view';
import type { Intent } from './view';
import { cast, loadout, advance, reduce } from './view.fixture';

function ignore() {
  return undefined;
}

/** A battle that waits on its first turn, as a tab finds the one another tab saved. */
function waiting(routeId: string): SceneState {
  const fighting = [
    { type: 'begin' } as const,
    { type: 'choose-route', routeId } as const,
    { type: 'depart', preparationId: null, loadout: [], seed: 2, now: 1000 } as const,
    advance,
  ].reduce(reduce, initialState);

  return { ...fighting, mode: 'manual' };
}

describe('turns on the combat step', () => {
  const labels = {
    en: {
      takeControl: 'Take control',
      automatic: 'Automatic',
      skip: 'Skip to the outcome',
      elfTurn: 'The Elf: choose an action',
      travellerTurn: 'The Traveller: choose an action',
      waiting: 'The others act.',
      attacks: ['Attack Stray soul', 'Attack Stair goblin'],
      opening: /^Ahead: strays on the stair\./,
      guard: 'Steady guard',
      strike: 'Heavy strike',
      mend: 'Mend',
      elfStruck: /^The Elf strikes Stair goblin (hard, )?for \d+\./,
    },
    es: {
      takeControl: 'Tomar el control',
      automatic: 'Automático',
      skip: 'Saltar al desenlace',
      elfTurn: 'El Elfo: elige una acción',
      travellerTurn: 'El Viajero: elige una acción',
      waiting: 'Actúan los demás.',
      attacks: ['Atacar: Alma extraviada', 'Atacar: Goblin de la escalera'],
      opening: /^Adelante: extraviados en la escalera\./,
      guard: 'Guardia firme',
      strike: 'Golpe fuerte',
      mend: 'Curar',
      elfStruck: /^El Elfo golpea (con fuerza )?a Goblin de la escalera y le quita \d+\./,
    },
  } as const;
  const taken: PartyLoadout = [
    { memberId: 'traveller', skillIds: ['steady-guard', 'heavy-strike'], equipmentIds: [] },
    { memberId: 'elf', skillIds: ['mend'], equipmentIds: ['charm'] },
  ];

  /** The safe route with seed 2, where the Elf acts first on two enemies, driven as the page drives it. */
  function fight(locale: Locale, carried: PartyLoadout = taken, preparationId: string | null = 'bind-wounds') {
    document.body.innerHTML = '<p id="status"></p><section id="step"></section><footer id="controls" hidden></footer>';

    const [status, step, controls] = ['status', 'step', 'controls'].map((id) =>
      document.querySelector<HTMLElement>(`#${id}`)!,
    );
    const intents: Intent[] = [];
    let state = [{ type: 'begin' } as const, { type: 'choose-route', routeId: 'ash-stair' } as const].reduce(
      reduce,
      initialState,
    );
    const paint = () => view.render(state, combatSnapshot(cast, state));
    /** What `main.ts` does with an intent: reduce, with the time where the action takes it, and paint. */
    const apply = (action: SceneAction) => {
      state = reduce(state, action);
      paint();
    };
    const view = createView({
      step,
      status,
      controls,
      texts: texts[locale],
      chapter: firstScene,
      cast,
      onIntent: (intent) => {
        intents.push(intent);

        if (intent.type === 'decide' || intent.type === 'skip') {
          apply({ ...intent, now: 2000 });
        } else if (intent.type === 'set-mode') {
          apply(intent);
        }
      },
    });
    const visible = () =>
      [...step.querySelectorAll<HTMLButtonElement>('button')].filter((node) => !node.closest('[hidden]'));
    const press = (name: string) => {
      const node = visible().find(({ firstChild }) => firstChild?.textContent === name);

      node!.focus();
      node!.click();
    };

    // The first render of a page leaves focus alone; the steps after it are rendered as they come.
    paint();
    apply({ type: 'depart', preparationId, loadout: carried, seed: 2, now: 1000 });

    return {
      step,
      status,
      intents,
      press,
      state: () => state,
      /** Lets the combat move by itself until it waits for the player or ends. */
      run() {
        while (isPlaying(state)) {
          apply(advance);
        }
      },
      tick: () => apply(advance),
      buttons: () => visible().map(({ firstChild }) => firstChild?.textContent),
      /** The way of fighting that the page states as the one in use. */
      pressed: () =>
        visible()
          .filter((node) => node.getAttribute('aria-pressed') === 'true')
          .map((node) => node.textContent),
      turn: () => step.querySelector<HTMLElement>('.turn')!,
      choices: () => [...step.querySelectorAll('.turn-choices button')],
      heading: () => step.querySelector<HTMLElement>('.turn h3')!,
    };
  }

  it.each<Locale>(['en', 'es'])('starts in automatic in %s: a button takes control, and nothing waits', (locale) => {
    const text = labels[locale];
    const game = fight(locale);

    // Setting out lands on the combat at once: there is no wait, countdown or party to receive.
    expect(game.step.dataset['step']).toBe('combat');
    expect(game.step.querySelector('progress, .time-left')).toBeNull();
    expect(document.activeElement).toBe(game.step.querySelector('h2'));
    // Both ways of fighting are on the page, and the one in use is the pressed one.
    expect(game.buttons()).toEqual([text.automatic, text.takeControl, text.skip]);
    expect(game.pressed()).toEqual([text.automatic]);
    expect(game.step.querySelectorAll('[aria-pressed="false"]')).toHaveLength(1);
    expect(game.turn().hidden).toBe(true);
    expect(game.choices()).toEqual([]);
    expect([...game.step.querySelectorAll('button')].every((node) => node.type === 'button')).toBe(true);

    game.tick();
    game.tick();

    // The party acts by itself and the live region keeps to the encounter, as it always did.
    expect(game.state().journey?.decisions).toEqual(['auto']);
    expect(game.status.textContent).toMatch(text.opening);
    expect(game.status.textContent).not.toContain(text.elfTurn);
    expect(document.activeElement).toBe(game.step.querySelector('h2'));
  });

  it.each<Locale>(['en', 'es'])(
    'takes control in %s and offers the turn: an attack on each enemy and each usable skill',
    (locale) => {
      const text = labels[locale];
      const game = fight(locale);

      game.press(text.takeControl);

      // The encounter is still to be shown: the turn section says so and holds the focus meanwhile.
      expect(game.intents).toEqual([{ type: 'set-mode', mode: 'manual' }]);
      expect(game.buttons()).toEqual([text.automatic, text.takeControl, text.skip]);
      expect(game.pressed()).toEqual([text.takeControl]);
      expect(game.turn().hidden).toBe(false);
      expect(game.heading().textContent).toBe(text.waiting);
      expect(game.choices()).toEqual([]);
      expect(document.activeElement).toBe(game.heading());

      game.run();

      expect(game.heading().textContent).toBe(text.elfTurn);
      expect(game.heading().tabIndex).toBe(-1);
      expect(game.choices().map((node) => node.textContent)).toEqual([...text.attacks]);
      expect(game.turn().querySelector('[role="group"]')?.getAttribute('aria-labelledby')).toBe(game.heading().id);
      // Each attack is described by the health of its target, which is on the page as text.
      expect(
        game.choices().map((node) => game.step.querySelector(`#${node.getAttribute('aria-describedby')}`)?.textContent),
      ).toEqual([14, 16].map((health) => fill(texts[locale].ui.health, { health, max: health })));
      // The live region tells the encounter and whose turn it is.
      expect(game.status.textContent).toMatch(text.opening);
      expect(game.status.textContent?.endsWith(text.elfTurn)).toBe(true);
      expect(document.activeElement).toBe(game.heading());
      // Nobody is wounded, so the Elf has nobody to mend and the skill is not offered.
      expect(game.buttons()).not.toContain(text.mend);
    },
  );

  it.each<Locale>(['en', 'es'])(
    'plays the chosen action in %s, tells what followed and moves focus to the next turn',
    (locale) => {
      const text = labels[locale];
      const game = fight(locale);

      game.press(text.takeControl);
      game.run();
      game.press(text.attacks[1]);

      expect(game.intents.at(-1)).toEqual({
        type: 'decide',
        decision: { actorId: 'elf', action: 'attack', targetId: 'stair-goblin' },
      });
      expect(game.state().journey?.decisions).toEqual([{ actorId: 'elf', action: 'attack', targetId: 'stair-goblin' }]);
      // The button that was pressed is gone; the heading of the turn has the focus instead of the page.
      expect(document.activeElement).toBe(game.heading());
      expect(game.step.querySelector('.action')?.textContent).toMatch(text.elfStruck);

      game.run();

      // The Traveller is next, with its own skills: the guard has someone to cover, the strike a target.
      expect(game.heading().textContent).toBe(text.travellerTurn);
      expect(game.buttons()).toEqual([
        ...game.choices().map(({ firstChild }) => firstChild?.textContent),
        text.automatic,
        text.takeControl,
        text.skip,
      ]);
      expect(game.buttons()).toEqual(expect.arrayContaining([text.guard, text.strike]));
      expect(game.buttons()).not.toContain(text.mend);
      // A skill says under its name who it acts on, since that is not chosen.
      expect(game.choices().at(-1)?.textContent).toBe(
        `${text.strike}${texts[locale].skills['heavy-strike'].description}`,
      );
      // Everything since the Elf acted is told once, with whose turn it is now.
      expect(game.status.textContent).toMatch(text.elfStruck);
      expect(game.status.textContent?.endsWith(text.travellerTurn)).toBe(true);
      expect(document.activeElement).toBe(game.heading());

      game.press(text.strike);

      expect(game.state().journey?.decisions.at(-1)).toEqual({
        actorId: 'traveller',
        action: 'skill',
        skillId: 'heavy-strike',
      });

      game.run();

      // The strike rests now, and is not offered on the next turn of the Traveller.
      const offered = new Map<string, readonly (string | null | undefined)[]>();

      while (game.state().step === 'combat' && !offered.has(text.travellerTurn)) {
        offered.set(game.heading().textContent, game.buttons());
        game.press(game.choices()[0].firstChild?.textContent ?? '');
        game.run();
      }

      expect(offered.get(text.travellerTurn)).not.toContain(text.strike);
    },
  );

  it.each<Locale>(['en', 'es'])('hands the battle back in %s at any turn, and takes it again', (locale) => {
    const text = labels[locale];
    const game = fight(locale);

    game.press(text.takeControl);
    game.run();
    game.press(text.attacks[0]);
    game.run();

    const told = game.status.textContent;

    game.press(text.automatic);

    expect(game.intents.at(-1)).toEqual({ type: 'set-mode', mode: 'auto' });
    expect(game.buttons()).toEqual([text.automatic, text.takeControl, text.skip]);
    expect(game.pressed()).toEqual([text.automatic]);
    expect(game.turn().hidden).toBe(true);
    // The button that was pressed stays where it is, and keeps the focus.
    expect((document.activeElement as HTMLElement).textContent).toBe(text.automatic);
    // The encounter was announced when it started: handing the battle back does not say it again.
    expect(told).not.toMatch(text.opening);
    expect(game.status.textContent).toBe(told);

    game.tick();

    expect(game.state().journey?.decisions.at(-1)).toBe('auto');
    expect(game.status.textContent).toBe(told);

    game.press(text.takeControl);
    game.run();

    expect(game.state().step).toBe('combat');
    expect(game.choices().length).toBeGreaterThan(0);
    expect(document.activeElement).toBe(game.heading());

    game.press(text.automatic);
    game.run();

    // Left to the party, the battle ends by itself and the step changes as it always did.
    expect(game.step.dataset['step']).toBe('result');
    expect(document.activeElement).toBe(game.step.querySelector('h2'));
    expect(game.status.textContent).toBe(texts[locale].ui.victory);
  });

  it('leaves focus alone on a turn that is rendered again without changing', () => {
    const game = fight('en');

    game.press('Take control');
    game.run();

    const [first] = game.choices() as HTMLButtonElement[];

    first.focus();
    // Another render of the same turn, as a notice or another view brings about.
    game.tick();

    expect(document.activeElement).toBe(first);
    expect(game.choices()[0]).toBe(first);
  });

  it('shows a reopened battle on its turn without taking the focus of the page', () => {
    document.body.innerHTML = '<p id="status"></p><section id="step"></section><footer id="controls" hidden></footer>';

    const [status, step, controls] = ['status', 'step', 'controls'].map((id) =>
      document.querySelector<HTMLElement>(`#${id}`)!,
    );
    const view = createView({ step, status, controls, texts: texts.en, chapter: firstScene, cast, onIntent: ignore });
    const fighting = [
      { type: 'begin' } as const,
      { type: 'choose-route', routeId: 'ash-stair' } as const,
      { type: 'depart', preparationId: 'bind-wounds', loadout: [], seed: 2, now: 1000 } as const,
      advance,
    ].reduce(reduce, initialState);
    const state: SceneState = { ...fighting, mode: 'manual' };

    view.render(state, combatSnapshot(cast, state));

    expect(step.querySelector('.turn h3')?.textContent).toBe('The Elf: choose an action');
    expect(step.querySelectorAll('.turn-choices button')).toHaveLength(2);
    expect(document.activeElement).toBe(document.body);
    expect(status.textContent).toBe('Ahead: strays on the stair. The Elf: choose an action');
  });

  it('builds the choices again for a turn of another journey that waits on the same tick', () => {
    document.body.innerHTML = '<p id="status"></p><section id="step"></section><footer id="controls" hidden></footer>';

    const [status, step, controls] = ['status', 'step', 'controls'].map((id) =>
      document.querySelector<HTMLElement>(`#${id}`)!,
    );
    const view = createView({ step, status, controls, texts: texts.en, chapter: firstScene, cast, onIntent: ignore });
    const [stair, gallery] = [waiting('ash-stair'), waiting('bell-gallery')];
    const choices = () => [...step.querySelectorAll('.turn-choices button')].map((node) => node.textContent);

    view.render(stair, combatSnapshot(cast, stair));

    expect(choices()).toEqual(['Attack Stray soul', 'Attack Stair goblin']);

    view.render(gallery, combatSnapshot(cast, gallery));

    // The same member on the same tick, and another turn all the same.
    expect(gallery.battle?.turn).toMatchObject({ actorId: 'elf', tick: stair.battle?.turn?.tick });
    expect(choices()).toEqual(['Attack Gallery sentry']);
  });

  it('tells the encounter before what its enemies did, when they act before the party', () => {
    document.body.innerHTML = '<p id="status"></p><section id="step"></section><footer id="controls" hidden></footer>';

    const [status, step, controls] = ['status', 'step', 'controls'].map((id) =>
      document.querySelector<HTMLElement>(`#${id}`)!,
    );
    // The shipped scene with enemies quicker than anyone in the party.
    const encounters = firstScene.encounters.map((encounter) => ({
      ...encounter,
      enemies: encounter.enemies.map((enemy) => ({ ...enemy, speed: 99 })),
    }));
    const quick = { ...cast, chapter: { ...firstScene, encounters } };
    const view = createView({
      step,
      status,
      controls,
      texts: texts.en,
      chapter: firstScene,
      cast: quick,
      onIntent: ignore,
    });
    let state: SceneState = [
      { type: 'begin' } as const,
      { type: 'choose-route', routeId: 'ash-stair' } as const,
      { type: 'depart', preparationId: 'bind-wounds', loadout: [], seed: 2, now: 1000 } as const,
      { type: 'set-mode', mode: 'manual' } as const,
    ].reduce((before, action) => reduceWith(before, action, quick), initialState);

    view.render(state, combatSnapshot(quick, state));

    while (isPlaying(state)) {
      state = reduceWith(state, advance, quick);
      view.render(state, combatSnapshot(quick, state));
    }

    expect(combatSnapshot(quick, state).sinceParty.length).toBeGreaterThan(0);
    expect(status.textContent).toMatch(
      /^Ahead: strays on the stair\. (Stray soul|Stair goblin) strikes .+ strikes .+ choose an action$/,
    );
  });

  it.each<Locale>(['en', 'es'])('does not call a battle that the player steered nothing clever, in %s', (locale) => {
    const text = labels[locale];
    const reason = texts[locale].reasons['party-outlasted'];
    const paragraphs = (game: ReturnType<typeof fight>) =>
      [...game.step.querySelectorAll(':scope > p')].map((node) => node.textContent);
    // Nothing prepared and nothing taken: the party simply outlasts the strays of the safe route.
    const [alone, steered] = [fight(locale, [], null), fight(locale, [], null)];

    alone.press(text.skip);
    steered.press(text.takeControl);
    steered.run();
    steered.press(text.attacks[0]);
    steered.press(text.skip);

    expect(alone.state().battle?.result).toMatchObject({ outcome: 'victory', reasons: ['party-outlasted'] });
    expect(steered.state().battle?.result).toMatchObject({ outcome: 'victory', reasons: ['party-outlasted'] });
    expect(steered.step.dataset['step']).toBe('result');
    expect(paragraphs(steered)).not.toContain(reason);
  });

  it.each<Locale>(['en', 'es'])('still says so in %s of a party that fought by itself', (locale) => {
    const game = fight(locale, [], null);

    game.press(labels[locale].skip);

    expect([...game.step.querySelectorAll(':scope > p')].map((node) => node.textContent)).toContain(
      texts[locale].reasons['party-outlasted'],
    );
  });

  it.each<[Locale, string]>([
    ['en', 'Without any of this'],
    ['es', 'Sin nada de esto'],
  ])('says nothing in %s about the expedition without the loadout once the player chose a turn', (locale, verdict) => {
    const text = labels[locale];
    const game = fight(locale, loadout);

    game.press(text.takeControl);
    game.run();
    game.press(text.attacks[0]);
    game.press(text.skip);

    const paragraphs = [...game.step.querySelectorAll(':scope > p')].map((node) => node.textContent);

    expect(game.step.dataset['step']).toBe('result');
    // What each thing did is read from the battle that was fought, and still told.
    expect(game.step.querySelectorAll('.effects li')).toHaveLength(2);
    expect(paragraphs.some((paragraph) => paragraph.includes(verdict))).toBe(false);
    expect(paragraphs).not.toContain(texts[locale].ui.loadoutSpare);
  });

  it('still says it for a battle the party fought by itself, skipped or not', () => {
    const game = fight('en', loadout);

    game.tick();
    game.tick();
    game.press('Skip to the outcome');

    expect([...game.step.querySelectorAll(':scope > p')].map((node) => node.textContent)).toContain(
      texts.en.ui.loadoutSpare,
    );
  });
});

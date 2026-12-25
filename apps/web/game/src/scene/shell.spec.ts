// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';

import { extendedChapter, extendedContent } from '../content/extended.fixture';
import { equipment, firstScene, skills, startingParty } from '../content/first-scene';
import { texts } from '../content/texts';
import { simulateExpedition } from '../expedition';
import { journeyConfig } from '../expedition/journey';
import type { Locale } from '../messages';

import { createShell } from './shell';
import { combatSnapshot, initialState, reduce } from './state';
import type { Cast, SceneAction, SceneState } from './state';
import { createView } from './view';

const cast = { chapter: firstScene, party: startingParty, skills, equipment };
// With this seed the party wins the safe route after the first preparation.
const seed = 2;
const SET_OUT = 1_000_000;
const BACK = SET_OUT + journeyConfig.durationMs;
const result = simulateExpedition({ ...cast, routeId: 'ash-stair', preparationId: 'bind-wounds', seed });
const toCombat: readonly SceneAction[] = [
  { type: 'begin' },
  { type: 'choose-route', routeId: 'ash-stair' },
  { type: 'depart', preparationId: 'bind-wounds', loadout: [], seed, now: SET_OUT },
  { type: 'receive', now: BACK, result },
];

function find(id: string) {
  return document.querySelector<HTMLElement>(`#${id}`)!;
}

/** The page as index.html lays it out, with the scene view and the shell on it, as main.ts wires them. */
function mount(locale: Locale = 'en', game: Cast = cast, text = texts[locale]) {
  document.body.innerHTML =
    '<p id="status" role="status"></p><section id="step"></section><section id="panel" hidden></section>' +
    '<nav id="views"></nav><footer id="controls" hidden></footer>';

  const [status, step, panel, nav, controls] = ['status', 'step', 'panel', 'views', 'controls'].map(find);
  const view = createView({
    step,
    status,
    controls,
    texts: text,
    chapter: game.chapter,
    cast: game,
    onIntent: () => undefined,
  });
  const shell = createShell({ nav, step, panel, texts: text, cast: game });
  let state = initialState;

  function show(next: SceneState) {
    state = next;
    view.render(state, combatSnapshot(game, state), null);
    shell.render(state);
  }

  show(state);

  return {
    status,
    step,
    panel,
    shell,
    show,
    dispatch: (...actions: readonly SceneAction[]) => show(actions.reduce(reduce, state)),
    state: () => state,
    buttons: () => [...nav.querySelectorAll('button')],
    button: (name: string) => [...nav.querySelectorAll('button')].find((node) => node.textContent === name)!,
    current: () => [...nav.querySelectorAll('[aria-current="page"]')].map((node) => node.textContent),
    focused: () => document.activeElement,
  };
}

describe('shell', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    // jsdom does not implement the methods of a dialog; the scene view closes its own on the intro.
    HTMLDialogElement.prototype.close = () => undefined;
  });

  it.each([
    ['en', 'Views', ['Expeditions', 'Party', 'Results', 'Story']],
    ['es', 'Vistas', ['Expediciones', 'Grupo', 'Resultados', 'Historia']],
  ] as const)('names the four views in %s and starts on the expeditions', (locale, label, names) => {
    const page = mount(locale);

    expect(document.querySelector('nav')!.getAttribute('aria-label')).toBe(label);
    expect(page.buttons().map((node) => [node.type, node.textContent])).toEqual(names.map((name) => ['button', name]));
    expect(page.current()).toEqual([names[0]]);
    expect(page.step.hidden).toBe(false);
    expect(page.panel.hidden).toBe(true);
    expect(page.panel.childElementCount).toBe(0);
    // The page loads like any other document: nothing takes focus.
    expect(page.focused()).toBe(document.body);
  });

  it('opens a view in place of the scene and moves focus to its heading', () => {
    const page = mount();

    page.button('Party').click();

    expect(page.current()).toEqual(['Party']);
    expect(page.step.hidden).toBe(true);
    expect(page.panel.hidden).toBe(false);
    expect(page.focused()).toBe(page.panel.querySelector('h2'));
    expect(page.focused()?.textContent).toBe('Party');
  });

  it('lists the party from the data, with the stats it has', () => {
    const page = mount();

    page.button('Party').click();

    expect([...page.panel.querySelectorAll('li')].map((item) => item.querySelector('h3')!.textContent)).toEqual([
      'The Traveller',
      'The Elf',
    ]);
    expect([...page.panel.querySelectorAll('li:first-child dl > *')].map((node) => node.textContent)).toEqual([
      ...['Health', '30', 'Attack', '8', 'Defense', '2', 'Speed', '5'],
    ]);
  });

  it('shows in the story only what the intro of the chapter tells', () => {
    const page = mount('es');
    const chapter = texts.es.chapters['arrival'];

    page.button('Historia').click();

    expect([...page.panel.children].map((node) => [node.tagName, node.textContent])).toEqual([
      ['H2', 'Historia'],
      ['H3', chapter.title],
      ...chapter.intro.map((paragraph) => ['P', paragraph]),
      ['P', chapter.objective],
    ]);
  });

  it('says that nothing has been earned yet', () => {
    const page = mount();

    page.button('Results').click();

    expect([...page.panel.children].map((node) => node.textContent)).toEqual(['Results', 'Nothing earned yet.']);
  });

  it('lists what the gathered clues brought back', () => {
    const page = mount();

    page.dispatch(...toCombat, { type: 'skip' });
    page.button('Results').click();

    expect(page.panel.querySelector('li h3')!.textContent).toBe('Rope burns');
    expect([...page.panel.querySelectorAll('li dl > *')].map((node) => node.textContent)).toEqual([
      ...['Path', 'The Ash Stair', 'Item', 'Dull lantern'],
    ]);
    expect(page.panel.querySelector('li .fragment')!.textContent).toBe(texts.en.clues['rope-burns'].fragment);
    // The shipped chapter marks no final encounter, so nothing is said about one.
    expect(page.panel.textContent).not.toContain('Final encounter');
  });

  it('returns to the scene, empties the panel and focuses the heading of the step', () => {
    const page = mount();

    page.dispatch({ type: 'begin' });
    page.button('Story').click();
    page.button('Expeditions').click();

    expect(page.current()).toEqual(['Expeditions']);
    expect(page.step.hidden).toBe(false);
    expect(page.panel.hidden).toBe(true);
    expect(page.panel.childElementCount).toBe(0);
    expect(page.focused()).toBe(page.step.querySelector('h2'));
    expect(page.focused()?.textContent).toBe('Choose a path');
  });

  it('does nothing when the open view is asked for again', () => {
    const page = mount();

    page.button('Party').click();
    page.button('Party').focus();
    page.button('Party').click();

    expect(page.focused()).toBe(page.button('Party'));
  });

  it('lets a combat play on under another view and shows where it is on the way back', () => {
    const page = mount();

    page.dispatch(...toCombat);
    page.button('Party').click();

    const heading = page.focused();

    // The playback goes on tick by tick, as the timer of the game drives it.
    page.dispatch({ type: 'advance' }, { type: 'advance' });

    expect(page.state().step).toBe('combat');
    expect(page.state().played).toBeGreaterThan(0);
    expect(page.status.textContent).toBe('Ahead: strays on the stair.');
    expect(page.focused()).toBe(heading);

    page.button('Expeditions').click();

    expect(page.focused()?.textContent).toBe('The expedition');
    expect(page.step.querySelectorAll('.standings li')).toHaveLength(4);

    // It ends under another view too: announced, earned once, and waiting in the expeditions.
    page.button('Party').click();

    while (page.state().step === 'combat') {
      page.dispatch({ type: 'advance' });
    }

    expect(page.state()).toMatchObject({ step: 'result', played: result.events.length, clueIds: ['rope-burns'] });
    expect(page.status.textContent).toBe('The party returns with what it found.');
    expect(page.current()).toEqual(['Party']);

    page.button('Expeditions').click();

    expect(page.focused()?.textContent).toBe('Aftermath');
  });

  it('adds new results under the heading without taking the focus from it', () => {
    const page = mount();

    page.dispatch(...toCombat);
    page.button('Results').click();

    const heading = page.focused();

    expect(page.panel.textContent).toContain('Nothing earned yet.');

    page.dispatch({ type: 'skip' });

    expect(page.panel.textContent).not.toContain('Nothing earned yet.');
    expect(page.panel.querySelector('li h3')!.textContent).toBe('Rope burns');
    expect(page.panel.querySelectorAll('h2')).toHaveLength(1);
    expect(page.focused()).toBe(heading);
  });

  it('says whether the final encounter is won when the chapter marks one', () => {
    const page = mount('en', { chapter: extendedChapter, party: startingParty }, extendedContent.texts.en);

    page.button('Results').click();

    expect(page.panel.textContent).toContain('Final encounter: not won yet.');

    page.show({ ...initialState, step: 'routes', clueIds: ['test-clue'] });

    expect(page.panel.textContent).toContain('Final encounter: won.');
    expect(page.panel.querySelector('li h3')!.textContent).toBe('Test clue');
  });
});

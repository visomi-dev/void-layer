// The navigation between the four views, and the three views that only read: party, results
// and story. The expeditions view is the scene itself, drawn by ./view in the step section;
// this shell shows either that section or the panel, never both.

import type { Texts, UiKey } from '../content/texts';
import { isChapterComplete } from '../expedition';

import type { Cast, SceneState } from './state';
import { element } from './view';
import { earnedRewards, viewIds } from './views';
import type { ViewId } from './views';

export type ShellOptions = {
  readonly nav: HTMLElement;
  /** The expeditions view. Its content belongs to the scene view; the shell only hides it. */
  readonly step: HTMLElement;
  /** Holds the open view when it is not the expeditions, and nothing otherwise. */
  readonly panel: HTMLElement;
  readonly texts: Texts;
  readonly cast: Cast;
};

const labels: Readonly<Record<ViewId, UiKey>> = {
  expeditions: 'viewExpeditions',
  party: 'viewParty',
  results: 'viewResults',
  story: 'viewStory',
};
const stats = [
  ['statHealth', 'maxHealth'],
  ['statAttack', 'attack'],
  ['statDefense', 'defense'],
  ['statSpeed', 'speed'],
] as const;

function terms(className: string, entries: readonly (readonly [string, string])[]) {
  const list = element('dl', '', className);

  list.append(...entries.flatMap(([term, value]) => [element('dt', term), element('dd', value)]));

  return list;
}

export function createShell({ nav, step, panel, texts, cast }: ShellOptions) {
  const { ui } = texts;
  const { chapter } = cast;
  let view: ViewId = 'expeditions';
  let clueIds: readonly string[] = [];
  /** The clues the results on screen were built from. */
  let listed: string | null = null;

  const buttons = viewIds.map((id) => {
    const node = element('button', ui[labels[id]]);

    node.type = 'button';
    node.addEventListener('click', () => open(id));

    return node;
  });

  function party() {
    const list = element('ul', '', 'members');

    for (const member of cast.party) {
      const item = element('li');

      item.append(
        element('h3', texts.combatants[member.id]),
        terms(
          'stats',
          stats.map(([label, stat]) => [ui[label], String(member[stat])]),
        ),
      );
      list.append(item);
    }

    return [list];
  }

  function results() {
    const earned = earnedRewards(chapter, clueIds);
    const final =
      chapter.finalEncounterId === undefined
        ? []
        : [element('p', isChapterComplete(chapter, clueIds) ? ui.finalWon : ui.finalPending)];

    listed = clueIds.join();

    if (earned.length === 0) {
      return [...final, element('p', ui.resultsEmpty)];
    }

    const list = element('ul', '', 'earned');

    for (const { routeId, itemId, clueId } of earned) {
      const item = element('li');

      item.append(
        element('h3', texts.clues[clueId].name),
        terms('reward', [
          [ui.path, texts.routes[routeId].name],
          [ui.item, texts.items[itemId].name],
        ]),
        element('p', texts.clues[clueId].fragment, 'fragment'),
      );
      list.append(item);
    }

    return [...final, list];
  }

  /** Only what the chapter already tells on its intro. */
  function story() {
    const chapterTexts = texts.chapters[chapter.id];

    return [
      element('h3', chapterTexts.title),
      ...chapterTexts.intro.map((paragraph) => element('p', paragraph)),
      element('p', chapterTexts.objective, 'objective'),
    ];
  }

  const contents = { party, results, story };

  function mark() {
    for (const [index, node] of buttons.entries()) {
      if (viewIds[index] === view) {
        node.setAttribute('aria-current', 'page');
      } else {
        node.removeAttribute('aria-current');
      }
    }
  }

  /**
   * Shows a view and moves focus to its heading, as a step of the scene does. The scene goes
   * on underneath: a combat keeps playing, and the expeditions show where it is on the way back.
   */
  function open(next: ViewId) {
    if (next === view) {
      return;
    }

    view = next;
    // Hidden is `display: none` (see screen.css), so the scene view focusing a heading in it does nothing.
    step.hidden = next !== 'expeditions';
    panel.hidden = next === 'expeditions';

    // On the expeditions the panel is emptied, not left hidden with a copy of texts the scene shows.
    const heading = next === 'expeditions' ? step.querySelector('h2') : element('h2', ui[labels[next]]);

    panel.replaceChildren(...(next === 'expeditions' || !heading ? [] : [heading, ...contents[next]()]));
    mark();

    if (!heading) {
      return;
    }

    heading.tabIndex = -1;
    heading.focus();
  }

  nav.setAttribute('aria-label', ui.viewsLabel);
  nav.replaceChildren(...buttons);
  panel.hidden = true;
  mark();

  return {
    open,
    /** Follows the game without moving focus. */
    render(state: SceneState) {
      clueIds = state.clueIds;

      if (view !== 'results' || listed === clueIds.join()) {
        return;
      }

      // New results replace the old ones under the heading, which may hold the focus.
      while (panel.children.length > 1) {
        panel.lastElementChild!.remove();
      }

      panel.append(...results());
    },
  };
}

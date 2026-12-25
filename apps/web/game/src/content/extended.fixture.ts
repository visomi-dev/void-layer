// A chapter for the tests: the shipped one plus a route and an encounter that exist only as
// data here. Synthetic ids and texts; nothing of it ships.

import type { Chapter } from '../expedition';
import { locales } from '../messages';

import { firstScene, startingParty } from './first-scene';
import { texts } from './texts';
import type { Texts } from './texts';
import type { Content } from './validate';

export const extraRoute = {
  id: 'test-route',
  encounterIds: ['gallery-sentry', 'test-encounter'],
  danger: 1,
  ambushChance: 1,
  reward: { itemId: 'test-item', clueId: 'test-clue' },
} as const;

export const extendedChapter: Chapter = {
  ...firstScene,
  routes: [...firstScene.routes, extraRoute],
  encounters: [
    ...firstScene.encounters,
    {
      id: 'test-encounter',
      enemies: [{ id: 'test-enemy', figureId: 'soul', maxHealth: 5, attack: 1, defense: 0, speed: 1 }],
    },
  ],
  finalEncounterId: 'test-encounter',
};

function extend(text: Texts): Texts {
  return {
    ...text,
    routes: { ...text.routes, 'test-route': { name: 'Test route', description: 'Test.', risk: 'Test.' } },
    encounters: { ...text.encounters, 'test-encounter': 'test encounter' },
    combatants: { ...text.combatants, 'test-enemy': 'Test enemy' },
    items: { ...text.items, 'test-item': { name: 'Test item', description: 'Test.' } },
    clues: { ...text.clues, 'test-clue': { name: 'Test clue', fragment: 'Test fragment.' } },
  };
}

export const extendedContent: Content = {
  chapter: extendedChapter,
  party: startingParty,
  texts: Object.fromEntries(locales.map((locale) => [locale, extend(texts[locale])])) as Content['texts'],
};

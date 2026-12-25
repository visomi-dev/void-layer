// PROVISIONAL CONTENT. Every id, number and name in this chapter is a placeholder for the
// first playable scene; the author will rewrite the story and rebalance the encounters.
// Player-facing text lives in ./texts, keyed by the ids declared here.

import type { Chapter, Combatant } from '../expedition';

export const startingParty: readonly Combatant[] = [
  { id: 'traveller', figureId: 'traveller', maxHealth: 30, attack: 8, defense: 2, speed: 5 },
  { id: 'elf', figureId: 'elf', maxHealth: 20, attack: 6, defense: 1, speed: 7 },
];

export const firstScene: Chapter = {
  id: 'arrival',
  routes: [
    {
      // Safer: neutral danger, the party often strikes first, lesser reward.
      id: 'ash-stair',
      encounterIds: ['stair-strays'],
      danger: 1,
      ambushChance: 0.5,
      reward: { itemId: 'dull-lantern', clueId: 'rope-burns' },
    },
    {
      // Riskier: harder hits, rarely unseen, two encounters, better reward.
      id: 'bell-gallery',
      encounterIds: ['gallery-sentry', 'bell-ringer'],
      danger: 1.4,
      ambushChance: 0.15,
      reward: { itemId: 'cracked-clapper', clueId: 'first-toll' },
    },
  ],
  preparations: [
    { id: 'bind-wounds', bonus: { maxHealth: 10 } },
    { id: 'whet-blades', bonus: { attack: 2 } },
    { id: 'wax-ears', bonus: { defense: 3 } },
  ],
  encounters: [
    {
      id: 'stair-strays',
      enemies: [
        { id: 'stray-soul', figureId: 'soul', maxHealth: 14, attack: 5, defense: 0, speed: 6 },
        { id: 'stair-goblin', figureId: 'goblin', maxHealth: 16, attack: 6, defense: 1, speed: 4 },
      ],
    },
    {
      id: 'gallery-sentry',
      enemies: [{ id: 'gallery-goblin', figureId: 'goblin', maxHealth: 16, attack: 5, defense: 1, speed: 4 }],
    },
    {
      id: 'bell-ringer',
      enemies: [{ id: 'bell-ringer', figureId: 'bell-ringer', maxHealth: 54, attack: 9, defense: 2, speed: 3 }],
    },
  ],
};

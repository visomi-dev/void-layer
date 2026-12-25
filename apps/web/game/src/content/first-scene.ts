// PROVISIONAL CONTENT. Every id, number and name in this chapter is a placeholder for the
// first playable scene; the author will rewrite the story and rebalance the encounters.
// Player-facing text lives in ./texts, keyed by the ids declared here.

import type { Chapter, Combatant, Equipment, Skill } from '../expedition';

/**
 * Bump this whenever a number below, a catalog or the expedition simulation changes. A saved result is
 * computed again from its seed, so with other numbers the same seed could tell another
 * outcome; a save from another revision reopens on the intro with its clues instead.
 */
export const CONTENT_REVISION = 2;

export const startingParty: readonly Combatant[] = [
  { id: 'traveller', figureId: 'traveller', maxHealth: 30, attack: 8, defense: 2, speed: 5 },
  { id: 'elf', figureId: 'elf', maxHealth: 20, attack: 6, defense: 1, speed: 7 },
];

// PROVISIONAL LOADOUT. Mechanical placeholders with no place in the story yet: the ids, the
// numbers and the names in ./texts only state what each one does. The player gives each to one
// member before setting out, or to nobody; the order here is the order skills are tried in.

export const equipment: readonly Equipment[] = [
  // Plain numbers: the carrier takes less from every hit.
  { id: 'shield', bonus: { defense: 2 } },
  // No numbers at all: the carrier stands through the one hit that would have defeated it.
  { id: 'charm', bonus: {}, ward: true },
];

export const skills: readonly Skill[] = [
  // Takes all but 1 damage off the next hit on the weakest ally, which can change who comes back.
  { id: 'steady-guard', kind: 'guard', cooldown: 8, reduction: 1 },
  // Gives health back, so the party can take more than it set out with. It costs an attack.
  { id: 'mend', kind: 'heal', cooldown: 6, amount: 6 },
  // More damage, and on the weakest enemy instead of a random one.
  { id: 'heavy-strike', kind: 'strike', cooldown: 8, multiplier: 2, target: 'lowest-health' },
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

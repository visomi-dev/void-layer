import { describe, expect, it } from 'vitest';

import { isChapterComplete, simulateExpedition } from '../expedition';
import type { Chapter, Combatant } from '../expedition';
import { decode, encode } from '../save/codec';
import { stageSlots } from '../scene/layout';
import { battleConfig, combatSnapshot, initialState, reduce, turnToChoose } from '../scene/state';
import type { SceneAction, SceneState } from '../scene/state';
import { earnedRewards } from '../scene/views';

import { extendedChapter, extendedContent, extraRoute } from './extended.fixture';
import { equipment, firstScene, skills, startingParty } from './first-scene';
import { texts } from './texts';
import { validateContent } from './validate';
import type { Content } from './validate';

const shipped: Content = { chapter: firstScene, party: startingParty, skills, equipment, texts };

function withChapter(change: Partial<Chapter>): Content {
  return { ...shipped, chapter: { ...firstScene, ...change } };
}

const [firstRoute] = firstScene.routes;
const [firstEncounter] = firstScene.encounters;
const extra: Combatant = { id: 'extra', figureId: 'soul', maxHealth: 5, attack: 1, defense: 0, speed: 1 };

describe('content validation', () => {
  it('accepts the shipped content', () => {
    expect(validateContent(shipped)).toEqual([]);
  });

  it('validates the catalogs the game hands to the simulation, and accepts content without any', () => {
    const { skills: _skills, equipment: _equipment, ...bare } = shipped;

    expect(shipped.skills).toBe(skills);
    expect(shipped.equipment).toBe(equipment);
    expect(validateContent(bare)).toEqual([]);
  });

  it('resolves from the catalogs what a member of the party already knows and carries', () => {
    const party = [{ ...startingParty[0], skillIds: ['mend'], equipmentIds: ['charm'] }, startingParty[1]];

    expect(validateContent({ ...shipped, party })).toEqual([]);
    expect(validateContent({ ...shipped, party, skills: [] })).toContain(
      'route "ash-stair" cannot be played: Unknown skill',
    );
  });

  it('does not mark a final encounter in the shipped chapter: that is for the author to decide', () => {
    expect(firstScene.finalEncounterId).toBeUndefined();
  });

  it.each<readonly [string, Content, string]>([
    ['a repeated route', withChapter({ routes: [firstRoute, firstRoute] }), 'duplicate route id "ash-stair"'],
    [
      'two routes with one clue',
      withChapter({ routes: [firstRoute, { ...firstScene.routes[1], reward: firstRoute.reward }] }),
      'duplicate clue id "rope-burns"',
    ],
    [
      'a repeated combatant',
      { ...shipped, party: [startingParty[0], startingParty[0]] },
      'duplicate combatant id "traveller"',
    ],
    [
      'an encounter that does not exist',
      withChapter({ routes: [{ ...firstRoute, encounterIds: ['nowhere'] }] }),
      'route "ash-stair" refers to the unknown encounter "nowhere"',
    ],
    [
      'a route without encounters',
      withChapter({ routes: [{ ...firstRoute, encounterIds: [] }] }),
      'route "ash-stair" has no encounter',
    ],
    [
      'an ambush chance above 1',
      withChapter({ routes: [{ ...firstRoute, ambushChance: 1.5 }] }),
      'route "ash-stair" has an ambush chance out of range',
    ],
    [
      'a danger of zero',
      withChapter({ routes: [{ ...firstRoute, danger: 0 }] }),
      'route "ash-stair" has a danger out of range',
    ],
    [
      'more enemies than the stage has places',
      withChapter({
        encounters: [
          { ...firstEncounter, enemies: [...firstEncounter.enemies, extra] },
          ...firstScene.encounters.slice(1),
        ],
      }),
      `encounter "stair-strays" needs 1 to ${stageSlots.enemy.length} enemies`,
    ],
    [
      'a party larger than the stage',
      { ...shipped, party: [...startingParty, extra] },
      `the party needs 1 to ${stageSlots.party.length} members`,
    ],
    [
      'a figure nobody drew',
      { ...shipped, party: [{ ...startingParty[0], figureId: 'dragon' }] },
      'combatant "traveller" has the unknown figure "dragon"',
    ],
    [
      'a combatant without health',
      { ...shipped, party: [{ ...startingParty[0], maxHealth: 0 }] },
      'combatant "traveller" has a stat out of range',
    ],
    [
      'a skill no catalog defines',
      { ...shipped, party: [{ ...startingParty[0], skillIds: ['missing'] }] },
      'route "ash-stair" cannot be played: Unknown skill',
    ],
    ['a repeated skill', { ...shipped, skills: [skills[0], skills[0]] }, 'duplicate skill id "steady-guard"'],
    ['a repeated item', { ...shipped, equipment: [equipment[0], equipment[0]] }, 'duplicate equipment id "shield"'],
    [
      'an item id with whitespace',
      { ...shipped, equipment: [{ id: 'old shield', bonus: {} }] },
      'the id "old shield" is empty or has whitespace',
    ],
    [
      'an empty skill id',
      { ...shipped, skills: [{ id: '', kind: 'passive', bonus: {} }] },
      'the id "" is empty or has whitespace',
    ],
    [
      'a skill that never rests',
      { ...shipped, skills: [{ id: 'mend', kind: 'heal', cooldown: 0, amount: 6 }] },
      'route "ash-stair" cannot be played: Invalid skill',
    ],
    [
      'an item with a bonus that is not a number',
      { ...shipped, equipment: [{ id: 'shield', bonus: { defense: Number.NaN } }] },
      'route "bell-gallery" cannot be played with "wax-ears": Invalid equipment',
    ],
    [
      'a skill without text',
      { ...shipped, skills: [...skills, { id: 'untold', kind: 'passive', bonus: {} }] },
      'es: no text for skills.untold.description',
    ],
    [
      'an item without text',
      { ...shipped, equipment: [...equipment, { id: 'untold', bonus: {} }] },
      'en: no text for equipment.untold.name',
    ],
    [
      'a final encounter that does not exist',
      withChapter({ finalEncounterId: 'nowhere' }),
      'the final encounter "nowhere" is unknown',
    ],
    [
      'a final encounter on no route',
      withChapter({ routes: [firstRoute], finalEncounterId: 'bell-ringer' }),
      'no route reaches the final encounter "bell-ringer"',
    ],
    [
      'a final encounter in the middle of a route',
      withChapter({ finalEncounterId: 'gallery-sentry' }),
      'route "bell-gallery" does not end with the final encounter',
    ],
    [
      'an enemy with the id of a party member',
      withChapter({
        encounters: [{ ...firstEncounter, enemies: [{ ...extra, id: 'elf' }] }, ...firstScene.encounters.slice(1)],
      }),
      'duplicate combatant id "elf"',
    ],
    [
      'a route id with whitespace',
      withChapter({ routes: [{ ...firstRoute, id: 'ash stair' }, firstScene.routes[1]] }),
      'the id "ash stair" is empty or has whitespace',
    ],
    [
      'an empty preparation id',
      withChapter({ preparations: [{ id: '', bonus: {} }] }),
      'the id "" is empty or has whitespace',
    ],
    [
      'an encounter on no route',
      withChapter({ encounters: [...firstScene.encounters, { id: 'spare', enemies: [extra] }] }),
      'no route reaches the encounter "spare"',
    ],
    [
      'a preparation that takes all the health of a member',
      withChapter({ preparations: [{ id: 'drain', bonus: { maxHealth: -20 } }] }),
      'preparation "drain" leaves "elf" without health',
    ],
    [
      'a route the simulation refuses with a preparation',
      {
        ...withChapter({ preparations: [{ id: 'rest', bonus: {} }] }),
        party: [{ ...startingParty[0], skillIds: ['missing'] }],
      },
      'route "ash-stair" cannot be played with "rest": Unknown skill',
    ],
  ])('reports %s', (_, content, problem) => {
    expect(validateContent(content)).toContain(problem);
  });

  it('accepts the same enemy in two encounters', () => {
    const [stray] = firstEncounter.enemies;
    const encounters = firstScene.encounters.map((encounter) =>
      encounter.id === 'gallery-sentry' ? { ...encounter, enemies: [stray] } : encounter,
    );
    const { 'gallery-goblin': _unused, ...combatants } = texts.en.combatants;

    // Its text is still needed once, and the enemy it replaced needs none.
    expect(
      validateContent({ ...withChapter({ encounters }), texts: { ...texts, en: { ...texts.en, combatants } } }),
    ).toEqual([]);
  });

  it('accepts two routes that reward the same item', () => {
    const [first, second] = firstScene.routes;
    const routes = [first, { ...second, reward: { ...second.reward, itemId: first.reward.itemId } }];

    expect(validateContent(withChapter({ routes }))).toEqual([]);
  });

  it('reports a text missing in one locale only', () => {
    const { 'ash-stair': _removed, ...routes } = texts.es.routes;
    const content = { ...shipped, texts: { ...texts, es: { ...texts.es, routes } } };

    expect(validateContent(content)).toEqual([
      'es: no text for routes.ash-stair.name',
      'es: no text for routes.ash-stair.description',
      'es: no text for routes.ash-stair.risk',
    ]);
  });

  it('reports the texts of a route and an encounter added without them', () => {
    expect(validateContent({ ...extendedContent, texts })).toEqual(
      ['en', 'es'].flatMap((locale) =>
        [
          'encounters.test-encounter',
          'combatants.test-enemy',
          'routes.test-route.name',
          'routes.test-route.description',
          'routes.test-route.risk',
          'items.test-item.name',
          'items.test-item.description',
          'clues.test-clue.name',
          'clues.test-clue.fragment',
        ].map((key) => `${locale}: no text for ${key}`),
      ),
    );
  });
});

/** A combat as a reopened game shows it: all of it on screen, and the turn in the hands of the player. */
function resumed(state: SceneState): SceneState {
  return { ...state, played: state.battle?.events.length ?? 0, mode: battleConfig.resumedMode };
}

describe('a route and an encounter added as data', () => {
  const cast = { chapter: extendedChapter, party: startingParty };
  const seed = 1;
  const SET_OUT = 1_000_000;
  const LATER = SET_OUT + 60_000;
  const step = (state: SceneState, action: SceneAction) => reduce(state, action, cast);

  it('is valid content', () => {
    expect(validateContent(extendedContent)).toEqual([]);
  });

  it('plays through the scene, the simulation and the save with no code of its own', () => {
    const fighting = [
      { type: 'begin' } as const,
      { type: 'choose-route', routeId: extraRoute.id } as const,
      { type: 'depart', preparationId: 'bind-wounds', loadout: [], seed, now: SET_OUT } as const,
    ].reduce(step, initialState);

    // Saved and reopened on its battle, as on any shipped route.
    const reopened = decode(cast, encode(cast, fighting));

    expect(fighting.step).toBe('combat');
    // A reopened battle shows what was fought and waits on its turn, in the hands of the player.
    expect(reopened).toEqual({ ok: true, state: resumed(fighting) });

    const result = simulateExpedition({ ...cast, routeId: extraRoute.id, preparationId: 'bind-wounds', seed });

    expect(result).toMatchObject({ outcome: 'victory', reward: extraRoute.reward });
    expect(result.events.filter(({ type }) => type === 'encounter-started')).toMatchObject([
      { encounterId: 'gallery-sentry' },
      { encounterId: 'test-encounter' },
    ]);

    // The player takes the turns of the first encounter and leaves the rest to the party.
    let state = step(fighting, { type: 'set-mode', mode: 'manual' });

    while (state.step === 'combat' && combatSnapshot(cast, state).encounterId !== 'test-encounter') {
      const turn = turnToChoose(state);
      const decision = { actorId: turn?.actorId ?? '', action: 'attack', targetId: turn?.targetIds[0] ?? '' } as const;

      state = step(state, turn ? { type: 'decide', decision, now: LATER } : { type: 'advance', now: LATER });
    }

    // The added encounter is on the stage with its enemy, and the save reopens on it.
    expect(state.journey?.decisions.length).toBeGreaterThan(0);
    expect(combatSnapshot(cast, state).standings.map(({ id }) => id)).toEqual(['traveller', 'elf', 'test-enemy']);
    expect(decode(cast, encode(cast, state))).toEqual({ ok: true, state: resumed(state) });

    const done = step(state, { type: 'skip', now: LATER });

    expect(done).toMatchObject({ step: 'result', clueIds: ['test-clue'] });
    expect(decode(cast, encode(cast, done))).toEqual({ ok: true, state: { ...done, mode: initialState.mode } });
    expect(earnedRewards(extendedChapter, done.clueIds)).toEqual([
      { routeId: 'test-route', itemId: 'test-item', clueId: 'test-clue' },
    ]);
    // The added encounter is the final one, so winning its route completes the chapter.
    expect(isChapterComplete(extendedChapter, fighting.clueIds)).toBe(false);
    expect(isChapterComplete(extendedChapter, done.clueIds)).toBe(true);
  });

  it('is unknown to a game that does not ship it', () => {
    const done = { ...initialState, step: 'routes' as const, clueIds: ['test-clue'] };

    expect(decode({ chapter: firstScene, party: startingParty }, encode(cast, done))).toEqual({
      ok: false,
      reason: 'unknown-content',
    });
  });
});

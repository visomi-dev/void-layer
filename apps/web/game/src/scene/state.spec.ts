import { describe, expect, it } from 'vitest';

import type { Chapter, Combatant, ExpeditionResult } from '../expedition';
import { journeyConfig } from '../expedition/journey';

import { attackPlayed, combatSnapshot, expeditionOf, initialState, reduce, sameRoster } from './state';
import type { SceneAction, SceneState } from './state';

const hero: Combatant = { id: 'hero', figureId: 'traveller', maxHealth: 20, attack: 5, defense: 1, speed: 5 };
const rat: Combatant = { id: 'rat', figureId: 'goblin', maxHealth: 6, attack: 3, defense: 0, speed: 4 };
const owl: Combatant = { id: 'owl', figureId: 'soul', maxHealth: 8, attack: 3, defense: 0, speed: 4 };
const chapter: Chapter = {
  id: 'test',
  routes: [
    {
      id: 'low',
      encounterIds: ['rats', 'owls'],
      danger: 1,
      ambushChance: 0,
      reward: { itemId: 'coin', clueId: 'mark' },
    },
    { id: 'high', encounterIds: ['owls'], danger: 2, ambushChance: 0, reward: { itemId: 'key', clueId: 'door' } },
  ],
  preparations: [{ id: 'rest', bonus: { maxHealth: 5 } }],
  encounters: [
    { id: 'rats', enemies: [rat] },
    { id: 'owls', enemies: [owl] },
  ],
};
const cast = { chapter, party: [hero] };

function roster(heroMaxHealth: number, [enemyId, enemyMaxHealth]: readonly [string, number]) {
  return [
    { id: 'hero', maxHealth: heroMaxHealth },
    { id: enemyId, maxHealth: enemyMaxHealth },
  ];
}

const victory: ExpeditionResult = {
  outcome: 'victory',
  reasons: ['preparation-held'],
  events: [
    { type: 'encounter-started', tick: 0, encounterId: 'rats', ambush: true, roster: roster(25, ['rat', 6]) },
    { type: 'attack', tick: 1, actorId: 'rat', targetId: 'hero', damage: 3, critical: false, targetHealth: 22 },
    { type: 'attack', tick: 2, actorId: 'hero', targetId: 'rat', damage: 6, critical: true, targetHealth: 0 },
    { type: 'defeated', tick: 2, combatantId: 'rat' },
    { type: 'encounter-ended', tick: 3, encounterId: 'rats', outcome: 'won' },
    { type: 'encounter-started', tick: 4, encounterId: 'owls', ambush: false, roster: roster(25, ['owl', 8]) },
    { type: 'attack', tick: 5, actorId: 'hero', targetId: 'owl', damage: 8, critical: false, targetHealth: 0 },
    { type: 'defeated', tick: 5, combatantId: 'owl' },
    { type: 'encounter-ended', tick: 6, encounterId: 'owls', outcome: 'won' },
  ],
  reward: { itemId: 'coin', clueId: 'mark' },
  survivorIds: ['hero'],
  ticks: 7,
};
const defeat: ExpeditionResult = {
  outcome: 'defeat',
  reasons: ['unprepared'],
  events: [
    { type: 'encounter-started', tick: 0, encounterId: 'owls', ambush: false, roster: roster(20, ['owl', 8]) },
    { type: 'attack', tick: 1, actorId: 'owl', targetId: 'hero', damage: 20, critical: false, targetHealth: 0 },
    { type: 'defeated', tick: 1, combatantId: 'hero' },
    { type: 'encounter-ended', tick: 2, encounterId: 'owls', outcome: 'lost' },
  ],
  reward: null,
  survivorIds: [],
  ticks: 3,
};

function play(actions: readonly SceneAction[], from: SceneState = initialState) {
  return actions.reduce(reduce, from);
}

const SET_OUT = 1_000_000;
const BACK = SET_OUT + journeyConfig.durationMs;
const journey = {
  routeId: 'low',
  preparationId: 'rest',
  loadout: [],
  seed: 7,
  startedAt: SET_OUT,
  durationMs: journeyConfig.durationMs,
  claimedAt: null,
};
const setOut: readonly SceneAction[] = [
  { type: 'begin' },
  { type: 'choose-route', routeId: 'low' },
  { type: 'depart', preparationId: 'rest', loadout: [], seed: 7, now: SET_OUT },
];
/** Up to the start of the combat: the party sets out, comes back and is received. */
const depart: readonly SceneAction[] = [...setOut, { type: 'receive', now: BACK, result: victory }];

describe('scene state', () => {
  it('walks from the intro to the combat', () => {
    expect(initialState.step).toBe('intro');
    expect(play([{ type: 'begin' }]).step).toBe('routes');
    expect(play(depart.slice(0, 2))).toMatchObject({ step: 'preparation', routeId: 'low' });
    expect(play(depart)).toEqual({
      step: 'combat',
      routeId: 'low',
      preparationId: 'rest',
      journey: { ...journey, claimedAt: BACK },
      seed: 7,
      result: victory,
      played: 0,
      clueIds: [],
    });
  });

  it('ignores actions that do not belong to the current step', () => {
    const ignored: readonly SceneAction[] = [
      { type: 'choose-route', routeId: 'low' },
      { type: 'depart', preparationId: null, loadout: [], seed: 7, now: SET_OUT },
      { type: 'receive', now: BACK, result: victory },
      { type: 'advance' },
      { type: 'skip' },
      { type: 'return' },
    ];

    for (const action of ignored) {
      expect(reduce(initialState, action)).toBe(initialState);
    }

    const fighting = play(depart);

    expect(reduce(fighting, { type: 'begin' })).toBe(fighting);
    expect(reduce(fighting, { type: 'choose-route', routeId: 'high' })).toBe(fighting);
    expect(reduce(fighting, { type: 'return' })).toBe(fighting);
  });

  it('plays the combat back one tick at a time and then shows the result', () => {
    const played: number[] = [];
    let state = play(depart);

    while (state.step === 'combat') {
      state = reduce(state, { type: 'advance' });
      played.push(state.played);
    }

    // The defeats share the tick of the attack that caused them.
    expect(played).toEqual([1, 2, 4, 5, 6, 8, 9]);
    expect(state).toMatchObject({ step: 'result', clueIds: ['mark'] });
    expect(reduce(state, { type: 'advance' })).toBe(state);
  });

  it('reports an attack only for the action that played it', () => {
    const struck: (string | null)[] = [];
    let state = play(depart);

    while (state.step === 'combat') {
      const before = state;

      state = reduce(state, { type: 'advance' });
      struck.push(attackPlayed(before, state)?.actorId ?? null);
    }

    // The tick that ends an encounter still shows the last attack but plays none.
    expect(struck).toEqual([null, 'rat', 'hero', null, null, 'hero', null]);
    expect(combatSnapshot(cast, play([...depart, ...Array<SceneAction>(4).fill({ type: 'advance' })]))).toMatchObject({
      ended: 'won',
      lastAttack: { actorId: 'hero' },
    });
    expect(attackPlayed(initialState, play(depart))).toBeNull();
  });

  it('skips to the result', () => {
    expect(play([...depart, { type: 'advance' }, { type: 'skip' }])).toMatchObject({
      step: 'result',
      played: victory.events.length,
      clueIds: ['mark'],
    });
  });

  it('gains no clue from a defeat', () => {
    const state = play([
      { type: 'begin' },
      { type: 'choose-route', routeId: 'high' },
      { type: 'depart', preparationId: null, loadout: [], seed: 7, now: SET_OUT },
      { type: 'receive', now: BACK, result: defeat },
      { type: 'skip' },
    ]);

    expect(state).toMatchObject({ step: 'result', clueIds: [] });
  });

  it('offers a new decision after the result and keeps each clue once', () => {
    const first = play([...depart, { type: 'skip' }]);
    const other = reduce(first, { type: 'choose-route', routeId: 'high' });

    expect(other).toMatchObject({
      step: 'preparation',
      routeId: 'high',
      result: null,
      seed: null,
      played: 0,
      clueIds: ['mark'],
    });
    expect(reduce(other, { type: 'return' })).toMatchObject({ step: 'routes', clueIds: ['mark'] });
    expect(reduce(first, { type: 'return' })).toMatchObject({ step: 'routes', result: null, clueIds: ['mark'] });

    const again = play(
      [{ type: 'return' }, { type: 'choose-route', routeId: 'low' }, ...depart.slice(2), { type: 'skip' }],
      first,
    );

    expect(again.clueIds).toEqual(['mark']);
  });

  it('starts over from any step after the intro', () => {
    const fighting = play(depart);

    expect(reduce(initialState, { type: 'start-over' })).toBe(initialState);

    for (const state of [
      play(depart.slice(0, 1)),
      play(depart.slice(0, 2)),
      play(setOut),
      fighting,
      play([{ type: 'skip' }], fighting),
    ]) {
      expect(reduce(state, { type: 'start-over' })).toBe(initialState);
    }
  });
});

describe('journey', () => {
  const away = play(setOut);

  it('sets out into the wait without deciding the expedition', () => {
    expect(away).toEqual({
      step: 'away',
      routeId: 'low',
      preparationId: 'rest',
      journey,
      result: null,
      seed: null,
      played: 0,
      clueIds: [],
    });
  });

  it('records in the journey what each member took, and nothing when nothing was taken', () => {
    const loadout = [{ memberId: 'hero', skillIds: ['brace'], equipmentIds: ['plate'] }];
    const equipped = play([
      ...setOut.slice(0, 2),
      { type: 'depart', preparationId: null, loadout, seed: 7, now: SET_OUT },
    ]);

    expect(equipped).toMatchObject({ step: 'away', journey: { ...journey, preparationId: null, loadout } });
    expect(play(setOut).journey?.loadout).toEqual([]);
  });

  it('refuses a loadout over the limits instead of setting out with it', () => {
    const loadout = [{ memberId: 'hero', skillIds: ['a', 'b', 'c'], equipmentIds: [] }];
    const atPreparation = play(setOut.slice(0, 2));

    expect(() =>
      reduce(atPreparation, { type: 'depart', preparationId: null, loadout, seed: 7, now: SET_OUT }),
    ).toThrow('Invalid loadout');
  });

  it('fights the expedition of a journey with the party as it set out', () => {
    const equipment = [{ id: 'plate', bonus: { defense: 9 } }];
    const loadout = [{ memberId: 'hero', skillIds: [], equipmentIds: ['plate'] }];
    const input = expeditionOf({ ...cast, equipment }, { ...journey, loadout });

    expect(input).toEqual({
      chapter,
      equipment,
      party: [{ ...hero, skillIds: [], equipmentIds: ['plate'] }],
      routeId: 'low',
      preparationId: 'rest',
      seed: 7,
    });
    expect(expeditionOf(cast, journey)).toEqual({
      chapter,
      party: [hero],
      routeId: 'low',
      preparationId: 'rest',
      seed: 7,
    });
  });

  it('keeps the choice of leaving unprepared', () => {
    const unprepared = play([
      ...setOut.slice(0, 2),
      { type: 'depart', preparationId: null, loadout: [], seed: 7, now: SET_OUT },
    ]);

    expect(unprepared).toMatchObject({ step: 'away', preparationId: null, journey: { preparationId: null } });
  });

  it('does not receive the party before it is back', () => {
    expect(reduce(away, { type: 'receive', now: SET_OUT, result: victory })).toBe(away);
    expect(reduce(away, { type: 'receive', now: BACK - 1, result: victory })).toBe(away);
  });

  it('claims the journey when the party is received, then plays the combat to the result', () => {
    const received = reduce(away, { type: 'receive', now: BACK + 5, result: victory });

    expect(received).toMatchObject({
      step: 'combat',
      journey: { ...journey, claimedAt: BACK + 5 },
      seed: 7,
      result: victory,
      played: 0,
      clueIds: [],
    });
    expect(reduce(received, { type: 'skip' })).toMatchObject({
      step: 'result',
      journey: { ...journey, claimedAt: BACK + 5 },
      clueIds: ['mark'],
    });
  });

  it('resolves once when the party is received twice', () => {
    const once = reduce(away, { type: 'receive', now: BACK, result: victory });
    const atResult = reduce(once, { type: 'skip' });

    expect(reduce(once, { type: 'receive', now: BACK + 1, result: victory })).toBe(once);
    expect(reduce(atResult, { type: 'receive', now: BACK + 1, result: victory })).toBe(atResult);
    // Even back on the wait, a claimed record yields nothing more.
    const waitingAgain: SceneState = { ...atResult, step: 'away' };

    expect(reduce(waitingAgain, { type: 'receive', now: BACK + 1, result: defeat })).toBe(waitingAgain);
  });

  it('lets nothing but the return or starting over end the wait', () => {
    const ignored: readonly SceneAction[] = [
      { type: 'begin' },
      { type: 'choose-route', routeId: 'high' },
      { type: 'depart', preparationId: null, loadout: [], seed: 8, now: BACK },
      { type: 'advance' },
      { type: 'skip' },
      { type: 'return' },
    ];

    for (const action of ignored) {
      expect(reduce(away, action)).toBe(away);
    }
  });

  it('does not set out while another journey holds the only place', () => {
    const held = { ...play(setOut.slice(0, 2)), journey };

    expect(journeyConfig.maxConcurrent).toBe(1);
    expect(reduce(held, { type: 'depart', preparationId: null, loadout: [], seed: 8, now: BACK })).toBe(held);
  });

  it('drops the claimed journey with its result, and all of it on starting over', () => {
    const atResult = play([...depart, { type: 'skip' }]);

    expect(reduce(atResult, { type: 'return' }).journey).toBeNull();
    expect(reduce(atResult, { type: 'choose-route', routeId: 'high' }).journey).toBeNull();
    expect(reduce(atResult, { type: 'start-over' })).toBe(initialState);
    expect(reduce(away, { type: 'start-over' })).toBe(initialState);
  });

  it('sets out again after a result', () => {
    const again = play(
      [
        { type: 'choose-route', routeId: 'high' },
        { type: 'depart', preparationId: null, loadout: [], seed: 9, now: BACK + 10 },
      ],
      play([...depart, { type: 'skip' }]),
    );

    expect(again).toMatchObject({
      step: 'away',
      journey: { routeId: 'high', preparationId: null, seed: 9, startedAt: BACK + 10, claimedAt: null },
      result: null,
      clueIds: ['mark'],
    });
  });
});

function at(played: number) {
  return combatSnapshot(cast, { ...play(depart), played });
}

describe('combat snapshot', () => {
  it('shows the unharmed, unprepared party before the combat', () => {
    expect(combatSnapshot(cast, initialState)).toEqual({
      encounterId: null,
      ambush: false,
      ended: null,
      lastAttack: null,
      lastAction: [],
      standings: [{ id: 'hero', figureId: 'traveller', side: 'party', health: 20, maxHealth: 20 }],
    });
  });

  it('adds the health of the preparation and the enemies of the current encounter', () => {
    expect(at(1)).toMatchObject({
      encounterId: 'rats',
      ambush: true,
      ended: null,
      standings: [
        { id: 'hero', side: 'party', health: 25, maxHealth: 25 },
        { id: 'rat', figureId: 'goblin', side: 'enemy', health: 6, maxHealth: 6 },
      ],
    });
  });

  it('shows the maximum health that the simulation fought with, not the base one', () => {
    // More than the base value and the preparation together, as with equipment or a passive.
    const [started, ...rest] = victory.events;
    const equipped = { ...started, roster: roster(40, ['rat', 9]) };
    const state = { ...play(depart), result: { ...victory, events: [equipped, ...rest] } };

    expect(combatSnapshot(cast, state).standings).toEqual([
      { id: 'hero', figureId: 'traveller', side: 'party', health: 40, maxHealth: 40 },
    ]);
    expect(combatSnapshot(cast, { ...state, played: 2 }).standings).toEqual([
      { id: 'hero', figureId: 'traveller', side: 'party', health: 22, maxHealth: 40 },
      { id: 'rat', figureId: 'goblin', side: 'enemy', health: 9, maxHealth: 9 },
    ]);
  });

  it('follows the health of each target and the end of the encounter', () => {
    expect(at(4)).toMatchObject({
      ended: null,
      lastAttack: { actorId: 'hero', targetId: 'rat', critical: true },
      standings: [
        { id: 'hero', health: 22 },
        { id: 'rat', health: 0 },
      ],
    });
    expect(at(5).ended).toBe('won');
  });

  it('replaces the enemies and keeps the wounds of the party in the next encounter', () => {
    expect(at(6)).toMatchObject({
      encounterId: 'owls',
      ambush: false,
      ended: null,
      lastAttack: null,
      standings: [
        { id: 'hero', health: 22, maxHealth: 25 },
        { id: 'owl', health: 8 },
      ],
    });
  });

  it('holds the last turn played: the attack alone, until the next one replaces it', () => {
    const [, ratHits, heroHits, , ended, started, lastHit] = victory.events;

    expect(at(1).lastAction).toEqual([]);
    expect(at(2).lastAction).toEqual([ratHits]);
    // The defeat that the attack causes is told by the health, not as an action of its own.
    expect(at(4).lastAction).toEqual([heroHits]);
    // The end of the encounter is no turn, so the last one still stands beside it.
    expect(victory.events[4]).toBe(ended);
    expect(at(5).lastAction).toEqual([heroHits]);
    // Nobody has acted yet in the next encounter.
    expect(victory.events[5]).toBe(started);
    expect(at(6).lastAction).toEqual([]);
    expect(at(7).lastAction).toEqual([lastHit]);
  });

  it('holds a skill with what it causes, a ward with the hit it answers, and a guard alone', () => {
    const events: ExpeditionResult['events'] = [
      { type: 'encounter-started', tick: 0, encounterId: 'rats', ambush: false, roster: roster(25, ['rat', 6]) },
      { type: 'attack', tick: 1, actorId: 'rat', targetId: 'hero', damage: 30, critical: false, targetHealth: 1 },
      { type: 'warded', tick: 1, targetId: 'hero', equipmentId: 'plate' },
      { type: 'skill-used', tick: 2, actorId: 'hero', skillId: 'rest', targetId: 'hero' },
      { type: 'healed', tick: 2, targetId: 'hero', amount: 6, targetHealth: 7 },
      { type: 'skill-used', tick: 3, actorId: 'rat', skillId: 'brace', targetId: 'rat' },
      { type: 'skill-used', tick: 4, actorId: 'hero', skillId: 'cleave', targetId: 'rat' },
      { type: 'attack', tick: 4, actorId: 'hero', targetId: 'rat', damage: 1, critical: false, targetHealth: 5 },
    ];
    const state = { ...play(depart), result: { ...victory, events } };
    const after = (played: number) => combatSnapshot(cast, { ...state, played });

    expect(after(3)).toMatchObject({ lastAction: events.slice(1, 3), lastAttack: events[1] });
    expect(after(3).standings[0]).toMatchObject({ id: 'hero', health: 1 });
    expect(after(5)).toMatchObject({ lastAction: events.slice(3, 5), lastAttack: events[1] });
    expect(after(5).standings[0]).toMatchObject({ id: 'hero', health: 7 });
    // A guard causes nothing on its tick: the turn is the skill alone, not the attack before it.
    expect(after(6).lastAction).toEqual([events[5]]);
    expect(after(8)).toMatchObject({ lastAction: events.slice(6, 8), lastAttack: events[7] });
  });

  it('tells whether the rendered combatants are still the current ones', () => {
    const { standings } = at(2);

    expect(sameRoster(['hero', 'rat'], standings)).toBe(true);
    expect(sameRoster(['hero'], standings)).toBe(false);
    // A dropped enemy leaves no id that is new, only one that is gone.
    expect(sameRoster(['hero', 'rat', 'owl'], standings)).toBe(false);
    expect(sameRoster(['hero', 'owl'], standings)).toBe(false);
    expect(sameRoster(['rat', 'hero'], standings)).toBe(false);
  });
});

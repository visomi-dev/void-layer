import { describe, expect, it } from 'vitest';

import { playExpedition } from '../expedition';
import type { Decision } from '../expedition';
import { journeyConfig } from '../expedition/journey';

import {
  attackPlayed,
  battleConfig,
  battleOf,
  combatSnapshot,
  expeditionOf,
  initialState,
  isPlaying,
  reduce,
  settle,
  turnToChoose,
} from './state';
import type { SceneAction, SceneState } from './state';
import {
  advance,
  cast,
  chapter,
  defeat,
  depart,
  hero,
  journey,
  LATER,
  play,
  run,
  SET_OUT,
  showing,
  skills,
  skip,
  strike,
  takeControl,
  unsteered,
  victory,
} from './state.fixture';

describe('scene state', () => {
  it('walks from the intro to the combat, which waits on the first turn of the party', () => {
    expect(initialState.step).toBe('intro');
    expect(play([{ type: 'begin' }]).step).toBe('routes');
    expect(play(depart.slice(0, 2))).toMatchObject({ step: 'preparation', routeId: 'low' });
    expect(play(depart)).toEqual({
      step: 'combat',
      routeId: 'low',
      preparationId: 'rest',
      journey,
      seed: 7,
      battle: playExpedition(expeditionOf(cast, journey), [], false),
      played: 0,
      mode: 'auto',
      clueIds: [],
    });
    expect(play(depart).battle?.turn).toMatchObject({ actorId: 'hero', targetIds: ['rat'] });
  });

  it('starts every battle in the configured mode', () => {
    expect(battleConfig.startingMode).toBe('auto');
    expect(initialState.mode).toBe(battleConfig.startingMode);

    const again = play([takeControl, skip, { type: 'choose-route', routeId: 'high' }, depart[2]], play(depart));

    expect(again).toMatchObject({ step: 'combat', mode: battleConfig.startingMode });
  });

  it('ignores actions that do not belong to the current step', () => {
    const ignored: readonly SceneAction[] = [
      { type: 'choose-route', routeId: 'low' },
      { type: 'depart', preparationId: null, loadout: [], seed: 7, now: SET_OUT },
      advance,
      strike('rat'),
      takeControl,
      skip,
      { type: 'return' },
    ];

    for (const action of ignored) {
      expect(reduce(initialState, action, cast)).toBe(initialState);
    }

    const fighting = play(depart);

    expect(reduce(fighting, { type: 'begin' }, cast)).toBe(fighting);
    expect(reduce(fighting, { type: 'choose-route', routeId: 'high' }, cast)).toBe(fighting);
    expect(reduce(fighting, { type: 'return' }, cast)).toBe(fighting);
    expect(reduce(fighting, depart[2], cast)).toBe(fighting);
  });

  it('plays a battle back one tick at a time and then shows the result', () => {
    const played: number[] = [];
    let state = showing(victory);

    while (state.step === 'combat') {
      state = reduce(state, advance, cast);
      played.push(state.played);
    }

    // The defeats share the tick of the attack that caused them.
    expect(played).toEqual([1, 2, 4, 5, 6, 8, 9]);
    expect(state).toMatchObject({ step: 'result', clueIds: ['mark'] });
    expect(reduce(state, advance, cast)).toBe(state);
  });

  it('reports an attack only for the action that played it', () => {
    const struck: (string | null)[] = [];
    let state = showing(victory);

    while (state.step === 'combat') {
      const before = state;

      state = reduce(state, advance, cast);
      struck.push(attackPlayed(before, state)?.actorId ?? null);
    }

    // The tick that ends an encounter still shows the last attack but plays none.
    expect(struck).toEqual([null, 'rat', 'hero', null, null, 'hero', null]);
    expect(combatSnapshot(cast, { ...showing(victory), played: 5 })).toMatchObject({
      ended: 'won',
      lastAttack: { actorId: 'hero' },
    });
    expect(attackPlayed(initialState, play(depart))).toBeNull();
  });

  it('gains no clue from a defeat', () => {
    const state = settle(showing(defeat));

    expect(state).toMatchObject({ step: 'result', clueIds: [] });
  });

  it('offers a new decision after the result and keeps each clue once', () => {
    const first = play([...depart, skip]);
    const other = reduce(first, { type: 'choose-route', routeId: 'high' }, cast);

    expect(first).toMatchObject({ step: 'result', clueIds: ['mark'] });
    expect(other).toMatchObject({
      step: 'preparation',
      routeId: 'high',
      journey: null,
      battle: null,
      seed: null,
      played: 0,
      clueIds: ['mark'],
    });
    expect(reduce(other, { type: 'return' }, cast)).toMatchObject({ step: 'routes', clueIds: ['mark'] });
    expect(reduce(first, { type: 'return' }, cast)).toMatchObject({ step: 'routes', battle: null, clueIds: ['mark'] });

    const again = play([{ type: 'return' }, { type: 'choose-route', routeId: 'low' }, depart[2], skip], first);

    expect(again.clueIds).toEqual(['mark']);
  });

  it('starts over from any step after the intro', () => {
    const fighting = play(depart);

    expect(reduce(initialState, { type: 'start-over' }, cast)).toBe(initialState);

    for (const state of [
      play(depart.slice(0, 1)),
      play(depart.slice(0, 2)),
      fighting,
      play([takeControl, strike('rat')], fighting),
      play([skip], fighting),
    ]) {
      expect(reduce(state, { type: 'start-over' }, cast)).toBe(initialState);
    }
  });
});

describe('setting out', () => {
  it('meets the first encounter at once: there is no wait and nothing to receive', () => {
    const fighting = play(depart);

    expect(fighting.step).toBe('combat');
    expect(fighting.journey).toEqual(journey);
    expect(fighting.battle?.events.map(({ type }) => type)).toEqual(['encounter-started']);
    expect(isPlaying(fighting)).toBe(true);
  });

  it('records in the journey what each member took, and nothing when nothing was taken', () => {
    const loadout = [{ memberId: 'hero', skillIds: ['cleave'], equipmentIds: [] }];
    const equipped = play([
      ...depart.slice(0, 2),
      { type: 'depart', preparationId: null, loadout, seed: 7, now: SET_OUT },
    ]);

    expect(equipped).toMatchObject({ step: 'combat', journey: { ...journey, preparationId: null, loadout } });
    expect(equipped.battle?.turn?.skillIds).toEqual(['cleave']);
    expect(play(depart).journey?.loadout).toEqual([]);
    expect(play(depart).battle?.turn?.skillIds).toEqual([]);
  });

  it('refuses a loadout over the limits instead of setting out with it', () => {
    const loadout = [{ memberId: 'hero', skillIds: ['a', 'b', 'c'], equipmentIds: [] }];
    const atPreparation = play(depart.slice(0, 2));

    expect(() =>
      reduce(atPreparation, { type: 'depart', preparationId: null, loadout, seed: 7, now: SET_OUT }, cast),
    ).toThrow('Invalid loadout');
  });

  it('fights the expedition of a journey with the party as it set out', () => {
    const equipment = [{ id: 'plate', bonus: { defense: 9 } }];
    const loadout = [{ memberId: 'hero', skillIds: [], equipmentIds: ['plate'] }];
    const input = expeditionOf({ ...cast, equipment }, { ...journey, loadout });

    expect(input).toEqual({
      chapter,
      equipment,
      skills,
      party: [{ ...hero, skillIds: [], equipmentIds: ['plate'] }],
      routeId: 'low',
      preparationId: 'rest',
      seed: 7,
    });
    expect(expeditionOf(cast, journey)).toEqual({
      chapter,
      skills,
      party: [hero],
      routeId: 'low',
      preparationId: 'rest',
      seed: 7,
    });
  });

  it('keeps the choice of leaving unprepared', () => {
    const unprepared = play([
      ...depart.slice(0, 2),
      { type: 'depart', preparationId: null, loadout: [], seed: 7, now: SET_OUT },
    ]);

    expect(unprepared).toMatchObject({ step: 'combat', preparationId: null, journey: { preparationId: null } });
  });

  it('does not set out while another journey holds the only place', () => {
    const held = { ...play(depart.slice(0, 2)), journey };

    expect(journeyConfig.maxConcurrent).toBe(1);
    expect(reduce(held, { type: 'depart', preparationId: null, loadout: [], seed: 8, now: LATER }, cast)).toBe(held);
  });

  it('sets out again after a result', () => {
    const again = play(
      [
        { type: 'choose-route', routeId: 'high' },
        { type: 'depart', preparationId: null, loadout: [], seed: 9, now: LATER + 10 },
      ],
      play([...depart, skip]),
    );

    expect(again).toMatchObject({
      step: 'combat',
      journey: { routeId: 'high', preparationId: null, seed: 9, startedAt: LATER + 10, decisions: [], claimedAt: null },
      played: 0,
      clueIds: ['mark'],
    });
  });

  it('claims on setting out a battle that ends before the party has a turn', () => {
    // One blow fells this party, and its enemy is the quicker of the two.
    const frail = { ...cast, party: [{ ...hero, maxHealth: 1, speed: 1 }] };
    const lost = [
      { type: 'begin' } as const,
      { type: 'choose-route', routeId: 'high' } as const,
      { type: 'depart', preparationId: null, loadout: [], seed: 7, now: SET_OUT } as const,
    ].reduce<SceneState>((state, action) => reduce(state, action, frail), initialState);

    // There is no turn to wait on, so the outcome is due at once and is then played back.
    expect(lost).toMatchObject({
      step: 'combat',
      played: 0,
      journey: { decisions: [], claimedAt: SET_OUT },
      battle: { turn: null, result: { outcome: 'defeat' } },
    });
    expect(isPlaying(lost)).toBe(true);
    expect(reduce(reduce(lost, takeControl, frail), skip, frail)).toMatchObject({ step: 'result', clueIds: [] });
    expect(settle(lost)).toMatchObject({ step: 'result', journey: lost.journey });
  });
});

describe('a battle the party fights by itself', () => {
  it('goes on turn by turn to the result that the unsteered expedition has', () => {
    const state = run(play(depart));

    expect(state.step).toBe('result');
    expect(state.battle?.result).toEqual(unsteered);
    expect(state.played).toBe(unsteered.events.length);
    expect(state.clueIds).toEqual(unsteered.outcome === 'victory' ? ['mark'] : []);
    // Every turn of the party was left to it, and is on the record.
    expect(state.journey?.decisions.length).toBeGreaterThan(0);
    expect(state.journey?.decisions.every((decision) => decision === 'auto')).toBe(true);
  });

  it('plays back one tick for each advance, deciding a turn only when the playback has caught up', () => {
    let state = play(depart);
    const ticks: number[] = [];

    while (state.step === 'combat') {
      const before = state;

      state = reduce(state, advance, cast);

      const shown = state.battle?.events.slice(before.played, state.played) ?? [];

      // One advance shows the events of exactly one tick.
      expect(new Set(shown.map(({ tick }) => tick)).size).toBe(1);
      // A turn is decided only once everything before it is on screen.
      expect(
        state.journey?.decisions.length === before.journey?.decisions.length ||
          before.played === before.battle?.events.length,
      ).toBe(true);
      ticks.push(shown[0].tick);
    }

    expect(ticks).toEqual(Array.from({ length: unsteered.ticks }, (_, tick) => tick));
  });

  it('claims the journey with the turn that ends the battle, before the rest is played back', () => {
    let state = play(depart);

    while (state.journey?.claimedAt === null) {
      state = reduce(state, advance, cast);
    }

    // The outcome is decided and due; the last events are still to be shown.
    expect(state).toMatchObject({ step: 'combat', journey: { claimedAt: LATER }, clueIds: [] });
    expect(state.battle?.result).toEqual(unsteered);
    expect(state.played).toBeLessThan(unsteered.events.length);
    expect(settle(state)).toMatchObject({ step: 'result', clueIds: ['mark'] });
    expect(run(state)).toEqual(settle(state));
  });

  it('skips to the result, leaving the rest to the party', () => {
    const skipped = play([...depart, advance, skip]);

    expect(skipped).toMatchObject({
      step: 'result',
      played: unsteered.events.length,
      journey: { claimedAt: LATER },
      clueIds: ['mark'],
    });
    expect(skipped.battle?.result).toEqual(unsteered);
  });

  it('ignores a choice of the player', () => {
    const fighting = play([...depart, advance]);

    expect(turnToChoose(fighting)).toBeNull();
    expect(reduce(fighting, strike('rat'), cast)).toBe(fighting);
  });
});

describe('a battle the player steers', () => {
  const fighting = play([...depart, advance]);
  const steering = reduce(fighting, takeControl, cast);

  it('takes control at any turn and hands it back, without touching the battle', () => {
    expect(steering).toEqual({ ...fighting, mode: 'manual' });
    expect(reduce(steering, { type: 'set-mode', mode: 'auto' }, cast)).toEqual(fighting);
  });

  it('waits on the turn of the party for as long as it takes', () => {
    expect(isPlaying(steering)).toBe(false);
    expect(turnToChoose(steering)).toEqual(steering.battle?.turn);
    expect(reduce(steering, advance, cast)).toBe(steering);
    expect(reduce(steering, { type: 'advance', now: LATER + 365 * 86_400_000 }, cast)).toBe(steering);
  });

  it('finishes the playback before it offers the turn', () => {
    const early = reduce(play(depart), takeControl, cast);

    // The encounter has not been shown yet.
    expect(turnToChoose(early)).toBeNull();
    expect(isPlaying(early)).toBe(true);
    expect(reduce(early, strike('rat'), cast)).toBe(early);
    expect(turnToChoose(run(early))).toMatchObject({ actorId: 'hero' });
  });

  it('records the choice, shows it at once and lets the enemies answer', () => {
    const chosen = reduce(steering, strike('rat'), cast);
    const decision = { actorId: 'hero', action: 'attack', targetId: 'rat' };

    expect(chosen.journey?.decisions).toEqual([decision]);
    expect(chosen.battle).toEqual(playExpedition(expeditionOf(cast, journey), [decision as Decision], false));
    // The attack of the hero is on screen; whatever the rat answers is played back after it.
    expect(chosen.battle?.events[chosen.played - 1]).toMatchObject({ tick: 1 });
    expect(chosen.battle?.events[1]).toMatchObject({ type: 'attack', actorId: 'hero', targetId: 'rat' });
    expect(attackPlayed(steering, chosen)).toMatchObject({ actorId: 'hero', targetId: 'rat' });
    expect(run(chosen).mode).toBe('manual');
  });

  it('refuses a choice that the turn does not offer and changes nothing', () => {
    const illegal: readonly SceneAction[] = [
      strike('owl'),
      strike('hero'),
      { type: 'decide', decision: { actorId: 'rat', action: 'attack', targetId: 'hero' }, now: LATER },
      { type: 'decide', decision: { actorId: 'hero', action: 'skill', skillId: 'cleave' }, now: LATER },
      { type: 'decide', decision: { actorId: 'hero', action: 'attack', targetId: '' }, now: LATER },
    ];

    for (const action of illegal) {
      expect(reduce(steering, action, cast)).toBe(steering);
    }
  });

  it('plays to the result with every turn chosen, and the record tells the same battle', () => {
    let state = steering;

    while (state.step === 'combat') {
      const turn = turnToChoose(state);

      state = turn ? reduce(state, strike(turn.targetIds[0]), cast) : reduce(state, advance, cast);
    }

    const { journey: claimed, battle } = state;

    expect(claimed?.claimedAt).toBe(LATER);
    expect(claimed?.decisions).not.toContain('auto');
    expect(battle?.result).not.toBeNull();
    // Nothing but the stored record is needed to fight the same battle again.
    expect(battleOf(cast, JSON.parse(JSON.stringify(claimed)) as NonNullable<typeof claimed>)).toEqual(battle);
  });

  it('switches at any turn: the record keeps who decided each one', () => {
    let state = reduce(steering, strike('rat'), cast);

    state = run(reduce(run(state), { type: 'set-mode', mode: 'auto' }, cast));

    const [first, ...rest] = state.journey?.decisions ?? [];

    expect(state.step).toBe('result');
    expect(first).toEqual({ actorId: 'hero', action: 'attack', targetId: 'rat' });
    expect(rest.every((decision) => decision === 'auto')).toBe(true);
    expect(battleOf(cast, state.journey!)).toEqual(state.battle);
  });

  it('skips from a turn of the player: the choices made stay, the rest is left to the party', () => {
    const chosen = run(reduce(steering, strike('rat'), cast));
    const skipped = reduce(chosen, skip, cast);

    expect(skipped).toMatchObject({ step: 'result', journey: { claimedAt: LATER } });
    expect(skipped.journey?.decisions).toEqual(chosen.journey?.decisions);
    expect(skipped.battle?.events.slice(0, chosen.battle?.events.length)).toEqual(chosen.battle?.events);
    expect(skipped.battle).toEqual(battleOf(cast, skipped.journey!));
  });
});

describe('claiming', () => {
  it('resolves once: a claimed journey yields nothing more, whatever is asked of it', () => {
    const atResult = play([...depart, skip]);
    // Even back in the combat, a claimed record is only played back.
    const again: SceneState = { ...atResult, step: 'combat', played: 0, clueIds: [] };
    const later: SceneAction = { type: 'skip', now: LATER + 5000 };

    expect(reduce(atResult, later, cast)).toBe(atResult);
    expect(reduce(again, later, cast)).toMatchObject({ step: 'result', journey: { claimedAt: LATER } });
    expect(reduce(again, strike('rat'), cast)).toBe(again);
    expect(run(again)).toMatchObject({ step: 'result', journey: atResult.journey, clueIds: ['mark'] });
  });

  it('never expires: a battle left for years goes on from the same turn', () => {
    const years = SET_OUT + 20 * 365 * 86_400_000;
    const left = reduce(play([...depart, advance]), takeControl, cast);
    const back = reduce(
      left,
      { type: 'decide', decision: { actorId: 'hero', action: 'attack', targetId: 'rat' }, now: years },
      cast,
    );

    expect(back.journey).toMatchObject({ startedAt: SET_OUT, claimedAt: null });
    expect(reduce(back, { type: 'skip', now: years }, cast)).toMatchObject({
      step: 'result',
      journey: { startedAt: SET_OUT, claimedAt: years },
    });
  });

  it('drops the claimed journey with its result, and all of it on starting over', () => {
    const atResult = play([...depart, skip]);

    expect(reduce(atResult, { type: 'return' }, cast).journey).toBeNull();
    expect(reduce(atResult, { type: 'choose-route', routeId: 'high' }, cast).journey).toBeNull();
    expect(reduce(atResult, { type: 'start-over' }, cast)).toBe(initialState);
  });

  it('refuses the battle of a record that is over and not claimed, or that an illegal decision made', () => {
    const { journey: claimed } = run(play(depart));
    const decision: Decision = { actorId: 'hero', action: 'attack', targetId: 'owl' };

    expect(() => battleOf(cast, { ...claimed!, claimedAt: null })).toThrow('Unclaimed journey');
    expect(() => battleOf(cast, { ...journey, decisions: [decision] })).toThrow('Illegal decision');
    expect(() => battleOf(cast, { ...journey, decisions: [decision], claimedAt: LATER })).toThrow('Illegal decision');
  });
});

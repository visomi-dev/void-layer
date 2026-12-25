import { describe, expect, it } from 'vitest';

import { CONTENT_REVISION, skills } from '../content/first-scene';
import { simulateExpedition } from '../expedition';
import type { Decision } from '../expedition';
import { expeditionOf, initialState, isPlaying, reduce, turnToChoose } from '../scene/state';
import type { SceneAction, SceneState } from '../scene/state';

import { SAVE_VERSION, decode, encode, migrate } from './codec';
import type { Migrations } from './codec';
import {
  BACK,
  SET_OUT,
  advance,
  cast,
  claimed,
  combatEnvelope,
  decodeFields,
  envelope,
  play,
  previousEnvelope,
  reopened,
  result,
  run,
  seed,
  settled,
  skip,
  steer,
  takeControl,
  timed,
  toCombat,
  unclaimed,
  withoutJourney,
} from './codec.fixture';

describe('save codec', () => {
  it('wins the expedition the fixtures rely on', () => {
    expect(result).toMatchObject({ outcome: 'victory', reward: { clueId: 'rope-burns' } });
  });

  it('writes a versioned envelope with ids and numbers only', () => {
    const atResult = play([...toCombat, skip]);

    expect(SAVE_VERSION).toBe(4);
    expect(JSON.parse(encode(cast, atResult))).toEqual(envelope);
  });

  it.each([
    ['the intro', []],
    ['the route choice', toCombat.slice(0, 1)],
    ['the preparation', toCombat.slice(0, 2)],
    ['the result', [...toCombat, skip]],
    ['the route choice after a result', [...toCombat, skip, { type: 'return' }]],
    ['the preparation of the other route', [...toCombat, skip, { type: 'choose-route', routeId: 'bell-gallery' }]],
  ] satisfies [string, SceneAction[]][])('restores %s as it was', (_name, actions) => {
    const state = play(actions);

    expect(decode(cast, encode(cast, state))).toEqual({ ok: true, state });
  });

  it('restores a defeat with no preparation and no clue', () => {
    const lost = { routeId: 'bell-gallery', preparationId: null, seed: 1 };
    const defeat = simulateExpedition({ ...cast, ...lost });
    const state = play([
      { type: 'begin' },
      { type: 'choose-route', routeId: lost.routeId },
      { type: 'depart', preparationId: null, loadout: [], seed: lost.seed, now: SET_OUT },
      skip,
    ]);

    expect(defeat.outcome).toBe('defeat');
    expect(state.clueIds).toEqual([]);
    expect(decode(cast, encode(cast, state))).toEqual({ ok: true, state });
  });

  it('stores the journey of a battle that waits on its first turn, and none before the party sets out', () => {
    expect(JSON.parse(encode(cast, play(toCombat)))).toEqual(combatEnvelope);
    expect(JSON.parse(encode(cast, play(toCombat.slice(0, 2))))).toMatchObject({ step: 'preparation', journey: null });
  });

  it('reopens a battle on the turn it was left at, in the hands of the player', () => {
    const fighting = play(toCombat);
    const loaded = decode(cast, encode(cast, fighting));

    expect(loaded).toEqual({ ok: true, state: reopened(fighting) });
    expect(loaded.ok && turnToChoose(loaded.state)).toEqual(fighting.battle?.turn);
    expect(loaded.ok && isPlaying(loaded.state)).toBe(false);
  });

  it('saves every turn as it is decided, whoever decided it, and reopens after the last one', () => {
    // Two turns left to the party, then two chosen by the player.
    const alone = play([advance, advance, advance, advance], play(toCombat));
    const steered = steer(alone, 2);
    const stored = JSON.parse(encode(cast, steered)) as typeof combatEnvelope;
    const { decisions } = stored.journey as { decisions: Decision[] };

    expect(steered.step).toBe('combat');
    expect(decisions.slice(0, -2).every((decision) => decision === 'auto')).toBe(true);
    expect(decisions.slice(0, -2).length).toBeGreaterThan(0);
    expect(decisions.slice(-2).every((decision) => decision !== 'auto')).toBe(true);
    expect(stored).toEqual({ ...combatEnvelope, journey: { ...unclaimed, decisions } });
    // The reopened game stands on the same turn with the same battle behind it.
    expect(decode(cast, encode(cast, steered))).toEqual({ ok: true, state: reopened(steered) });
    expect(reopened(steered)).toEqual(steered);
  });

  it('stores nothing computed from the record: the same record is the same text, however far it was played back', () => {
    const decided = reduce(steer(play(toCombat), 0), { type: 'set-mode', mode: 'auto' }, cast);
    const next = reduce(decided, advance, cast);

    // The turn is decided and the enemies have answered; only part of it is on screen yet.
    expect(next.played).toBeLessThan(next.battle?.events.length ?? 0);
    expect(encode(cast, next)).toBe(encode(cast, run(reduce(next, takeControl, cast))));
    expect(Object.keys(JSON.parse(encode(cast, next)) as object)).toEqual(Object.keys(envelope));
  });

  it('goes on from a reopened battle to the same result as one that was never closed', () => {
    const steered = steer(play(toCombat), 3);
    const loaded = decode(cast, encode(cast, steered));
    const finish = (from: SceneState) => run(reduce(from, { type: 'set-mode', mode: 'auto' }, cast));

    expect(loaded.ok && finish(loaded.state)).toEqual(finish(steered));
    expect(finish(steered).step).toBe('result');
  });

  it('stores the claimed journey with its outcome from the turn that ends the battle', () => {
    let ending = play(toCombat);

    while (ending.journey?.claimedAt === null) {
      ending = reduce(ending, advance, cast);
    }

    const atResult = run(ending);
    const stored = JSON.parse(encode(cast, ending)) as typeof envelope;

    // The end of the battle has not been played back yet, and the save already tells it.
    expect(ending).toMatchObject({ step: 'combat', clueIds: [] });
    expect(ending.played).toBeLessThan(ending.battle?.events.length ?? 0);
    expect(stored).toMatchObject({ step: 'result', seed, journey: { claimedAt: BACK }, clueIds: ['rope-burns'] });
    expect(encode(cast, ending)).toBe(encode(cast, atResult));

    const loaded = decode(cast, encode(cast, ending));

    expect(loaded).toEqual({ ok: true, state: atResult });
    // A claimed record yields nothing more, whatever is asked of the reopened game.
    expect(loaded.ok && reduce(loaded.state, { type: 'skip', now: BACK + 1 }, cast)).toBe(loaded.ok && loaded.state);
  });

  it('stores a skipped battle as the turns played before it, left to the party from there', () => {
    const steered = steer(play(toCombat), 1);
    const skipped = reduce(steered, skip, cast);
    const stored = JSON.parse(encode(cast, skipped)) as typeof envelope;

    expect(stored.journey).toEqual({ ...steered.journey, claimedAt: BACK });
    expect(decode(cast, encode(cast, skipped))).toEqual({ ok: true, state: settled(skipped) });
  });

  it('drops the journey once its result is left behind', () => {
    const atRoutes = play([...toCombat, skip, { type: 'return' }]);

    expect(JSON.parse(encode(cast, atRoutes))).toMatchObject({ step: 'routes', journey: null });
  });

  it('keeps a battle under way across another revision: its outcome has not been told yet', () => {
    const fields = { ...combatEnvelope, contentRevision: CONTENT_REVISION + 1 };

    expect(decodeFields(fields)).toEqual({ ok: true, state: reopened(play(toCombat)) });
  });

  it('drops a battle whose decisions another revision no longer offers, keeping the clues', () => {
    const decisions = [{ actorId: 'elf', action: 'skill', skillId: 'mend' }];
    const fields = { ...combatEnvelope, journey: { ...unclaimed, decisions }, clueIds: ['first-toll'] };

    expect(decodeFields({ ...fields, contentRevision: CONTENT_REVISION + 1 })).toEqual({
      ok: true,
      state: { ...initialState, clueIds: ['first-toll'] },
    });
    // With the numbers it was saved with, such a record was not written by the game.
    expect(decodeFields(fields)).toEqual({ ok: false, reason: 'corrupt' });
  });

  it('computes the result again instead of trusting a stored one', () => {
    const loaded = decodeFields({ ...envelope, clueIds: [] });

    // The clue of the won expedition is granted even when the stored list lacks it.
    expect(loaded).toEqual({ ok: true, state: play([...toCombat, skip]) });
  });

  it.each([
    ['from another revision', { ...envelope, contentRevision: CONTENT_REVISION + 1 }],
    ['from before the revision was saved', { ...envelope, contentRevision: undefined }],
  ])('reopens a result %s on the intro, keeping its clues', (_name, fields) => {
    expect(decodeFields(fields)).toEqual({ ok: true, state: { ...initialState, clueIds: ['rope-burns'] } });
    // The clue of the dropped result is not granted again: only the stored ones are kept.
    expect(decodeFields({ ...fields, clueIds: [] })).toEqual({ ok: true, state: initialState });
  });

  it('restores the steps without a result from any revision', () => {
    const atRoutes = play([...toCombat, skip, { type: 'return' }]);
    const fields = { ...JSON.parse(encode(cast, atRoutes)), contentRevision: CONTENT_REVISION + 1 };

    expect(decodeFields(fields)).toEqual({ ok: true, state: atRoutes });
  });

  it('restores and saves again an intro that keeps its clues', () => {
    const state = { ...initialState, clueIds: ['rope-burns'] };

    expect(decode(cast, encode(cast, state))).toEqual({ ok: true, state });
    expect(reduce(state, { type: 'begin' }, cast)).toMatchObject({ step: 'routes', clueIds: ['rope-burns'] });
  });

  it('tells a different outcome with another seed, as the reload check in the E2E relies on', () => {
    const risky = { ...cast, routeId: 'bell-gallery', preparationId: 'bind-wounds' };

    expect(simulateExpedition({ ...risky, seed: 2 }).outcome).toBe('victory');
    expect(simulateExpedition({ ...risky, seed: 3 }).outcome).toBe('defeat');
  });

  it.each(['', '{', 'null', '[]', '"text"', '7', 'true'])('rejects %j as corrupt', (text) => {
    expect(decode(cast, text)).toEqual({ ok: false, reason: 'corrupt' });
  });

  it.each([
    ['no version', { ...envelope, version: undefined }],
    ['a text version', { ...envelope, version: '1' }],
    ['a fractional version', { ...envelope, version: 1.5 }],
    ['version zero', { ...envelope, version: 0 }],
    ['a missing field', { ...envelope, clueIds: undefined }],
    ['a text content revision', { ...envelope, contentRevision: '1' }],
    ['a fractional content revision', { ...envelope, contentRevision: 1.5 }],
    ['an empty content revision', { ...envelope, contentRevision: null }],
    ['an extra field', { ...envelope, name: 'someone' }],
    ['a numeric chapter', { ...envelope, chapterId: 1 }],
    ['an unknown step', { ...envelope, step: 'ending' }],
    ['a step that is no more', { ...combatEnvelope, step: 'away' }],
    ['a numeric route', { ...envelope, routeId: 3 }],
    ['an object preparation', { ...envelope, preparationId: {} }],
    ['a text seed', { ...envelope, seed: '2' }],
    ['a negative seed', { ...envelope, seed: -1 }],
    ['a fractional seed', { ...envelope, seed: 0.5 }],
    ['a seed over 32 bits', { ...envelope, seed: 4_294_967_296 }],
    ['a result without a seed', { ...envelope, seed: null }],
    ['a result without a route', { ...envelope, routeId: null }],
    ['a seed outside the result', { ...envelope, step: 'routes' }],
    ['a preparation step without a route', { ...envelope, step: 'preparation', seed: null, routeId: null }],
    ['an intro with a route', { ...envelope, step: 'intro', seed: null, preparationId: null }],
    ['an intro with a preparation', { ...envelope, step: 'intro', seed: null, routeId: null }],
    ['clues that are not a list', { ...envelope, clueIds: 'rope-burns' }],
    ['a clue that is not text', { ...envelope, clueIds: [1] }],
    ['a repeated clue', { ...envelope, clueIds: ['rope-burns', 'rope-burns'] }],
    ['no journey field', withoutJourney],
    ['a journey that is not an object', { ...envelope, journey: 'ash-stair' }],
    ['a journey that is a list', { ...envelope, journey: [] }],
    ['a journey with a missing field', { ...envelope, journey: { ...claimed, decisions: undefined } }],
    ['a journey with an extra field', { ...envelope, journey: { ...claimed, name: 'someone' } }],
    ['a journey with the duration it no longer has', { ...combatEnvelope, journey: timed }],
    ['a journey with a text time', { ...combatEnvelope, journey: { ...unclaimed, startedAt: '1000000' } }],
    ['a journey with a negative time', { ...combatEnvelope, journey: { ...unclaimed, startedAt: -1 } }],
    ['a journey with a seed over 32 bits', { ...combatEnvelope, journey: { ...unclaimed, seed: 4_294_967_296 } }],
    ['a journey claimed before it set out', { ...envelope, journey: { ...claimed, claimedAt: SET_OUT - 1 } }],
    ['a combat without a journey', { ...combatEnvelope, journey: null }],
    ['a combat with a claimed journey', { ...combatEnvelope, journey: claimed }],
    ['a combat with a seed', { ...combatEnvelope, seed }],
    ['a result with an unclaimed journey', { ...envelope, journey: unclaimed }],
    ['a journey outside the combat and the result', { ...envelope, step: 'preparation', seed: null }],
    ['an unclaimed journey on the route choice', { ...combatEnvelope, step: 'routes' }],
    ['a journey of another route', { ...combatEnvelope, journey: { ...unclaimed, routeId: 'bell-gallery' } }],
    ['a journey of another preparation', { ...combatEnvelope, journey: { ...unclaimed, preparationId: null } }],
    ['a journey of another seed', { ...envelope, journey: { ...claimed, seed: seed + 1 } }],
  ])('rejects %s as corrupt', (_name, fields) => {
    expect(decodeFields(fields)).toEqual({ ok: false, reason: 'corrupt' });
  });

  it.each([
    ['another chapter', { ...envelope, chapterId: 'departure' }],
    ['an unknown route', { ...envelope, routeId: 'cellar' }],
    ['an unknown preparation', { ...envelope, preparationId: 'pray' }],
    ['an unknown clue', { ...envelope, clueIds: ['rope-burns', 'missing-key'] }],
    ['an inherited property name as an id', { ...envelope, routeId: 'constructor' }],
  ])('rejects %s as unknown content', (_name, fields) => {
    expect(decodeFields(fields)).toEqual({ ok: false, reason: 'unknown-content' });
  });

  it.each([
    ['a combat on an unknown route', { routeId: 'cellar' }],
    ['a combat with an unknown preparation', { preparationId: 'pray' }],
  ])('rejects %s as unknown content', (_name, choice) => {
    const fields = { ...combatEnvelope, ...choice, journey: { ...unclaimed, ...choice } };

    expect(decodeFields(fields)).toEqual({ ok: false, reason: 'unknown-content' });
  });

  it.each([
    ['a result on an unknown route', { ...envelope, routeId: 'cellar', journey: { ...claimed, routeId: 'cellar' } }],
    ['a result with an unknown preparation', { ...envelope, preparationId: 'pray' }],
    ['a combat on an unknown route', { ...combatEnvelope, routeId: 'cellar', clueIds: ['rope-burns'] }],
    ['an unknown clue', { ...envelope, clueIds: ['rope-burns', 'missing-key'] }],
    ['an unknown route choice', { ...envelope, step: 'preparation', seed: null, journey: null, routeId: 'cellar' }],
  ])('reopens %s from another revision on the intro, keeping the clues that still exist', (_name, fields) => {
    const kept = { ok: true, state: { ...initialState, clueIds: ['rope-burns'] } };

    expect(decodeFields({ ...fields, contentRevision: CONTENT_REVISION + 1 })).toEqual(kept);
    expect(decodeFields({ ...fields, contentRevision: undefined })).toEqual(kept);
    // The same ids in a save of this revision are not expected to be missing.
    expect(decodeFields(fields).ok).toBe(false);
  });

  it('still rejects another chapter from another revision as unknown content', () => {
    expect(decodeFields({ ...envelope, chapterId: 'departure', contentRevision: CONTENT_REVISION + 1 })).toEqual({
      ok: false,
      reason: 'unknown-content',
    });
  });

  it('rejects a save from a newer game as an unsupported version', () => {
    expect(decodeFields({ ...envelope, version: SAVE_VERSION + 1 })).toEqual({
      ok: false,
      reason: 'unsupported-version',
    });
  });
});

describe('loadout in a save', () => {
  // With this seed the unprepared party loses the risky route, and wins it with this loadout.
  const risky = { routeId: 'bell-gallery', preparationId: null };
  const loadout = [
    { memberId: 'traveller', skillIds: ['steady-guard'], equipmentIds: [] },
    { memberId: 'elf', skillIds: [], equipmentIds: ['charm'] },
  ];
  const equipped = { ...unclaimed, ...risky, loadout };
  const won = simulateExpedition(expeditionOf(cast, equipped));
  const setOut: readonly SceneAction[] = [
    { type: 'begin' },
    { type: 'choose-route', routeId: risky.routeId },
    { type: 'depart', preparationId: null, loadout, seed, now: SET_OUT },
  ];
  const atResult = play([...setOut, skip]);
  const awayFields = { ...combatEnvelope, ...risky, journey: equipped };
  const resultFields = { ...envelope, ...risky, journey: { ...equipped, claimedAt: BACK }, clueIds: ['first-toll'] };

  function withLoadout(value: unknown) {
    return { ...awayFields, journey: { ...equipped, loadout: value } };
  }

  it('wins the expedition the fixtures rely on, which the same seed loses with nothing taken', () => {
    expect(won.outcome).toBe('victory');
    expect(simulateExpedition({ ...cast, ...risky, seed }).outcome).toBe('defeat');
  });

  it('stores the loadout in the journey of a battle under way, and restores it', () => {
    expect(JSON.parse(encode(cast, play(setOut)))).toEqual(awayFields);
    expect(decode(cast, encode(cast, play(setOut)))).toEqual({ ok: true, state: reopened(play(setOut)) });
  });

  it('reopens on the outcome of the loadout chosen at departure', () => {
    expect(atResult).toMatchObject({
      step: 'result',
      battle: { result: { outcome: 'victory' } },
      clueIds: ['first-toll'],
    });
    expect(JSON.parse(encode(cast, atResult))).toEqual(resultFields);
    expect(decodeFields(resultFields)).toEqual({ ok: true, state: atResult });
  });

  it('computes the result from the stored loadout: without it the same save tells the defeat', () => {
    const bare = decodeFields({ ...resultFields, journey: { ...resultFields.journey, loadout: [] }, clueIds: [] });

    expect(bare).toMatchObject({
      ok: true,
      state: { step: 'result', battle: { result: { outcome: 'defeat' } }, clueIds: [] },
    });
  });

  it('keeps a battle under way with its loadout across another revision', () => {
    expect(decodeFields({ ...awayFields, contentRevision: CONTENT_REVISION + 1 })).toEqual({
      ok: true,
      state: reopened(play(setOut)),
    });
  });

  it.each([
    ['no loadout', undefined],
    ['a loadout that is not a list', {}],
    ['a text loadout', 'charm'],
    ['a member that is not an object', ['elf']],
    ['a member over the skill limit', [{ memberId: 'elf', skillIds: skills.map(({ id }) => id), equipmentIds: [] }]],
    ['a member over the item limit', [{ memberId: 'elf', skillIds: [], equipmentIds: ['shield', 'charm', 'shield'] }]],
    ['a member listed twice', [loadout[1], loadout[1]]],
    ['a repeated skill', [{ memberId: 'elf', skillIds: ['mend', 'mend'], equipmentIds: [] }]],
    ['a member with a missing field', [{ memberId: 'elf', skillIds: [] }]],
    [
      'a skill taken by two members',
      [
        { memberId: 'traveller', skillIds: ['mend'], equipmentIds: [] },
        { memberId: 'elf', skillIds: ['mend'], equipmentIds: [] },
      ],
    ],
    [
      'an item taken by two members',
      [
        { memberId: 'traveller', skillIds: [], equipmentIds: ['charm'] },
        { memberId: 'elf', skillIds: [], equipmentIds: ['charm'] },
      ],
    ],
    ['a member with an extra field', [{ ...loadout[1], name: 'someone' }]],
  ])('rejects a journey with %s as corrupt', (_name, value) => {
    expect(decodeFields(withLoadout(value))).toEqual({ ok: false, reason: 'corrupt' });
  });

  it.each([
    ['an unknown member', [{ memberId: 'stranger', skillIds: [], equipmentIds: ['charm'] }]],
    ['an unknown skill', [{ memberId: 'elf', skillIds: ['pray'], equipmentIds: [] }]],
    ['an unknown item', [{ memberId: 'elf', skillIds: [], equipmentIds: ['lantern'] }]],
    ['an item taken as a skill', [{ memberId: 'elf', skillIds: ['charm'], equipmentIds: [] }]],
    ['a skill taken as an item', [{ memberId: 'elf', skillIds: [], equipmentIds: ['mend'] }]],
    ['an enemy as a member', [{ memberId: 'bell-ringer', skillIds: ['mend'], equipmentIds: [] }]],
    ['an inherited property name as an id', [{ memberId: 'elf', skillIds: ['constructor'], equipmentIds: [] }]],
  ])(
    'rejects a loadout with %s as unknown content, and reopens it from another revision on the intro',
    (_name, value) => {
      const fields = { ...withLoadout(value), clueIds: ['rope-burns'] };

      expect(decodeFields(fields)).toEqual({ ok: false, reason: 'unknown-content' });
      expect(decodeFields({ ...fields, contentRevision: CONTENT_REVISION + 1 })).toEqual({
        ok: true,
        state: { ...initialState, clueIds: ['rope-burns'] },
      });
    },
  );

  it('rejects an unknown loadout on a result as well', () => {
    const journey = { ...resultFields.journey, loadout: [{ memberId: 'elf', skillIds: ['pray'], equipmentIds: [] }] };

    expect(decodeFields({ ...resultFields, journey })).toEqual({ ok: false, reason: 'unknown-content' });
  });
});

describe('saves of version 2', () => {
  /** A journey as version 2 stored it: with the wait it took and no loadout. */
  const { loadout: _loadout, ...bareJourney } = timed;
  const awayBefore = { ...combatEnvelope, version: 2, step: 'away', journey: bareJourney };
  const resultBefore = { ...envelope, version: 2, journey: { ...bareJourney, claimedAt: BACK } };
  const fighting = reopened(play(toCombat));

  it('reopens a party that was away on its battle, with nothing taken', () => {
    expect(decodeFields(awayBefore)).toEqual({ ok: true, state: fighting });
    // Every version 2 save comes from an earlier revision; the journey is kept across it.
    expect(decodeFields({ ...awayBefore, contentRevision: CONTENT_REVISION - 1 })).toEqual({
      ok: true,
      state: fighting,
    });
  });

  it('saves a migrated wait again in the current version', () => {
    const loaded = decodeFields(awayBefore);

    expect(loaded.ok && JSON.parse(encode(cast, loaded.state))).toEqual(combatEnvelope);
  });

  it('keeps a result with its claimed journey, and reopens one of an earlier revision on the intro with its clues', () => {
    expect(decodeFields(resultBefore)).toEqual({ ok: true, state: play([...toCombat, skip]) });
    expect(decodeFields({ ...resultBefore, contentRevision: CONTENT_REVISION - 1 })).toEqual({
      ok: true,
      state: { ...initialState, clueIds: ['rope-burns'] },
    });
  });

  it('keeps the steps that have no journey where they were', () => {
    const fields = { ...resultBefore, step: 'preparation', seed: null, journey: null };

    expect(decodeFields(fields)).toEqual({
      ok: true,
      state: {
        ...initialState,
        step: 'preparation',
        routeId: 'ash-stair',
        preparationId: 'bind-wounds',
        clueIds: ['rope-burns'],
      },
    });
  });

  it('reads no loadout from a version that had none', () => {
    const journey = { ...bareJourney, loadout: [{ memberId: 'elf', skillIds: ['mend'], equipmentIds: [] }] };

    expect(decodeFields({ ...awayBefore, journey })).toEqual({ ok: true, state: fighting });
  });

  it.each([
    ['no journey field', { ...withoutJourney, version: 2 }],
    ['a journey that is not an object', { ...awayBefore, journey: 'ash-stair' }],
    ['a journey that is a list', { ...awayBefore, journey: [] }],
    ['a journey with a missing field', { ...awayBefore, journey: { ...bareJourney, seed: undefined } }],
    ['a journey with an extra field', { ...awayBefore, journey: { ...bareJourney, name: 'someone' } }],
    ['a wait without a journey', { ...awayBefore, journey: null }],
    ['a result with an unclaimed journey', { ...resultBefore, journey: bareJourney }],
    ['a journey of another route', { ...awayBefore, journey: { ...bareJourney, routeId: 'bell-gallery' } }],
    ['an extra field', { ...awayBefore, name: 'someone' }],
  ])('still rejects %s as corrupt', (_name, fields) => {
    expect(decodeFields(fields)).toEqual({ ok: false, reason: 'corrupt' });
  });
});

describe('saves of version 1', () => {
  it('keeps a finished result as a result, with no journey', () => {
    const atResult = play([...toCombat, skip]);

    expect(decodeFields(previousEnvelope)).toEqual({ ok: true, state: { ...atResult, journey: null } });
  });

  it('saves a migrated result again in the current version', () => {
    const loaded = decodeFields(previousEnvelope);

    expect(loaded.ok && JSON.parse(encode(cast, loaded.state))).toEqual({ ...envelope, journey: null });
    expect(loaded.ok && decode(cast, encode(cast, loaded.state))).toEqual(loaded);
  });

  it.each([
    ['the intro with its clues', { step: 'intro', routeId: null, preparationId: null, seed: null }],
    ['the route choice', { step: 'routes', seed: null }],
    ['the preparation', { step: 'preparation', seed: null }],
  ])('keeps %s where it was', (_name, fields) => {
    const { step, routeId, preparationId } = { ...previousEnvelope, ...fields };

    expect(decodeFields({ ...previousEnvelope, ...fields })).toEqual({
      ok: true,
      state: { ...initialState, step, routeId, preparationId, clueIds: ['rope-burns'] },
    });
  });

  it('reopens a result from another revision on the intro, keeping its clues', () => {
    expect(decodeFields({ ...previousEnvelope, contentRevision: CONTENT_REVISION + 1 })).toEqual({
      ok: true,
      state: { ...initialState, clueIds: ['rope-burns'] },
    });
  });

  it.each([
    ['the wait, which it never had', { ...previousEnvelope, step: 'away', seed: null }],
    ['the combat, which it never saved', { ...previousEnvelope, step: 'combat', seed: null }],
    ['a missing field', { ...previousEnvelope, clueIds: undefined }],
    ['an extra field', { ...previousEnvelope, name: 'someone' }],
  ])('still rejects %s as corrupt', (_name, fields) => {
    expect(decodeFields(fields)).toEqual({ ok: false, reason: 'corrupt' });
  });
});

describe('save migrations', () => {
  // Test-only formats, apart from the production step from version 1 covered above.
  const steps: Migrations = {
    1: ({ clues, ...rest }) => ({ ...rest, clueIds: clues }),
    2: (fields) => ({ ...fields, seed: null }),
  };

  it('applies each step in order up to the target version', () => {
    expect(migrate({ version: 1, clues: ['a'] }, 3, steps)).toEqual({
      ok: true,
      fields: { version: 3, clueIds: ['a'], seed: null },
    });
    expect(migrate({ version: 2, clueIds: [] }, 3, steps)).toEqual({
      ok: true,
      fields: { version: 3, clueIds: [], seed: null },
    });
  });

  it('leaves the current version untouched', () => {
    const fields = { version: 3, clueIds: [] };

    expect(migrate(fields, 3, steps)).toEqual({ ok: true, fields });
  });

  it('rejects a version with no migration left and a newer one', () => {
    expect(migrate({ version: 1 }, 3, { 2: steps[2] })).toEqual({ ok: false, reason: 'unsupported-version' });
    expect(migrate({ version: 4 }, 3, steps)).toEqual({ ok: false, reason: 'unsupported-version' });
  });

  it('rejects a version that is not a positive integer', () => {
    for (const version of [undefined, null, '2', 0, -1, 1.5, Number.NaN]) {
      expect(migrate({ version }, 3, steps)).toEqual({ ok: false, reason: 'corrupt' });
    }
  });
});

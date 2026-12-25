import { describe, expect, it } from 'vitest';

import { CONTENT_REVISION, firstScene, startingParty } from '../content/first-scene';
import { simulateExpedition } from '../expedition';
import { initialState, reduce } from '../scene/state';
import type { SceneAction, SceneState } from '../scene/state';

import { SAVE_VERSION, decode, encode, migrate } from './codec';
import type { Migrations } from './codec';

const cast = { chapter: firstScene, party: startingParty };
// With this seed the party wins the safe route after the first preparation.
const seed = 2;
const safe = { routeId: 'ash-stair', preparationId: 'bind-wounds' };
const result = simulateExpedition({ ...cast, ...safe, seed });
const toCombat: readonly SceneAction[] = [
  { type: 'begin' },
  { type: 'choose-route', routeId: safe.routeId },
  { type: 'depart', preparationId: safe.preparationId, seed, result },
];
const envelope = {
  version: 1,
  contentRevision: CONTENT_REVISION,
  chapterId: 'arrival',
  step: 'result',
  routeId: 'ash-stair',
  preparationId: 'bind-wounds',
  seed,
  clueIds: ['rope-burns'],
};

function play(actions: readonly SceneAction[], from: SceneState = initialState) {
  return actions.reduce(reduce, from);
}

function decodeFields(fields: object) {
  return decode(cast, JSON.stringify(fields));
}

describe('save codec', () => {
  it('wins the expedition the fixtures rely on', () => {
    expect(result).toMatchObject({ outcome: 'victory', reward: { clueId: 'rope-burns' } });
  });

  it('writes a versioned envelope with ids and numbers only', () => {
    const atResult = play([...toCombat, { type: 'skip' }]);

    expect(SAVE_VERSION).toBe(1);
    expect(JSON.parse(encode(cast, atResult))).toEqual(envelope);
  });

  it.each([
    ['the intro', []],
    ['the route choice', toCombat.slice(0, 1)],
    ['the preparation', toCombat.slice(0, 2)],
    ['the result', [...toCombat, { type: 'skip' }]],
    ['the route choice after a result', [...toCombat, { type: 'skip' }, { type: 'return' }]],
    [
      'the preparation of the other route',
      [...toCombat, { type: 'skip' }, { type: 'choose-route', routeId: 'bell-gallery' }],
    ],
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
      { type: 'depart', preparationId: null, seed: lost.seed, result: defeat },
      { type: 'skip' },
    ]);

    expect(defeat.outcome).toBe('defeat');
    expect(state.clueIds).toEqual([]);
    expect(decode(cast, encode(cast, state))).toEqual({ ok: true, state });
  });

  it('saves a combat in progress as its outcome', () => {
    const fighting = play([...toCombat, { type: 'advance' }]);
    const atResult = play([{ type: 'skip' }], fighting);

    expect(fighting.step).toBe('combat');
    expect(encode(cast, fighting)).toBe(encode(cast, atResult));
    expect(decode(cast, encode(cast, fighting))).toEqual({ ok: true, state: atResult });
  });

  it('computes the result again instead of trusting a stored one', () => {
    const loaded = decodeFields({ ...envelope, clueIds: [] });

    // The clue of the won expedition is granted even when the stored list lacks it.
    expect(loaded).toEqual({ ok: true, state: play([...toCombat, { type: 'skip' }]) });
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
    const atRoutes = play([...toCombat, { type: 'skip' }, { type: 'return' }]);
    const fields = { ...JSON.parse(encode(cast, atRoutes)), contentRevision: CONTENT_REVISION + 1 };

    expect(decodeFields(fields)).toEqual({ ok: true, state: atRoutes });
  });

  it('restores and saves again an intro that keeps its clues', () => {
    const state = { ...initialState, clueIds: ['rope-burns'] };

    expect(decode(cast, encode(cast, state))).toEqual({ ok: true, state });
    expect(reduce(state, { type: 'begin' })).toMatchObject({ step: 'routes', clueIds: ['rope-burns'] });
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
    ['the combat step', { ...envelope, step: 'combat' }],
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

  it('rejects a save from a newer game as an unsupported version', () => {
    expect(decodeFields({ ...envelope, version: SAVE_VERSION + 1 })).toEqual({
      ok: false,
      reason: 'unsupported-version',
    });
  });
});

describe('save migrations', () => {
  // Test-only formats: production has no migration because version 1 is the first one.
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

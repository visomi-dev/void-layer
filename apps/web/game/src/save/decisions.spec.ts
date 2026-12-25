import { describe, expect, it } from 'vitest';

import { decode, encode } from './codec';
import {
  SET_OUT,
  attackOf,
  cast,
  claimed,
  combatEnvelope,
  decodeFields,
  envelope,
  play,
  reopened,
  result,
  run,
  seed,
  steer,
  timed,
  toCombat,
  unclaimed,
  withDecisions,
} from './codec.fixture';

/** A claimed result whose only chosen turn was the Elf attacking this enemy. */
function chosen(targetId: string) {
  return decodeFields({ ...envelope, journey: { ...claimed, decisions: [attackOf('elf', targetId)] }, clueIds: [] });
}

describe('decisions in a save', () => {
  // The safe route with this seed: the Elf acts first, on two enemies, and nobody has a skill.
  const first = play(toCombat).battle?.turn;
  /** Every turn of the whole battle, each one left to the party. */
  const whole = run(play(toCombat)).journey?.decisions ?? [];

  it('knows the turn the fixtures rely on', () => {
    expect(first).toMatchObject({ actorId: 'elf', targetIds: ['stray-soul', 'stair-goblin'], skillIds: [] });
    expect(whole.length).toBeGreaterThan(2);
  });

  it('accepts what the turn offers', () => {
    expect(decodeFields(withDecisions(['auto'])).ok).toBe(true);
    expect(decodeFields(withDecisions([attackOf('elf', 'stray-soul')])).ok).toBe(true);
    expect(decodeFields(withDecisions([attackOf('elf', 'stair-goblin')])).ok).toBe(true);
  });

  it.each([
    ['decisions that are not a list', 'auto'],
    ['decisions that are an object', { 0: 'auto' }],
    ['a decision that is another word', ['defend']],
    ['a decision that is a number', [1]],
    ['a decision with an unknown action', [{ actorId: 'elf', action: 'flee', targetId: 'stray-soul' }]],
    ['a decision with a field added', [{ ...attackOf('elf', 'stray-soul'), damage: 99 }]],
    ['a decision with no actor', [{ action: 'attack', targetId: 'stray-soul' }]],
    ['the decision of the member whose turn it is not', [attackOf('traveller', 'stray-soul')]],
    ['the decision of an enemy', [attackOf('stray-soul', 'elf')]],
    ['an attack on an ally', [attackOf('elf', 'traveller')]],
    ['an attack on an enemy of another encounter', [attackOf('elf', 'bell-ringer')]],
    ['an attack on nobody known', [attackOf('elf', 'stranger')]],
    ['a skill that the member did not take', [{ actorId: 'elf', action: 'skill', skillId: 'mend' }]],
    ['a skill unknown to the catalog', [{ actorId: 'elf', action: 'skill', skillId: 'pray' }]],
    ['a legal decision followed by an illegal one', ['auto', attackOf('elf', 'stray-soul')]],
    ['more decisions than the battle has turns', Array.from({ length: 500 }).fill('auto')],
    ['a decision left over after the last turn', [...whole, 'auto']],
    ['a battle that is over and was not claimed', whole],
  ])('rejects %s as corrupt', (_name, decisions) => {
    expect(decodeFields(withDecisions(decisions))).toEqual({ ok: false, reason: 'corrupt' });
  });

  it.each([
    ['a decision left over after the last turn', [...whole, 'auto']],
    ['an illegal decision', [attackOf('traveller', 'stray-soul')]],
    ['decisions that are not a list', null],
  ])('rejects %s on a claimed result as well', (_name, decisions) => {
    const fields = { ...envelope, journey: { ...claimed, decisions } };

    expect(decodeFields(fields)).toEqual({ ok: false, reason: 'corrupt' });
  });

  it('rejects a skill that is still resting and an attack on an enemy that has fallen', () => {
    const loadout = [{ memberId: 'elf', skillIds: ['heavy-strike'], equipmentIds: [] }];
    const strike = { actorId: 'elf', action: 'skill', skillId: 'heavy-strike' };
    const equipped = { ...unclaimed, loadout };
    // The Elf strikes on its first turn, the Traveller acts, and the Elf asks for the strike again.
    const rested = withDecisions([strike, 'auto', strike], equipped);
    const fallen = steer(play(toCombat), 20).journey?.decisions ?? [];
    const gone = fallen.findIndex(
      (decision) => decision !== 'auto' && 'targetId' in decision && decision.targetId !== 'stray-soul',
    );

    expect(decodeFields(withDecisions([strike, 'auto'], equipped)).ok).toBe(true);
    expect(decodeFields(rested)).toEqual({ ok: false, reason: 'corrupt' });
    // Once the first enemy has fallen the turns offer only the second: attacking the first again is refused.
    expect(gone).toBeGreaterThan(0);
    expect(decodeFields(withDecisions(fallen.slice(0, gone + 1))).ok).toBe(true);
    expect(
      decodeFields(
        withDecisions([
          ...fallen.slice(0, gone),
          attackOf((fallen[gone] as { actorId: string }).actorId, 'stray-soul'),
        ]),
      ),
    ).toEqual({ ok: false, reason: 'corrupt' });
  });

  it('computes the battle from the stored decisions: other decisions tell another battle', () => {
    const [soul, goblin] = [chosen('stray-soul'), chosen('stair-goblin')];

    expect(soul.ok && soul.state.battle?.events[1]).toMatchObject({ actorId: 'elf', targetId: 'stray-soul' });
    expect(goblin.ok && goblin.state.battle?.events[1]).toMatchObject({ actorId: 'elf', targetId: 'stair-goblin' });
    // Each is a finished battle, left to the party after the one turn that was chosen.
    expect(soul).toMatchObject({ state: { step: 'result' } });
    expect(goblin).toMatchObject({ state: { step: 'result' } });
  });
});

describe('saves of version 3', () => {
  const awayBefore = { ...combatEnvelope, version: 3, step: 'away', journey: timed };
  const resultBefore = { ...envelope, version: 3, journey: { ...timed, claimedAt: SET_OUT + timed.durationMs } };
  const fighting = reopened(play(toCombat));

  it('reopens a party that was away on its battle, with nothing decided yet', () => {
    expect(decodeFields(awayBefore)).toEqual({ ok: true, state: fighting });
    expect(decodeFields(awayBefore)).toMatchObject({
      state: { step: 'combat', journey: { startedAt: SET_OUT, decisions: [], claimedAt: null } },
    });
  });

  it('does so however long the wait still was, or however long ago it ended', () => {
    for (const startedAt of [0, SET_OUT, Number.MAX_SAFE_INTEGER - timed.durationMs]) {
      const loaded = decodeFields({ ...awayBefore, journey: { ...timed, startedAt } });

      expect(loaded).toEqual({ ok: true, state: { ...fighting, journey: { ...unclaimed, startedAt } } });
    }
  });

  it('saves a migrated wait again in the current version, without its duration', () => {
    const loaded = decodeFields(awayBefore);

    expect(loaded.ok && JSON.parse(encode(cast, loaded.state))).toEqual(combatEnvelope);
  });

  it('keeps a received result: its party fought by itself from the first turn', () => {
    const loaded = decodeFields(resultBefore);
    const atResult = play([...toCombat, { type: 'skip', now: SET_OUT + timed.durationMs }]);

    expect(loaded).toEqual({ ok: true, state: atResult });
    expect(loaded.ok && loaded.state.battle?.result).toEqual(result);
    expect(loaded.ok && loaded.state.journey?.decisions).toEqual([]);
  });

  it('claims a wait whose battle ends before the party has a turn, and keeps the clues', () => {
    // Every enemy is quicker than the party, and fells with one blow whoever it strikes.
    const encounters = cast.chapter.encounters.map((encounter) => ({
      ...encounter,
      enemies: encounter.enemies.map((enemy) => ({ ...enemy, attack: 999, speed: 99 })),
    }));
    const frail = { ...cast, chapter: { ...cast.chapter, encounters } };
    const loaded = decode(frail, JSON.stringify({ ...awayBefore, clueIds: ['first-toll'] }));

    expect(loaded).toMatchObject({
      ok: true,
      state: {
        step: 'result',
        journey: { decisions: [], claimedAt: SET_OUT },
        battle: { turn: null, result: { outcome: 'defeat' } },
        clueIds: ['first-toll'],
      },
    });
    expect(loaded.ok && JSON.parse(encode(frail, loaded.state))).toMatchObject({ version: 4, step: 'result' });
  });

  it('keeps the loadout of a migrated journey', () => {
    const loadout = [{ memberId: 'elf', skillIds: ['mend'], equipmentIds: ['charm'] }];
    const loaded = decodeFields({ ...awayBefore, journey: { ...timed, loadout } });

    expect(loaded).toMatchObject({ ok: true, state: { step: 'combat', journey: { loadout, decisions: [] } } });
  });

  it('reads no decisions from a version that had none', () => {
    const journey = { ...timed, decisions: [{ actorId: 'elf', action: 'attack', targetId: 'stair-goblin' }] };

    expect(decodeFields({ ...awayBefore, journey })).toEqual({ ok: true, state: fighting });
  });

  it('keeps the steps that have no journey where they were', () => {
    const fields = { ...resultBefore, step: 'preparation', seed: null, journey: null };

    expect(decodeFields(fields)).toMatchObject({ ok: true, state: { step: 'preparation', journey: null } });
  });

  it.each([
    ['a wait without a journey', { ...awayBefore, journey: null }],
    ['a wait with a claimed journey', { ...awayBefore, journey: resultBefore.journey }],
    ['a wait with a seed', { ...awayBefore, seed }],
    ['a result with an unclaimed journey', { ...resultBefore, journey: timed }],
    ['a journey that is not an object', { ...awayBefore, journey: 'ash-stair' }],
    ['a journey with a missing field', { ...awayBefore, journey: { ...timed, seed: undefined } }],
    ['a journey with an extra field', { ...awayBefore, journey: { ...timed, name: 'someone' } }],
    ['a journey with a negative time', { ...awayBefore, journey: { ...timed, startedAt: -1 } }],
    ['a journey of another route', { ...awayBefore, journey: { ...timed, routeId: 'bell-gallery' } }],
    ['an extra field', { ...awayBefore, name: 'someone' }],
  ])('still rejects %s as corrupt', (_name, fields) => {
    expect(decodeFields(fields)).toEqual({ ok: false, reason: 'corrupt' });
  });
});

import { describe, expect, it } from 'vitest';

import { equipment, firstScene, skills, startingParty } from '../content/first-scene';
import { playExpedition, simulateExpedition } from '../expedition';
import type { CombatEvent, ExpeditionResult, PartyLoadout } from '../expedition';
import type { Journey } from '../expedition/journey';

import { explainLoadout } from './explanation';
import { expeditionOf } from './state';

const cast = { chapter: firstScene, party: startingParty, skills, equipment };

function journeyOf(loadout: PartyLoadout, choice: Partial<Journey> = {}): Journey {
  return {
    routeId: 'bell-gallery',
    preparationId: null,
    loadout,
    seed: 2,
    startedAt: 0,
    decisions: [],
    claimedAt: 1,
    ...choice,
  };
}

function resultOf(events: readonly CombatEvent[]): ExpeditionResult {
  return { outcome: 'victory', reasons: ['party-outlasted'], events, reward: null, survivorIds: [], ticks: 0 };
}

function member(memberId: string, skillIds: readonly string[], equipmentIds: readonly string[] = []) {
  return { memberId, skillIds, equipmentIds };
}

function attack(tick: number, actorId: string, targetId: string, damage: number): CombatEvent {
  return { type: 'attack', tick, actorId, targetId, damage, critical: false, targetHealth: 5 };
}

function used(tick: number, actorId: string, skillId: string, targetId: string): CombatEvent {
  return { type: 'skill-used', tick, actorId, skillId, targetId };
}

describe('loadout explanation', () => {
  it('has nothing to explain when nothing was taken', () => {
    const journey = journeyOf([]);

    expect(explainLoadout(cast, journey, simulateExpedition(expeditionOf(cast, journey)))).toBeNull();
    expect(explainLoadout(cast, journeyOf([member('elf', [])]), resultOf([]))).toBeNull();
  });

  it('adds up what a strike dealt, leaving out the other attacks', () => {
    const events = [
      attack(1, 'traveller', 'bell-ringer', 6),
      used(2, 'traveller', 'heavy-strike', 'bell-ringer'),
      attack(2, 'traveller', 'bell-ringer', 14),
      attack(3, 'elf', 'bell-ringer', 5),
      used(10, 'traveller', 'heavy-strike', 'bell-ringer'),
      attack(10, 'traveller', 'bell-ringer', 17),
    ];

    expect(explainLoadout(cast, journeyOf([member('traveller', ['heavy-strike'])]), resultOf(events))?.effects).toEqual(
      [{ kind: 'strike', memberId: 'traveller', skillId: 'heavy-strike', uses: 2, damage: 31 }],
    );
  });

  it('adds up what a heal restored', () => {
    const events: CombatEvent[] = [
      used(4, 'elf', 'mend', 'traveller'),
      { type: 'healed', tick: 4, targetId: 'traveller', amount: 6, targetHealth: 20 },
      used(10, 'elf', 'mend', 'elf'),
      { type: 'healed', tick: 10, targetId: 'elf', amount: 3, targetHealth: 20 },
    ];

    expect(explainLoadout(cast, journeyOf([member('elf', ['mend'])]), resultOf(events))?.effects).toEqual([
      { kind: 'heal', memberId: 'elf', skillId: 'mend', uses: 2, amount: 9 },
    ]);
  });

  it('counts the hits that landed on a guarded ally, each guard holding until its hit', () => {
    const events = [
      used(1, 'traveller', 'steady-guard', 'elf'),
      // Another ally is hit first: the guard still waits for the hit on the one it covers.
      attack(2, 'bell-ringer', 'traveller', 11),
      attack(5, 'bell-ringer', 'elf', 1),
      attack(6, 'bell-ringer', 'elf', 10),
      used(9, 'traveller', 'steady-guard', 'traveller'),
      attack(11, 'bell-ringer', 'traveller', 1),
      // The fight ends before anything lands on this one.
      used(17, 'traveller', 'steady-guard', 'elf'),
    ];

    expect(explainLoadout(cast, journeyOf([member('traveller', ['steady-guard'])]), resultOf(events))?.effects).toEqual(
      [{ kind: 'guard', memberId: 'traveller', skillId: 'steady-guard', uses: 3, hits: 2, damage: 2 }],
    );
  });

  it('tells a ward that was spent from one that was not needed and from a plain item', () => {
    const loadout = [member('traveller', [], ['shield', 'charm']), member('elf', [], ['charm'])];
    const events: CombatEvent[] = [
      attack(3, 'bell-ringer', 'elf', 12),
      { type: 'warded', tick: 3, targetId: 'elf', equipmentId: 'charm' },
    ];

    expect(explainLoadout(cast, journeyOf(loadout), resultOf(events))?.effects).toEqual([
      { kind: 'carried', memberId: 'traveller', equipmentId: 'shield' },
      { kind: 'ward-unused', memberId: 'traveller', equipmentId: 'charm' },
      { kind: 'warded', memberId: 'elf', equipmentId: 'charm' },
    ]);
  });

  it('says so when a skill was never used, and only counts the uses of the member that took it', () => {
    const loadout = [member('traveller', ['mend', 'heavy-strike']), member('elf', ['steady-guard'])];
    const events = [used(1, 'elf', 'steady-guard', 'elf'), used(2, 'gallery-goblin', 'heavy-strike', 'elf')];

    expect(explainLoadout(cast, journeyOf(loadout), resultOf(events))?.effects).toEqual([
      { kind: 'skill-unused', memberId: 'traveller', skillId: 'mend' },
      { kind: 'skill-unused', memberId: 'traveller', skillId: 'heavy-strike' },
      { kind: 'guard', memberId: 'elf', skillId: 'steady-guard', uses: 1, hits: 0, damage: 0 },
    ]);
  });

  it('keeps the reasons that still hold, and drops the two worded for a party that took nothing', () => {
    const journey = journeyOf([member('elf', [], ['charm'])]);
    const reasons = (result: Partial<ExpeditionResult>) =>
      explainLoadout(cast, journey, { ...resultOf([]), ...result })?.reasons;

    expect(reasons({ reasons: ['party-outlasted'] })).toEqual([]);
    expect(reasons({ reasons: ['ambush-succeeded', 'preparation-held'] })).toEqual([
      'ambush-succeeded',
      'preparation-held',
    ]);
    expect(reasons({ outcome: 'defeat', reasons: ['route-too-dangerous', 'unprepared'] })).toEqual([
      'route-too-dangerous',
    ]);
  });

  // The seed and the choices of the E2E: both specs read these very lines on the result step.
  describe('with the seed of the E2E', () => {
    const loadout = [member('traveller', ['steady-guard']), member('elf', [], ['charm'])];

    function explain(preparationId: string | null) {
      const journey = journeyOf(loadout, { preparationId });
      const result = simulateExpedition(expeditionOf(cast, journey));

      return { outcome: result.outcome, ...explainLoadout(cast, journey, result) };
    }

    it('turns the lost expedition of an unprepared party into a victory', () => {
      expect(explain(null)).toEqual({
        outcome: 'victory',
        effects: [
          { kind: 'guard', memberId: 'traveller', skillId: 'steady-guard', uses: 3, hits: 2, damage: 2 },
          { kind: 'warded', memberId: 'elf', equipmentId: 'charm' },
        ],
        without: 'defeat',
        reasons: [],
      });
    });

    it('was not needed by the party that had prepared', () => {
      expect(explain('bind-wounds')).toEqual({
        outcome: 'victory',
        effects: [
          { kind: 'guard', memberId: 'traveller', skillId: 'steady-guard', uses: 3, hits: 2, damage: 2 },
          { kind: 'ward-unused', memberId: 'elf', equipmentId: 'charm' },
        ],
        without: 'victory',
        reasons: ['preparation-held'],
      });
    });
  });

  it('can tell that the loadout cost the party an expedition it would have won', () => {
    // Mending takes the turns of the stronger attacker here.
    const journey = journeyOf([member('traveller', ['mend'])], { preparationId: 'bind-wounds' });
    const result = simulateExpedition(expeditionOf(cast, journey));

    expect(result.outcome).toBe('defeat');
    expect(explainLoadout(cast, journey, result)?.without).toBe('victory');
  });

  describe('when the player chose a turn', () => {
    const loadout = [member('traveller', ['steady-guard']), member('elf', [], ['charm'])];
    const chosen = { actorId: 'elf', action: 'attack', targetId: 'gallery-goblin' } as const;

    it('still tells what each thing did, from the battle that was fought', () => {
      const journey = journeyOf(loadout, { decisions: [chosen] });
      const { result } = playExpedition(expeditionOf(cast, journey), journey.decisions, true);
      const explanation = explainLoadout(cast, journey, result!);

      expect(explanation?.effects.map(({ kind }) => kind)).toHaveLength(2);
      expect(explanation?.effects[0]).toMatchObject({ memberId: 'traveller', skillId: 'steady-guard' });
    });

    it('claims nothing about the expedition without the loadout: there is none to compare with', () => {
      const journey = journeyOf(loadout, { decisions: ['auto', chosen] });
      const { result } = playExpedition(expeditionOf(cast, journey), [chosen], true);

      expect(explainLoadout(cast, journey, result!)?.without).toBeNull();
    });

    it('compares as before when every turn on the record was left to the party', () => {
      const journey = journeyOf(loadout, { decisions: ['auto', 'auto', 'auto'] });
      const result = simulateExpedition(expeditionOf(cast, journey));

      expect(explainLoadout(cast, journey, result)?.without).toBe('defeat');
    });
  });
});

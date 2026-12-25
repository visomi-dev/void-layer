import { describe, expect, it } from 'vitest';

import { playExpedition, simulateExpedition } from './index';
import type { Chapter, Combatant, Decision, ExpeditionInput, Skill, Turn } from './index';

function combatant(id: string, maxHealth: number, power: number, defense: number, speed: number): Combatant {
  return { id, figureId: id, maxHealth, attack: power, defense, speed };
}

const skills: readonly Skill[] = [
  { id: 'strike', kind: 'strike', cooldown: 4, multiplier: 2, target: 'lowest-health' },
  { id: 'wild-strike', kind: 'strike', cooldown: 4, multiplier: 2, target: 'random' },
  { id: 'heal', kind: 'heal', cooldown: 3, amount: 5 },
  { id: 'guard', kind: 'guard', cooldown: 3, reduction: 0.5 },
];
// The fast one acts first, then the enemies, then the slow one.
const fast = { ...combatant('fast', 30, 6, 1, 9), skillIds: ['strike', 'heal'] };
const slow = { ...combatant('slow', 30, 6, 1, 1), skillIds: ['guard'] };
const chapter: Chapter = {
  id: 'synthetic-chapter',
  routes: [
    { id: 'pair', encounterIds: ['pair'], danger: 1, ambushChance: 0, reward: { itemId: 'item', clueId: 'clue' } },
    {
      id: 'two-fights',
      encounterIds: ['weak', 'pair'],
      danger: 1,
      ambushChance: 0,
      reward: { itemId: 'item', clueId: 'clue' },
    },
    { id: 'ambush', encounterIds: ['pair'], danger: 1, ambushChance: 1, reward: { itemId: 'item', clueId: 'clue' } },
    { id: 'wall', encounterIds: ['wall'], danger: 1, ambushChance: 0, reward: { itemId: 'item', clueId: 'clue' } },
  ],
  preparations: [],
  encounters: [
    { id: 'pair', enemies: [combatant('enemy-a', 12, 5, 0, 5), combatant('enemy-b', 12, 5, 0, 4)] },
    { id: 'weak', enemies: [combatant('weakling', 1, 1, 0, 5)] },
    // Takes 1 damage from every hit and deals 1: nobody falls within the rounds of a fight.
    { id: 'wall', enemies: [combatant('wall', 500, 1, 100, 5)] },
  ],
};

function input(routeId = 'pair', seed = 5): ExpeditionInput {
  return { chapter, party: [fast, slow], skills, routeId, preparationId: null, seed };
}

function attack(actorId: string, targetId: string): Decision {
  return { actorId, action: 'attack', targetId };
}

function skill(actorId: string, skillId: string): Decision {
  return { actorId, action: 'skill', skillId };
}

/** Plays turn by turn: each turn the battle waits on is decided by `choose`. */
function steer(expedition: ExpeditionInput, choose: (turn: Turn, index: number) => Decision) {
  const decisions: Decision[] = [];
  let battle = playExpedition(expedition, decisions, false);

  while (battle.turn) {
    decisions.push(choose(battle.turn, decisions.length));
    battle = playExpedition(expedition, decisions, false);
  }

  return { battle, decisions };
}

describe('playExpedition', () => {
  it('waits on the first turn of the party with nothing decided', () => {
    const battle = playExpedition(input(), [], false);

    expect(battle.result).toBeNull();
    expect(battle.events.map(({ type }) => type)).toEqual(['encounter-started']);
    // Nobody is wounded yet, so the heal has nobody to act on.
    expect(battle.turn).toEqual({ tick: 1, actorId: 'fast', targetIds: ['enemy-a', 'enemy-b'], skillIds: ['strike'] });
  });

  it('lets the enemies act by themselves up to the next turn of the party', () => {
    const battle = playExpedition(input(), [attack('fast', 'enemy-b')], false);
    const actors = battle.events.flatMap((event) => (event.type === 'attack' ? [event.actorId] : []));

    expect(actors).toEqual(['fast', 'enemy-a', 'enemy-b']);
    expect(battle.events[1]).toMatchObject({ type: 'attack', tick: 1, actorId: 'fast', targetId: 'enemy-b' });
    expect(battle.turn).toMatchObject({ tick: 4, actorId: 'slow' });
  });

  it('waits on the party before the enemies on an ambush', () => {
    const battle = playExpedition(input('ambush'), ['auto', 'auto'], false);
    const actors = battle.events.flatMap((event) => (event.type === 'attack' ? [event.actorId] : []));

    // The free round belongs to the party alone; the fast one then opens the first round.
    expect(actors.every((id) => id === 'fast' || id === 'slow')).toBe(true);
    expect(battle.turn).toMatchObject({ actorId: 'fast' });
  });

  it('is pure: the same input and decisions give a deeply equal battle', () => {
    const decisions = [attack('fast', 'enemy-a'), 'auto', skill('fast', 'strike')] as const;

    expect(playExpedition(input(), decisions, false)).toEqual(playExpedition(input(), decisions, false));
    expect(playExpedition(input(), decisions, true)).toEqual(playExpedition(input(), decisions, true));
  });

  it('only ever adds to the battle as decisions are added', () => {
    const { battle, decisions } = steer(input('two-fights'), ({ actorId, targetIds }, index) =>
      index % 3 === 0 ? 'auto' : attack(actorId, targetIds.at(-1)!),
    );

    expect(battle.result).not.toBeNull();

    for (let turns = 0; turns < decisions.length; turns += 1) {
      const earlier = playExpedition(input('two-fights'), decisions.slice(0, turns), false);

      expect(earlier.result).toBeNull();
      expect(battle.events.slice(0, earlier.events.length)).toEqual(earlier.events);
    }
  });

  it('tells the same battle when the player chooses what the party would have chosen', () => {
    const auto = steer(input(), () => 'auto');
    // The same turns, each one spelled out from what the party did by itself on it.
    const spelled = steer(input(), ({ actorId, tick }) => {
      const [first] = auto.battle.events.filter((event) => event.tick === tick);

      return first.type === 'skill-used'
        ? skill(actorId, first.skillId)
        : attack(actorId, (first as { targetId: string }).targetId);
    });

    expect(spelled.decisions).not.toContain('auto');
    expect(spelled.battle).toEqual(auto.battle);
  });

  it('strikes the enemy that was chosen, not a random one', () => {
    for (let seed = 1; seed <= 20; seed += 1) {
      const battle = playExpedition(input('pair', seed), [attack('fast', 'enemy-b')], false);

      expect(battle.events[1]).toMatchObject({ type: 'attack', actorId: 'fast', targetId: 'enemy-b' });
    }
  });

  it('rests a chosen skill for its cooldown and offers it again after', () => {
    const offered: (readonly [number, readonly string[]])[] = [];

    steer(input('wall'), ({ actorId, tick, skillIds }) => {
      if (actorId === 'fast') {
        offered.push([tick, skillIds.filter((id) => id === 'strike')]);
      }

      return actorId === 'fast' && skillIds.includes('strike') ? skill('fast', 'strike') : 'auto';
    });

    const used = offered.filter(([, ids]) => ids.length > 0).map(([tick]) => tick);

    // Used on tick 1 with a cooldown of 4: rested until tick 5, and a round is 3 ticks long.
    expect(offered.slice(0, 4)).toEqual([
      [1, ['strike']],
      [4, []],
      [7, ['strike']],
      [10, []],
    ]);
    expect(used.every((tick, index) => index === 0 || tick - used[index - 1] >= 4)).toBe(true);
  });

  it('finishes by itself from where the decisions end', () => {
    const decisions = [attack('fast', 'enemy-b'), attack('slow', 'enemy-b')];
    const waiting = playExpedition(input(), decisions, false);
    const finished = playExpedition(input(), decisions, true);
    const byTurn = steer(input(), (_turn, index) => decisions[index] ?? 'auto');

    expect(waiting.result).toBeNull();
    expect(finished.turn).toBeNull();
    expect(finished.result?.events.slice(0, waiting.events.length)).toEqual(waiting.events);
    expect(finished).toEqual(byTurn.battle);
  });

  it('is the expedition that nobody steers when nothing is decided and it is left to finish', () => {
    for (const routeId of ['pair', 'two-fights', 'ambush', 'wall']) {
      expect(playExpedition(input(routeId), [], true).result).toEqual(simulateExpedition(input(routeId)));
    }
  });

  it('bounds a battle that the player drags on, and its record with it', () => {
    // Guarding and attacking a wall forever: the fight is called off as lost after its rounds.
    const { battle, decisions } = steer(input('wall'), ({ actorId, skillIds }) =>
      skillIds.includes('guard') ? skill(actorId, 'guard') : 'auto',
    );

    expect(battle.result?.outcome).toBe('defeat');
    expect(decisions).toHaveLength(2 * 50);
    expect(() => playExpedition(input('wall'), [...decisions, 'auto'], false)).toThrow('Illegal decision');
  });

  describe('refuses', () => {
    const afterFirst = [attack('fast', 'enemy-a')];

    it.each<[string, readonly Decision[]]>([
      ['a decision of the member whose turn it is not', [attack('slow', 'enemy-a')]],
      ['a decision of an enemy', [attack('enemy-a', 'fast')]],
      ['a decision of nobody known', [attack('stranger', 'enemy-a')]],
      ['an attack on an ally', [attack('fast', 'slow')]],
      ['an attack on nobody known', [attack('fast', 'stranger')]],
      ['an attack on an enemy of another encounter', [attack('fast', 'weakling')]],
      ['a skill the member does not have', [skill('fast', 'guard')]],
      ['a skill nobody has', [skill('fast', 'wild-strike')]],
      ['a skill unknown to the catalog', [skill('fast', 'stranger')]],
      ['a heal with nobody wounded', [skill('fast', 'heal')]],
      ['a later decision that is illegal, after legal ones', [...afterFirst, attack('fast', 'enemy-a')]],
    ])('%s', (_label, decisions) => {
      expect(() => playExpedition(input(), decisions, false)).toThrow('Illegal decision');
      expect(() => playExpedition(input(), decisions, true)).toThrow('Illegal decision');
    });

    it('a skill that is still resting', () => {
      // The fast one strikes on its first turn and asks for the strike again on its second.
      const decisions = [skill('fast', 'strike'), 'auto', skill('fast', 'strike')] as const;

      const turn = playExpedition(input('wall'), decisions.slice(0, 2), false).turn;

      expect(turn?.actorId).toBe('fast');
      expect(turn?.skillIds).not.toContain('strike');
      expect(() => playExpedition(input('wall'), decisions, false)).toThrow('Illegal decision');
    });

    it('a guard with nobody left to cover', () => {
      // On the free round of an ambush both members cover themselves, and no enemy has struck
      // yet when the first one is to act again with its guard rested.
      const quick: Skill = { id: 'quick-guard', kind: 'guard', cooldown: 1, reduction: 0.5 };
      const party = [fast, slow].map((member) => ({ ...member, skillIds: ['quick-guard'] }));
      const guarded = { ...input('ambush'), party, skills: [quick] };
      const decisions = [skill('fast', 'quick-guard'), skill('slow', 'quick-guard')];

      expect(playExpedition(guarded, [], false).turn?.skillIds).toEqual(['quick-guard']);
      expect(playExpedition(guarded, decisions, false).turn).toMatchObject({ actorId: 'fast', skillIds: [] });
      expect(() => playExpedition(guarded, [...decisions, skill('fast', 'quick-guard')], false)).toThrow(
        'Illegal decision',
      );
    });

    it('an attack on an enemy that has fallen', () => {
      const { decisions } = steer(input(), ({ actorId, targetIds }) => attack(actorId, targetIds[0]));
      const fallen = decisions.findIndex(
        (decision) => decision !== 'auto' && 'targetId' in decision && decision.targetId === 'enemy-b',
      );
      const replayed = [
        ...decisions.slice(0, fallen),
        attack((decisions[fallen] as { actorId: string }).actorId, 'enemy-a'),
      ];

      // The first enemy was attacked until it fell; only then did the turns offer the second.
      expect(fallen).toBeGreaterThan(0);
      expect(playExpedition(input(), decisions.slice(0, fallen), false).turn?.targetIds).toEqual(['enemy-b']);
      expect(() => playExpedition(input(), replayed, false)).toThrow('Illegal decision');
    });

    it('decisions left over once the expedition is over', () => {
      const { battle, decisions } = steer(input(), () => 'auto');

      expect(battle.result).not.toBeNull();
      expect(() => playExpedition(input(), [...decisions, 'auto'], false)).toThrow('Illegal decision');
      expect(() => playExpedition(input(), [...decisions, 'auto'], true)).toThrow('Illegal decision');
      expect(() => playExpedition(input(), [...decisions, attack('fast', 'enemy-a')], true)).toThrow(
        'Illegal decision',
      );
    });

    it('more decisions than the expedition can have turns, before it plays any', () => {
      const flood = Array.from<Decision>({ length: 2 * 51 + 1 }).fill('auto');

      expect(() => playExpedition(input('wall'), flood, false)).toThrow('more than the expedition has turns');
    });
  });
});

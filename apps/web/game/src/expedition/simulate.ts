import { createRandom } from './random';
import type { Random } from './random';
import type {
  Chapter,
  Combatant,
  CombatEvent,
  CombatStats,
  Encounter,
  ExpeditionInput,
  OutcomeReason,
  Preparation,
  Route,
  SimulateExpedition,
} from './model';

/** A fight that reaches this many rounds is called off and counts as lost. */
const MAX_ROUNDS = 50;
/** Damage is scaled by a factor in [1 - DAMAGE_VARIANCE, 1 + DAMAGE_VARIANCE). */
const DAMAGE_VARIANCE = 0.15;
const CRITICAL_CHANCE = 0.1;
const CRITICAL_MULTIPLIER = 1.5;

type Side = 'party' | 'enemy';

type Fighter = {
  readonly id: string;
  readonly side: Side;
  readonly attack: number;
  readonly defense: number;
  readonly speed: number;
  health: number;
};

/** Mutable state of one run: the random stream and the event log with its clock. */
type Run = {
  readonly random: Random;
  readonly events: CombatEvent[];
  tick: number;
};

function findRoute(chapter: Chapter, routeId: string): Route {
  const route = chapter.routes.find((candidate) => candidate.id === routeId);

  if (!route) {
    throw new Error('Unknown route');
  }

  return route;
}

function findPreparation(chapter: Chapter, preparationId: string | null): Preparation | null {
  if (preparationId === null) {
    return null;
  }

  const preparation = chapter.preparations.find((candidate) => candidate.id === preparationId);

  if (!preparation) {
    throw new Error('Unknown preparation');
  }

  return preparation;
}

function findEncounters(chapter: Chapter, route: Route): Encounter[] {
  return route.encounterIds.map((encounterId) => {
    const encounter = chapter.encounters.find((candidate) => candidate.id === encounterId);

    if (!encounter) {
      throw new Error('Unknown encounter');
    }

    return encounter;
  });
}

/** Events and results name combatants by id, so an id may appear once among those who can meet. */
function assertUniqueCombatants(party: readonly Combatant[], encounters: readonly Encounter[]): void {
  for (const encounter of encounters) {
    const ids = [...party, ...encounter.enemies].map(({ id }) => id);

    if (new Set(ids).size !== ids.length) {
      throw new Error('Duplicate combatant');
    }
  }
}

function toFighter(combatant: Combatant, side: Side, bonus: Partial<CombatStats>, attackMultiplier: number): Fighter {
  return {
    id: combatant.id,
    side,
    attack: (combatant.attack + (bonus.attack ?? 0)) * attackMultiplier,
    defense: combatant.defense + (bonus.defense ?? 0),
    speed: combatant.speed + (bonus.speed ?? 0),
    health: combatant.maxHealth + (bonus.maxHealth ?? 0),
  };
}

function isAlive(fighter: Fighter): boolean {
  return fighter.health > 0;
}

/** Fastest first; equal speeds fall back to the id so the order never depends on input order. */
function byInitiative(first: Fighter, second: Fighter): number {
  if (first.speed !== second.speed) {
    return second.speed - first.speed;
  }

  return first.id < second.id ? -1 : 1;
}

function attack(run: Run, actor: Fighter, opponents: readonly Fighter[]): void {
  const targets = opponents.filter(isAlive);

  if (targets.length === 0) {
    return;
  }

  // Every attack draws target, variance and critical in this order to keep the stream stable.
  const target = targets[Math.floor(run.random() * targets.length)];
  const variance = 1 + (run.random() * 2 - 1) * DAMAGE_VARIANCE;
  const critical = run.random() < CRITICAL_CHANCE;
  const scale = variance * (critical ? CRITICAL_MULTIPLIER : 1);
  const damage = Math.max(1, Math.round((actor.attack - target.defense) * scale));
  const tick = run.tick;

  run.tick += 1;
  target.health = Math.max(0, target.health - damage);
  run.events.push({
    type: 'attack',
    tick,
    actorId: actor.id,
    targetId: target.id,
    damage,
    critical,
    targetHealth: target.health,
  });

  // A defeat belongs to the action that caused it, so it shares the tick of that attack.
  if (!isAlive(target)) {
    run.events.push({ type: 'defeated', tick, combatantId: target.id });
  }
}

/** Lets each actor that is still standing attack once, fastest first. */
function playRound(run: Run, actors: readonly Fighter[], party: readonly Fighter[], enemies: readonly Fighter[]): void {
  for (const actor of actors.filter(isAlive).sort(byInitiative)) {
    if (isAlive(actor)) {
      attack(run, actor, actor.side === 'party' ? enemies : party);
    }
  }
}

function fight(run: Run, party: readonly Fighter[], enemies: readonly Fighter[], ambush: boolean): 'won' | 'lost' {
  if (ambush) {
    playRound(run, party, party, enemies);
  }

  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    if (!enemies.some(isAlive)) {
      return 'won';
    }

    if (!party.some(isAlive)) {
      return 'lost';
    }

    playRound(run, [...party, ...enemies], party, enemies);
  }

  return enemies.some(isAlive) ? 'lost' : 'won';
}

function playEncounter(run: Run, route: Route, encounter: Encounter, party: readonly Fighter[]) {
  const ambush = run.random() < route.ambushChance;
  const enemies = encounter.enemies.map((enemy) => toFighter(enemy, 'enemy', {}, route.danger));

  run.events.push({ type: 'encounter-started', tick: run.tick, encounterId: encounter.id, ambush });
  run.tick += 1;

  const outcome = fight(run, party, enemies, ambush);

  run.events.push({ type: 'encounter-ended', tick: run.tick, encounterId: encounter.id, outcome });
  run.tick += 1;

  return { ambush, outcome };
}

function victoryReasons(ambushed: boolean, prepared: boolean): OutcomeReason[] {
  const reasons: OutcomeReason[] = [];

  if (ambushed) {
    reasons.push('ambush-succeeded');
  }

  if (prepared) {
    reasons.push('preparation-held');
  }

  return reasons.length > 0 ? reasons : ['party-outlasted'];
}

function defeatReasons(route: Route, prepared: boolean): OutcomeReason[] {
  const reasons: OutcomeReason[] = [];

  if (route.danger > 1) {
    reasons.push('route-too-dangerous');
  }

  if (!prepared) {
    reasons.push('unprepared');
  }

  return reasons.length > 0 ? reasons : ['party-overwhelmed'];
}

export const simulateExpedition: SimulateExpedition = (input: ExpeditionInput) => {
  const route = findRoute(input.chapter, input.routeId);
  const preparation = findPreparation(input.chapter, input.preparationId);
  const encounters = findEncounters(input.chapter, route);

  if (encounters.length === 0) {
    throw new Error('Empty route');
  }

  if (input.party.length === 0) {
    throw new Error('Empty party');
  }

  assertUniqueCombatants(input.party, encounters);

  const run: Run = { random: createRandom(input.seed), events: [], tick: 0 };
  const party = input.party.map((member) => toFighter(member, 'party', preparation?.bonus ?? {}, 1));
  const prepared = preparation !== null;
  let victory = true;
  let ambushed = false;

  for (const encounter of encounters) {
    const { ambush, outcome } = playEncounter(run, route, encounter, party);

    if (outcome === 'lost') {
      victory = false;

      break;
    }

    ambushed ||= ambush;
  }

  return {
    outcome: victory ? 'victory' : 'defeat',
    reasons: victory ? victoryReasons(ambushed, prepared) : defeatReasons(route, prepared),
    events: run.events,
    reward: victory ? route.reward : null,
    survivorIds: party.filter(isAlive).map((member) => member.id),
    ticks: run.tick,
  };
};

import { createRandom } from './random';
import type { Random } from './random';
import type {
  Chapter,
  Combatant,
  CombatEvent,
  CombatStats,
  Encounter,
  Equipment,
  ExpeditionInput,
  OutcomeReason,
  Preparation,
  Route,
  SimulateExpedition,
  Skill,
} from './model';

/** A fight that reaches this many rounds is called off and counts as lost. */
const MAX_ROUNDS = 50;
/** Damage is scaled by a factor in [1 - DAMAGE_VARIANCE, 1 + DAMAGE_VARIANCE). */
const DAMAGE_VARIANCE = 0.15;
const CRITICAL_CHANCE = 0.1;
const CRITICAL_MULTIPLIER = 1.5;

/** How many skills one combatant may take. */
export const MAX_SKILLS = 2;

/** How many items one combatant may carry. */
export const MAX_EQUIPMENT = 2;

type Side = 'party' | 'enemy';

type Catalog = Pick<ExpeditionInput, 'equipment' | 'skills'>;

type ActiveSkill = Exclude<Skill, { readonly kind: 'passive' }>;

type Fighter = {
  readonly id: string;
  readonly side: Side;
  readonly attack: number;
  readonly defense: number;
  readonly speed: number;
  readonly maxHealth: number;
  /** `readyAt` is the first tick on which the skill may be used again. */
  readonly skills: readonly { readonly skill: ActiveSkill; readyAt: number }[];
  health: number;
  /** Share taken off the next hit; 0 when unguarded. */
  guard: number;
  /** Ids of the wards carried and not spent yet. */
  readonly wards: string[];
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

function pick<Entry extends { readonly id: string }>(
  ids: readonly string[] | undefined,
  entries: readonly Entry[] | undefined,
  limit: number,
  label: string,
): Entry[] {
  const wanted = ids ?? [];

  if (wanted.length > limit) {
    throw new Error(`Over the ${label} limit`);
  }

  if (new Set(wanted).size !== wanted.length) {
    throw new Error(`Duplicate ${label}`);
  }

  return wanted.map((id) => {
    const entry = entries?.find((candidate) => candidate.id === id);

    if (!entry) {
      throw new Error(`Unknown ${label}`);
    }

    return entry;
  });
}

const STAT_KEYS = ['maxHealth', 'attack', 'defense', 'speed'] as const satisfies readonly (keyof CombatStats)[];

function isBonus(bonus: Partial<CombatStats>): boolean {
  return STAT_KEYS.every((key) => bonus[key] === undefined || Number.isFinite(bonus[key]));
}

function isSkill(skill: Skill): boolean {
  if (skill.kind === 'passive') {
    return isBonus(skill.bonus);
  }

  if (!Number.isInteger(skill.cooldown) || skill.cooldown < 1) {
    return false;
  }

  switch (skill.kind) {
    case 'strike': {
      return Number.isFinite(skill.multiplier) && skill.multiplier > 0;
    }
    case 'guard': {
      return skill.reduction > 0 && skill.reduction <= 1;
    }
    case 'heal': {
      return Number.isFinite(skill.amount) && skill.amount > 0;
    }
  }
}

function isEquipment(item: Equipment): boolean {
  return isBonus(item.bonus) && (item.ward === undefined || typeof item.ward === 'boolean');
}

/** Rejects a catalog that defines an id twice or holds a number outside its range. */
function assertCatalog<Entry extends { readonly id: string }>(
  entries: readonly Entry[] | undefined,
  isValid: (entry: Entry) => boolean,
  label: string,
): void {
  const ids = (entries ?? []).map(({ id }) => id);

  if (new Set(ids).size !== ids.length) {
    throw new Error(`Duplicate ${label} definition`);
  }

  if (!(entries ?? []).every(isValid)) {
    throw new Error(`Invalid ${label}`);
  }
}

/** Resolves what a combatant carries and knows, rejecting ids outside the catalog. */
function loadoutOf(combatant: Combatant, catalog: Catalog): { skills: Skill[]; equipment: Equipment[] } {
  return {
    skills: pick(combatant.skillIds, catalog.skills, MAX_SKILLS, 'skill'),
    equipment: pick(combatant.equipmentIds, catalog.equipment, MAX_EQUIPMENT, 'equipment'),
  };
}

function toFighter(
  combatant: Combatant,
  side: Side,
  catalog: Catalog,
  bonus: Partial<CombatStats>,
  attackMultiplier: number,
): Fighter {
  const { skills, equipment } = loadoutOf(combatant, catalog);
  const bonuses = [
    bonus,
    ...equipment.map((item) => item.bonus),
    ...skills.flatMap((skill) => (skill.kind === 'passive' ? [skill.bonus] : [])),
  ];
  const stat = (key: keyof CombatStats) =>
    bonuses.reduce((total, current) => total + (current[key] ?? 0), combatant[key]);
  const maxHealth = stat('maxHealth');

  return {
    id: combatant.id,
    side,
    attack: stat('attack') * attackMultiplier,
    defense: stat('defense'),
    speed: stat('speed'),
    maxHealth,
    skills: skills
      .filter((skill): skill is ActiveSkill => skill.kind !== 'passive')
      .map((skill) => ({ skill, readyAt: 0 })),
    health: maxHealth,
    guard: 0,
    wards: equipment.filter((item) => item.ward).map((item) => item.id),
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

/** The one with the least health; equal health falls back to the id, never to the input order. */
function lowestHealth(fighters: readonly Fighter[]): Fighter | undefined {
  return [...fighters].sort((first, second) => first.health - second.health || (first.id < second.id ? -1 : 1))[0];
}

function randomTarget(run: Run, targets: readonly Fighter[]): Fighter {
  return targets[Math.floor(run.random() * targets.length)];
}

function hit(run: Run, actor: Fighter, target: Fighter, multiplier: number): void {
  // Every hit draws variance and critical in this order to keep the stream stable.
  const variance = 1 + (run.random() * 2 - 1) * DAMAGE_VARIANCE;
  const critical = run.random() < CRITICAL_CHANCE;
  const scale = variance * (critical ? CRITICAL_MULTIPLIER : 1) * (1 - target.guard);
  const damage = Math.max(1, Math.round((actor.attack * multiplier - target.defense) * scale));
  const tick = run.tick;
  // A ward is spent only by the hit that would otherwise defeat its carrier.
  const wardId = damage >= target.health ? target.wards.shift() : undefined;

  target.guard = 0;
  target.health = wardId === undefined ? Math.max(0, target.health - damage) : 1;
  run.events.push({
    type: 'attack',
    tick,
    actorId: actor.id,
    targetId: target.id,
    damage,
    critical,
    targetHealth: target.health,
  });

  if (wardId !== undefined) {
    run.events.push({ type: 'warded', tick, targetId: target.id, equipmentId: wardId });
  }

  // A defeat belongs to the action that caused it, so it shares the tick of that attack.
  if (!isAlive(target)) {
    run.events.push({ type: 'defeated', tick, combatantId: target.id });
  }
}

/** Applies the skill and returns true, or returns false when it has nobody to act on. */
function useSkill(
  run: Run,
  actor: Fighter,
  skill: ActiveSkill,
  allies: readonly Fighter[],
  opponents: readonly Fighter[],
): boolean {
  let target: Fighter | undefined;

  if (skill.kind === 'strike') {
    target = skill.target === 'random' ? randomTarget(run, opponents) : lowestHealth(opponents);
  } else if (skill.kind === 'guard') {
    target = lowestHealth(allies.filter((ally) => ally.guard === 0));
  } else {
    target = lowestHealth(allies.filter((ally) => ally.health < ally.maxHealth));
  }

  if (!target) {
    return false;
  }

  const tick = run.tick;

  run.events.push({ type: 'skill-used', tick, actorId: actor.id, skillId: skill.id, targetId: target.id });

  switch (skill.kind) {
    case 'strike': {
      hit(run, actor, target, skill.multiplier);

      break;
    }
    case 'guard': {
      target.guard = skill.reduction;

      break;
    }
    case 'heal': {
      const amount = Math.min(skill.amount, target.maxHealth - target.health);

      target.health += amount;
      run.events.push({ type: 'healed', tick, targetId: target.id, amount, targetHealth: target.health });

      break;
    }
  }

  return true;
}

/** One action, one tick: the first skill that is ready and useful, or else a basic attack. */
function act(run: Run, actor: Fighter, allies: readonly Fighter[], opponents: readonly Fighter[]): void {
  const targets = opponents.filter(isAlive);

  if (targets.length === 0) {
    return;
  }

  const tick = run.tick;
  const ready = actor.skills.filter((slot) => tick >= slot.readyAt);
  let used = false;

  for (const slot of ready) {
    if (!used && useSkill(run, actor, slot.skill, allies.filter(isAlive), targets)) {
      slot.readyAt = tick + slot.skill.cooldown;
      used = true;
    }
  }

  if (!used) {
    hit(run, actor, randomTarget(run, targets), 1);
  }

  run.tick += 1;
}

/** Lets each actor that is still standing act once, fastest first. */
function playRound(run: Run, actors: readonly Fighter[], party: readonly Fighter[], enemies: readonly Fighter[]): void {
  for (const actor of actors.filter(isAlive).sort(byInitiative)) {
    if (isAlive(actor)) {
      const [allies, opponents] = actor.side === 'party' ? [party, enemies] : [enemies, party];

      act(run, actor, allies, opponents);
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

function playEncounter(
  run: Run,
  route: Route,
  encounter: Encounter,
  party: readonly Fighter[],
  enemies: readonly Fighter[],
) {
  const ambush = run.random() < route.ambushChance;

  const roster = [...party, ...enemies].map(({ id, maxHealth }) => ({ id, maxHealth }));

  run.events.push({ type: 'encounter-started', tick: run.tick, encounterId: encounter.id, ambush, roster });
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
  assertCatalog(input.skills, isSkill, 'skill');
  assertCatalog(input.equipment, isEquipment, 'equipment');

  const run: Run = { random: createRandom(input.seed), events: [], tick: 0 };
  const party = input.party.map((member) => toFighter(member, 'party', input, preparation?.bonus ?? {}, 1));
  // Every enemy of the route is built up front so that a bad loadout is rejected before the first tick.
  const enemies = encounters.map((encounter) =>
    encounter.enemies.map((enemy) => toFighter(enemy, 'enemy', input, {}, route.danger)),
  );
  const prepared = preparation !== null;
  let victory = true;
  let ambushed = false;

  for (const [index, encounter] of encounters.entries()) {
    const { ambush, outcome } = playEncounter(run, route, encounter, party, enemies[index]);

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

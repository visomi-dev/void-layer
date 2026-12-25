import { createRandom } from './random';
import type { Random } from './random';
import type {
  Battle,
  Chapter,
  Combatant,
  CombatEvent,
  CombatStats,
  Decision,
  Encounter,
  Equipment,
  ExpeditionInput,
  OutcomeReason,
  Preparation,
  Route,
  SimulateExpedition,
  Skill,
  Turn,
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

/** Mutable state of one run: the random stream, the event log with its clock, and the decisions. */
type Run = {
  readonly random: Random;
  readonly events: CombatEvent[];
  tick: number;
  /** One for each turn of a party member, in order. `decided` counts those already followed. */
  readonly decisions: readonly Decision[];
  decided: number;
  /** Past the last decision the party acts by itself; otherwise the run stops and waits there. */
  readonly finish: boolean;
  /** The turn the run stopped at for want of a decision. */
  waiting: Turn | null;
};

type Chosen = Exclude<Decision, 'auto'>;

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

/** Whether the skill has someone to act on. A strike always has: it is used only with an enemy standing. */
function hasTarget(skill: ActiveSkill, allies: readonly Fighter[]): boolean {
  if (skill.kind === 'guard') {
    return allies.some((ally) => ally.guard === 0);
  }

  return skill.kind === 'strike' || allies.some((ally) => ally.health < ally.maxHealth);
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

/** The first skill that is ready and useful, or else a basic attack on a random enemy. */
function actAlone(run: Run, actor: Fighter, allies: readonly Fighter[], targets: readonly Fighter[]): void {
  const tick = run.tick;
  const ready = actor.skills.filter((slot) => tick >= slot.readyAt);
  let used = false;

  for (const slot of ready) {
    if (!used && useSkill(run, actor, slot.skill, allies, targets)) {
      slot.readyAt = tick + slot.skill.cooldown;
      used = true;
    }
  }

  if (!used) {
    hit(run, actor, randomTarget(run, targets), 1);
  }
}

/**
 * What the player chose for this turn. A choice that the turn does not offer is refused, so a
 * record can only tell a battle that could have been played.
 */
function actAsChosen(
  run: Run,
  actor: Fighter,
  chosen: Chosen,
  allies: readonly Fighter[],
  targets: readonly Fighter[],
): void {
  if (chosen.actorId !== actor.id) {
    throw new Error('Illegal decision: not the turn of this actor');
  }

  if (chosen.action === 'attack') {
    const target = targets.find(({ id }) => id === chosen.targetId);

    if (!target) {
      throw new Error('Illegal decision: no such enemy standing');
    }

    // The draw that would have picked the target is still taken, so that choosing what the
    // party would have chosen by itself tells exactly the same battle.
    run.random();
    hit(run, actor, target, 1);

    return;
  }

  const slot = actor.skills.find(({ skill }) => skill.id === chosen.skillId);

  if (!slot || run.tick < slot.readyAt || !hasTarget(slot.skill, allies)) {
    throw new Error('Illegal decision: the skill cannot be used now');
  }

  slot.readyAt = run.tick + slot.skill.cooldown;
  useSkill(run, actor, slot.skill, allies, targets);
}

/**
 * One action, one tick. An enemy always acts by itself; a party member follows the next
 * decision. Returns false when there is none left and the run is to wait for it.
 */
function act(run: Run, actor: Fighter, allies: readonly Fighter[], opponents: readonly Fighter[]): boolean {
  const targets = opponents.filter(isAlive);

  if (targets.length === 0) {
    return true;
  }

  const standing = allies.filter(isAlive);
  const decision = actor.side === 'party' ? run.decisions[run.decided] : 'auto';

  if (decision === undefined && !run.finish) {
    run.waiting = {
      tick: run.tick,
      actorId: actor.id,
      targetIds: targets.map(({ id }) => id),
      skillIds: actor.skills
        .filter(({ skill, readyAt }) => run.tick >= readyAt && hasTarget(skill, standing))
        .map(({ skill }) => skill.id),
    };

    return false;
  }

  if (actor.side === 'party' && decision !== undefined) {
    run.decided += 1;
  }

  if (decision === undefined || decision === 'auto') {
    actAlone(run, actor, standing, targets);
  } else {
    actAsChosen(run, actor, decision, standing, targets);
  }

  run.tick += 1;

  return true;
}

/** Lets each actor that is still standing act once, fastest first. False when the run waits. */
function playRound(
  run: Run,
  actors: readonly Fighter[],
  party: readonly Fighter[],
  enemies: readonly Fighter[],
): boolean {
  for (const actor of actors.filter(isAlive).sort(byInitiative)) {
    if (isAlive(actor)) {
      const [allies, opponents] = actor.side === 'party' ? [party, enemies] : [enemies, party];

      if (!act(run, actor, allies, opponents)) {
        return false;
      }
    }
  }

  return true;
}

function fight(
  run: Run,
  party: readonly Fighter[],
  enemies: readonly Fighter[],
  ambush: boolean,
): 'lost' | 'waiting' | 'won' {
  if (ambush && !playRound(run, party, party, enemies)) {
    return 'waiting';
  }

  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    if (!enemies.some(isAlive)) {
      return 'won';
    }

    if (!party.some(isAlive)) {
      return 'lost';
    }

    if (!playRound(run, [...party, ...enemies], party, enemies)) {
      return 'waiting';
    }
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

  if (outcome !== 'waiting') {
    run.events.push({ type: 'encounter-ended', tick: run.tick, encounterId: encounter.id, outcome });
    run.tick += 1;
  }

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

/**
 * The most turns the party can take on a route: every member in every round of every encounter,
 * and once more in each for an ambush. No record of decisions is ever longer.
 */
function mostPartyTurns(party: readonly Combatant[], encounters: readonly Encounter[]): number {
  return party.length * encounters.length * (MAX_ROUNDS + 1);
}

/**
 * Plays an expedition turn by turn. Enemies act by themselves; each turn of a party member
 * follows the next entry of `decisions`. Where the decisions end, the expedition either stops
 * and waits on that turn, or with `finish` goes on by itself to its end.
 *
 * Pure: the same input, decisions and `finish` always give the same battle, so the decisions
 * are all that has to be recorded to compute it again, on this device or on a server. It throws
 * on a decision that its turn does not offer and on decisions left over once the expedition is
 * over, so no record passes for a battle that it does not tell.
 */
export function playExpedition(input: ExpeditionInput, decisions: readonly Decision[], finish: boolean): Battle {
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

  if (decisions.length > mostPartyTurns(input.party, encounters)) {
    throw new Error('Illegal decision: more than the expedition has turns');
  }

  const run: Run = {
    random: createRandom(input.seed),
    events: [],
    tick: 0,
    decisions,
    decided: 0,
    finish,
    waiting: null,
  };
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

    if (run.waiting) {
      return { events: run.events, turn: run.waiting, result: null };
    }

    if (outcome === 'lost') {
      victory = false;

      break;
    }

    ambushed ||= ambush;
  }

  if (run.decided < decisions.length) {
    throw new Error('Illegal decision: the expedition was over');
  }

  return {
    events: run.events,
    turn: null,
    result: {
      outcome: victory ? 'victory' : 'defeat',
      reasons: victory ? victoryReasons(ambushed, prepared) : defeatReasons(route, prepared),
      events: run.events,
      reward: victory ? route.reward : null,
      survivorIds: party.filter(isAlive).map((member) => member.id),
      ticks: run.tick,
    },
  };
}

/** The expedition that nobody steers: the party acts by itself from the first turn to the last. */
export const simulateExpedition: SimulateExpedition = (input: ExpeditionInput) => {
  const { result } = playExpedition(input, [], true);

  if (!result) {
    throw new Error('Unfinished expedition');
  }

  return result;
};

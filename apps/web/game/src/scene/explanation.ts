// How the loadout weighed on an expedition, read from what the simulation recorded: the events
// say what each skill and item did, whoever chose the turns. For a party that fought by itself,
// the same expedition simulated with nothing taken also says whether that changed the outcome.
// Pure, and independent of how the result was reached.

import { simulateExpedition } from '../expedition';
import type { CombatEvent, ExpeditionResult, MemberLoadout, OutcomeReason } from '../expedition';
import type { Journey } from '../expedition/journey';

import { expeditionOf } from './state';
import type { Cast } from './state';

/**
 * One line of the explanation. The numbers are totals over the whole expedition. Damage is
 * counted as struck, as the combat tells each hit: the last hit on an enemy may be worth more
 * than the health it had left.
 */
export type LoadoutEffect =
  | {
      readonly kind: 'strike';
      readonly memberId: string;
      readonly skillId: string;
      readonly uses: number;
      readonly damage: number;
    }
  | {
      readonly kind: 'heal';
      readonly memberId: string;
      readonly skillId: string;
      readonly uses: number;
      readonly amount: number;
    }
  /** `hits` guarded blows landed, and dealt `damage` between them. */
  | {
      readonly kind: 'guard';
      readonly memberId: string;
      readonly skillId: string;
      readonly uses: number;
      readonly hits: number;
      readonly damage: number;
    }
  | { readonly kind: 'skill-unused'; readonly memberId: string; readonly skillId: string }
  /** The ward was spent on a blow that would have defeated the member. */
  | { readonly kind: 'warded'; readonly memberId: string; readonly equipmentId: string }
  | { readonly kind: 'ward-unused'; readonly memberId: string; readonly equipmentId: string }
  /** An item that only adds to the stats leaves no event of its own. */
  | { readonly kind: 'carried'; readonly memberId: string; readonly equipmentId: string };

export type LoadoutExplanation = {
  /** In the order of the loadout: each member, its skills and then its items. */
  readonly effects: readonly LoadoutEffect[];
  /**
   * The outcome of the same route, preparation and seed with nothing taken. `null` when the
   * player chose any turn: those choices could not be replayed without the skills they used,
   * so there is no same expedition to compare with, and nothing is claimed about it.
   */
  readonly without: ExpeditionResult['outcome'] | null;
  /**
   * The reasons of the result that still hold. The simulation words two of them for a party
   * that set out with nothing, and they would contradict the effects listed beside them.
   */
  readonly reasons: readonly OutcomeReason[];
};

const emptyHanded: readonly OutcomeReason[] = ['party-outlasted', 'unprepared'];

type EventOf<Type extends CombatEvent['type']> = Extract<CombatEvent, { readonly type: Type }>;

function isType<Type extends CombatEvent['type']>(type: Type) {
  return (event: CombatEvent | undefined): event is EventOf<Type> => event?.type === type;
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function skillEffect(cast: Cast, memberId: string, skillId: string, events: readonly CombatEvent[]): LoadoutEffect[] {
  const skill = cast.skills?.find(({ id }) => id === skillId);
  const uses = events.flatMap((event, index) =>
    event.type === 'skill-used' && event.actorId === memberId && event.skillId === skillId ? [{ event, index }] : [],
  );

  // A passive has no use to report: it is counted in every number of the fight.
  if (!skill || skill.kind === 'passive') {
    return [];
  }

  if (uses.length === 0) {
    return [{ kind: 'skill-unused', memberId, skillId }];
  }

  // A strike or a heal is followed at once by the event it causes.
  const caused = uses.map(({ index }) => events[index + 1]);

  switch (skill.kind) {
    case 'strike': {
      const damage = sum(caused.filter(isType('attack')).map((attack) => attack.damage));

      return [{ kind: 'strike', memberId, skillId, uses: uses.length, damage }];
    }
    case 'heal': {
      const amount = sum(caused.filter(isType('healed')).map((healed) => healed.amount));

      return [{ kind: 'heal', memberId, skillId, uses: uses.length, amount }];
    }
    case 'guard': {
      // A guard holds until the next hit on the ally it covers, whenever that comes.
      const guarded = uses
        .map(({ event, index }) =>
          events.slice(index + 1).find((later) => later.type === 'attack' && later.targetId === event.targetId),
        )
        .filter(isType('attack'));

      return [
        {
          kind: 'guard',
          memberId,
          skillId,
          uses: uses.length,
          hits: guarded.length,
          damage: sum(guarded.map((attack) => attack.damage)),
        },
      ];
    }
  }
}

function equipmentEffect(
  cast: Cast,
  memberId: string,
  equipmentId: string,
  events: readonly CombatEvent[],
): LoadoutEffect {
  const spent = events.some(
    (event) => event.type === 'warded' && event.targetId === memberId && event.equipmentId === equipmentId,
  );

  if (spent) {
    return { kind: 'warded', memberId, equipmentId };
  }

  const isWard = cast.equipment?.some(({ id, ward }) => id === equipmentId && ward) ?? false;

  return { kind: isWard ? 'ward-unused' : 'carried', memberId, equipmentId };
}

function memberEffects(
  cast: Cast,
  { memberId, skillIds, equipmentIds }: MemberLoadout,
  events: readonly CombatEvent[],
) {
  return [
    ...skillIds.flatMap((skillId) => skillEffect(cast, memberId, skillId, events)),
    ...equipmentIds.map((equipmentId) => equipmentEffect(cast, memberId, equipmentId, events)),
  ];
}

/** Whether the party fought every turn by itself: only then can the battle be told as its own doing. */
function foughtAlone(journey: Journey): boolean {
  return journey.decisions.every((decision) => decision === 'auto');
}

/**
 * The reasons of a result to tell after this journey. "Nothing clever" is said of a party that
 * fought by itself; after turns the player chose it would judge those choices, so it is left out.
 */
export function reasonsToTell(journey: Journey | null, result: ExpeditionResult): readonly OutcomeReason[] {
  return journey && !foughtAlone(journey)
    ? result.reasons.filter((reason) => reason !== 'party-outlasted')
    : result.reasons;
}

/** `null` when nothing was taken: there is nothing to explain then. */
export function explainLoadout(cast: Cast, journey: Journey, result: ExpeditionResult): LoadoutExplanation | null {
  const effects = journey.loadout.flatMap((member) => memberEffects(cast, member, result.events));

  if (effects.length === 0) {
    return null;
  }

  return {
    effects,
    without: foughtAlone(journey) ? simulateExpedition(expeditionOf(cast, { ...journey, loadout: [] })).outcome : null,
    reasons: result.reasons.filter((reason) => !emptyHanded.includes(reason)),
  };
}

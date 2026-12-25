// What the party takes on an expedition: the skills and the items of each member. Plain data
// that survives JSON unchanged, so a journey can record it and compute the same expedition later.

import { MAX_EQUIPMENT, MAX_SKILLS } from './simulate';
import type { Combatant, ExpeditionInput } from './model';

export type MemberLoadout = {
  readonly memberId: string;
  /** Tried in this order on each turn, as `Combatant.skillIds`. */
  readonly skillIds: readonly string[];
  readonly equipmentIds: readonly string[];
};

/**
 * At most one entry for each member; a member with no entry takes nothing. There is one of each
 * skill and item, so none is taken by two members.
 */
export type PartyLoadout = readonly MemberLoadout[];

const memberKeys = ['memberId', 'skillIds', 'equipmentIds'];

function isId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isUnique(ids: readonly string[]): boolean {
  return new Set(ids).size === ids.length;
}

function isIds(value: unknown, limit: number): value is readonly string[] {
  return Array.isArray(value) && value.length <= limit && value.every(isId) && isUnique(value);
}

function isMemberLoadout(value: unknown): value is MemberLoadout {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const { memberId, skillIds, equipmentIds } = value as Record<string, unknown>;

  return (
    Object.keys(value).every((key) => memberKeys.includes(key)) &&
    isId(memberId) &&
    isIds(skillIds, MAX_SKILLS) &&
    isIds(equipmentIds, MAX_EQUIPMENT)
  );
}

/**
 * Whether a value, such as one read back from storage, is a well-formed loadout within the
 * limits of the simulation, with no field added and nothing taken twice. Whether its ids exist is for the caller that
 * knows the content.
 */
export function isPartyLoadout(value: unknown): value is PartyLoadout {
  return (
    Array.isArray(value) &&
    value.every(isMemberLoadout) &&
    isUnique(value.map(({ memberId }) => memberId)) &&
    isUnique(value.flatMap(({ skillIds }) => skillIds)) &&
    isUnique(value.flatMap(({ equipmentIds }) => equipmentIds))
  );
}

/** The party as it sets out: each member with what the loadout gives it, the others as they are. */
export function equip(party: readonly Combatant[], loadout: PartyLoadout): readonly Combatant[] {
  return party.map((member) => {
    const taken = loadout.find(({ memberId }) => memberId === member.id);

    return taken ? { ...member, skillIds: taken.skillIds, equipmentIds: taken.equipmentIds } : member;
  });
}

/**
 * The loadout in which each skill and item of the catalogs goes to the member that `carrierOf`
 * names, or to nobody when it names no member. Members and entries keep the order of the party
 * and the catalogs; a member given nothing has no entry. The limits are not applied here:
 * `isPartyLoadout` tells whether the result respects them.
 */
export function assignLoadout(
  { party, skills = [], equipment = [] }: Pick<ExpeditionInput, 'equipment' | 'party' | 'skills'>,
  carrierOf: (kind: 'equipment' | 'skill', id: string) => string | null,
): PartyLoadout {
  return party
    .map(({ id: memberId }) => ({
      memberId,
      skillIds: skills.filter(({ id }) => carrierOf('skill', id) === memberId).map(({ id }) => id),
      equipmentIds: equipment.filter(({ id }) => carrierOf('equipment', id) === memberId).map(({ id }) => id),
    }))
    .filter(({ skillIds, equipmentIds }) => skillIds.length + equipmentIds.length > 0);
}

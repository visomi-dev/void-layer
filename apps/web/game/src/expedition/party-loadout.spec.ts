import { describe, expect, it } from 'vitest';

import { MAX_EQUIPMENT, MAX_SKILLS, assignLoadout, equip, isPartyLoadout } from './index';
import type { Combatant, Equipment, PartyLoadout, Skill } from './index';

const party: readonly Combatant[] = [
  { id: 'member-a', figureId: 'figure-a', maxHealth: 30, attack: 8, defense: 2, speed: 5 },
  { id: 'member-b', figureId: 'figure-b', maxHealth: 20, attack: 6, defense: 1, speed: 7 },
];
const skills: readonly Skill[] = [
  { id: 'skill-a', kind: 'passive', bonus: { attack: 1 } },
  { id: 'skill-b', kind: 'passive', bonus: { attack: 1 } },
  { id: 'skill-c', kind: 'passive', bonus: { attack: 1 } },
];
const equipment: readonly Equipment[] = [
  { id: 'item-a', bonus: { defense: 1 } },
  { id: 'item-b', bonus: { defense: 1 } },
];
const member = { memberId: 'member-a', skillIds: ['skill-a'], equipmentIds: ['item-a'] };

describe('party loadout', () => {
  it('has the limits of the simulation', () => {
    expect([MAX_SKILLS, MAX_EQUIPMENT]).toEqual([2, 2]);
  });

  it.each<[string, PartyLoadout]>([
    ['nothing taken', []],
    ['one member', [member]],
    ['a member that takes nothing', [{ memberId: 'member-a', skillIds: [], equipmentIds: [] }]],
    [
      'every member at the limits',
      [
        { memberId: 'member-a', skillIds: ['skill-a', 'skill-b'], equipmentIds: ['item-a', 'item-b'] },
        { memberId: 'member-b', skillIds: ['skill-c'], equipmentIds: [] },
      ],
    ],
  ])('accepts %s, also read back from text', (_name, loadout) => {
    expect(isPartyLoadout(loadout)).toBe(true);
    expect(isPartyLoadout(JSON.parse(JSON.stringify(loadout)))).toBe(true);
  });

  it.each<[string, unknown]>([
    ['null', null],
    ['an object', {}],
    ['text', '[]'],
    ['a member that is not an object', ['member-a']],
    ['a null member', [null]],
    ['no member id', [{ skillIds: [], equipmentIds: [] }]],
    ['an empty member id', [{ ...member, memberId: '' }]],
    ['a numeric member id', [{ ...member, memberId: 1 }]],
    ['no skills field', [{ memberId: 'member-a', equipmentIds: [] }]],
    ['no equipment field', [{ memberId: 'member-a', skillIds: [] }]],
    ['skills that are not a list', [{ ...member, skillIds: 'skill-a' }]],
    ['a numeric skill', [{ ...member, skillIds: [1] }]],
    ['an empty item id', [{ ...member, equipmentIds: [''] }]],
    ['a repeated skill', [{ ...member, skillIds: ['skill-a', 'skill-a'] }]],
    ['a repeated item', [{ ...member, equipmentIds: ['item-a', 'item-a'] }]],
    ['skills over the limit', [{ ...member, skillIds: ['skill-a', 'skill-b', 'skill-c'] }]],
    ['items over the limit', [{ ...member, equipmentIds: ['item-a', 'item-b', 'item-c'] }]],
    ['an extra field', [{ ...member, name: 'someone' }]],
    ['a member listed twice', [member, { memberId: 'member-a', skillIds: [], equipmentIds: [] }]],
    ['a skill taken by two members', [member, { memberId: 'member-b', skillIds: ['skill-a'], equipmentIds: [] }]],
    ['an item taken by two members', [member, { memberId: 'member-b', skillIds: [], equipmentIds: ['item-a'] }]],
  ])('refuses %s', (_name, value) => {
    expect(isPartyLoadout(value)).toBe(false);
  });

  it('lets a skill and an item share an id, and two members take different ones', () => {
    expect(
      isPartyLoadout([
        { memberId: 'member-a', skillIds: ['shared'], equipmentIds: ['item-a'] },
        { memberId: 'member-b', skillIds: ['skill-b'], equipmentIds: ['shared'] },
      ]),
    ).toBe(true);
  });

  it('gives each listed member what it took and leaves the others as they are', () => {
    const [first, second] = equip(party, [member]);

    expect(first).toEqual({ ...party[0], skillIds: ['skill-a'], equipmentIds: ['item-a'] });
    expect(second).toBe(party[1]);
    expect(equip(party, [])).toEqual(party);
  });

  it('builds the loadout from who was given each skill and item, in the order of the catalogs', () => {
    const carriers: Readonly<Record<string, string>> = {
      'skill-c': 'member-a',
      'skill-a': 'member-a',
      'skill-b': 'member-b',
      'item-b': 'member-b',
      'item-a': 'nobody-known',
    };
    const loadout = assignLoadout({ party, skills, equipment }, (_kind, id) => carriers[id] ?? null);

    expect(loadout).toEqual([
      { memberId: 'member-a', skillIds: ['skill-a', 'skill-c'], equipmentIds: [] },
      { memberId: 'member-b', skillIds: ['skill-b'], equipmentIds: ['item-b'] },
    ]);
    expect(isPartyLoadout(loadout)).toBe(true);
  });

  it('keeps skills apart from items that share an id', () => {
    const shared = { party, skills: [skills[0]], equipment: [{ id: 'skill-a', bonus: {} }] };

    expect(assignLoadout(shared, (kind) => (kind === 'skill' ? 'member-a' : 'member-b'))).toEqual([
      { memberId: 'member-a', skillIds: ['skill-a'], equipmentIds: [] },
      { memberId: 'member-b', skillIds: [], equipmentIds: ['skill-a'] },
    ]);
  });

  it('has no entry for a member given nothing, and none at all without catalogs', () => {
    expect(assignLoadout({ party, skills, equipment }, () => null)).toEqual([]);
    expect(assignLoadout({ party }, () => 'member-a')).toEqual([]);
  });

  it('does not apply the limits itself: the check tells an assignment over them apart', () => {
    const greedy = assignLoadout({ party, skills, equipment }, () => 'member-a');

    expect(greedy).toEqual([
      { memberId: 'member-a', skillIds: ['skill-a', 'skill-b', 'skill-c'], equipmentIds: ['item-a', 'item-b'] },
    ]);
    expect(isPartyLoadout(greedy)).toBe(false);
  });
});

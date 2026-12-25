// Checks that a chapter is complete as data: the scene, the stage, the save and the views read
// routes, encounters and combatants only through their ids, so content that passes here needs
// no code of its own. Pure; run by the tests on the shipped content.

import { characterIds } from '../characters/model';
import { simulateExpedition } from '../expedition';
import type { Chapter, Combatant, Equipment, Skill } from '../expedition';
import { locales } from '../messages';
import type { Locale } from '../messages';
import { stageSlots } from '../scene/layout';

import type { Texts } from './texts';

export type Content = {
  readonly chapter: Chapter;
  readonly party: readonly Combatant[];
  /** What the party may take before it sets out. The game offers each one to each member. */
  readonly skills?: readonly Skill[];
  readonly equipment?: readonly Equipment[];
  readonly texts: Readonly<Record<Locale, Texts>>;
};

const STATS = ['maxHealth', 'attack', 'defense', 'speed'] as const;

function duplicates(ids: readonly string[]): string[] {
  return [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))];
}

function uniqueIds({ chapter, party, skills = [], equipment = [] }: Content): string[] {
  const groups: Readonly<Record<string, readonly string[]>> = {
    route: chapter.routes.map(({ id }) => id),
    preparation: chapter.preparations.map(({ id }) => id),
    encounter: chapter.encounters.map(({ id }) => id),
    // A route counts as walked once its clue is held, so two routes cannot share one.
    clue: chapter.routes.map(({ reward }) => reward.clueId),
    skill: skills.map(({ id }) => id),
    equipment: equipment.map(({ id }) => id),
  };
  // Combat events name a combatant by its id alone, so it is unique among those who can meet:
  // the party and the enemies of one encounter. Two encounters may hold the same enemy.
  const meeting = [[], ...chapter.encounters.map(({ enemies }) => enemies)].flatMap((enemies) =>
    duplicates([...party, ...enemies].map(({ id }) => id)),
  );

  return [
    ...Object.entries(groups).flatMap(([kind, ids]) => duplicates(ids).map((id) => `duplicate ${kind} id "${id}"`)),
    ...[...new Set(meeting)].map((id) => `duplicate combatant id "${id}"`),
    // Routes and preparations name their radio buttons, and skills and items their selects, so
    // their ids are also ids of the page.
    ...[...groups['route'], ...groups['preparation'], ...groups['skill'], ...groups['equipment']]
      .filter((id) => id === '' || /\s/.test(id))
      .map((id) => `the id "${id}" is empty or has whitespace`),
  ];
}

function combatantProblems({ chapter, party }: Content): string[] {
  const problems: string[] = [];
  const enemies = chapter.encounters.flatMap((encounter) => encounter.enemies);

  // The stage has a fixed number of places per side and draws only the figures it knows.
  if (party.length === 0 || party.length > stageSlots.party.length) {
    problems.push(`the party needs 1 to ${stageSlots.party.length} members`);
  }

  for (const { id, enemies: group } of chapter.encounters) {
    if (group.length === 0 || group.length > stageSlots.enemy.length) {
      problems.push(`encounter "${id}" needs 1 to ${stageSlots.enemy.length} enemies`);
    }
  }

  for (const combatant of [...party, ...enemies]) {
    if (!(characterIds as readonly string[]).includes(combatant.figureId)) {
      problems.push(`combatant "${combatant.id}" has the unknown figure "${combatant.figureId}"`);
    }

    if (STATS.some((stat) => !Number.isFinite(combatant[stat])) || combatant.maxHealth < 1) {
      problems.push(`combatant "${combatant.id}" has a stat out of range`);
    }
  }

  return problems;
}

function routeProblems({ chapter }: Content): string[] {
  const problems: string[] = chapter.routes.length === 0 ? ['the chapter has no route'] : [];
  const encounterIds = chapter.encounters.map(({ id }) => id);

  for (const { id } of chapter.encounters) {
    if (chapter.routes.every((route) => !route.encounterIds.includes(id))) {
      problems.push(`no route reaches the encounter "${id}"`);
    }
  }

  for (const route of chapter.routes) {
    if (route.encounterIds.length === 0) {
      problems.push(`route "${route.id}" has no encounter`);
    }

    for (const encounterId of route.encounterIds.filter((id) => !encounterIds.includes(id))) {
      problems.push(`route "${route.id}" refers to the unknown encounter "${encounterId}"`);
    }

    if (!Number.isFinite(route.danger) || route.danger <= 0) {
      problems.push(`route "${route.id}" has a danger out of range`);
    }

    if (!(route.ambushChance >= 0 && route.ambushChance <= 1)) {
      problems.push(`route "${route.id}" has an ambush chance out of range`);
    }
  }

  return problems;
}

function finalEncounter({ finalEncounterId, encounters, routes }: Chapter): string[] {
  if (finalEncounterId === undefined) {
    return [];
  }

  if (encounters.every(({ id }) => id !== finalEncounterId)) {
    return [`the final encounter "${finalEncounterId}" is unknown`];
  }

  const holding = routes.filter(({ encounterIds }) => encounterIds.includes(finalEncounterId));

  // Anywhere else in a route, the party could win it and still lose the route.
  return [
    ...(holding.length === 0 ? [`no route reaches the final encounter "${finalEncounterId}"`] : []),
    ...holding
      .filter(({ encounterIds }) => encounterIds.indexOf(finalEncounterId) !== encounterIds.length - 1)
      .map(({ id }) => `route "${id}" does not end with the final encounter`),
  ];
}

function preparationProblems({ chapter, party }: Content): string[] {
  const problems: string[] = [];

  for (const { id, bonus } of chapter.preparations) {
    if (STATS.some((stat) => bonus[stat] !== undefined && !Number.isFinite(bonus[stat]))) {
      problems.push(`preparation "${id}" has a bonus out of range`);
    }

    // The simulation does not refuse a party that sets out with no health; it only loses.
    for (const member of party.filter(({ maxHealth }) => maxHealth + (bonus.maxHealth ?? 0) < 1)) {
      problems.push(`preparation "${id}" leaves "${member.id}" without health`);
    }
  }

  return problems;
}

/**
 * Every route and preparation the game offers, played as the game plays it: with the catalogs,
 * so the simulation checks every skill and item in them and what the combatants carry and
 * know, and a choice it refuses cannot be played.
 *
 * A loadout needs no play of its own: the game builds it from these same catalogs and party
 * within the limits, so it names only ids that were checked here.
 */
function playable({ chapter, party, skills, equipment }: Content): string[] {
  const preparationIds = [null, ...chapter.preparations.map(({ id }) => id)];

  return chapter.routes.flatMap(({ id }) =>
    preparationIds.flatMap((preparationId) => {
      try {
        simulateExpedition({ chapter, party, skills, equipment, routeId: id, preparationId, seed: 0 });

        return [];
      } catch (error) {
        const choice = preparationId === null ? '' : ` with "${preparationId}"`;

        return [`route "${id}" cannot be played${choice}: ${error instanceof Error ? error.message : 'unknown error'}`];
      }
    }),
  );
}

function missingTexts({ chapter, party, skills = [], equipment = [] }: Content, locale: Locale, text: Texts): string[] {
  const chapterText = text.chapters[chapter.id];
  const combatants = [...party, ...chapter.encounters.flatMap(({ enemies }) => enemies)];
  const entries: readonly (readonly [string, unknown])[] = [
    [`chapters.${chapter.id}.title`, chapterText?.title],
    [`chapters.${chapter.id}.objective`, chapterText?.objective],
    // An intro without a paragraph is missing too.
    ...(chapterText?.intro.length ? chapterText.intro : [undefined]).map(
      (paragraph, index) => [`chapters.${chapter.id}.intro.${index}`, paragraph] as const,
    ),
    ...Object.entries(text.ui).map(([key, value]) => [`ui.${key}`, value] as const),
    ...Object.entries(text.reasons).map(([key, value]) => [`reasons.${key}`, value] as const),
    ...chapter.encounters.map(({ id }) => [`encounters.${id}`, text.encounters[id]] as const),
    ...combatants.map(({ id }) => [`combatants.${id}`, text.combatants[id]] as const),
    ...chapter.preparations.flatMap(({ id }) => [
      [`preparations.${id}.name`, text.preparations[id]?.name] as const,
      [`preparations.${id}.description`, text.preparations[id]?.description] as const,
    ]),
    ...skills.flatMap(({ id }) => [
      [`skills.${id}.name`, text.skills[id]?.name] as const,
      [`skills.${id}.description`, text.skills[id]?.description] as const,
    ]),
    ...equipment.flatMap(({ id }) => [
      [`equipment.${id}.name`, text.equipment[id]?.name] as const,
      [`equipment.${id}.description`, text.equipment[id]?.description] as const,
    ]),
    ...chapter.routes.flatMap(({ id, reward }) => [
      [`routes.${id}.name`, text.routes[id]?.name] as const,
      [`routes.${id}.description`, text.routes[id]?.description] as const,
      [`routes.${id}.risk`, text.routes[id]?.risk] as const,
      [`items.${reward.itemId}.name`, text.items[reward.itemId]?.name] as const,
      [`items.${reward.itemId}.description`, text.items[reward.itemId]?.description] as const,
      [`clues.${reward.clueId}.name`, text.clues[reward.clueId]?.name] as const,
      [`clues.${reward.clueId}.fragment`, text.clues[reward.clueId]?.fragment] as const,
    ]),
  ];

  return entries
    .filter(([, value]) => typeof value !== 'string' || value.trim() === '')
    .map(([key]) => `${locale}: no text for ${key}`);
}

/** Everything wrong with the content, in words for whoever edits it. Empty when it can ship. */
export function validateContent(content: Content): string[] {
  return [
    ...uniqueIds(content),
    ...combatantProblems(content),
    ...routeProblems(content),
    ...preparationProblems(content),
    ...finalEncounter(content.chapter),
    ...playable(content),
    ...locales.flatMap((locale) => missingTexts(content, locale, content.texts[locale])),
  ];
}

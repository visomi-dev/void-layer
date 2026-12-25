// The text and controls of the scene, as real DOM: headings, paragraphs, native radio
// groups and buttons. The canvas is only the picture, so this view is playable on its own.

import { fill } from '../content/texts';
import type { Texts, UiKey } from '../content/texts';
import { MAX_EQUIPMENT, MAX_SKILLS, assignLoadout, isPartyLoadout } from '../expedition';
import type { Chapter, PartyLoadout } from '../expedition';
import type { JourneyProgress } from '../expedition/journey';

import { formatRemaining } from './countdown';
import { explainLoadout } from './explanation';
import type { LoadoutEffect } from './explanation';
import { sameRoster } from './state';
import type { ActionEvent, Cast, CombatSnapshot, SceneState, Standing } from './state';

/** What the player asked for. The caller turns an intent into a state action. */
export type Intent =
  | { readonly type: 'begin' }
  | { readonly type: 'choose-route'; readonly routeId: string }
  | { readonly type: 'depart'; readonly preparationId: string | null; readonly loadout: PartyLoadout }
  | { readonly type: 'receive' }
  | { readonly type: 'skip' }
  | { readonly type: 'return' }
  | { readonly type: 'start-over' };

export type ViewOptions = {
  /** Rebuilt on every step. */
  readonly step: HTMLElement;
  /** Polite live region. It changes only when an encounter starts or ends and at the outcome. */
  readonly status: HTMLElement;
  /** Holds the controls that outlive a step; hidden on the intro, where there is nothing to erase. */
  readonly controls: HTMLElement;
  readonly texts: Texts;
  readonly chapter: Chapter;
  /** The party and what it may take, for the loadout of the preparation step and its explanation. */
  readonly cast: Cast;
  readonly onIntent: (intent: Intent) => void;
};

type Choice = {
  readonly value: string;
  readonly name: string;
  readonly details: readonly string[];
  readonly checked: boolean;
};

const NO_PREPARATION = '';
const NOBODY = '';

const effectKeys = {
  strike: 'effectStrike',
  heal: 'effectHeal',
  guard: 'effectGuard',
  'skill-unused': 'effectSkillUnused',
  warded: 'effectWarded',
  'ward-unused': 'effectWardUnused',
  carried: 'effectCarried',
} as const satisfies Record<LoadoutEffect['kind'], UiKey>;

/** Keyed by the outcome with the loadout and then the outcome without it. */
const verdictKeys = {
  'victory-defeat': 'loadoutDecisive',
  'victory-victory': 'loadoutSpare',
  'defeat-defeat': 'loadoutNotEnough',
  'defeat-victory': 'loadoutCostly',
} as const satisfies Record<string, UiKey>;

export function element<Tag extends keyof HTMLElementTagNameMap>(tag: Tag, text = '', className = '') {
  const node = document.createElement(tag);

  node.textContent = text;
  node.className = className;

  return node;
}

function button(label: string, onClick: () => void, className = '') {
  const node = element('button', label, className);

  node.type = 'button';
  node.addEventListener('click', onClick);

  return node;
}

/**
 * A native radio group with a submit button, which is the last child of the form. Each radio
 * is named by its title and described by its details.
 */
function choiceForm(
  name: string,
  legend: string,
  choices: readonly Choice[],
  submit: string,
  onSubmit: (value: string, data: FormData) => void,
) {
  const form = element('form');
  const group = element('fieldset');

  group.append(element('legend', legend));

  for (const choice of choices) {
    const label = element('label', '', 'choice');
    const radio = element('input');
    const title = element('span', choice.name, 'choice-name');
    const details = element('span', '', 'choice-details');

    radio.type = 'radio';
    radio.name = name;
    radio.value = choice.value;
    radio.checked = choice.checked;
    title.id = `${name}-${choice.value}-name`;
    details.id = `${name}-${choice.value}-details`;
    details.append(...choice.details.map((detail) => element('span', detail)));
    radio.setAttribute('aria-labelledby', title.id);
    radio.setAttribute('aria-describedby', details.id);
    label.append(radio, title, details);
    group.append(label);
  }

  const submitButton = element('button', submit, 'primary');

  form.append(group, submitButton);
  form.addEventListener('submit', (event) => {
    const data = new FormData(form);

    event.preventDefault();
    onSubmit(String(data.get(name) ?? ''), data);
  });

  return form;
}

export function createView({ step, status, controls, texts, chapter, cast, onIntent }: ViewOptions) {
  const { ui } = texts;
  let shown: SceneState['step'] | null = null;
  let healths = new Map<string, HTMLElement>();
  let action: HTMLElement | null = null;
  let wait: {
    readonly heading: HTMLElement;
    readonly route: HTMLElement;
    readonly timeLeft: HTMLElement;
    readonly meter: HTMLProgressElement;
    readonly receive: HTMLElement;
  } | null = null;

  function healthText(target: Standing) {
    return target.health > 0 ? fill(ui.health, { health: target.health, max: target.maxHealth }) : ui.fallen;
  }

  function intro() {
    const chapterTexts = texts.chapters[chapter.id];

    return [
      element('h2', chapterTexts.title),
      ...chapterTexts.intro.map((paragraph) => element('p', paragraph)),
      element('p', chapterTexts.objective, 'objective'),
      button(ui.begin, () => onIntent({ type: 'begin' }), 'primary'),
    ];
  }

  function routes(state: SceneState) {
    const explored = new Set(chapter.routes.filter((route) => state.clueIds.includes(route.reward.clueId)));
    const preferred = chapter.routes.find((route) => !explored.has(route)) ?? chapter.routes[0];
    const choices = chapter.routes.map((route) => ({
      value: route.id,
      name: texts.routes[route.id].name,
      details: [
        texts.routes[route.id].description,
        `${ui.risk}: ${texts.routes[route.id].risk}`,
        ...(explored.has(route) ? [ui.explored] : []),
      ],
      checked: route === preferred,
    }));
    const clues = state.clueIds.map((clueId) => texts.clues[clueId].name).join(', ');

    return [
      element('h2', ui.routesHeading),
      element('p', ui.routesHint),
      ...(clues ? [element('p', `${ui.clues}: ${clues}`, 'clues')] : []),
      choiceForm('route', ui.routesLegend, choices, ui.chooseRoute, (routeId) =>
        onIntent({ type: 'choose-route', routeId }),
      ),
    ];
  }

  function preparation(state: SceneState) {
    const choices = [
      ...chapter.preparations.map(({ id }, index) => ({
        value: id,
        name: texts.preparations[id].name,
        details: [texts.preparations[id].description],
        checked: index === 0,
      })),
      { value: NO_PREPARATION, name: ui.noPreparation, details: [ui.noPreparationDescription], checked: false },
    ];

    const groups = [
      assignments('equipment', ui.equipmentLegend, cast.equipment ?? [], texts.equipment),
      assignments('skill', ui.skillsLegend, cast.skills ?? [], texts.skills),
    ];
    const selects = groups.flatMap((group) => [...group.querySelectorAll('select')]);
    const chosen = (data: FormData) => assignLoadout(cast, (kind, id) => String(data.get(`${kind}-${id}`) ?? NOBODY));
    const form = choiceForm('preparation', ui.preparationLegend, choices, ui.depart, (value, data) => {
      const loadout = chosen(data);

      // The form does not submit over the limit; this keeps a malformed loadout out all the same.
      if (isPartyLoadout(loadout)) {
        onIntent({ type: 'depart', preparationId: value === NO_PREPARATION ? null : value, loadout });
      }
    });

    // The loadout belongs to the same form and the same departure, between the preparation and the button.
    form.lastElementChild!.before(
      element('p', fill(ui.loadoutHint, { skills: MAX_SKILLS, equipment: MAX_EQUIPMENT })),
      ...groups,
    );

    // A member given more than it may take makes those choices invalid, so the browser names
    // the problem on the control and holds the form back, as it does for any native constraint.
    form.addEventListener('change', () => {
      const loadout = chosen(new FormData(form));

      for (const select of selects) {
        const member = loadout.find(({ memberId }) => memberId === select.value);
        const isSkill = select.name.startsWith('skill-');
        const [taken, limit] = isSkill
          ? [member?.skillIds.length ?? 0, MAX_SKILLS]
          : [member?.equipmentIds.length ?? 0, MAX_EQUIPMENT];
        const message = fill(isSkill ? ui.tooManySkills : ui.tooManyEquipment, {
          member: texts.combatants[select.value],
          max: limit,
        });

        select.setCustomValidity(taken > limit ? message : '');
      }
    });

    return [
      element('h2', ui.preparationHeading),
      element('p', `${texts.routes[state.routeId!].name}. ${ui.preparationHint}`),
      form,
      button(ui.back, () => onIntent({ type: 'return' })),
    ];
  }

  /** One native select for each skill or item: who takes it, with nobody first and preselected. */
  function assignments(
    kind: 'equipment' | 'skill',
    legend: string,
    entries: readonly { readonly id: string }[],
    names: Texts['skills'],
  ) {
    const group = element('fieldset');

    group.append(element('legend', legend));

    for (const { id } of entries) {
      const field = element('div', '', 'assignment');
      const label = element('label', names[id].name, 'choice-name');
      const select = element('select');
      const details = element('span', names[id].description, 'choice-details');

      select.id = `${kind}-${id}`;
      select.name = select.id;
      label.htmlFor = select.id;
      details.id = `${select.id}-details`;
      select.setAttribute('aria-describedby', details.id);
      select.append(
        new Option(ui.nobody, NOBODY, true, true),
        ...cast.party.map((member) => new Option(texts.combatants[member.id], member.id)),
      );
      field.append(label, select, details);
      group.append(field);
    }

    return group;
  }

  /** The wait and the action that ends it. `updateAway` fills them in and shows whichever applies. */
  function away() {
    const heading = element('h2');
    const route = element('p');
    const timeLeft = element('p', '', 'time-left');
    const meter = element('progress');
    const receive = button(ui.receive, () => onIntent({ type: 'receive' }), 'primary');

    meter.max = 1;
    meter.setAttribute('aria-label', ui.journeyProgress);
    wait = { heading, route, timeLeft, meter, receive };

    return [heading, route, timeLeft, meter, receive];
  }

  /** Text is written only when it changes, so a tick that shows nothing new touches nothing. */
  function write(node: HTMLElement, text: string) {
    if (node.textContent !== text) {
      node.textContent = text;
    }
  }

  /**
   * Runs on every tick and never moves focus. The journey can also be replaced while the
   * step stays the same, when another tab set out again, so the route is written here too.
   */
  function updateAway(state: SceneState, journey: JourneyProgress) {
    const { heading, route, timeLeft, meter, receive } = wait!;

    write(heading, journey.done ? ui.backHeading : ui.awayHeading);
    write(route, texts.routes[state.routeId!].name);
    write(timeLeft, fill(ui.timeLeft, { time: formatRemaining(journey.remainingMs) }));
    meter.value = journey.fraction;
    timeLeft.hidden = journey.done;
    receive.hidden = !journey.done;
  }

  function standings(heading: string, side: Standing['side'], snapshot: CombatSnapshot) {
    const group = element('div', '', 'standings');
    const title = element('h3', heading);
    const list = element('ul');

    title.id = `standings-${side}`;
    list.setAttribute('aria-labelledby', title.id);

    for (const target of snapshot.standings.filter((candidate) => candidate.side === side)) {
      const item = element('li');
      const health = element('span', healthText(target), 'health');

      healths.set(target.id, health);
      item.append(element('span', texts.combatants[target.id]), health);
      list.append(item);
    }

    group.append(title, list);

    return group;
  }

  function combat(snapshot: CombatSnapshot) {
    healths = new Map();
    action = element('p', '', 'action');

    return [
      element('h2', ui.combatHeading),
      element('p', ui.combatHint),
      standings(ui.party, 'party', snapshot),
      standings(ui.enemies, 'enemy', snapshot),
      action,
      button(ui.skip, () => onIntent({ type: 'skip' })),
    ];
  }

  function reward(state: SceneState) {
    const earned = state.result?.reward;

    if (!earned) {
      return [element('p', ui.nothingGained)];
    }

    const item = texts.items[earned.itemId];
    const list = element('dl', '', 'reward');

    list.append(
      element('dt', ui.item),
      element('dd', `${item.name}. ${item.description}`),
      element('dt', ui.clue),
      element('dd', texts.clues[earned.clueId].name),
    );

    return [list, element('h3', ui.fragmentHeading), element('p', texts.clues[earned.clueId].fragment, 'fragment')];
  }

  /**
   * Why it ended this way. With a loadout: the reasons that still hold, what each skill and
   * item did, and whether the outcome would have been another without them.
   */
  function reasons(state: SceneState) {
    const explanation = state.journey && state.result ? explainLoadout(cast, state.journey, state.result) : null;

    if (!explanation || !state.result) {
      return (state.result?.reasons ?? []).map((reason) => element('p', texts.reasons[reason]));
    }

    const heading = element('h3', ui.loadoutHeading);
    const list = element('ul', '', 'effects');

    heading.id = 'loadout-heading';
    list.setAttribute('aria-labelledby', heading.id);
    list.append(
      ...explanation.effects.map((effect) =>
        element(
          'li',
          fill(ui[effectKeys[effect.kind]], {
            ...effect,
            member: texts.combatants[effect.memberId],
            skill: 'skillId' in effect ? texts.skills[effect.skillId].name : '',
            item: 'equipmentId' in effect ? texts.equipment[effect.equipmentId].name : '',
          }),
        ),
      ),
    );

    return [
      ...explanation.reasons.map((reason) => element('p', texts.reasons[reason])),
      heading,
      list,
      element('p', ui[verdictKeys[`${state.result.outcome}-${explanation.without}`]]),
    ];
  }

  function result(state: SceneState) {
    const others = chapter.routes.filter(({ id }) => id !== state.routeId);

    return [
      element('h2', ui.resultHeading),
      ...reasons(state),
      ...reward(state),
      element('h3', ui.decisionHeading),
      ...others.map(({ id }) =>
        button(
          fill(ui.takeOther, { route: texts.routes[id].name }),
          () => onIntent({ type: 'choose-route', routeId: id }),
          'primary',
        ),
      ),
      button(ui.returnToCrossing, () => onIntent({ type: 'return' })),
    ];
  }

  /** "Start over" asks first, in a native modal dialog whose safe answer comes first. */
  function startOver() {
    const dialog = element('dialog');
    const heading = element('h2', ui.startOverHeading);
    const form = element('form');
    const confirm = element('button', ui.startOverConfirm, 'primary');

    heading.id = 'start-over-heading';
    dialog.setAttribute('aria-labelledby', heading.id);
    form.method = 'dialog';
    confirm.value = 'confirm';
    form.append(element('button', ui.startOverCancel), confirm);
    dialog.append(heading, element('p', ui.startOverWarning), form);
    // Escape and the first button close the dialog without a value.
    dialog.addEventListener('close', () => {
      if (dialog.returnValue === 'confirm') {
        onIntent({ type: 'start-over' });
      }
    });

    const open = button(ui.startOver, () => {
      dialog.returnValue = '';
      dialog.showModal();
    });

    controls.replaceChildren(open, dialog);

    return dialog;
  }

  function build(state: SceneState, snapshot: CombatSnapshot) {
    switch (state.step) {
      case 'intro': {
        return intro();
      }
      case 'routes': {
        return routes(state);
      }
      case 'preparation': {
        return preparation(state);
      }
      case 'away': {
        return away();
      }
      case 'combat': {
        return combat(snapshot);
      }
      case 'result': {
        return result(state);
      }
    }
  }

  function statusText(state: SceneState, snapshot: CombatSnapshot, journey: JourneyProgress | null) {
    if (state.step === 'result') {
      return state.result?.outcome === 'victory' ? ui.victory : ui.defeat;
    }

    if (state.step === 'away') {
      return journey?.done ? ui.journeyBack : '';
    }

    if (state.step !== 'combat' || snapshot.encounterId === null) {
      return '';
    }

    if (snapshot.ended) {
      return snapshot.ended === 'won' ? ui.encounterWon : ui.encounterLost;
    }

    const encounter = fill(ui.encounter, { encounter: texts.encounters[snapshot.encounterId] });

    return snapshot.ambush ? `${encounter} ${ui.ambush}` : encounter;
  }

  /** One sentence for each event of a turn. */
  function actionText(event: ActionEvent) {
    const target = texts.combatants[event.targetId];

    switch (event.type) {
      case 'attack': {
        const actor = texts.combatants[event.actorId];

        return fill(event.critical ? ui.criticalAttack : ui.attack, { actor, target, damage: event.damage });
      }
      case 'skill-used': {
        const actor = texts.combatants[event.actorId];

        return fill(ui.skillUsed, { actor, skill: texts.skills[event.skillId].name, target });
      }
      case 'healed': {
        return fill(ui.healed, { target, amount: event.amount });
      }
      case 'warded': {
        return fill(ui.warded, { item: texts.equipment[event.equipmentId].name, target });
      }
    }
  }

  function updateCombat(snapshot: CombatSnapshot) {
    // A new encounter changes the enemies, so the lists are rebuilt around the same controls.
    if (!sameRoster([...healths.keys()], snapshot.standings)) {
      const lists = step.querySelectorAll('.standings');

      healths = new Map();
      lists[0].replaceWith(standings(ui.party, 'party', snapshot));
      lists[1].replaceWith(standings(ui.enemies, 'enemy', snapshot));
    }

    for (const target of snapshot.standings) {
      healths.get(target.id)!.textContent = healthText(target);
    }

    // The whole last turn, so that the line never tells less than the health beside it: a
    // guard or a heal replaces the attack before it, and a ward follows the hit it answers.
    action!.textContent = snapshot.lastAction.map(actionText).join(' ');
  }

  const startOverDialog = startOver();

  return {
    /**
     * `journey` is how far the party of the away step is. `notice` is said in the live region
     * while the scene itself has nothing to say.
     */
    render(state: SceneState, snapshot: CombatSnapshot, journey: JourneyProgress | null, notice = '') {
      const changed = state.step !== shown;

      if (changed) {
        const [heading, ...rest] = build(state, snapshot);

        // The away step is filled in before it is shown, so its heading has its text when focused.
        if (state.step === 'away' && journey) {
          updateAway(state, journey);
        }

        step.dataset['step'] = state.step;
        step.replaceChildren(heading, ...rest);
        controls.hidden = state.step === 'intro';

        // Another tab can start over while this one is still asking. A modal dialog left open
        // inside the hidden controls would keep the page inert with nothing to answer.
        if (controls.hidden) {
          startOverDialog.close();
        }

        // Moving focus to the new heading keeps keyboard and screen reader users in place.
        // The first render leaves focus alone so the page loads like any other document.
        if (shown !== null) {
          heading.tabIndex = -1;
          heading.focus();
        }

        shown = state.step;
      }

      if (state.step === 'combat') {
        updateCombat(snapshot);
      }

      if (!changed && state.step === 'away' && journey) {
        updateAway(state, journey);
      }

      const text = statusText(state, snapshot, journey) || notice;

      if (status.textContent !== text) {
        status.textContent = text;
      }
    },
  };
}

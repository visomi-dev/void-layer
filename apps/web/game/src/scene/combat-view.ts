// The combat step of the scene view: the standings, the last action, the turn of the player and
// who fights. Built once for a combat and then updated in place, so focus and the live region
// change only when there is something new.

import { fill } from '../content/texts';
import type { Texts } from '../content/texts';
import type { Decision, Turn } from '../expedition';

import { button, element } from './dom';
import { sameRoster, turnToChoose } from './state';
import type { ActionEvent, Cast, CombatSnapshot, Mode, SceneState, Standing } from './state';

export type CombatIntent =
  | { readonly type: 'decide'; readonly decision: Exclude<Decision, 'auto'> }
  | { readonly type: 'set-mode'; readonly mode: Mode }
  | { readonly type: 'skip' };

export type CombatViewOptions = {
  /** The step element that holds what `build` returns. */
  readonly step: HTMLElement;
  readonly texts: Texts;
  readonly cast: Cast;
  readonly onIntent: (intent: CombatIntent) => void;
};

/** The controls of a combat that outlive a turn. `shownTurn` is the turn its choices were built for. */
type Fight = {
  readonly healths: Map<string, HTMLElement>;
  readonly action: HTMLElement;
  readonly turn: HTMLElement;
  readonly turnHeading: HTMLElement;
  readonly choices: HTMLElement;
  readonly takeControl: HTMLButtonElement;
  readonly automatic: HTMLButtonElement;
  shownTurn: Turn | null;
  /** The encounter that the live region has already been told about. */
  toldEncounterId: string | null;
};

/** Text is written only when it changes, so a tick that shows nothing new touches nothing. */
function write(node: HTMLElement, text: string) {
  if (node.textContent !== text) {
    node.textContent = text;
  }
}

export function createCombatView({ step, texts, cast, onIntent }: CombatViewOptions) {
  const { ui } = texts;
  let fight: Fight | null = null;

  function healthText(target: Standing) {
    return target.health > 0 ? fill(ui.health, { health: target.health, max: target.maxHealth }) : ui.fallen;
  }

  function standings(
    healths: Map<string, HTMLElement>,
    heading: string,
    side: Standing['side'],
    snapshot: CombatSnapshot,
  ) {
    const group = element('div', '', 'standings');
    const title = element('h3', heading);
    const list = element('ul');

    title.id = `standings-${side}`;
    list.setAttribute('aria-labelledby', title.id);

    for (const target of snapshot.standings.filter((candidate) => candidate.side === side)) {
      const item = element('li');
      const health = element('span', healthText(target), 'health');

      // An attack on this target is described by it.
      health.id = `health-${target.id}`;
      healths.set(target.id, health);
      item.append(element('span', texts.combatants[target.id]), health);
      list.append(item);
    }

    group.append(title, list);

    return group;
  }

  /**
   * The lists and the last action, then the turn of the player and the two ways to fight. Both
   * ways stay on screen, and the one in use is the pressed one. `update` fills the turn in.
   */
  function build(snapshot: CombatSnapshot) {
    const healths = new Map<string, HTMLElement>();
    const action = element('p', '', 'action');
    const turn = element('section', '', 'turn');
    const turnHeading = element('h3');
    const choices = element('div', '', 'turn-choices');
    const automatic = button(ui.automatic, () => onIntent({ type: 'set-mode', mode: 'auto' }));
    const takeControl = button(ui.takeControl, () => onIntent({ type: 'set-mode', mode: 'manual' }));

    // The heading takes focus on each turn and names the choices under it.
    turnHeading.id = 'turn-heading';
    turnHeading.tabIndex = -1;
    choices.setAttribute('role', 'group');
    choices.setAttribute('aria-labelledby', turnHeading.id);
    turn.append(turnHeading, choices);
    fight = {
      healths,
      action,
      turn,
      turnHeading,
      choices,
      takeControl,
      automatic,
      shownTurn: null,
      toldEncounterId: null,
    };

    return [
      element('h2', ui.combatHeading),
      element('p', ui.combatHint),
      standings(healths, ui.party, 'party', snapshot),
      standings(healths, ui.enemies, 'enemy', snapshot),
      action,
      turn,
      automatic,
      takeControl,
      button(ui.skip, () => onIntent({ type: 'skip' })),
    ];
  }

  /** One native button for each thing the turn offers: an attack on each enemy standing, then each usable skill. */
  function turnChoices({ actorId, targetIds, skillIds }: Turn) {
    const attacks = targetIds.map((targetId) => {
      const node = button(fill(ui.attackTarget, { target: texts.combatants[targetId] }), () =>
        onIntent({ type: 'decide', decision: { actorId, action: 'attack', targetId } }),
      );

      node.setAttribute('aria-describedby', `health-${targetId}`);

      return node;
    });
    const skills = skillIds.map((skillId) => {
      const node = button('', () => onIntent({ type: 'decide', decision: { actorId, action: 'skill', skillId } }));
      const name = element('span', texts.skills[skillId].name, 'choice-name');
      const details = element('span', texts.skills[skillId].description, 'choice-details');

      // Named by the skill and described by what it does: who it acts on is not chosen.
      name.id = `turn-skill-${skillId}-name`;
      details.id = `turn-skill-${skillId}-details`;
      node.setAttribute('aria-labelledby', name.id);
      node.setAttribute('aria-describedby', details.id);
      node.append(name, details);

      return node;
    });

    return [...attacks, ...skills];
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

  /**
   * What the live region says of the combat, or `null` to leave what it says: nothing new is to
   * be told. An encounter is announced once, whoever fights when it starts.
   */
  function statusText(state: SceneState, snapshot: CombatSnapshot) {
    if (!fight || snapshot.encounterId === null) {
      return '';
    }

    if (snapshot.ended) {
      return snapshot.ended === 'won' ? ui.encounterWon : ui.encounterLost;
    }

    const encounter = fill(ui.encounter, { encounter: texts.encounters[snapshot.encounterId] });
    const opening =
      fight.toldEncounterId === snapshot.encounterId ? [] : [snapshot.ambush ? `${encounter} ${ui.ambush}` : encounter];
    const turn = turnToChoose(state);

    // Between two turns of the player the actions are told together, once the next turn is there.
    if (state.mode === 'manual' && !turn) {
      return null;
    }

    fight.toldEncounterId = snapshot.encounterId;

    if (!turn) {
      return opening[0] ?? null;
    }

    // What happened since the party last acted and whose turn it is. Before the party has
    // acted, that is the encounter, when it is news, and whatever its enemies did first.
    const [first] = snapshot.sinceParty;
    const partyActed = first !== undefined && 'actorId' in first && cast.party.some(({ id }) => id === first.actorId);
    const told = [...(partyActed ? [] : opening), ...snapshot.sinceParty.map(actionText)];

    return [...told, fill(ui.turnHeading, { actor: texts.combatants[turn.actorId] })].join(' ');
  }

  /**
   * Shows the turn that waits for the player, or that the others act, and which of the two
   * fights. Focus follows what was taken away: a new turn moves it to the heading of the turn,
   * from the choice that was made or from the button that took control.
   */
  function updateTurn(current: Fight, state: SceneState, moveFocus: boolean) {
    const { turn, turnHeading, choices, takeControl, automatic } = current;
    const manual = state.mode === 'manual';
    const next = turnToChoose(state);
    const held = document.activeElement;
    const lost = choices.contains(held) || (manual && held === takeControl);

    // Each battle computed from a journey has turns of its own, so a turn of another journey
    // that waits on the same tick is another turn, with its own choices.
    if (next !== current.shownTurn) {
      current.shownTurn = next;
      choices.replaceChildren(...(next ? turnChoices(next) : []));
    }

    write(turnHeading, next ? fill(ui.turnHeading, { actor: texts.combatants[next.actorId] }) : ui.turnWaiting);
    turn.hidden = !manual;
    automatic.setAttribute('aria-pressed', String(!manual));
    takeControl.setAttribute('aria-pressed', String(manual));

    if (moveFocus && lost && !choices.contains(document.activeElement)) {
      (manual ? turnHeading : automatic).focus();
    }
  }

  function update(state: SceneState, snapshot: CombatSnapshot, moveFocus: boolean) {
    const current = fight!;
    const { healths } = current;

    // A new encounter changes the enemies, so the lists are rebuilt around the same controls.
    if (!sameRoster([...healths.keys()], snapshot.standings)) {
      const lists = step.querySelectorAll('.standings');

      healths.clear();
      lists[0].replaceWith(standings(healths, ui.party, 'party', snapshot));
      lists[1].replaceWith(standings(healths, ui.enemies, 'enemy', snapshot));
    }

    for (const target of snapshot.standings) {
      healths.get(target.id)!.textContent = healthText(target);
    }

    // The whole last turn, so that the line never tells less than the health beside it: a
    // guard or a heal replaces the attack before it, and a ward follows the hit it answers.
    current.action.textContent = snapshot.lastAction.map(actionText).join(' ');
    updateTurn(current, state, moveFocus);
  }

  return { build, update, statusText };
}

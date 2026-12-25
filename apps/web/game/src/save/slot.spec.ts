import { describe, expect, it } from 'vitest';

import { equipment, firstScene, skills, startingParty } from '../content/first-scene';
import { simulateExpedition } from '../expedition';
import {
  battleConfig,
  expeditionOf,
  initialState,
  isPlaying,
  reduce as reduceWith,
  turnToChoose,
} from '../scene/state';
import type { SceneAction, SceneState } from '../scene/state';

import { SAVE_VERSION, decode, encode } from './codec';
import { createSaveSlot } from './slot';
import type { SaveStore } from './storage';

const cast = { chapter: firstScene, party: startingParty, skills, equipment };

function reduce(state: SceneState, action: SceneAction) {
  return reduceWith(state, action, cast);
}

const atRoutes = reduce(initialState, { type: 'begin' });
const atPreparation = reduce(atRoutes, { type: 'choose-route', routeId: 'ash-stair' });
const newerSave = JSON.stringify({ version: SAVE_VERSION + 1, chapters: [] });
const SET_OUT = 1_000_000;
const LATER = SET_OUT + 60_000;
// With this seed the party wins the safe route after the first preparation.
const result = simulateExpedition({ ...cast, routeId: 'ash-stair', preparationId: 'bind-wounds', seed: 2 });
/** The party has set out and its battle waits on the first turn. */
const fighting = reduce(atPreparation, {
  type: 'depart',
  preparationId: 'bind-wounds',
  loadout: [],
  seed: 2,
  now: SET_OUT,
});

/** A combat as a reopened game shows it: all of it on screen, and the turn in the hands of the player. */
function resumed(state: SceneState): SceneState {
  return { ...state, played: state.battle?.events.length ?? 0, mode: battleConfig.resumedMode };
}

/** A store that can be told to fail, as a full or blocked storage does. */
function memoryStore(text: string | null = null) {
  const memory = { text, failWrite: false, failClear: false, writes: 0 };
  const store: SaveStore = {
    read: () => memory.text,
    write: (next) => {
      memory.writes += 1;

      if (memory.failWrite) {
        return false;
      }

      memory.text = next;

      return true;
    },
    clear: () => {
      if (memory.failClear) {
        return false;
      }

      memory.text = null;

      return true;
    },
  };

  return { memory, store };
}

/** What a page opened now would start from. */
function reopen(store: SaveStore) {
  return createSaveSlot(cast, store).load();
}

/** What the page does with an action: reduce, then save before anything else is played. */
function act(slot: ReturnType<typeof createSaveSlot>, state: SceneState, action: SceneAction) {
  const next = reduce(state, action);

  slot.save(next);

  return next;
}

/** Leaves the rest of the battle to the party at `now`, as the skip button does. */
function finish(slot: ReturnType<typeof createSaveSlot>, state: SceneState, now: number) {
  return act(slot, state, { type: 'skip', now });
}

describe('save slot', () => {
  it('starts a new game when nothing is saved, without storing it', () => {
    const { memory, store } = memoryStore();
    const slot = createSaveSlot(cast, store);

    expect(slot.load()).toEqual({ state: initialState, rejected: false });
    expect(slot.save(initialState)).toBe('saved');
    expect(memory).toMatchObject({ text: null, writes: 0 });
  });

  it('saves the progress once and restores it', () => {
    const { memory, store } = memoryStore();
    const slot = createSaveSlot(cast, store);

    slot.load();

    expect(slot.save(atRoutes)).toBe('saved');
    expect(slot.save(atRoutes)).toBe('saved');
    expect(memory.writes).toBe(1);
    expect(reopen(store)).toEqual({ state: atRoutes, rejected: false });
  });

  it('tries again on the next change after a write that failed', () => {
    const { memory, store } = memoryStore();
    const slot = createSaveSlot(cast, store);

    slot.load();
    slot.save(atRoutes);
    memory.failWrite = true;

    expect(slot.save(atPreparation)).toBe('not-saved');
    expect(reopen(store).state).toEqual(atRoutes);

    memory.failWrite = false;

    // The same progress is still unsaved, so it is written rather than taken as known.
    expect(slot.save(atPreparation)).toBe('saved');
    expect(reopen(store).state).toEqual(atPreparation);
  });

  it('erases the saved game on starting over', () => {
    const { memory, store } = memoryStore();
    const slot = createSaveSlot(cast, store);

    slot.load();
    slot.save(atRoutes);

    expect(slot.save(initialState)).toBe('saved');
    expect(memory.text).toBeNull();
  });

  it('overwrites the saved game with a new one when it cannot be removed', () => {
    const { memory, store } = memoryStore();
    const slot = createSaveSlot(cast, store);

    slot.load();
    slot.save(atPreparation);
    memory.failClear = true;

    expect(slot.save(initialState)).toBe('saved');
    expect(reopen(store)).toEqual({ state: initialState, rejected: false });

    // The game goes on from the stored new game like from any other.
    expect(slot.save(atRoutes)).toBe('saved');
    expect(reopen(store).state).toEqual(atRoutes);
  });

  it('reports a saved game that could be neither removed nor overwritten, and tries again', () => {
    const { memory, store } = memoryStore();
    const slot = createSaveSlot(cast, store);

    slot.load();
    slot.save(atPreparation);
    memory.failClear = true;
    memory.failWrite = true;

    expect(slot.save(initialState)).toBe('not-erased');
    expect(reopen(store).state).toEqual(atPreparation);

    memory.failClear = false;

    expect(slot.save(initialState)).toBe('saved');
    expect(memory.text).toBeNull();
  });

  it('has nothing to erase when the storage never took the game', () => {
    const { memory, store } = memoryStore();
    const slot = createSaveSlot(cast, store);

    memory.failClear = true;
    memory.failWrite = true;
    slot.load();

    expect(slot.save(atRoutes)).toBe('not-saved');
    expect(slot.save(initialState)).toBe('saved');
  });

  it('drops a saved game it cannot read and starts a new one', () => {
    const { memory, store } = memoryStore('{"version":1,"step":');
    const slot = createSaveSlot(cast, store);

    expect(slot.load()).toEqual({ state: initialState, rejected: true });
    expect(memory.text).toBeNull();
  });

  it('leaves the save of a newer game alone until there is progress to replace it', () => {
    const { memory, store } = memoryStore(newerSave);
    const slot = createSaveSlot(cast, store);

    expect(decode(cast, newerSave)).toEqual({ ok: false, reason: 'unsupported-version' });
    expect(slot.load()).toEqual({ state: initialState, rejected: true });
    expect(memory.text).toBe(newerSave);

    // The new game in memory is nothing to save, so it does not erase the newer one either.
    expect(slot.save(initialState)).toBe('saved');
    expect(memory.text).toBe(newerSave);

    expect(slot.save(atRoutes)).toBe('saved');
    expect(reopen(store)).toEqual({ state: atRoutes, rejected: false });
  });

  it('reopens on the battle as it was left, however long the game was closed', () => {
    const { memory, store } = memoryStore();
    const slot = createSaveSlot(cast, store);

    slot.load();
    slot.save(fighting);

    // Nothing in the store depends on a clock, so a page reopened in a minute or in ten years reads the same.
    const stored = memory.text;
    const { state } = reopen(store);

    expect(state).toEqual(resumed(fighting));
    expect(state.journey).toMatchObject({ startedAt: SET_OUT, decisions: [], claimedAt: null });
    expect(memory.text).toBe(stored);
    // The battle waits on the same turn and goes on only when the player acts.
    expect(isPlaying(state)).toBe(false);
    expect(turnToChoose(state)).toEqual(fighting.battle?.turn);
    expect(finish(slot, state, SET_OUT + 10 * 365 * 86_400_000)).toMatchObject({
      step: 'result',
      battle: { result },
      clueIds: ['rope-burns'],
    });
  });

  it('stores each turn as it is decided, so a reload lands on the turn after it', () => {
    const { memory, store } = memoryStore();
    const slot = createSaveSlot(cast, store);
    const advance: SceneAction = { type: 'advance', now: LATER };

    slot.load();
    slot.save(fighting);

    // The encounter is shown, then the party decides its first turn by itself.
    const shown = act(slot, fighting, advance);
    const decided = act(slot, shown, advance);

    expect(shown.journey?.decisions).toEqual([]);
    expect(decided.journey?.decisions).toEqual(['auto']);
    expect(JSON.parse(memory.text!)).toMatchObject({ step: 'combat', journey: { decisions: ['auto'] } });
    // Showing what was already decided writes nothing; only a decision does.
    expect(memory.writes).toBe(2);

    const reopened = reopen(store);

    expect(reopened.rejected).toBe(false);
    expect(reopened.state).toMatchObject({ step: 'combat', mode: battleConfig.resumedMode });
    expect(reopened.state.journey).toEqual(decided.journey);
    expect(reopened.state.battle).toEqual(decided.battle);
    expect(turnToChoose(reopened.state)).toEqual(decided.battle?.turn);
  });

  it('stores the claim with the turn that ends the battle, so a reload in between lands on the result', () => {
    const { memory, store } = memoryStore();
    const slot = createSaveSlot(cast, store);

    slot.load();
    slot.save(fighting);

    let ending = fighting;

    while (ending.journey?.claimedAt === null) {
      ending = act(slot, ending, { type: 'advance', now: LATER });
    }

    const writes = memory.writes;

    expect(ending.step).toBe('combat');
    expect(ending.played).toBeLessThan(ending.battle?.events.length ?? 0);
    expect(JSON.parse(memory.text!)).toMatchObject({
      step: 'result',
      journey: { claimedAt: LATER },
      clueIds: ['rope-burns'],
    });

    // Reloading now, after the next tick of the playback or after all of it reopens on the same result.
    const halfway = reduce(ending, { type: 'advance', now: LATER + 1 });
    const finished = reduce(ending, { type: 'skip', now: LATER + 1 });

    expect(finished).toMatchObject({ step: 'result', battle: { result }, journey: { claimedAt: LATER } });

    for (const state of [ending, halfway, finished]) {
      slot.save(state);

      const reopened = reopen(store);

      expect(reopened).toEqual({ state: finished, rejected: false });
      // The reopened game has nothing left to resolve.
      expect(reduce(reopened.state, { type: 'skip', now: LATER + 2 })).toBe(reopened.state);
    }

    // The playback itself writes nothing more: the save of the last turn already told its end.
    expect(memory.writes).toBe(writes);
  });

  it('fights on, after a reload, with the loadout chosen at departure', () => {
    const { store } = memoryStore();
    const slot = createSaveSlot(cast, store);
    const loadout = [
      { memberId: 'traveller', skillIds: ['steady-guard'], equipmentIds: [] },
      { memberId: 'elf', skillIds: [], equipmentIds: ['charm'] },
    ];
    const atRisky = reduce(atRoutes, { type: 'choose-route', routeId: 'bell-gallery' });

    slot.load();
    slot.save(reduce(atRisky, { type: 'depart', preparationId: null, loadout, seed: 2, now: SET_OUT }));

    // The page that reopens has only the stored journey to fight from.
    const reopened = createSaveSlot(cast, store);
    const { state } = reopened.load();
    const finished = finish(reopened, state, LATER);

    expect(state.journey?.loadout).toEqual(loadout);
    expect(finished.battle?.result).toEqual(simulateExpedition(expeditionOf(cast, state.journey!)));
    // With nothing taken the same journey is lost, so the victory is the loadout's.
    expect(simulateExpedition(expeditionOf(cast, { ...state.journey!, loadout: [] })).outcome).toBe('defeat');
    expect(reopen(store)).toEqual({ state: { ...finished, mode: initialState.mode }, rejected: false });
    expect(reopen(store).state).toMatchObject({ battle: { result: { outcome: 'victory' } }, clueIds: ['first-toll'] });
  });

  it('resolves once when the battle is finished twice', () => {
    const { memory, store } = memoryStore();
    const slot = createSaveSlot(cast, store);

    slot.load();
    slot.save(fighting);

    const once = finish(slot, fighting, LATER);
    const saved = memory.text;
    const twice = finish(slot, once, LATER + 1);

    expect(twice).toBe(once);
    expect(memory.text).toBe(saved);
    expect(memory.writes).toBe(2);
    expect(twice.clueIds).toEqual(['rope-burns']);
  });

  // Decided: a claim that could not be stored still plays, so the game works without storage.
  // This holds only while rewards are idempotent, as a clue kept once is. Revisit it when a
  // reward exists that can be counted twice.
  it('claims again with the same outcome and no second reward when the claim could not be stored', () => {
    const { memory, store } = memoryStore();
    const slot = createSaveSlot(cast, store);

    slot.load();
    slot.save(fighting);
    memory.failWrite = true;

    const lost = finish(slot, fighting, LATER);
    const reopened = reopen(store).state;

    // The store still holds the battle as it set out. The journey fixes the outcome, and a clue is kept once.
    expect(reopened).toEqual(resumed(fighting));

    memory.failWrite = false;

    const again = finish(createSaveSlot(cast, store), reopened, LATER + 5);

    expect(again).toMatchObject({ step: 'result', battle: lost.battle, clueIds: lost.clueIds });
  });

  it('is stale only when the store changed behind it', () => {
    const { memory, store } = memoryStore();
    const here = createSaveSlot(cast, store);
    const there = createSaveSlot(cast, store);

    expect(here.stale()).toBe(false);

    here.load();
    there.load();
    here.save(atRoutes);

    expect(here.stale()).toBe(false);
    expect(there.stale()).toBe(true);

    there.load();

    expect(there.stale()).toBe(false);

    // A write of its own that failed leaves the store as this slot knows it.
    memory.failWrite = true;
    here.save(atPreparation);

    expect(here.stale()).toBe(false);
  });

  it('is not stale beside the save of a newer game it left alone', () => {
    const { store } = memoryStore(newerSave);
    const slot = createSaveSlot(cast, store);

    slot.load();

    expect(slot.stale()).toBe(false);

    slot.save(atRoutes);

    expect(slot.stale()).toBe(false);
  });

  it('does not claim again from a tab that missed the claim of another', () => {
    const { memory, store } = memoryStore();
    const here = createSaveSlot(cast, store);
    const there = createSaveSlot(cast, store);

    here.load();
    here.save(fighting);

    // Both tabs show the battle; the other one finishes it first.
    const behind = there.load().state;

    finish(here, fighting, LATER);

    const claimed = memory.text;

    // The page checks before acting, and takes the stored game over instead of acting on its own.
    expect(behind).toEqual(resumed(fighting));
    expect(there.stale()).toBe(true);

    const adopted = there.load().state;
    const after = finish(there, adopted, LATER + 5);

    expect(after).toBe(adopted);
    expect(after).toMatchObject({ step: 'result', journey: { claimedAt: LATER }, clueIds: ['rope-burns'] });
    expect(memory.text).toBe(claimed);
    expect(memory.writes).toBe(2);
  });

  it('does not fight on from a tab that missed the turn another one decided', () => {
    const { memory, store } = memoryStore();
    const here = createSaveSlot(cast, store);
    const there = createSaveSlot(cast, store);

    here.load();
    here.save(fighting);

    const behind = there.load().state;
    const { actorId, targetIds } = turnToChoose(behind)!;

    // This tab takes control and decides the first turn.
    const decided = act(here, reduce(resumed(fighting), { type: 'set-mode', mode: 'manual' }), {
      type: 'decide',
      decision: { actorId, action: 'attack', targetId: targetIds[1] },
      now: LATER,
    });

    expect(decided.journey?.decisions).toHaveLength(1);
    // The other tab still shows that turn as open; it takes the stored battle over instead of deciding it again.
    expect(there.stale()).toBe(true);

    const adopted = there.load().state;

    expect(adopted.journey).toEqual(decided.journey);
    expect(adopted.battle).toEqual(decided.battle);
    expect(isPlaying(adopted)).toBe(false);
    expect(memory.writes).toBe(2);
  });

  it('does not bring back from a stale tab the game another tab erased', () => {
    const { memory, store } = memoryStore();
    const here = createSaveSlot(cast, store);
    const there = createSaveSlot(cast, store);

    here.load();
    here.save(fighting);
    there.load();
    here.save(reduce(fighting, { type: 'start-over' }));

    expect(memory.text).toBeNull();
    expect(there.stale()).toBe(true);

    // The stale tab drops its action and shows the new game; saving that stores nothing.
    const adopted = there.load();

    expect(adopted).toEqual({ state: initialState, rejected: false });
    expect(there.save(adopted.state)).toBe('saved');
    expect(memory.text).toBeNull();
    expect(memory.writes).toBe(1);
  });

  it('erases the journey with the saved game on starting over', () => {
    const { memory, store } = memoryStore();
    const slot = createSaveSlot(cast, store);

    slot.load();
    slot.save(fighting);
    slot.save(reduce(fighting, { type: 'start-over' }));

    expect(memory.text).toBeNull();

    slot.save(fighting);
    slot.save(reduce(finish(slot, fighting, LATER), { type: 'start-over' }));

    expect(memory.text).toBeNull();
    expect(reopen(store)).toEqual({ state: initialState, rejected: false });
  });

  it('drops a saved game whose journey is malformed and starts a new one', () => {
    const text = JSON.stringify({ ...JSON.parse(encode(cast, fighting)), journey: { routeId: 'ash-stair' } });
    const { memory, store } = memoryStore(text);

    expect(createSaveSlot(cast, store).load()).toEqual({ state: initialState, rejected: true });
    expect(memory.text).toBeNull();
  });

  it('takes over the game another tab saved or erased', () => {
    const { memory, store } = memoryStore();
    const here = createSaveSlot(cast, store);
    const there = createSaveSlot(cast, store);

    here.load();
    there.load();
    here.save(atPreparation);

    expect(there.load().state).toEqual(atPreparation);

    // The other tab starts over; this one must not write its old screen back.
    there.save(initialState);

    expect(here.load()).toEqual({ state: initialState, rejected: false });
    expect(here.save(initialState)).toBe('saved');
    expect(memory.text).toBeNull();
  });
});

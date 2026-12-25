import { describe, expect, it } from 'vitest';

import { firstScene, startingParty } from '../content/first-scene';
import { simulateExpedition } from '../expedition';
import { journeyConfig, progress } from '../expedition/journey';
import { initialState, reduce } from '../scene/state';
import type { SceneState } from '../scene/state';

import { SAVE_VERSION, decode, encode } from './codec';
import { createSaveSlot } from './slot';
import type { SaveStore } from './storage';

const cast = { chapter: firstScene, party: startingParty };
const atRoutes = reduce(initialState, { type: 'begin' });
const atPreparation = reduce(atRoutes, { type: 'choose-route', routeId: 'ash-stair' });
const newerSave = JSON.stringify({ version: SAVE_VERSION + 1, chapters: [] });
const SET_OUT = 1_000_000;
const BACK = SET_OUT + journeyConfig.durationMs;
// With this seed the party wins the safe route after the first preparation.
const result = simulateExpedition({ ...cast, routeId: 'ash-stair', preparationId: 'bind-wounds', seed: 2 });
const away = reduce(atPreparation, { type: 'depart', preparationId: 'bind-wounds', seed: 2, now: SET_OUT });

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

/** What the page does with the receive action at `now`: resolve, then save before anything plays. */
function receive(slot: ReturnType<typeof createSaveSlot>, state: SceneState, now: number) {
  const next = reduce(state, { type: 'receive', now, result });

  slot.save(next);

  return next;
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

  it('reopens on the wait with the time that is left, and on the return once it has passed', () => {
    const { store } = memoryStore();
    const slot = createSaveSlot(cast, store);

    slot.load();
    slot.save(away);

    const { state } = reopen(store);

    expect(state).toEqual(away);
    // The remaining time comes from the stored start and the clock of the page that reopens.
    expect(progress(state.journey!, SET_OUT + 600_000)).toMatchObject({
      remainingMs: journeyConfig.durationMs - 600_000,
      done: false,
    });
    expect(progress(state.journey!, BACK + 86_400_000)).toMatchObject({ remainingMs: 0, done: true });
  });

  it('stores the claim before the combat plays, so a reload in between lands on the result', () => {
    const { memory, store } = memoryStore();
    const slot = createSaveSlot(cast, store);

    slot.load();
    slot.save(away);

    const received = receive(slot, away, BACK);

    expect(received).toMatchObject({ step: 'combat', played: 0 });
    expect(JSON.parse(memory.text!)).toMatchObject({
      step: 'result',
      journey: { claimedAt: BACK },
      clueIds: ['rope-burns'],
    });

    // Reloading now, halfway through the playback or after it reopens on the same result.
    const halfway = reduce(received, { type: 'advance' });
    const finished = reduce(received, { type: 'skip' });

    expect(halfway.step).toBe('combat');

    for (const state of [received, halfway, finished]) {
      slot.save(state);

      const reopened = reopen(store);

      expect(reopened).toEqual({ state: finished, rejected: false });
      // The reopened game has nothing left to resolve.
      expect(reduce(reopened.state, { type: 'receive', now: BACK + 1, result })).toBe(reopened.state);
    }

    // The playback itself writes nothing more: the first save already told its end.
    expect(memory.writes).toBe(2);
  });

  it('resolves once when the receive action is activated twice', () => {
    const { memory, store } = memoryStore();
    const slot = createSaveSlot(cast, store);

    slot.load();
    slot.save(away);

    const once = receive(slot, away, BACK);
    const saved = memory.text;
    const twice = receive(slot, once, BACK + 1);

    expect(twice).toBe(once);
    expect(memory.text).toBe(saved);
    expect(memory.writes).toBe(2);
    expect(reduce(twice, { type: 'skip' }).clueIds).toEqual(['rope-burns']);
  });

  it('claims again with the same outcome when the claim could not be stored', () => {
    const { memory, store } = memoryStore();
    const slot = createSaveSlot(cast, store);

    slot.load();
    slot.save(away);
    memory.failWrite = true;

    const lost = reduce(receive(slot, away, BACK), { type: 'skip' });
    const reopened = reopen(store).state;

    // The store still holds the wait. The journey fixes the outcome, and a clue is kept once.
    expect(reopened).toEqual(away);

    memory.failWrite = false;

    const again = reduce(receive(createSaveSlot(cast, store), reopened, BACK + 5), { type: 'skip' });

    expect(again).toMatchObject({ step: 'result', result: lost.result, clueIds: lost.clueIds });
  });

  it('erases the journey with the saved game on starting over', () => {
    const { memory, store } = memoryStore();
    const slot = createSaveSlot(cast, store);

    slot.load();
    slot.save(away);
    slot.save(reduce(away, { type: 'start-over' }));

    expect(memory.text).toBeNull();

    slot.save(away);
    slot.save(reduce(reduce(receive(slot, away, BACK), { type: 'skip' }), { type: 'start-over' }));

    expect(memory.text).toBeNull();
    expect(reopen(store)).toEqual({ state: initialState, rejected: false });
  });

  it('drops a saved game whose journey is malformed and starts a new one', () => {
    const text = JSON.stringify({ ...JSON.parse(encode(cast, away)), journey: { routeId: 'ash-stair' } });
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

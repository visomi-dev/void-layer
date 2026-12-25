import { describe, expect, it } from 'vitest';

import { firstScene, startingParty } from '../content/first-scene';
import { initialState, reduce } from '../scene/state';

import { SAVE_VERSION, decode } from './codec';
import { createSaveSlot } from './slot';
import type { SaveStore } from './storage';

const cast = { chapter: firstScene, party: startingParty };
const atRoutes = reduce(initialState, { type: 'begin' });
const atPreparation = reduce(atRoutes, { type: 'choose-route', routeId: 'ash-stair' });
const newerSave = JSON.stringify({ version: SAVE_VERSION + 1, chapters: [] });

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

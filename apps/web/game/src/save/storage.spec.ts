import { describe, expect, it } from 'vitest';

import { SAVE_KEY, createSaveStore } from './storage';
import type { SaveStorage } from './storage';

function memoryStorage(): SaveStorage & { readonly items: Map<string, string> } {
  const items = new Map<string, string>();

  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
  };
}

function failing(): never {
  throw new Error('storage failure');
}

describe('save store', () => {
  it('reads, writes and clears one namespaced key', () => {
    const storage = memoryStorage();
    const store = createSaveStore(() => storage);

    expect(SAVE_KEY).toBe('void-layer:save');
    expect(store.read()).toBeNull();

    expect(store.write('saved')).toBe(true);

    expect([...storage.items]).toEqual([[SAVE_KEY, 'saved']]);
    expect(store.read()).toBe('saved');

    expect(store.clear()).toBe(true);

    expect(storage.items.size).toBe(0);
    expect(store.read()).toBeNull();
  });

  it.each([
    ['is missing', () => undefined],
    ['cannot be opened', failing],
    ['fails on every call', () => ({ getItem: failing, setItem: failing, removeItem: failing })],
  ])('reports that nothing was saved or erased when the storage %s', (_name, open) => {
    const store = createSaveStore(open);

    expect(store.read()).toBeNull();
    expect(store.write('saved')).toBe(false);
    expect(store.clear()).toBe(false);
  });

  it('keeps reading when writing fails because the storage is full', () => {
    const storage = memoryStorage();
    const store = createSaveStore(() => ({ ...storage, setItem: failing }));

    storage.items.set(SAVE_KEY, 'older');

    expect(store.write('newer')).toBe(false);
    expect(store.read()).toBe('older');
  });
});

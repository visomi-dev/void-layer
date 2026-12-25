// The one saved game of this page: what is in the store, and what was last put there.
// Storage can fail at any time, so nothing counts as saved until the store confirms it.

import { initialState } from '../scene/state';
import type { Cast, SceneState } from '../scene/state';

import { decode, encode } from './codec';
import type { SaveStore } from './storage';

export type Loaded = {
  readonly state: SceneState;
  /** There was a saved game and it could not be used, so `state` is a new game. */
  readonly rejected: boolean;
};

/** `not-erased`: the game was started over, but the saved one is still on the device. */
export type SaveOutcome = 'not-erased' | 'not-saved' | 'saved';

export type SaveSlot = {
  /** Reads the store again. Used on startup and when another tab changed the saved game. */
  readonly load: () => Loaded;
  /** Stores the durable progress when it changed. A failed attempt is made again on the next call. */
  readonly save: (state: SceneState) => SaveOutcome;
  /**
   * Whether the store no longer holds what this slot last read or wrote: another tab saved
   * or erased the game. The caller then loads again instead of saving over it.
   *
   * The storage has no compare-and-swap, so a change between this check and the write that
   * follows is still overwritten. The check narrows that window; it does not close it.
   */
  readonly stale: () => boolean;
};

/** A game with nothing to remember is not stored at all. */
function isNewGame({ step, clueIds }: SceneState) {
  return step === 'intro' && clueIds.length === 0;
}

export function createSaveSlot(cast: Cast, store: SaveStore): SaveSlot {
  /** The text the store is known to hold for this game; `null` when it holds nothing of it. */
  let stored: string | null = null;
  /** The text the store held when it was last read or written, whichever game it is of. */
  let seen: string | null = null;

  function load(): Loaded {
    const text = store.read();

    stored = text;
    seen = text;

    if (text === null) {
      return { state: initialState, rejected: false };
    }

    const loaded = decode(cast, text);

    if (loaded.ok) {
      return { state: loaded.state, rejected: false };
    }

    if (loaded.reason === 'unsupported-version') {
      // Most likely written by a newer game in another tab or before a rollback. It stays
      // where it is, and is only replaced once this game has progress of its own to save.
      stored = null;
    } else if (store.clear()) {
      stored = null;
      seen = null;
    }

    return { state: initialState, rejected: true };
  }

  function save(state: SceneState): SaveOutcome {
    const text = isNewGame(state) ? null : encode(cast, state);

    if (text === stored) {
      return 'saved';
    }

    if (text !== null) {
      if (!store.write(text)) {
        return 'not-saved';
      }

      stored = text;
      seen = text;

      return 'saved';
    }

    if (store.clear()) {
      stored = null;
      seen = null;

      return 'saved';
    }

    // The old game could not be removed; overwriting it with a new game erases it as well.
    const empty = encode(cast, initialState);

    if (!store.write(empty)) {
      return 'not-erased';
    }

    stored = empty;
    seen = empty;

    return 'saved';
  }

  return { load, save, stale: () => store.read() !== seen };
}

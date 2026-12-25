// The saved game on this device. Storage can be missing, disabled or full (private mode,
// blocked site data, quota); none of that may break the game, which then plays unsaved.

/** Namespaced and versionless: the version lives inside the saved text. */
export const SAVE_KEY = 'void-layer:save';

export type SaveStorage = Pick<Storage, 'getItem' | 'removeItem' | 'setItem'>;

export type SaveStore = {
  /** The saved text, or `null` when there is none or it cannot be read. */
  readonly read: () => string | null;
  readonly write: (text: string) => void;
  readonly clear: () => void;
};

/**
 * `open` is called on every use and may throw or return nothing: reading the
 * `localStorage` property itself fails where site data is blocked.
 */
export function createSaveStore(open: () => SaveStorage | undefined): SaveStore {
  function attempt<Value>(use: (storage: SaveStorage) => Value): Value | null {
    try {
      const storage = open();

      return storage ? use(storage) : null;
    } catch {
      return null;
    }
  }

  return {
    read: () => attempt((storage) => storage.getItem(SAVE_KEY)),
    write: (text) => void attempt((storage) => storage.setItem(SAVE_KEY, text)),
    clear: () => void attempt((storage) => storage.removeItem(SAVE_KEY)),
  };
}

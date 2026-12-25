// The saved game on this device. Storage can be missing, disabled or full (private mode,
// blocked site data, quota); none of that may break the game, which then plays unsaved.

/** Namespaced and versionless: the version lives inside the saved text. */
export const SAVE_KEY = 'void-layer:save';

export type SaveStorage = Pick<Storage, 'getItem' | 'removeItem' | 'setItem'>;

export type SaveStore = {
  /** The saved text, or `null` when there is none or it cannot be read. */
  readonly read: () => string | null;
  /** `false` when the text could not be stored; whatever was saved before is still there. */
  readonly write: (text: string) => boolean;
  /** `false` when the saved text could not be removed. */
  readonly clear: () => boolean;
};

/**
 * `open` is called on every use and may throw or return nothing: reading the
 * `localStorage` property itself fails where site data is blocked.
 */
export function createSaveStore(open: () => SaveStorage | undefined): SaveStore {
  function attempt<Value>(use: (storage: SaveStorage) => Value, failed: Value): Value {
    try {
      const storage = open();

      return storage ? use(storage) : failed;
    } catch {
      return failed;
    }
  }

  function change(use: (storage: SaveStorage) => void): boolean {
    return attempt((storage) => {
      use(storage);

      return true;
    }, false);
  }

  return {
    read: () => attempt<string | null>((storage) => storage.getItem(SAVE_KEY), null),
    write: (text) => change((storage) => storage.setItem(SAVE_KEY, text)),
    clear: () => change((storage) => storage.removeItem(SAVE_KEY)),
  };
}

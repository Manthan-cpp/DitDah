/**
 * Optional bring-your-own Gemini key, for anyone running the project locally or without the
 * relay. It lives only in this browser's localStorage under its own key. It is not part of the
 * session, is never synced to another tab, and is sent only to Google's API. Never log it.
 */
export const BYOK_STORAGE_KEY = 'ditdah.byok';

type KeyValue = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface ByokStore {
  get(): string | null;
  /** False when the text does not look like an API key. */
  set(key: string): boolean;
  clear(): void;
  /** The last four characters, for showing that a key is saved. */
  hint(): string | null;
}

const KEY_PATTERN = /^[A-Za-z0-9_-]{20,200}$/;

export function createByokStore(storage: KeyValue | null): ByokStore {
  let memory: string | null = null;
  const read = (): string | null => {
    try {
      const v = storage?.getItem(BYOK_STORAGE_KEY) ?? memory;
      return v && KEY_PATTERN.test(v) ? v : null;
    } catch {
      return memory;
    }
  };
  return {
    get: read,
    set(key) {
      const k = key.trim();
      if (!KEY_PATTERN.test(k)) return false;
      memory = k;
      try {
        storage?.setItem(BYOK_STORAGE_KEY, k);
      } catch {
        // Kept in memory for this session only.
      }
      return true;
    },
    clear() {
      memory = null;
      try {
        storage?.removeItem(BYOK_STORAGE_KEY);
      } catch {
        // Nothing stored.
      }
    },
    hint() {
      const k = read();
      return k ? k.slice(-4) : null;
    },
  };
}

import {
  initialSession,
  isSharedAction,
  parseSession,
  type Role,
  reduce,
  type SessionAction,
  type SessionState,
  sanitizeRemoteAction,
  serializeSession,
  type Turn,
} from '../../core/session';

/**
 * Local-first session store: the reducer from core, plus persistence and optional sync.
 *
 * - Persists the validated state to localStorage (debounced), under a schema-versioned key.
 *   Stored data is untrusted: it is rebuilt through the core validators on load.
 * - Mirrors conversation actions to another tab or device through a SessionSync (no server).
 * - Replaces the earlier profile-only store; a legacy profile is migrated on first load.
 */

export const SESSION_KEY = 'ditdah.session';
export const LEGACY_PROFILE_KEY = 'ditdah.profile';

type KeyValue = Pick<Storage, 'getItem' | 'setItem'>;

/** Carries conversation actions between tabs. Implemented over BroadcastChannel. */
export interface SessionSync {
  post(action: SessionAction): void;
  onMessage(listener: (raw: unknown) => void): () => void;
  close(): void;
}

export type Origin = 'local' | 'remote';
export type SessionListener = (state: SessionState, action: SessionAction, origin: Origin) => void;

export interface SessionStore {
  getState(): SessionState;
  dispatch(action: SessionAction): void;
  /** Called after every change, with the action that caused it and where it came from. */
  subscribe(listener: SessionListener): () => void;
  /** A new turn with a fresh id and wall-clock time (display only). */
  makeTurn(role: Role, text: string, extra?: { confidence?: number; tapsSaved?: number }): Turn;
  /** Write to storage now (page hide, tests). */
  flush(): void;
  dispose(): void;
}

export interface SessionStoreOptions {
  /** localStorage by default; null keeps everything in memory. */
  storage?: KeyValue | null;
  sync?: SessionSync | null;
  /** Wall-clock ms for turn timestamps. Display only; timing uses performance.now (Law 3). */
  wallNow?: () => number;
  newId?: () => string;
  setTimer?: (cb: () => void, ms: number) => number;
  clearTimer?: (id: number) => void;
  persistDelayMs?: number;
}

/** localStorage when it exists and works (it can throw in private modes), otherwise null. */
export function deviceStorage(): Storage | null {
  try {
    const s = globalThis.localStorage;
    const probe = `${SESSION_KEY}.probe`;
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}

let idCounter = 0;
function defaultId(): string {
  const c = globalThis.crypto;
  if (typeof c?.randomUUID === 'function') return c.randomUUID();
  idCounter += 1;
  return `${Date.now().toString(36)}-${idCounter}-${Math.random().toString(36).slice(2, 8)}`;
}

function load(storage: KeyValue | null): SessionState {
  const fresh = initialSession();
  if (!storage) return fresh;
  try {
    const raw = storage.getItem(SESSION_KEY);
    if (raw) {
      const parsed = parseSession(JSON.parse(raw));
      if (parsed) return { ...parsed, connectivity: fresh.connectivity };
    }
    const legacy = storage.getItem(LEGACY_PROFILE_KEY);
    if (legacy) {
      const l: unknown = JSON.parse(legacy);
      if (typeof l === 'object' && l !== null) {
        const o = l as Record<string, unknown>;
        return reduce(fresh, {
          type: 'profile/set',
          patch: {
            ...(typeof o.unitMs === 'number' ? { unitMs: o.unitMs } : {}),
            ...(typeof o.calibrated === 'boolean' ? { calibrated: o.calibrated } : {}),
          },
        });
      }
    }
  } catch {
    // Unreadable storage: start fresh.
  }
  return fresh;
}

export function createSessionStore(options: SessionStoreOptions = {}): SessionStore {
  const storage = options.storage === undefined ? deviceStorage() : options.storage;
  const sync = options.sync ?? null;
  const wallNow = options.wallNow ?? (() => Date.now());
  const newId = options.newId ?? defaultId;
  const setTimer =
    options.setTimer ?? ((cb, ms) => globalThis.setTimeout(cb, ms) as unknown as number);
  const clearTimer = options.clearTimer ?? ((id) => globalThis.clearTimeout(id));
  const delay = options.persistDelayMs ?? 250;

  let state = load(storage);
  const listeners = new Set<SessionListener>();
  let timer: number | null = null;

  const persist = (): void => {
    if (timer !== null) clearTimer(timer);
    timer = null;
    try {
      storage?.setItem(SESSION_KEY, serializeSession(state));
    } catch {
      // Storage full or blocked: the in-memory state still works for this session.
    }
  };
  const schedulePersist = (): void => {
    if (!storage || timer !== null) return;
    timer = setTimer(persist, delay);
  };

  const apply = (action: SessionAction, origin: Origin): void => {
    const next = reduce(state, action);
    if (next === state) return; // nothing changed: no effects, no echo
    state = next;
    schedulePersist();
    if (origin === 'local' && sync && isSharedAction(action)) sync.post(action);
    for (const l of [...listeners]) {
      try {
        l(state, action, origin);
      } catch {
        // A failing listener (a view mid-teardown) must not stop the others.
      }
    }
  };

  const stopSync = sync?.onMessage((raw) => {
    const action = sanitizeRemoteAction(raw);
    if (action) apply(action, 'remote');
  });

  return {
    getState: () => state,
    dispatch: (action) => apply(action, 'local'),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    makeTurn(role, text, extra = {}) {
      return { id: newId(), role, text, timestamp: wallNow(), ...extra };
    },
    flush: persist,
    dispose() {
      persist();
      stopSync?.();
      sync?.close();
      listeners.clear();
    },
  };
}

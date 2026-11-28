import { describe, expect, it, vi } from 'vitest';
import { MAX_TURNS, type SessionAction } from '../../core/session';
import {
  createSessionStore,
  LEGACY_PROFILE_KEY,
  SESSION_KEY,
  type SessionStore,
  type SessionSync,
} from './session-store';

const memory = () => {
  const m = new Map<string, string>();
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
};
const noTimers = { setTimer: () => 1, clearTimer: () => {} };
let n = 0;
const make = (o: Parameters<typeof createSessionStore>[0] = {}): SessionStore =>
  createSessionStore({ wallNow: () => 1000, newId: () => `id${++n}`, ...noTimers, ...o });

/** Two stores joined like two tabs. */
function pair() {
  const a: Array<(raw: unknown) => void> = [];
  const b: Array<(raw: unknown) => void> = [];
  const mk = (mine: typeof a, theirs: typeof b): SessionSync => ({
    post: (action) => {
      for (const l of theirs) l(JSON.parse(JSON.stringify(action)));
    },
    onMessage: (l) => {
      mine.push(l);
      return () => mine.splice(mine.indexOf(l), 1);
    },
    close: () => {},
  });
  return { syncA: mk(a, b), syncB: mk(b, a) };
}

describe('session store', () => {
  it('starts from defaults and persists changes (debounced, then on flush)', () => {
    const s = memory();
    const timers: Array<() => void> = [];
    const store = make({ storage: s, setTimer: (cb) => timers.push(cb), clearTimer: () => {} });
    store.dispatch({ type: 'profile/set', patch: { unitMs: 210, calibrated: true } });
    expect(s.m.has(SESSION_KEY)).toBe(false); // not written yet
    expect(timers).toHaveLength(1);
    timers[0]?.();
    expect(JSON.parse(s.m.get(SESSION_KEY) ?? '{}').profile).toMatchObject({
      unitMs: 210,
      calibrated: true,
    });
    store.dispatch({ type: 'draft/tap', count: 2 });
    store.flush();
    expect(JSON.parse(s.m.get(SESSION_KEY) ?? '{}').draft.taps).toBe(2);
  });

  it('survives a reload: turns, draft, profile come back; connectivity does not', () => {
    const s = memory();
    const a = make({ storage: s });
    a.dispatch({ type: 'turn/commit', turn: a.makeTurn('sender', 'I NEED WATER') });
    a.dispatch({
      type: 'draft/words',
      words: [{ text: 'HI', confidence: 1, lowConfidence: false }],
    });
    a.dispatch({ type: 'connectivity/set', patch: { online: false } });
    a.flush();
    const b = make({ storage: s });
    expect(b.getState().turns.map((t) => t.text)).toEqual(['I NEED WATER']);
    expect(b.getState().draft.words.map((w) => w.text)).toEqual(['HI']);
    expect(b.getState().connectivity.online).toBe(true);
  });

  it('treats stored data as untrusted and repairs or ignores it', () => {
    const s = memory();
    s.m.set(SESSION_KEY, 'not json');
    expect(make({ storage: s }).getState().turns).toEqual([]);
    s.m.set(SESSION_KEY, JSON.stringify({ schemaVersion: 7, turns: [{ id: 'x' }] }));
    expect(make({ storage: s }).getState().turns).toEqual([]);
    const big = Array.from({ length: 500 }, (_, i) => ({
      id: `t${i}`,
      role: 'sender',
      text: `M${i}`,
      timestamp: i,
    }));
    s.m.set(SESSION_KEY, JSON.stringify({ schemaVersion: 1, turns: big }));
    expect(make({ storage: s }).getState().turns).toHaveLength(MAX_TURNS);
  });

  it('migrates the earlier profile-only record on first load', () => {
    const s = memory();
    s.m.set(
      LEGACY_PROFILE_KEY,
      JSON.stringify({ schemaVersion: 1, unitMs: 240, calibrated: true }),
    );
    const p = make({ storage: s }).getState().profile;
    expect(p).toMatchObject({ unitMs: 240, calibrated: true, outputUnitMs: 275 });
  });

  it('works in memory when storage is missing or throws', () => {
    const mem = make({ storage: null });
    mem.dispatch({ type: 'profile/set', patch: { unitMs: 180 } });
    mem.flush();
    expect(mem.getState().profile.unitMs).toBe(180);
    const broken = make({
      storage: {
        getItem: () => {
          throw new Error('blocked');
        },
        setItem: () => {
          throw new Error('blocked');
        },
      },
    });
    broken.dispatch({ type: 'draft/tap' });
    expect(() => broken.flush()).not.toThrow();
    expect(broken.getState().draft.taps).toBe(1);
  });

  it('notifies once per real change, with the action and origin, and isolates failing listeners', () => {
    const store = make({ storage: null });
    const seen: string[] = [];
    store.subscribe(() => {
      throw new Error('bad view');
    });
    store.subscribe((_s, a, o) => seen.push(`${a.type}:${o}`));
    store.dispatch({ type: 'draft/tap' });
    store.dispatch({ type: 'draft/clear' });
    store.dispatch({ type: 'draft/clear' }); // no change: no notification
    expect(seen).toEqual(['draft/tap:local', 'draft/clear:local']);
  });

  it('makeTurn gives fresh ids and the injected wall time', () => {
    const store = make({ storage: null });
    const t1 = store.makeTurn('partner', 'HI', { tapsSaved: 3 });
    const t2 = store.makeTurn('partner', 'HI');
    expect(t1.id).not.toBe(t2.id);
    expect(t1).toMatchObject({ role: 'partner', text: 'HI', timestamp: 1000, tapsSaved: 3 });
  });
});

describe('two stores kept in step', () => {
  it('mirrors conversation actions both ways, never echoes, and keeps settings separate', () => {
    const { syncA, syncB } = pair();
    const a = make({ storage: null, sync: syncA });
    const b = make({ storage: null, sync: syncB });
    const bSeen: string[] = [];
    b.subscribe((_s, act, origin) => bSeen.push(`${act.type}:${origin}`));

    a.dispatch({ type: 'draft/tap', count: 3 });
    a.dispatch({
      type: 'draft/words',
      words: [{ text: 'WATER', confidence: 0.4, lowConfidence: true }],
    });
    expect(b.getState().draft).toEqual(a.getState().draft);
    expect(b.getState().draft.words[0]?.lowConfidence).toBe(true);

    const reply = b.makeTurn('partner', 'YES COMING');
    b.dispatch({ type: 'turn/commit', turn: reply });
    expect(a.getState().turns.map((t) => t.text)).toEqual(['YES COMING']);
    expect(bSeen).toEqual(['draft/tap:remote', 'draft/words:remote', 'turn/commit:local']);

    a.dispatch({ type: 'profile/set', patch: { unitMs: 300 } });
    a.dispatch({ type: 'prefs/set', patch: { predictionEnabled: true } });
    expect(b.getState().profile.unitMs).toBe(150);
    expect(b.getState().prefs.predictionEnabled).toBe(false);
  });

  it('ignores malformed or unknown remote messages', () => {
    const listeners: Array<(raw: unknown) => void> = [];
    const sync: SessionSync = {
      post: () => {},
      onMessage: (l) => (listeners.push(l), () => {}),
      close: () => {},
    };
    const store = make({ storage: null, sync });
    for (const junk of [
      null,
      5,
      'x',
      { type: 'session/replace', state: {} },
      { type: 'profile/set', patch: { unitMs: 1 } },
      { type: 'turn/commit', turn: {} },
    ]) {
      listeners[0]?.(junk);
    }
    expect(store.getState()).toEqual(make({ storage: null }).getState());
  });

  it('posts only shared actions', () => {
    const post = vi.fn<(a: SessionAction) => void>();
    const store = make({
      storage: null,
      sync: { post, onMessage: () => () => {}, close: () => {} },
    });
    store.dispatch({ type: 'profile/set', patch: { unitMs: 200 } });
    store.dispatch({ type: 'draft/tap' });
    expect(post.mock.calls.map((c) => c[0].type)).toEqual(['draft/tap']);
  });
});

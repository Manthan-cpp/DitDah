import { describe, expect, it, vi } from 'vitest';
import { buildPredictionInput, Law1Violation, type PredictionInput } from '../../core/predict';
import { BYOK_STORAGE_KEY, createByokStore } from './byok';
import { PredictionError } from './errors';
import { createPredictor, type PredictorState } from './predictor';
import {
  createByokTransport,
  createRelayTransport,
  createTransport,
  GEMINI_ENDPOINT,
} from './transports';

const KEY = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-';
const input: PredictionInput = buildPredictionInput('I N W', [
  { role: 'partner', text: 'NEED SOMETHING' },
]);
const ctl = () => new AbortController().signal;
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const gemini = (list: string[]) => ({
  candidates: [{ content: { parts: [{ text: JSON.stringify({ suggestions: list }) }] } }],
});

const mem = () => {
  const m = new Map<string, string>();
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
};

describe('bring-your-own key', () => {
  it('stores a plausible key only in its own localStorage entry, and can remove it', () => {
    const s = mem();
    const b = createByokStore(s);
    expect(b.set('short')).toBe(false);
    expect(b.set('has spaces in it and is long enough!!')).toBe(false);
    expect(b.set(`  ${KEY}  `)).toBe(true);
    expect(s.m.get(BYOK_STORAGE_KEY)).toBe(KEY);
    expect([...s.m.keys()]).toEqual([BYOK_STORAGE_KEY]);
    expect(b.hint()).toBe(KEY.slice(-4));
    b.clear();
    expect(b.get()).toBeNull();
    expect(s.m.size).toBe(0);
  });

  it('works in memory when storage fails', () => {
    const b = createByokStore({
      getItem: () => {
        throw new Error('x');
      },
      setItem: () => {
        throw new Error('x');
      },
      removeItem: () => {
        throw new Error('x');
      },
    });
    expect(b.set(KEY)).toBe(true);
    expect(b.get()).toBe(KEY);
  });
});

describe('transports send decoded text only', () => {
  it('the relay body is exactly the guarded input', async () => {
    const fetchFn = vi.fn(async () => reply({ suggestions: ['i need water'] }));
    const out = await createRelayTransport(fetchFn)(input, ctl());
    expect(out).toEqual(['I NEED WATER']);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/predict');
    expect(JSON.parse(init.body as string)).toEqual({
      utterance: 'I N W',
      turns: [{ role: 'partner', text: 'NEED SOMETHING' }],
    });
  });

  it('the direct request carries the key in a header (not the URL) and only text in the body', async () => {
    const b = createByokStore(mem());
    b.set(KEY);
    const fetchFn = vi.fn(async () => reply(gemini(['I need water'])));
    expect(await createByokTransport(b, fetchFn)(input, ctl())).toEqual(['I NEED WATER']);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url.startsWith(GEMINI_ENDPOINT)).toBe(true);
    expect(url).not.toContain(KEY);
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe(KEY);
    expect(init.body as string).not.toMatch(/timestamp|duration|unitMs|gap/i);
  });

  it('both refuse input that is not exactly decoded text, before any request', async () => {
    const bad = { ...input, durations: [120, 300] } as unknown as PredictionInput;
    const b = createByokStore(mem());
    b.set(KEY);
    const fetchFn = vi.fn(async () => reply({}));
    await expect(createRelayTransport(fetchFn)(bad, ctl())).rejects.toBeInstanceOf(Law1Violation);
    await expect(createByokTransport(b, fetchFn)(bad, ctl())).rejects.toBeInstanceOf(Law1Violation);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('uses the relay without a saved key and the key when there is one', async () => {
    const calls: string[] = [];
    const fetchFn = vi.fn(
      async (u: string) => (
        calls.push(u), reply(u.startsWith('/') ? { suggestions: ['a b'] } : gemini(['c d']))
      ),
    );
    const b = createByokStore(mem());
    const t = createTransport(b, fetchFn);
    await t(input, ctl());
    b.set(KEY);
    await t(input, ctl());
    expect(calls[0]).toBe('/api/predict');
    expect(calls[1]?.startsWith(GEMINI_ENDPOINT)).toBe(true);
  });

  it.each([
    [404, 'not-configured'],
    [503, 'not-configured'],
    [429, 'rate-limited'],
    [400, 'invalid'],
    [500, 'upstream'],
  ])('relay status %i becomes %s', async (status, kind) => {
    await expect(
      createRelayTransport(async () => reply({}, status))(input, ctl()),
    ).rejects.toMatchObject({ kind });
  });

  it('a network failure is offline; an abort is aborted; a rejected key is not-configured', async () => {
    await expect(
      createRelayTransport(async () => {
        throw new TypeError('network');
      })(input, ctl()),
    ).rejects.toMatchObject({ kind: 'offline' });
    await expect(
      createRelayTransport(async () => {
        throw new DOMException('x', 'AbortError');
      })(input, ctl()),
    ).rejects.toMatchObject({ kind: 'aborted' });
    const b = createByokStore(mem());
    b.set(KEY);
    await expect(
      createByokTransport(b, async () => reply({}, 403))(input, ctl()),
    ).rejects.toMatchObject({ kind: 'not-configured' });
    await expect(
      createByokTransport(createByokStore(null), async () => reply({}))(input, ctl()),
    ).rejects.toMatchObject({ kind: 'not-configured' });
  });
});

describe('predictor', () => {
  function rig(
    over: {
      online?: boolean;
      transport?: (i: PredictionInput, s: AbortSignal) => Promise<string[]>;
    } = {},
  ) {
    const timers: Array<{ cb: () => void; ms: number; live: boolean }> = [];
    const states: PredictorState[] = [];
    const seen: AbortSignal[] = [];
    const transport = over.transport ?? (async (_i, s) => (seen.push(s), ['I NEED WATER']));
    let online = over.online ?? true;
    const p = createPredictor({
      transport: (i, s) => (seen.push(s), transport(i, s)),
      isOnline: () => online,
      setTimer: (cb, ms) => (timers.push({ cb, ms, live: true }), timers.length),
      clearTimer: (id) => void (timers[id - 1] && (timers[id - 1]!.live = false)),
    });
    p.subscribe((s) => states.push(s));
    const fire = (ms?: number) =>
      timers
        .filter((t) => t.live && (ms === undefined || t.ms === ms))
        .forEach((t) => ((t.live = false), t.cb()));
    return { p, states, timers, seen, fire, setOnline: (v: boolean) => (online = v) };
  }
  const flush = () => new Promise((r) => setTimeout(r, 0));

  it('waits 400 ms, asks once, and shows the suggestions (never blocking)', async () => {
    const r = rig();
    r.p.request(input);
    expect(r.p.state.kind).toBe('idle');
    expect(r.timers[0]?.ms).toBe(400);
    r.fire(400);
    expect(r.p.state.kind).toBe('loading');
    await flush();
    expect(r.p.state).toEqual({ kind: 'ready', suggestions: ['I NEED WATER'] });
  });

  it('skips fewer than two characters', () => {
    const r = rig();
    r.p.request({ utterance: 'I', turns: [] });
    expect(r.timers).toHaveLength(0);
    expect(r.p.state.kind).toBe('idle');
  });

  it('restarts the wait on each new trigger, and a newer request aborts the one in flight', async () => {
    const r = rig({ transport: () => new Promise(() => {}) });
    r.p.request(input);
    r.p.request({ ...input, utterance: 'I NE W' });
    expect(r.timers.filter((t) => t.live && t.ms === 400)).toHaveLength(1);
    r.fire(400);
    const first = r.seen[0];
    r.p.request({ ...input, utterance: 'I NEED W' });
    expect(first?.aborted).toBe(true);
  });

  it('ignores an answer that arrives after a newer request', async () => {
    let resolveFirst: (v: string[]) => void = () => {};
    let n = 0;
    const r = rig({
      transport: () =>
        n++ === 0
          ? new Promise<string[]>((res) => (resolveFirst = res))
          : Promise.resolve(['NEWER']),
    });
    r.p.request(input);
    r.fire(400);
    r.p.request({ ...input, utterance: 'I NE W' });
    r.fire(400);
    await flush();
    resolveFirst(['STALE']);
    await flush();
    expect(r.p.state).toEqual({ kind: 'ready', suggestions: ['NEWER'] });
  });

  it('gives up after 2500 ms and says so', async () => {
    const r = rig({
      transport: (_i, s) =>
        new Promise((_res, rej) =>
          s.addEventListener('abort', () => rej(new PredictionError('aborted'))),
        ),
    });
    r.p.request(input);
    r.fire(400);
    expect(r.timers.some((t) => t.ms === 2500)).toBe(true);
    r.fire(2500);
    await flush();
    expect(r.p.state).toEqual({ kind: 'unavailable', reason: 'timeout' });
  });

  it('offline: no request is made, and it recovers when asked again online', async () => {
    const r = rig({ online: false });
    r.p.request(input);
    expect(r.p.state.kind).toBe('offline');
    expect(r.seen).toHaveLength(0);
    r.setOnline(true);
    r.p.request(input);
    r.fire(400);
    await flush();
    expect(r.p.state.kind).toBe('ready');
  });

  it('a missing relay or key is a quiet state, not an error', async () => {
    const r = rig({
      transport: async () => {
        throw new PredictionError('not-configured');
      },
    });
    r.p.request(input);
    r.fire(400);
    await flush();
    expect(r.p.state).toEqual({ kind: 'unavailable', reason: 'not-configured' });
  });

  it('a network failure reads as offline; an empty answer as none; null cancels', async () => {
    const down = rig({
      transport: async () => {
        throw new PredictionError('offline');
      },
    });
    down.p.request(input);
    down.fire(400);
    await flush();
    expect(down.p.state.kind).toBe('offline');
    const none = rig({ transport: async () => [] });
    none.p.request(input);
    none.fire(400);
    await flush();
    expect(none.p.state.kind).toBe('none');
    none.p.request(null);
    expect(none.p.state.kind).toBe('idle');
  });

  it('refuses input that breaks Law 1', () => {
    const r = rig();
    expect(() =>
      r.p.request({ utterance: 'HI THERE', turns: [], timestamp: 5 } as unknown as PredictionInput),
    ).toThrow(Law1Violation);
  });
});

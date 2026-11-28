import { describe, expect, it } from 'vitest';
import {
  type ChannelLike,
  createBroadcastSync,
  SYNC_CHANNEL_NAME,
  talkRoleFromSearch,
} from './broadcast-sync';

/** A tiny in-memory BroadcastChannel hub. */
function hub() {
  const channels = new Set<FakeChannel>();
  class FakeChannel implements ChannelLike {
    handlers = new Set<(e: { data: unknown }) => void>();
    constructor(public name: string) {
      channels.add(this);
    }
    postMessage(message: unknown) {
      for (const c of channels)
        if (c !== this && c.name === this.name)
          for (const h of c.handlers) h({ data: structuredClone(message) });
    }
    addEventListener(_t: 'message', l: (e: { data: unknown }) => void) {
      this.handlers.add(l);
    }
    removeEventListener(_t: 'message', l: (e: { data: unknown }) => void) {
      this.handlers.delete(l);
    }
    close() {
      channels.delete(this);
    }
  }
  return { factory: (name: string) => new FakeChannel(name), channels };
}

describe('broadcast sync', () => {
  it('delivers actions between two instances and not to itself', () => {
    const h = hub();
    const a = createBroadcastSync(h.factory, 'A');
    const b = createBroadcastSync(h.factory, 'B');
    const gotA: unknown[] = [];
    const gotB: unknown[] = [];
    a?.onMessage((m) => gotA.push(m));
    b?.onMessage((m) => gotB.push(m));
    a?.post({ type: 'draft/clear' });
    expect(gotB).toEqual([{ type: 'draft/clear' }]);
    expect(gotA).toEqual([]);
  });

  it('ignores messages with another envelope, version, or from itself', () => {
    const h = hub();
    const a = createBroadcastSync(h.factory, 'A');
    const got: unknown[] = [];
    a?.onMessage((m) => got.push(m));
    const raw = h.factory(SYNC_CHANNEL_NAME);
    for (const data of [
      null,
      7,
      'x',
      { v: 2, from: 'Z', action: 1 },
      { v: 1, from: 'A', action: 2 },
    ])
      raw.postMessage(data);
    expect(got).toEqual([]);
    raw.postMessage({ v: 1, from: 'Z', action: 'ok' });
    expect(got).toEqual(['ok']);
  });

  it('unsubscribes and closes, and is null where BroadcastChannel is missing or throws', () => {
    const h = hub();
    const a = createBroadcastSync(h.factory, 'A');
    const b = createBroadcastSync(h.factory, 'B');
    const got: unknown[] = [];
    const off = b?.onMessage((m) => got.push(m));
    off?.();
    a?.post({ type: 'draft/clear' });
    expect(got).toEqual([]);
    a?.close();
    expect(h.channels.size).toBe(1);
    expect(createBroadcastSync(null)).toBeNull();
    expect(
      createBroadcastSync(() => {
        throw new Error('no');
      }),
    ).toBeNull();
  });
});

describe('talk role', () => {
  it.each([
    ['?role=sender', 'sender'],
    ['?role=partner', 'partner'],
    ['?role=admin', null],
    ['?debug', null],
    ['', null],
  ])('%j -> %s', (search, role) => {
    expect(talkRoleFromSearch(search)).toBe(role);
  });
});

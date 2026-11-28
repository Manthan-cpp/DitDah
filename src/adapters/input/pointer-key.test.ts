// @vitest-environment happy-dom
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InputEvent } from '../../core/input';
import { attachPressKey, type PressOutcome } from './pointer-key';

const SEED = 20261128;

interface Harness {
  el: HTMLButtonElement;
  events: InputEvent[];
  ends: PressOutcome[];
  starts: number[];
  tick: (ms: number) => void;
  detach: () => void;
}

function setup(opts: { maxPressMs?: number; inputId?: 'key-dot' | 'key-dash' } = {}): Harness {
  const el = document.createElement('button');
  document.body.append(el);
  let t = 1000;
  const events: InputEvent[] = [];
  const ends: PressOutcome[] = [];
  const starts: number[] = [];
  const detach = attachPressKey(el, {
    inputId: opts.inputId ?? 'key-dot',
    publish: (e) => events.push(e),
    now: () => t,
    onPressStart: (n) => starts.push(n),
    onPressEnd: (o) => ends.push(o),
    ...(opts.maxPressMs === undefined ? {} : { maxPressMs: opts.maxPressMs }),
  });
  return { el, events, ends, starts, tick: (ms) => (t += ms), detach };
}

const pointer = (
  el: Element,
  type: string,
  init: { pointerId?: number; button?: number; pointerType?: string; isPrimary?: boolean } = {},
): PointerEvent => {
  const e = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: init.pointerId ?? 1,
    button: init.button ?? 0,
    pointerType: init.pointerType ?? 'touch',
    isPrimary: init.isPrimary ?? true,
  });
  el.dispatchEvent(e);
  return e;
};

const key = (el: Element, type: 'keydown' | 'keyup', k: string, repeat = false): KeyboardEvent => {
  const e = new KeyboardEvent(type, { key: k, repeat, bubbles: true, cancelable: true });
  el.dispatchEvent(e);
  return e;
};

beforeEach(() => {
  document.body.innerHTML = '';
});
afterEach(() => {
  vi.useRealTimers();
});

describe('press-key adapter: pointer', () => {
  it('publishes one event with press-start timestamp and measured duration', () => {
    const h = setup();
    const down = pointer(h.el, 'pointerdown');
    expect(down.defaultPrevented).toBe(true);
    expect(h.starts).toEqual([1000]); // synchronous ack
    h.tick(120);
    pointer(h.el, 'pointerup');
    expect(h.events).toEqual([{ timestamp: 1000, duration: 120, inputId: 'key-dot' }]);
    expect(h.ends[0]?.kind).toBe('released');
  });

  it('clamps zero-length presses to 1 ms', () => {
    const h = setup();
    pointer(h.el, 'pointerdown');
    pointer(h.el, 'pointerup');
    expect(h.events[0]?.duration).toBe(1);
  });

  it('captures the pointer, and tolerates missing or throwing capture', () => {
    const h = setup();
    const capture = vi.fn();
    h.el.setPointerCapture = capture;
    pointer(h.el, 'pointerdown', { pointerId: 7 });
    expect(capture).toHaveBeenCalledWith(7);
    pointer(h.el, 'pointerup', { pointerId: 7 });

    h.el.setPointerCapture = () => {
      throw new Error('nope');
    };
    pointer(h.el, 'pointerdown', { pointerId: 8 });
    pointer(h.el, 'pointerup', { pointerId: 8 });

    (h.el as unknown as { setPointerCapture?: unknown }).setPointerCapture = undefined;
    pointer(h.el, 'pointerdown', { pointerId: 9 });
    pointer(h.el, 'pointerup', { pointerId: 9 });
    expect(h.events).toHaveLength(3);
  });

  it('ignores non-primary mouse buttons', () => {
    const h = setup();
    pointer(h.el, 'pointerdown', { pointerType: 'mouse', button: 2 });
    pointer(h.el, 'pointerup', { pointerType: 'mouse', button: 2 });
    expect(h.starts).toEqual([]);
    expect(h.events).toEqual([]);
  });

  it('ignores a second pointer while one is active, including its up', () => {
    const h = setup();
    pointer(h.el, 'pointerdown', { pointerId: 1 });
    pointer(h.el, 'pointerdown', { pointerId: 2 });
    h.tick(50);
    pointer(h.el, 'pointerup', { pointerId: 2 });
    expect(h.events).toEqual([]);
    h.tick(50);
    pointer(h.el, 'pointerup', { pointerId: 1 });
    expect(h.events).toEqual([{ timestamp: 1000, duration: 100, inputId: 'key-dot' }]);
    expect(h.starts).toHaveLength(1);
  });

  it('click alone produces no event', () => {
    const h = setup();
    h.el.click();
    expect(h.events).toEqual([]);
  });

  it('prevents the long-press context menu', () => {
    const h = setup();
    const e = new Event('contextmenu', { cancelable: true });
    h.el.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
  });

  it.each([
    ['pointercancel', (h: Harness) => pointer(h.el, 'pointercancel')],
    ['lostpointercapture', (h: Harness) => pointer(h.el, 'lostpointercapture')],
    ['blur', () => window.dispatchEvent(new Event('blur'))],
    [
      'hidden',
      () => {
        Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
        Object.defineProperty(document, 'visibilityState', {
          value: 'visible',
          configurable: true,
        });
      },
    ],
  ] as const)('discards on %s and publishes nothing', (reason, trigger) => {
    const h = setup();
    pointer(h.el, 'pointerdown');
    trigger(h);
    pointer(h.el, 'pointerup'); // late up after the discard is ignored
    expect(h.events).toEqual([]);
    expect(h.ends).toEqual([{ kind: 'discarded', reason }]);
  });

  it('discards a press held past the watchdog', () => {
    vi.useFakeTimers();
    const h = setup({ maxPressMs: 500 });
    pointer(h.el, 'pointerdown');
    vi.advanceTimersByTime(501);
    pointer(h.el, 'pointerup');
    expect(h.events).toEqual([]);
    expect(h.ends).toEqual([{ kind: 'discarded', reason: 'timeout' }]);
  });

  it('ignores lostpointercapture that follows a normal pointerup', () => {
    const h = setup();
    pointer(h.el, 'pointerdown');
    pointer(h.el, 'pointerup');
    pointer(h.el, 'lostpointercapture');
    expect(h.events).toHaveLength(1);
    expect(h.ends.map((o) => o.kind)).toEqual(['released']);
  });

  it('detach removes listeners and silently discards an active press', () => {
    const h = setup();
    pointer(h.el, 'pointerdown');
    h.detach();
    h.detach(); // idempotent
    pointer(h.el, 'pointerup');
    pointer(h.el, 'pointerdown');
    pointer(h.el, 'pointerup');
    expect(h.events).toEqual([]);
    expect(h.ends).toEqual([]);
  });
});

describe('press-key adapter: keyboard and switch', () => {
  it.each([' ', 'Enter'])('%j down/up produces one event, repeats ignored', (k) => {
    const h = setup();
    expect(key(h.el, 'keydown', k).defaultPrevented).toBe(true);
    h.tick(30);
    key(h.el, 'keydown', k, true);
    h.tick(70);
    expect(key(h.el, 'keyup', k).defaultPrevented).toBe(true);
    expect(h.events).toEqual([{ timestamp: 1000, duration: 100, inputId: 'key-dot' }]);
  });

  it('ignores other keys', () => {
    const h = setup();
    key(h.el, 'keydown', 'a');
    key(h.el, 'keyup', 'a');
    expect(h.events).toEqual([]);
  });

  it('ignores a pointer press during a key press', () => {
    const h = setup();
    key(h.el, 'keydown', ' ');
    pointer(h.el, 'pointerdown');
    pointer(h.el, 'pointerup');
    key(h.el, 'keyup', ' ');
    expect(h.events).toHaveLength(1);
  });

  it('Dot and Dash keys overlap independently', () => {
    const dot = setup({ inputId: 'key-dot' });
    const dashEl = document.createElement('button');
    document.body.append(dashEl);
    const dashEvents: InputEvent[] = [];
    attachPressKey(dashEl, {
      inputId: 'key-dash',
      publish: (e) => dashEvents.push(e),
      now: () => 0,
    });
    pointer(dot.el, 'pointerdown', { pointerId: 1 });
    pointer(dashEl, 'pointerdown', { pointerId: 2 });
    pointer(dashEl, 'pointerup', { pointerId: 2 });
    pointer(dot.el, 'pointerup', { pointerId: 1 });
    expect(dot.events).toHaveLength(1);
    expect(dashEvents).toHaveLength(1);
  });
});

describe('press-key adapter: properties', () => {
  // Feature: input-abstraction-layer, Property 11: Pointer interleavings yield one active press and matched events
  it(`Property 11: interleavings yield one active press and matched events (seed ${SEED})`, () => {
    const step = fc.record({
      type: fc.constantFrom('pointerdown', 'pointerup', 'pointercancel'),
      pointerId: fc.integer({ min: 1, max: 3 }),
      dt: fc.integer({ min: 0, max: 200 }),
    });
    fc.assert(
      fc.property(fc.array(step, { maxLength: 40 }), (steps) => {
        document.body.innerHTML = '';
        const h = setup();
        // Reference model: the accepted pointer, if any.
        let accepted: number | null = null;
        let expected = 0;
        for (const s of steps) {
          h.tick(s.dt);
          pointer(h.el, s.type, { pointerId: s.pointerId });
          if (s.type === 'pointerdown' && accepted === null) accepted = s.pointerId;
          else if (s.pointerId === accepted && s.type !== 'pointerdown') {
            if (s.type === 'pointerup') expected++;
            accepted = null;
          }
          expect(h.starts.length - h.ends.length).toBe(accepted === null ? 0 : 1);
        }
        expect(h.events).toHaveLength(expected);
        for (const e of h.events) expect(e.duration).toBeGreaterThanOrEqual(1);
        h.detach();
      }),
      { seed: SEED, numRuns: 150 },
    );
  });

  // Feature: input-abstraction-layer, Property 12: Rapid tapping loses and duplicates nothing
  it(`Property 12: rapid tapping loses and duplicates nothing (seed ${SEED})`, () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            via: fc.constantFrom('pointer', 'key'),
            hold: fc.integer({ min: 0, max: 40 }),
          }),
          { minLength: 1, maxLength: 60 },
        ),
        (taps) => {
          document.body.innerHTML = '';
          const h = setup();
          const expected: number[] = [];
          for (const [i, tap] of taps.entries()) {
            const t0 = 1000 + taps.slice(0, i).reduce((a, x) => a + x.hold, 0);
            if (tap.via === 'pointer') pointer(h.el, 'pointerdown', { pointerId: (i % 2) + 1 });
            else key(h.el, 'keydown', ' ');
            h.tick(tap.hold);
            if (tap.via === 'pointer') pointer(h.el, 'pointerup', { pointerId: (i % 2) + 1 });
            else key(h.el, 'keyup', ' ');
            expected.push(t0);
          }
          expect(h.events.map((e) => e.timestamp)).toEqual(expected);
          h.detach();
        },
      ),
      { seed: SEED, numRuns: 100 },
    );
  });
});

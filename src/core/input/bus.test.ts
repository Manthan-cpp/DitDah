import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { createEventBus } from './bus';

const SEED = 20261128;

describe('event bus', () => {
  // Feature: input-abstraction-layer, Property 3: Every event reaches every subscriber in order, exactly once, despite throwing listeners
  it(`Property 3: ordered exactly-once delivery despite throwing listeners (seed ${SEED})`, () => {
    fc.assert(
      fc.property(
        fc.array(fc.boolean(), { minLength: 1, maxLength: 8 }),
        fc.array(fc.integer(), { maxLength: 30 }),
        (throws, events) => {
          const errors: unknown[] = [];
          const bus = createEventBus<number>({ onListenerError: (e) => errors.push(e) });
          const seen = throws.map(() => [] as number[]);
          const order: number[] = [];
          for (const [i, t] of throws.entries()) {
            bus.subscribe((e) => {
              seen[i]?.push(e);
              order.push(i);
              if (t) throw new Error(`listener ${i}`);
            });
          }
          for (const e of events) bus.publish(e);
          for (const s of seen) expect(s).toEqual(events);
          expect(errors).toHaveLength(events.length * throws.filter(Boolean).length);
          const expectedOrder = events.flatMap(() => throws.map((_, i) => i));
          expect(order).toEqual(expectedOrder);
        },
      ),
      { seed: SEED, numRuns: 150 },
    );
  });

  // Feature: input-abstraction-layer, Property 4: Subscription changes match a snapshot model
  it(`Property 4: subscription changes match a snapshot model (seed ${SEED})`, () => {
    type Op =
      | { op: 'sub'; fn: number }
      | { op: 'unsub'; idx: number }
      | { op: 'pub' }
      | { op: 'subInside'; fn: number }
      | { op: 'unsubInside'; idx: number };
    const opArb: fc.Arbitrary<Op> = fc.oneof(
      fc.record({ op: fc.constant('sub' as const), fn: fc.integer({ min: 0, max: 2 }) }),
      fc.record({ op: fc.constant('unsub' as const), idx: fc.nat(10) }),
      fc.constant({ op: 'pub' as const }),
      fc.record({ op: fc.constant('subInside' as const), fn: fc.integer({ min: 0, max: 2 }) }),
      fc.record({ op: fc.constant('unsubInside' as const), idx: fc.nat(10) }),
    );
    fc.assert(
      fc.property(fc.array(opArb, { maxLength: 40 }), (ops) => {
        const bus = createEventBus<number>();
        const calls: number[] = [];
        const fns = [0, 1, 2].map((n) => () => calls.push(n));
        // Model: list of live subscriptions (fn index) in order.
        const handles: Array<{ fn: number; off: () => void; live: boolean }> = [];
        const model = (): number[] => handles.filter((h) => h.live).map((h) => h.fn);
        const add = (fn: number): void => {
          const off = bus.subscribe(fns[fn] as () => void);
          handles.push({ fn, off, live: true });
        };
        const remove = (idx: number): void => {
          const h = handles[idx];
          if (!h) return;
          h.off();
          h.off(); // idempotent
          h.live = false;
        };
        let pubN = 0;
        for (const o of ops) {
          if (o.op === 'sub') add(o.fn);
          else if (o.op === 'unsub') remove(o.idx);
          else if (o.op === 'pub') {
            calls.length = 0;
            const expected = model();
            bus.publish(pubN++);
            expect(calls).toEqual(expected);
          } else {
            // Change subscriptions from inside a listener: takes effect on the next publish.
            calls.length = 0;
            const expected = model();
            const off = bus.subscribe(() => {
              off();
              if (o.op === 'subInside') add(o.fn);
              else remove(o.idx);
            });
            bus.publish(pubN++);
            expect(calls).toEqual(expected);
          }
          expect(bus.size).toBe(model().length);
        }
      }),
      { seed: SEED, numRuns: 150 },
    );
  });

  it('keeps delivering when the error reporter itself throws', () => {
    const bus = createEventBus<number>({
      onListenerError: () => {
        throw new Error('reporter');
      },
    });
    const ok = vi.fn();
    bus.subscribe(() => {
      throw new Error('a');
    });
    bus.subscribe(ok);
    bus.publish(1);
    expect(ok).toHaveBeenCalledWith(1);
  });

  it('works without an error reporter', () => {
    const bus = createEventBus<number>();
    const ok = vi.fn();
    bus.subscribe(() => {
      throw new Error('a');
    });
    bus.subscribe(ok);
    expect(() => bus.publish(2)).not.toThrow();
    expect(ok).toHaveBeenCalledWith(2);
  });
});

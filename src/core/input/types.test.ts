import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  createInputEvent,
  type InputId,
  isInputId,
  POPULATION_DEFAULT_UNIT_MS,
  symbolForInputId,
} from './types';

const SEED = 20261128;
const ids: InputId[] = ['key-dot', 'key-dash', 'key-single', 'sim-impairment'];
const finite = fc.double({ min: -1e9, max: 1e9, noNaN: true, noDefaultInfinity: true });

describe('createInputEvent', () => {
  // Feature: input-abstraction-layer, Property 1: Event factory is total and exact
  it(`Property 1: total and exact for finite inputs (seed ${SEED})`, () => {
    fc.assert(
      fc.property(finite, finite, fc.constantFrom(...ids), (press, release, id) => {
        const e = createInputEvent(press, release, id);
        expect(e).not.toBeNull();
        expect(e?.timestamp).toBe(press);
        expect(e?.duration).toBe(Math.max(1, release - press));
        expect(e?.duration).toBeGreaterThanOrEqual(1);
        expect(e?.inputId).toBe(id);
        expect(Object.keys(e ?? {}).sort()).toEqual(['duration', 'inputId', 'timestamp']);
      }),
      { seed: SEED, numRuns: 200 },
    );
  });

  it.each([
    [Number.NaN, 10],
    [10, Number.NaN],
    [Number.POSITIVE_INFINITY, 10],
    [0, Number.NEGATIVE_INFINITY],
  ])('returns null for non-finite times (%s, %s)', (a, b) => {
    expect(createInputEvent(a, b, 'key-dot')).toBeNull();
  });

  it('returns frozen events', () => {
    expect(Object.isFrozen(createInputEvent(0, 100, 'key-dot'))).toBe(true);
  });
});

describe('isInputId', () => {
  // Feature: input-abstraction-layer, Property 2: InputId guard matches the closed set
  it(`Property 2: accepts exactly the four channel ids (seed ${SEED})`, () => {
    fc.assert(
      fc.property(fc.oneof(fc.string(), fc.constantFrom(...ids), fc.anything()), (x) => {
        expect(isInputId(x)).toBe(typeof x === 'string' && (ids as string[]).includes(x));
      }),
      { seed: SEED, numRuns: 200 },
    );
  });
});

describe('channel identity', () => {
  it('two-key ids map to symbols; single-channel ids defer to duration', () => {
    expect(symbolForInputId('key-dot')).toBe('.');
    expect(symbolForInputId('key-dash')).toBe('-');
    expect(symbolForInputId('key-single')).toBeNull();
    expect(symbolForInputId('sim-impairment')).toBeNull();
  });

  it('population default unit is 150 ms', () => {
    expect(POPULATION_DEFAULT_UNIT_MS).toBe(150);
  });
});

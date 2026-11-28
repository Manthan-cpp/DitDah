import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createSymbolDraft } from './symbol-draft';
import type { MorseSymbol } from './types';

const SEED = 20261128;

describe('symbol draft', () => {
  // Feature: input-abstraction-layer, Property 10: Symbol draft matches a reference model
  it(`Property 10: matches a reference model (seed ${SEED})`, () => {
    const op = fc.oneof(
      fc.constantFrom<MorseSymbol>('.', '-').map((s) => ({ op: 'add' as const, s })),
      fc.constant({ op: 'letter' as const }),
      fc.constant({ op: 'word' as const }),
    );
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 6 }), fc.array(op, { maxLength: 60 }), (max, ops) => {
        const d = createSymbolDraft({ maxGroups: max });
        let cur: MorseSymbol[] = [];
        let groups: string[] = [];
        for (const o of ops) {
          if (o.op === 'add') {
            d.add(o.s);
            cur.push(o.s);
          } else if (o.op === 'letter') {
            const g = cur.length ? cur.join('') : null;
            expect(d.commitLetter()).toBe(g);
            if (g) groups = [...groups, g].slice(-max);
            cur = [];
          } else {
            d.commitWord();
            const last = groups[groups.length - 1];
            if (last !== undefined && last !== '/') groups = [...groups, '/'].slice(-max);
          }
          expect(d.snapshot()).toEqual({ current: cur, groups });
        }
      }),
      { seed: SEED, numRuns: 200 },
    );
  });

  it('returns copies from snapshot', () => {
    const d = createSymbolDraft();
    d.add('.');
    const s = d.snapshot();
    s.current.push('-');
    s.groups.push('x');
    expect(d.snapshot()).toEqual({ current: ['.'], groups: [] });
  });

  it.each([0, -1, 1.5, Number.NaN])('rejects maxGroups %s', (n) => {
    expect(() => createSymbolDraft({ maxGroups: n })).toThrow(RangeError);
  });
});

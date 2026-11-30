import { describe, expect, it } from 'vitest';
import { textToMorse } from '../codec/text-codec';
import { beamDecode, createCharLm, DEFAULT_LM, LM_PAD, LM_VOCAB, warmUpDecoder } from '.';
import model from './lm-model.json';

describe('warmUpDecoder', () => {
  it('returns the same text every time and decodes the last phrase correctly', () => {
    const a = warmUpDecoder({ lm: DEFAULT_LM });
    const b = warmUpDecoder({ lm: DEFAULT_LM }, 2);
    expect(a).toBe(b);
    expect(a).toBe('I AM IN PAIN');
  });

  it('leaves later decodes unchanged', () => {
    const steps = [...textToMorse('HELLO').morse]
      .filter((c) => c !== ' ')
      .map((s, i, all) => ({
        symbols: [{ symbol: s as '.' | '-', p: 0.9 }],
        boundaryAfter: i < all.length - 1 ? [{ boundary: 'intra' as const, p: 0.9 }] : null,
      }));
    const before = beamDecode(steps, { lm: createCharLm(model as never) });
    warmUpDecoder({ lm: DEFAULT_LM });
    const after = beamDecode(steps, { lm: createCharLm(model as never) });
    expect(after).toEqual(before);
  });
});

describe('character LM lookup memo', () => {
  /** The original lookup: slice and probe the tables on every call. */
  const reference = (history: string, char: string): number => {
    const order = 3;
    const probs = new Map<string, Float64Array>();
    const counts = (model as { counts: Record<string, Record<string, number>> }).counts;
    const V = LM_VOCAB.length;
    const build = (ctx: string): Float64Array => {
      const hit = probs.get(ctx);
      if (hit) return hit;
      const lower = ctx.length === 0 ? null : build(ctx.slice(1));
      const row = counts[ctx];
      const p = new Float64Array(V);
      for (let i = 0; i < V; i++) {
        const base = lower ? (lower[i] as number) : 1 / V;
        if (!row) p[i] = base;
        else {
          const total = Object.values(row).reduce((x, y) => x + y, 0);
          const types = Object.keys(row).length;
          p[i] = ((row[LM_VOCAB[i] as string] ?? 0) + types * base) / (total + types);
        }
      }
      probs.set(ctx, p);
      return p;
    };
    const i = LM_VOCAB.indexOf(char);
    if (i < 0) return Math.log(1 / V);
    const tail = history.slice(-(order - 1));
    const padded = LM_PAD.repeat(order - 1 - tail.length) + tail;
    for (let k = order - 1; k >= 0; k--) {
      const ctx = padded.slice(padded.length - k);
      if (k === 0 || ctx in counts) return Math.log((build(ctx) as Float64Array)[i] as number);
    }
    return Math.log(1 / V);
  };

  it('scores every history tail and character as the unmemoized lookup does', () => {
    const histories = ['', 'A', 'AB', 'THE ', 'XQ', 'I NEED ', '\uFFFD', '7 '];
    for (const h of histories) {
      for (const c of [...LM_VOCAB, 'é']) {
        // Call twice: the second call is served from the memo.
        const first = DEFAULT_LM.logProb(h, c);
        expect(DEFAULT_LM.logProb(h, c)).toBe(first);
        expect(first).toBeCloseTo(reference(h, c), 10);
      }
    }
  });
});

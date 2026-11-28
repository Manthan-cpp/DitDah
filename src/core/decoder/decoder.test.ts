import { describe, expect, it } from 'vitest';
import { textToMorse, UNKNOWN_CHAR } from '../codec/text-codec';
import aac from '../eval/aac-corpus.json';
import dev from '../eval/dev-corpus.json';
import { beamDecode, createBeamDecoder, DEFAULT_LM, LM_VOCAB } from '.';
import corpusText from './lm-corpus.txt?raw';
import model from './lm-model.json';

const sure = (s: '.' | '-') => [{ symbol: s, p: 1 }];
const gap = (b: 'intra' | 'letter' | 'word') => [{ boundary: b, p: 1 }];
/** Steps for a Morse string with certain timing. */
const stepsFor = (morse: string) => {
  const steps: {
    symbols: { symbol: '.' | '-'; p: number }[];
    boundaryAfter: { boundary: 'intra' | 'letter' | 'word'; p: number }[] | null;
  }[] = [];
  const words = morse.split(' / ');
  words.forEach((w, wi) => {
    const letters = w.split(' ');
    letters.forEach((l, li) => {
      [...l].forEach((s, si) => {
        const last = wi === words.length - 1 && li === letters.length - 1 && si === l.length - 1;
        steps.push({
          symbols: sure(s as '.' | '-'),
          boundaryAfter: last
            ? null
            : gap(si < l.length - 1 ? 'intra' : li < letters.length - 1 ? 'letter' : 'word'),
        });
      });
    });
  });
  return steps;
};

describe('character LM', () => {
  it('is a small offline asset (under 150 KB)', () => {
    expect(JSON.stringify(model).length).toBeLessThan(150 * 1024);
  });

  it('gives a proper distribution for any context', () => {
    for (const h of ['', 'TH', 'I N', 'QQ']) {
      const sum = LM_VOCAB.reduce((a, c) => a + Math.exp(DEFAULT_LM.logProb(h, c)), 0);
      expect(sum).toBeCloseTo(1, 6);
    }
  });

  it('prefers common English continuations', () => {
    expect(DEFAULT_LM.logProb('TH', 'E')).toBeGreaterThan(DEFAULT_LM.logProb('TH', 'Q'));
    expect(DEFAULT_LM.logProb('I NEE', 'D')).toBeGreaterThan(DEFAULT_LM.logProb('I NEE', 'X'));
  });

  it('was not trained on any evaluation or tuning phrase (no leakage)', () => {
    const lines = new Set(corpusText.split(/\r?\n/).map((l) => l.trim().toUpperCase()));
    for (const p of [...aac.phrases, ...dev.phrases]) expect(lines.has(p)).toBe(false);
  });
});

describe('beam decoder', () => {
  it('decodes certain timing exactly, with full confidence', () => {
    const r = beamDecode(stepsFor(textToMorse('I NEED WATER').morse), { lm: DEFAULT_LM });
    expect(r.text).toBe('I NEED WATER');
    expect(r.words.map((w) => w.lowConfidence)).toEqual([false, false, false]);
    for (const w of r.words) expect(w.confidence).toBeCloseTo(1, 6);
  });

  it('uses the LM to resolve an ambiguous gap toward a real word', () => {
    // "THE" with the gap inside E ambiguous between letter and intra: T-H-E vs T-H(E->I?) etc.
    const steps = stepsFor(textToMorse('THE').morse);
    const hGap = steps[1];
    if (hGap)
      hGap.boundaryAfter = [
        { boundary: 'intra', p: 0.5 },
        { boundary: 'letter', p: 0.5 },
      ];
    expect(beamDecode(steps, { lm: DEFAULT_LM }).text).toBe('THE');
  });

  it('flags a word as low confidence when timing is ambiguous', () => {
    const steps = stepsFor(textToMorse('EE').morse);
    const s0 = steps[0];
    if (s0)
      s0.boundaryAfter = [
        { boundary: 'letter', p: 0.5 },
        { boundary: 'intra', p: 0.5 },
      ];
    const [w] = beamDecode(steps, { lm: DEFAULT_LM }).words;
    expect(w?.confidence).toBeLessThan(0.6);
    expect(w?.lowConfidence).toBe(true);
  });

  it('recovers from an invalid sequence with a visible placeholder instead of failing', () => {
    const steps = stepsFor('........ / ..');
    const r = beamDecode(steps, { lm: DEFAULT_LM });
    expect(r.text).toBe(`${UNKNOWN_CHAR} I`);
    expect(r.words[0]?.lowConfidence).toBe(true);
  });

  it('commits words incrementally at confident word gaps and keeps the beam bounded', () => {
    const d = createBeamDecoder({ lm: DEFAULT_LM, beamWidth: 3 });
    const committed: string[] = [];
    for (const s of stepsFor(textToMorse('YES PLEASE NOW').morse)) {
      d.pushSymbol(s.symbols);
      if (s.boundaryAfter) committed.push(...d.pushBoundary(s.boundaryAfter).map((w) => w.text));
    }
    expect(committed).toEqual(['YES', 'PLEASE']);
    expect(d.flush().map((w) => w.text)).toEqual(['NOW']);
    expect(d.flush()).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import { textToMorse } from '../codec/text-codec';
import { PRESETS, simulate } from '../sim';
import { createStreamingDecoder, DEFAULT_LM } from '.';

const make = (unitMs = 150) =>
  createStreamingDecoder({ beam: { lm: DEFAULT_LM }, normalizer: { unitMs } });

/** Feed a phrase as simulated healthy taps; silence flushes the last word. */
function run(phrase: string, unit: number, mode: 'single-channel' | 'two-key' = 'two-key') {
  const d = make(unit);
  const { events } = simulate(phrase, { preset: PRESETS.healthy, seed: 1, mode, unitMs: unit });
  const words: string[] = [];
  for (const e of events) words.push(...d.push(e).map((w) => w.text));
  words.push(...d.silence('word').map((w) => w.text));
  return { words, d };
}

describe('streaming decoder', () => {
  it.each(['two-key', 'single-channel'] as const)('decodes a phrase word by word (%s)', (mode) => {
    expect(run('I NEED WATER', 150, mode).words).toEqual(['I', 'NEED', 'WATER']);
  });

  it('commits earlier words as later presses arrive, and the last word on silence', () => {
    const d = make();
    const { events } = simulate('YES NO', {
      preset: PRESETS.healthy,
      seed: 1,
      mode: 'two-key',
      unitMs: 150,
    });
    const early: string[] = [];
    for (const e of events) early.push(...d.push(e).map((w) => w.text));
    expect(early).toEqual(['YES']);
    expect(d.silence('letter')).toEqual([]);
    expect(d.silence('word').map((w) => w.text)).toEqual(['NO']);
  });

  it('keeps decoding a second message after a flush (no phantom unknown letters)', () => {
    const d = make();
    const feed = (phrase: string, startMs: number) => {
      const { events } = simulate(phrase, {
        preset: PRESETS.healthy,
        seed: 1,
        mode: 'two-key',
        unitMs: 150,
        startMs,
      });
      const out: string[] = [];
      for (const e of events) out.push(...d.push(e).map((w) => w.text));
      out.push(...d.silence('word').map((w) => w.text));
      return out;
    };
    expect(feed('HELLO', 0)).toEqual(['HELLO']);
    expect(feed('THANK YOU', 60_000)).toEqual(['THANK', 'YOU']);
  });

  it('finish() commits the word in progress and reset() starts a new message but keeps the unit', () => {
    const d = make(220);
    const { events } = simulate('OK', {
      preset: PRESETS.healthy,
      seed: 1,
      mode: 'two-key',
      unitMs: 220,
    });
    for (const e of events) d.push(e);
    expect(d.taps).toBe(textToMorse('OK').morse.replace(/[ /]/g, '').length);
    expect(d.finish().map((w) => w.text)).toEqual(['OK']);
    const unit = d.unitMs;
    d.reset();
    expect(d.taps).toBe(0);
    expect(d.unitMs).toBe(unit);
    expect(d.peek()).toBe('');
  });

  it('peek() shows the message so far, including the letter in progress, without changing it', () => {
    const d = make();
    const { events } = simulate('THE', {
      preset: PRESETS.healthy,
      seed: 1,
      mode: 'two-key',
      unitMs: 150,
    });
    for (const e of events) d.push(e);
    expect(d.peek()).toBe('THE');
    expect(d.peek()).toBe('THE');
    expect(d.finish().map((w) => w.text)).toEqual(['THE']);
  });

  it('only a word silence flushes; a letter silence does not', () => {
    const d = make();
    const { events } = simulate('GO', {
      preset: PRESETS.healthy,
      seed: 1,
      mode: 'two-key',
      unitMs: 150,
    });
    for (const e of events) d.push(e);
    expect(d.silence('letter')).toEqual([]);
    expect(d.silence('word').map((w) => w.text)).toEqual(['GO']);
    expect(d.silence('word')).toEqual([]);
  });
});

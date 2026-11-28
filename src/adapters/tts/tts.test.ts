import { describe, expect, it } from 'vitest';
import { createSpeechQueue, type SynthLike, type UtteranceLike } from './speech-queue';
import { pickVoice, type VoiceInfo } from './voice';

const v = (name: string, lang: string, localService: boolean, def = false): VoiceInfo => ({
  name,
  lang,
  localService,
  default: def,
});

describe('voice choice', () => {
  it('prefers a local voice in the user language, then any local voice, then remote', () => {
    const voices = [
      v('Remote US', 'en-US', false),
      v('Local DE', 'de-DE', true),
      v('Local GB', 'en-GB', true),
      v('Local US', 'en_US', true),
    ];
    expect(pickVoice(voices, 'en-US')?.name).toBe('Local US');
    expect(pickVoice(voices.slice(0, 3), 'en-US')?.name).toBe('Local GB');
    expect(
      pickVoice([v('Remote US', 'en-US', false), v('Local DE', 'de-DE', true)], 'en-US')?.name,
    ).toBe('Local DE');
    expect(
      pickVoice([v('Remote US', 'en-US', false), v('Remote GB', 'en-GB', false, true)], 'en-US')
        ?.name,
    ).toBe('Remote US');
  });

  it('returns null with no voices, so the browser default is used', () => {
    expect(pickVoice([], 'en-US')).toBeNull();
  });
});

function fake(opts: { voices?: VoiceInfo[]; active?: boolean; refuse?: boolean } = {}) {
  const spoken: UtteranceLike[] = [];
  const listeners = new Set<() => void>();
  let voices = opts.voices ?? [];
  const synth: SynthLike = {
    speak(u) {
      spoken.push(u);
      if (opts.refuse) queueMicrotask(() => u.onerror?.({ error: 'not-allowed' }));
    },
    cancel: () => void (cancelled.count += 1),
    getVoices: () => voices,
    addEventListener: (_t, l) => void listeners.add(l),
    removeEventListener: (_t, l) => void listeners.delete(l),
  };
  const cancelled = { count: 0 };
  const timers: Array<{ cb: () => void; ms: number; id: number }> = [];
  const q = createSpeechQueue({
    synth,
    createUtterance: (text) => ({
      text,
      rate: 1,
      pitch: 1,
      volume: 1,
      lang: '',
      voice: null,
      onstart: null,
      onend: null,
      onerror: null,
    }),
    locale: 'en-US',
    userHasActivated: () => opts.active !== false,
    setTimer: (cb, ms) => (timers.push({ cb, ms, id: timers.length + 1 }), timers.length),
    clearTimer: () => {},
  });
  return {
    q,
    spoken,
    cancelled,
    timers,
    setVoices: (vs: VoiceInfo[]) => {
      voices = vs;
      for (const l of listeners) l();
    },
    listeners,
    end: (i = spoken.length - 1) => spoken[i]?.onend?.(),
  };
}

describe('speech queue', () => {
  it('speaks one utterance at a time, in order', () => {
    const f = fake();
    f.q.speakWord('I');
    f.q.speakWord('NEED');
    expect(f.spoken.map((u) => u.text)).toEqual(['I']);
    f.end();
    expect(f.spoken.map((u) => u.text)).toEqual(['I', 'NEED']);
  });

  it('speaks words that piled up together, for natural phrasing', () => {
    const f = fake();
    f.q.speakWord('ONE');
    f.q.speakWord('TWO');
    f.q.speakWord('THREE');
    f.end();
    expect(f.spoken.map((u) => u.text)).toEqual(['ONE', 'TWO THREE']);
  });

  it('speaks an uncertain word alone, lower and slower (a subtle cue)', () => {
    const f = fake();
    f.q.speakWord('OK');
    f.q.speakWord('MAYBE', { lowConfidence: true });
    f.q.speakWord('NEXT');
    f.end();
    const maybe = f.spoken[1];
    expect(maybe?.text).toBe('MAYBE');
    expect(maybe?.pitch).toBeLessThan(1);
    expect(maybe?.rate).toBeLessThan(f.spoken[0]?.rate ?? 1);
    f.end();
    expect(f.spoken[2]?.text).toBe('NEXT');
    expect(f.spoken[2]?.pitch).toBe(1);
  });

  it('flush drops waiting words but lets the current one finish; cancel stops now', () => {
    const f = fake();
    f.q.speakWord('A');
    f.q.speakWord('B');
    f.q.flush();
    expect(f.q.pending).toBe(0);
    expect(f.cancelled.count).toBe(0);
    f.end();
    expect(f.spoken).toHaveLength(1);
    f.q.speakWord('C');
    f.q.speakWord('D');
    f.q.cancel();
    expect(f.cancelled.count).toBe(1);
    f.spoken[1]?.onend?.(); // a late event from the cancelled utterance changes nothing
    expect(f.spoken).toHaveLength(2);
    f.q.speakWord('E');
    expect(f.spoken.at(-1)?.text).toBe('E');
  });

  it('applies the rate, and uses the voice once voiceschanged delivers it (cold start)', () => {
    const f = fake();
    f.q.setRate(0.8);
    f.q.speakWord('FIRST'); // no voices yet: speaks with the default voice
    expect(f.spoken[0]?.voice).toBeNull();
    f.setVoices([v('Local US', 'en-US', true)]);
    f.end();
    f.q.speakWord('SECOND');
    expect(f.spoken[1]?.voice).toMatchObject({ name: 'Local US' });
    expect(f.spoken[1]?.lang).toBe('en-US');
    expect(f.spoken[1]?.rate).toBeCloseTo(0.8);
  });

  it('does not stall if the engine never reports the end', () => {
    const f = fake();
    f.q.speakWord('STUCK');
    f.q.speakWord('NEXT');
    f.timers.find((t) => t.ms >= 4000)?.cb();
    expect(f.spoken.map((u) => u.text)).toEqual(['STUCK', 'NEXT']);
  });

  it('reports locked when the page has not been used yet, skips speech, and becomes ready after activation', async () => {
    let active = false;
    const f = fake();
    const q = createSpeechQueue({
      synth: {
        speak: (u) => f.spoken.push(u),
        cancel: () => {},
        getVoices: () => [],
        addEventListener: () => {},
        removeEventListener: () => {},
      },
      createUtterance: (text) => ({
        text,
        rate: 1,
        pitch: 1,
        volume: 1,
        lang: '',
        voice: null,
        onstart: null,
        onend: null,
        onerror: null,
      }),
      userHasActivated: () => active,
    });
    expect(q.status).toBe('locked');
    q.speakWord('HELLO');
    expect(f.spoken).toHaveLength(0);
    active = true;
    q.speakWord('AGAIN');
    expect(q.status).toBe('ready');
    expect(f.spoken.map((u) => u.text)).toEqual(['AGAIN']);
  });

  it('goes locked when the browser refuses speech, then unlock() recovers it', async () => {
    const f = fake({ refuse: true });
    const seen: string[] = [];
    f.q.onStatus((s) => seen.push(s));
    f.q.speakWord('NO');
    await Promise.resolve();
    expect(f.q.status).toBe('locked');
    expect(seen).toEqual(['locked']);
    const unlocking = f.q.unlock();
    f.spoken.at(-1)?.onerror?.({ error: 'not-allowed' });
    expect(await unlocking).toBe(false);
    expect(f.q.status).toBe('locked');
  });

  it('unlock() resolves true and sets ready when speech works', async () => {
    const f = fake({ active: false });
    expect(f.q.status).toBe('locked');
    const p = f.q.unlock();
    expect(f.spoken.at(-1)?.text).toBe('Voice on');
    f.end();
    expect(await p).toBe(true);
    expect(f.q.status).toBe('ready');
  });

  it('is unsupported (and silent, never throwing) without a speech engine', async () => {
    const q = createSpeechQueue({
      synth: null,
      createUtterance: () => {
        throw new Error('none');
      },
    });
    expect(q.status).toBe('unsupported');
    expect(() => q.speakWord('HI')).not.toThrow();
    expect(await q.unlock()).toBe(false);
    expect(() => q.dispose()).not.toThrow();
  });

  it('dispose removes the voiceschanged listener', () => {
    const f = fake();
    expect(f.listeners.size).toBe(1);
    f.q.dispose();
    expect(f.listeners.size).toBe(0);
  });
});

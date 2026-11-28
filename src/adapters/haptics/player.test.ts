import { describe, expect, it } from 'vitest';
import { CHUNK_PAUSE_MS, compileSchedule, MAX_PATTERN_ENTRIES } from '../../core/haptics/schedule';
import { createVibrationPlayer, type PlayerEvent } from './player';
import { createToneOut } from './tone';

const U = 250;

function rig(nav?: { vibrate?: (p: number | number[]) => boolean }) {
  let t = 1000;
  let raf: (() => void) | null = null;
  const timers: Array<{ at: number; cb: () => void }> = [];
  const vib: Array<{ at: number; pattern: number | number[] }> = [];
  const tones: boolean[] = [];
  const events: PlayerEvent[] = [];
  const navStub = nav ?? {
    vibrate: (p: number | number[]) => (vib.push({ at: t, pattern: p }), true),
  };
  const wrapped = nav
    ? {
        vibrate: (p: number | number[]) => (
          vib.push({ at: t, pattern: p }), nav.vibrate?.(p) ?? true
        ),
      }
    : navStub;
  const player = createVibrationPlayer({
    nav: nav && !nav.vibrate ? {} : wrapped,
    now: () => t,
    raf: (cb) => ((raf = cb), 1),
    cancelRaf: () => void (raf = null),
    setTimer: (cb, ms) => (timers.push({ at: t + ms, cb }), timers.length),
    clearTimer: () => {},
    tone: { setOn: (on) => tones.push(on) },
  });
  player.subscribe((e) => events.push(e));
  /** Move the clock forward, running due timers and one frame. */
  const advance = (ms: number) => {
    t += ms;
    for (const x of timers.filter((x) => x.at <= t)) {
      timers.splice(timers.indexOf(x), 1);
      x.cb();
    }
    const f = raf;
    raf = null;
    f?.();
  };
  return { player, advance, vib, tones, events, now: () => t, hasFrame: () => raf !== null };
}

describe('vibration player', () => {
  it('sends the Morse as a pattern at the output unit, starting at once', () => {
    const r = rig();
    r.player.play(['ET'], U);
    expect(r.vib).toEqual([{ at: 1000, pattern: [U, 3 * U, 3 * U] }]);
  });

  it('drives the pulse from the same timeline: frames match the vibration segments', () => {
    const r = rig();
    const s = compileSchedule('ET', U);
    r.player.play(['ET'], U);
    const seen: Array<[number, boolean | null]> = [];
    r.player.subscribe((e) => {
      if (e.type === 'frame')
        seen.push([e.frame.elapsedMs, e.frame.segment ? e.frame.segment.on : null]);
    });
    for (const at of [0, U - 1, U, 3 * U, 4 * U + 1, s.totalMs - 1]) {
      const target = r.now() - 1000;
      r.advance(at - target);
    }
    expect(seen.map(([, on]) => on)).toEqual([true, true, false, false, true, true]);
    expect(r.tones.slice(0, 3)).toEqual([true, true, false]);
  });

  it('ends after the schedule, silences the tone, and reports completion', () => {
    const r = rig();
    const s = r.player.play(['E'], U);
    r.advance(s.totalMs + 5);
    expect(r.player.playing).toBe(false);
    expect(r.events.at(-1)).toEqual({ type: 'end', completed: true });
    expect(r.tones.at(-1)).toBe(false);
    expect(r.hasFrame()).toBe(false);
  });

  it('stop() cancels vibration, timers, and the frame loop', () => {
    const r = rig();
    r.player.play(['E', 'E'], U);
    r.player.stop();
    expect(r.vib.at(-1)?.pattern).toBe(0);
    expect(r.player.playing).toBe(false);
    expect(r.events.at(-1)).toEqual({ type: 'end', completed: false });
    expect(r.hasFrame()).toBe(false);
  });

  it('sends parts as separate patterns at the scheduled time after the long rest', () => {
    const r = rig();
    r.player.play(['E', 'E'], U);
    expect(r.vib).toHaveLength(1);
    r.advance(U + CHUNK_PAUSE_MS - 1);
    expect(r.vib).toHaveLength(1);
    r.advance(1);
    expect(r.vib.map((v) => v.pattern)).toEqual([[U], [U]]);
    expect(r.vib[1]?.at).toBe(1000 + U + CHUNK_PAUSE_MS);
  });

  it('never sends a pattern longer than the limit for a long reply', () => {
    const r = rig();
    r.player.play(['I NEED WATER PLEASE AND SOME FOOD NOW OK'], U);
    for (let i = 0; i < 60; i++) r.advance(2000);
    expect(r.vib.length).toBeGreaterThan(1);
    for (const v of r.vib)
      expect((v.pattern as number[]).length).toBeLessThanOrEqual(MAX_PATTERN_ENTRIES);
  });

  it('falls back to visual-only where vibration is missing, and still plays the pulse', () => {
    const r = rig({});
    expect(r.player.mode).toBe('visual-only');
    expect(r.player.reason).toBe('unsupported');
    r.player.play(['E'], U);
    expect(r.vib).toEqual([]);
    r.advance(10);
    expect(r.events.some((e) => e.type === 'frame')).toBe(true);
  });

  it('switches to visual-only (blocked) when the browser refuses a vibration', () => {
    const r = rig({ vibrate: () => false });
    expect(r.player.mode).toBe('vibration');
    r.player.play(['E'], U);
    expect(r.player.mode).toBe('visual-only');
    expect(r.player.reason).toBe('blocked');
    expect(r.events).toContainEqual({ type: 'mode', mode: 'visual-only', reason: 'blocked' });
  });

  it('plays nothing for text with nothing to encode, without failing', () => {
    const r = rig();
    r.player.play(['###'], U);
    expect(r.player.playing).toBe(false);
    expect(r.events.map((e) => e.type)).toEqual(['start', 'end']);
  });

  it('a new play replaces the current one', () => {
    const r = rig();
    r.player.play(['EEEE'], U);
    r.player.play(['T'], U);
    expect(r.vib.map((v) => v.pattern)).toEqual([[U, 3 * U, U, 3 * U, U, 3 * U, U], 0, [3 * U]]);
  });
});

describe('tone', () => {
  const fakeCtx = () => {
    const sets: Array<[number]> = [];
    const ctx = {
      currentTime: 0,
      state: 'running',
      destination: {},
      createOscillator: () => ({
        type: '',
        frequency: { value: 0 },
        connect: () => {},
        start: () => {},
        stop: () => {},
      }),
      createGain: () => ({
        gain: { setTargetAtTime: (v: number) => sets.push([v]) },
        connect: () => {},
      }),
      resume: () => Promise.resolve(),
      close: () => Promise.resolve(),
    };
    return { ctx, sets };
  };

  it('is silent until enabled, then follows on/off with short ramps', () => {
    const { ctx, sets } = fakeCtx();
    const tone = createToneOut(() => ctx);
    tone.setOn(true);
    expect(sets).toEqual([]);
    tone.setEnabled(true);
    sets.length = 0;
    tone.setOn(true);
    tone.setOn(true);
    tone.setOn(false);
    expect(sets.map((s) => s[0])).toEqual([0.6, 0]);
  });

  it('degrades quietly when Web Audio is missing or throws', () => {
    const none = createToneOut(() => null);
    none.setEnabled(true);
    expect(() => none.setOn(true)).not.toThrow();
    const bad = createToneOut(() => {
      throw new Error('blocked');
    });
    expect(() => bad.setEnabled(true)).not.toThrow();
    expect(() => bad.dispose()).not.toThrow();
  });
});

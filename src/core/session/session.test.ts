import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  initialSession,
  isSharedAction,
  MAX_DRAFT_WORDS,
  MAX_TURNS,
  parseSession,
  reduce,
  type SessionAction,
  type SessionState,
  sanitizeRemoteAction,
  serializeSession,
  type Turn,
} from '.';

const SEED = 20261128;
const turn = (id: string, text = 'HELLO', role: Turn['role'] = 'sender'): Turn => ({
  id,
  role,
  text,
  timestamp: 1,
});
const word = (text: string) => ({ text, confidence: 0.9, lowConfidence: false });

describe('session reducer', () => {
  it('starts with a 275 ms output unit separate from the 150 ms input unit', () => {
    const s = initialSession();
    expect(s.profile.unitMs).toBe(150);
    expect(s.profile.outputUnitMs).toBe(275);
    expect(s.profile.outputUnitMs).not.toBe(s.profile.unitMs);
  });

  it('accumulates draft words and taps, then clears them when a message is sent', () => {
    let s = initialSession();
    s = reduce(s, { type: 'draft/tap' });
    s = reduce(s, { type: 'draft/tap', count: 4 });
    s = reduce(s, { type: 'draft/words', words: [word('I'), word('NEED')] });
    expect(s.draft).toEqual({ words: [word('I'), word('NEED')], taps: 5 });
    s = reduce(s, { type: 'turn/commit', turn: turn('a', 'I NEED'), clearDraft: true });
    expect(s.draft).toEqual({ words: [], taps: 0 });
    expect(s.turns.map((t) => t.text)).toEqual(['I NEED']);
  });

  it('replaces draft words but keeps the tap count (accepting a suggestion)', () => {
    let s = reduce(initialSession(), { type: 'draft/tap', count: 3 });
    s = reduce(s, { type: 'draft/set', words: [word('I'), word('NEED'), word('WATER')] });
    expect(s.draft.taps).toBe(3);
    expect(s.draft.words).toHaveLength(3);
  });

  it('ignores a repeated turn id (safe when an action echoes back)', () => {
    const s1 = reduce(initialSession(), { type: 'turn/commit', turn: turn('a') });
    expect(reduce(s1, { type: 'turn/commit', turn: turn('a', 'OTHER') })).toBe(s1);
  });

  it('returns the same object when nothing changes', () => {
    const s = initialSession();
    expect(reduce(s, { type: 'draft/clear' })).toBe(s);
    expect(reduce(s, { type: 'profile/set', patch: { unitMs: 150 } })).toBe(s);
    expect(reduce(s, { type: 'draft/tap', count: 0 })).toBe(s);
    expect(reduce(s, { type: 'connectivity/set', patch: { online: true } })).toBe(s);
  });

  it('clamps settings into range', () => {
    let s = reduce(initialSession(), {
      type: 'profile/set',
      patch: { unitMs: 5, outputUnitMs: 9999 },
    });
    expect([s.profile.unitMs, s.profile.outputUnitMs]).toEqual([50, 600]);
    s = reduce(s, { type: 'prefs/set', patch: { speechRate: 5 } });
    expect(s.prefs.speechRate).toBe(1.3);
  });

  // Feature: session state, bounded ring buffer and range invariants hold for any action sequence
  it(`keeps every bound for any action sequence (seed ${SEED})`, () => {
    const actionArb: fc.Arbitrary<SessionAction> = fc.oneof(
      fc.string({ maxLength: 6 }).map((id) => ({
        type: 'turn/commit' as const,
        turn: turn(id || 'x', 'T'),
        clearDraft: id.length % 2 === 0,
      })),
      fc
        .array(fc.string({ minLength: 1, maxLength: 8 }), { maxLength: 40 })
        .map((ws) => ({ type: 'draft/words' as const, words: ws.map(word) })),
      fc.integer({ min: -5, max: 5000 }).map((count) => ({ type: 'draft/tap' as const, count })),
      fc.constant({ type: 'draft/clear' as const }),
      fc
        .record({ unitMs: fc.double({ noNaN: false }), outputUnitMs: fc.double() })
        .map((patch) => ({ type: 'profile/set' as const, patch })),
    );
    fc.assert(
      fc.property(fc.array(actionArb, { maxLength: 400 }), (actions) => {
        let s: SessionState = initialSession();
        for (const a of actions) s = reduce(s, a);
        expect(s.turns.length).toBeLessThanOrEqual(MAX_TURNS);
        expect(new Set(s.turns.map((t) => t.id)).size).toBe(s.turns.length);
        expect(s.draft.words.length).toBeLessThanOrEqual(MAX_DRAFT_WORDS);
        expect(s.draft.taps).toBeGreaterThanOrEqual(0);
        expect(s.profile.unitMs).toBeGreaterThanOrEqual(50);
        expect(s.profile.unitMs).toBeLessThanOrEqual(600);
        expect(s.profile.outputUnitMs).toBeGreaterThanOrEqual(150);
        expect(s.profile.outputUnitMs).toBeLessThanOrEqual(600);
      }),
      { seed: SEED, numRuns: 100 },
    );
  });

  it('retains only the newest 200 turns, in order', () => {
    let s = initialSession();
    for (let i = 0; i < 260; i++)
      s = reduce(s, { type: 'turn/commit', turn: turn(`t${i}`, `M${i}`) });
    expect(s.turns).toHaveLength(MAX_TURNS);
    expect(s.turns[0]?.id).toBe('t60');
    expect(s.turns[MAX_TURNS - 1]?.id).toBe('t259');
  });
});

describe('persistence format', () => {
  it('round-trips and leaves connectivity out', () => {
    let s = reduce(initialSession(), { type: 'turn/commit', turn: turn('a') });
    s = reduce(s, { type: 'profile/set', patch: { unitMs: 210, calibrated: true } });
    s = reduce(s, { type: 'connectivity/set', patch: { online: false } });
    const raw = serializeSession(s);
    expect(raw).not.toContain('connectivity');
    expect(parseSession(JSON.parse(raw))).toEqual({
      ...s,
      connectivity: { online: true, llmAvailable: true },
    });
  });

  it('rejects other schema versions and non-objects, and never throws on garbage (seed)', () => {
    expect(parseSession({ schemaVersion: 2 })).toBeNull();
    expect(parseSession(null)).toBeNull();
    fc.assert(
      fc.property(fc.anything(), (x) => {
        const p = parseSession(x);
        if (p) {
          expect(p.turns.length).toBeLessThanOrEqual(MAX_TURNS);
          expect(parseSession(JSON.parse(serializeSession(p)))).toEqual(p);
        }
      }),
      { seed: SEED, numRuns: 200 },
    );
  });

  it('repairs a partly bad session: bad turns dropped, bad values defaulted, duplicates removed', () => {
    const p = parseSession({
      schemaVersion: 1,
      profile: { unitMs: 'fast', outputUnitMs: 400, calibrated: 'yes' },
      prefs: { speechRate: 99 },
      draft: { words: [{ text: 'OK' }, 7, { text: '' }], taps: -4 },
      turns: [
        { id: 'a', role: 'sender', text: 'ONE' },
        { id: 'a', role: 'sender', text: 'DUP' },
        { id: 'b', role: 'robot', text: 'X' },
        'junk',
      ],
    });
    expect(p?.profile).toMatchObject({ unitMs: 150, outputUnitMs: 400, calibrated: false });
    expect(p?.prefs.speechRate).toBe(1.3);
    expect(p?.draft).toEqual({
      words: [word('OK').text ? { text: 'OK', confidence: 1, lowConfidence: false } : word('OK')],
      taps: 0,
    });
    expect(p?.turns.map((t) => t.text)).toEqual(['ONE']);
  });
});

describe('actions from another tab', () => {
  it('accepts only conversation actions, sanitized', () => {
    expect(sanitizeRemoteAction({ type: 'profile/set', patch: { unitMs: 1 } })).toBeNull();
    expect(sanitizeRemoteAction({ type: 'session/replace', state: {} })).toBeNull();
    expect(sanitizeRemoteAction({ type: 'prefs/set', patch: {} })).toBeNull();
    expect(
      sanitizeRemoteAction({ type: 'turn/commit', turn: { id: '', role: 'sender', text: 'x' } }),
    ).toBeNull();
    expect(
      sanitizeRemoteAction({
        type: 'draft/words',
        words: [{ text: 'HI<script>', confidence: 7 }, 5],
      }),
    ).toEqual({
      type: 'draft/words',
      words: [{ text: 'HI<script>', confidence: 1, lowConfidence: false }],
    });
    expect(isSharedAction({ type: 'draft/clear' })).toBe(true);
    expect(isSharedAction({ type: 'profile/set', patch: {} })).toBe(false);
  });

  it('never throws, whatever arrives (seed)', () => {
    fc.assert(
      fc.property(fc.anything(), (x) => {
        const a = sanitizeRemoteAction(x);
        if (a) expect(isSharedAction(a)).toBe(true);
      }),
      { seed: SEED, numRuns: 300 },
    );
  });
});

describe('demo switches and reset', () => {
  it('blindfold is a separate switch that is never saved', () => {
    let s = initialSession();
    expect(s.demo.blindfold).toBe(false);
    s = reduce(s, { type: 'demo/set', patch: { blindfold: true } });
    expect(s.demo.blindfold).toBe(true);
    expect(reduce(s, { type: 'demo/set', patch: { blindfold: true } })).toBe(s);
    expect(serializeSession(s)).not.toContain('blindfold');
    expect(parseSession(JSON.parse(serializeSession(s)))?.demo.blindfold).toBe(false);
  });

  it('a hydrated state keeps this device demo switch and connectivity', () => {
    let s = reduce(initialSession(), { type: 'demo/set', patch: { blindfold: true } });
    s = reduce(s, { type: 'connectivity/set', patch: { online: false } });
    const replaced = reduce(s, { type: 'session/replace', state: initialSession() });
    expect(replaced.demo.blindfold).toBe(true);
    expect(replaced.connectivity.online).toBe(false);
  });

  it('reset clears messages and draft; calibration is kept or forgotten as asked; settings stay', () => {
    let s = initialSession();
    s = reduce(s, {
      type: 'profile/set',
      patch: { unitMs: 230, calibrated: true, outputUnitMs: 400 },
    });
    s = reduce(s, { type: 'prefs/set', patch: { speechRate: 0.9 } });
    s = reduce(s, { type: 'turn/commit', turn: turn('a') });
    s = reduce(s, { type: 'draft/words', words: [word('HI')] });
    s = reduce(s, { type: 'draft/tap', count: 3 });

    const kept = reduce(s, { type: 'session/reset', keepCalibration: true });
    expect(kept.turns).toEqual([]);
    expect(kept.draft).toEqual({ words: [], taps: 0 });
    expect(kept.profile).toEqual(s.profile);
    expect(kept.prefs).toEqual(s.prefs);

    const forgot = reduce(s, { type: 'session/reset', keepCalibration: false });
    expect(forgot.profile).toEqual({ ...s.profile, unitMs: 150, calibrated: false });
    expect(forgot.profile.outputUnitMs).toBe(400);
  });

  it('both are mirrored to the other tab, validated', () => {
    expect(isSharedAction({ type: 'session/reset', keepCalibration: true })).toBe(true);
    expect(isSharedAction({ type: 'demo/set', patch: {} })).toBe(true);
    expect(sanitizeRemoteAction({ type: 'demo/set', patch: { blindfold: 'yes' } })).toEqual({
      type: 'demo/set',
      patch: { blindfold: false },
    });
    expect(sanitizeRemoteAction({ type: 'session/reset' })).toEqual({
      type: 'session/reset',
      keepCalibration: true,
    });
    expect(sanitizeRemoteAction({ type: 'session/reset', keepCalibration: false })).toEqual({
      type: 'session/reset',
      keepCalibration: false,
    });
  });
});

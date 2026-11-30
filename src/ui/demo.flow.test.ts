// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import indexHtml from '../../index.html?raw';
import { createVibrationPlayer } from '../adapters/haptics/player';
import { createToneOut } from '../adapters/haptics/tone';
import { createByokStore } from '../adapters/llm/byok';
import type { Predictor, PredictorState } from '../adapters/llm/predictor';
import {
  createSessionStore,
  type SessionStore,
  type SessionSync,
} from '../adapters/storage/session-store';
import type { SpeechQueue } from '../adapters/tts/speech-queue';
import { createEventBus, type InputEvent } from '../core/input';
import { morseTapCount } from '../core/predict';
import { PRESETS, simulate } from '../core/sim';
import type { AppServices } from './services';
import { mountShell } from './shell/shell';

const body = /<body>([\s\S]*)<\/body>/.exec(indexHtml)?.[1] ?? '';
const settle = (ms = 150): Promise<void> => new Promise((r) => setTimeout(r, ms));
const q = <T extends Element>(sel: string): T => document.querySelector(sel) as T;
const text = (sel: string): string => q(sel)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

/** The real pipeline with only the platform edges replaced (speech, vibration, network, clock). */
function rig() {
  const clock = { t: 0, frame: null as (() => void) | null };
  const spoken: string[] = [];
  const speech: SpeechQueue = {
    speakWord: (t) => void spoken.push(t),
    flush: () => {},
    cancel: vi.fn(),
    unlock: async () => true,
    setRate: () => {},
    status: 'ready',
    pending: 0,
    onStatus: () => () => {},
    dispose: () => {},
  };
  const vib: Array<number | number[]> = [];
  const player = createVibrationPlayer({
    nav: { vibrate: (p) => (vib.push(p), true) },
    now: () => clock.t,
    raf: (cb) => ((clock.frame = cb), 1),
    cancelRaf: () => void (clock.frame = null),
    setTimer: () => 1,
    clearTimer: () => {},
  });
  const tone = createToneOut(() => null);
  let pstate: PredictorState = { kind: 'idle' };
  const pls = new Set<(s: PredictorState) => void>();
  const predictor: Predictor = {
    request: vi.fn(),
    get state() {
      return pstate;
    },
    subscribe: (l) => (pls.add(l), () => pls.delete(l)),
    dispose: () => {},
  };
  const services: Partial<AppServices> = {
    now: () => clock.t,
    createSpeech: () => speech,
    createPlayer: () => ({ player, tone }),
    createPredictor: () => predictor,
    byok: createByokStore(null),
  };
  /** Run one animation frame at time `t`. */
  const frameAt = (t: number) => {
    clock.t = t;
    const f = clock.frame;
    clock.frame = null;
    f?.();
  };
  return {
    clock,
    spoken,
    speech,
    vib,
    services,
    tone,
    frameAt,
    setPredictor: (s: PredictorState) => ((pstate = s), pls.forEach((l) => l(s))),
  };
}

let unmounts: Array<() => void> = [];
afterEach(() => {
  for (const u of unmounts) u();
  unmounts = [];
});

async function open(
  url: string,
  r = rig(),
  session: SessionStore = createSessionStore({ storage: null }),
) {
  window.history.replaceState(null, '', url);
  document.body.innerHTML = body;
  const inputBus = createEventBus<InputEvent>();
  unmounts.push(mountShell(document, { inputBus, session, services: r.services }));
  await settle(60);
  return { r, session, inputBus };
}

function tap(
  bus: ReturnType<typeof createEventBus<InputEvent>>,
  clock: { t: number },
  phrase: string,
  unit = 150,
  startMs = 0,
) {
  const { events } = simulate(phrase, {
    preset: PRESETS.healthy,
    seed: 1,
    mode: 'two-key',
    unitMs: unit,
    startMs,
  });
  for (const e of events) {
    clock.t = e.timestamp + e.duration;
    bus.publish(e);
  }
  const last = events[events.length - 1] as InputEvent;
  clock.t = last.timestamp + last.duration + 30_000;
  return events.length;
}
const click = (sel: string) => q<HTMLElement>(sel).click();
const reply = (value: string) => {
  const input = q<HTMLInputElement>('#reply-input');
  input.value = value;
  q<HTMLFormElement>('.reply').requestSubmit();
};

describe('demo tools are opt-in', () => {
  it('are absent without ?demo, so the normal app is untouched', async () => {
    await open('/#/talk');
    expect(document.querySelector('.demo')).toBeNull();
    expect(q('.talk').getAttribute('data-blindfold')).toBe('off');
  });

  it('appear with ?demo, on the same pipeline', async () => {
    await open('/?demo#/talk');
    expect(q('.demo')).not.toBeNull();
    expect(document.querySelector('.morse-key')).not.toBeNull();
    expect(document.querySelector('#reply-input')).not.toBeNull();
  });
});

describe('end to end: tap -> decode -> speech -> reply -> vibration and pulse', () => {
  it('runs the production pipeline with no canned answers', async () => {
    const { r, session, inputBus } = await open('/?demo#/talk');

    // 1. The sender taps. Words are decoded and spoken as they commit.
    const taps = tap(inputBus, r.clock, 'I NEED WATER');
    await settle();
    expect(session.getState().draft.words.map((w) => w.text)).toEqual(['I', 'NEED', 'WATER']);
    expect(session.getState().draft.taps).toBe(taps);
    expect(r.spoken).toEqual(['I', 'NEED', 'WATER']);
    expect(text('[data-slot="p-banner"] .spoken__text')).toBe('I NEED WATER');

    // 2. The telemetry shows what the real decoder is doing.
    expect(text('[data-t="word"]')).toMatch(/^WATER \(\d+% sure\)$/);
    expect(text('[data-t="unit"]')).toMatch(/^\d+ ms$/);
    expect(text('[data-t="latency"]')).toMatch(/^last [\d.]+ ms, slowest [\d.]+ ms$/);

    // 3. The sender finishes; the partner replies.
    click('[data-action="finish"]');
    expect(session.getState().turns.map((t) => [t.role, t.text])).toEqual([
      ['sender', 'I NEED WATER'],
    ]);
    r.clock.t = 100_000;
    reply('ET');
    const U = 275;
    expect(r.vib).toEqual([[U, 3 * U, 3 * U]]); // E, a letter gap, T
    r.frameAt(100_000 + 10);
    expect(q<HTMLElement>('.pulse').dataset.on).toBe('true');
    expect(text('.pulse')).toBe('· DOT');
    r.frameAt(100_000 + U + 10);
    expect(q<HTMLElement>('.pulse').dataset.on).toBe('false');
    r.frameAt(100_000 + U + 3 * U + 10);
    expect(q<HTMLElement>('.pulse').dataset.on).toBe('true');
    expect(text('.pulse')).toBe('− DASH');
    r.frameAt(100_000 + 7 * U + 10);
    expect(text('[data-slot="haptics"] [data-part="status"]')).toBe('Reply finished.');
  });

  it('shows taps saved after a suggestion is accepted', async () => {
    const s = createSessionStore({ storage: null });
    s.dispatch({
      type: 'prefs/set',
      patch: { predictionEnabled: true, speakIncrementally: false },
    });
    const { r, inputBus } = await open('/?demo#/talk', rig(), s);
    tap(inputBus, r.clock, 'I N W');
    r.setPredictor({ kind: 'ready', suggestions: ['I NEED WATER'] });
    const spent = s.getState().draft.taps;
    (document.querySelector('.suggestion') as HTMLButtonElement).click();
    expect(text('[data-t="saved"]')).toBe(String(morseTapCount('I NEED WATER') - spent));
  });
});

describe('blindfold test', () => {
  const toggle = (on: boolean) => {
    const box = q<HTMLInputElement>('[data-part="blindfold"]');
    box.checked = on;
    box.dispatchEvent(new Event('change'));
  };

  it('silences audio on the tapping device but keeps vibration and the pulse', async () => {
    const { r, session, inputBus } = await open('/?demo#/talk');
    toggle(true);
    expect(session.getState().demo.blindfold).toBe(true);
    expect(q('.talk').getAttribute('data-blindfold')).toBe('on');
    expect(r.speech.cancel).toHaveBeenCalled();

    tap(inputBus, r.clock, 'HELLO');
    await settle();
    expect(session.getState().draft.words.map((w) => w.text)).toEqual(['HELLO']); // still decoded
    expect(r.spoken).toEqual([]); // not spoken
    expect(text('[data-slot="p-banner"] [data-part="status"]')).toContain(
      'Sound is off for the blindfold test',
    );

    const tone = q<HTMLInputElement>('[data-slot="haptics"] [data-part="tone"]');
    expect(tone.disabled).toBe(true);
    expect(tone.checked).toBe(false);
    expect(text('[data-part="tone-note"]')).toContain('Sound is off during the blindfold test');

    reply('E');
    expect(r.vib).toEqual([[275]]); // vibration still fires
    r.frameAt(r.clock.t + 5);
    expect(q<HTMLElement>('.pulse').dataset.on).toBe('true'); // and so does the pulse
  });

  it('turning it off brings sound back', async () => {
    const { r, inputBus } = await open('/?demo#/talk');
    toggle(true);
    toggle(false);
    expect(q<HTMLInputElement>('[data-slot="haptics"] [data-part="tone"]').disabled).toBe(false);
    tap(inputBus, r.clock, 'HI');
    await settle();
    expect(r.spoken).toEqual(['HI']);
  });

  it('is never saved: a fresh session starts with sound on', () => {
    const s = createSessionStore({ storage: null });
    s.dispatch({ type: 'demo/set', patch: { blindfold: true } });
    const store = new Map<string, string>();
    const withStorage = createSessionStore({
      storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v) },
    });
    withStorage.dispatch({ type: 'demo/set', patch: { blindfold: true } });
    withStorage.flush();
    expect(JSON.stringify([...store.values()])).not.toContain('blindfold');
    expect(
      createSessionStore({
        storage: { getItem: (k) => store.get(k) ?? null, setItem: () => {} },
      }).getState().demo.blindfold,
    ).toBe(false);
  });

  it('the partner device keeps its sound, and the switch is mirrored between devices', async () => {
    const a: Array<(x: unknown) => void> = [];
    const b: Array<(x: unknown) => void> = [];
    const mk = (mine: typeof a, theirs: typeof b): SessionSync => ({
      post: (act) => theirs.forEach((l) => l(JSON.parse(JSON.stringify(act)))),
      onMessage: (l) => (mine.push(l), () => {}),
      close: () => {},
    });
    const partner = createSessionStore({ storage: null, sync: mk(b, a) });
    const sender = createSessionStore({ storage: null, sync: mk(a, b) });
    const pr = rig();
    await open('/?role=partner&demo#/talk', pr, partner);
    sender.dispatch({ type: 'demo/set', patch: { blindfold: true } });
    expect(partner.getState().demo.blindfold).toBe(true);
    partner.dispatch({
      type: 'draft/words',
      words: [{ text: 'HI', confidence: 1, lowConfidence: false }],
    });
    expect(pr.spoken).toEqual(['HI']); // the partner is not blindfolded
  });
});

describe('quick reset', () => {
  const resetFlow = async (keep: boolean) => {
    const s = createSessionStore({ storage: null });
    s.dispatch({ type: 'profile/set', patch: { unitMs: 230, calibrated: true } });
    const o = await open('/?demo#/talk', rig(), s);
    tap(o.inputBus, o.r.clock, 'HELLO');
    click('[data-action="finish"]');
    tap(o.inputBus, o.r.clock, 'MORE', 230, 100_000);
    await settle();
    q<HTMLInputElement>('[data-part="keep-cal"]').checked = keep;
    return { ...o, s };
  };

  it('asks first, and Cancel changes nothing', async () => {
    const { s } = await resetFlow(true);
    const confirm = q('[data-part="confirm"]');
    expect(confirm.hasAttribute('data-shown')).toBe(false);
    click('[data-action="reset"]');
    expect(confirm.hasAttribute('data-shown')).toBe(true);
    expect(text('#demo-reset-title')).toBe('Clear this conversation?');
    click('[data-action="reset-no"]');
    expect(confirm.hasAttribute('data-shown')).toBe(false);
    expect(s.getState().turns).toHaveLength(1);
    expect(s.getState().draft.words.length).toBeGreaterThan(0);
  });

  it('Escape closes the question without resetting', async () => {
    const { s } = await resetFlow(true);
    click('[data-action="reset"]');
    q('[data-part="confirm"]').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    expect(q('[data-part="confirm"]').hasAttribute('data-shown')).toBe(false);
    expect(s.getState().turns).toHaveLength(1);
  });

  it('clears messages and the draft but keeps the calibration when asked', async () => {
    const { s } = await resetFlow(true);
    click('[data-action="reset"]');
    click('[data-action="reset-yes"]');
    expect(s.getState().turns).toEqual([]);
    expect(s.getState().draft).toEqual({ words: [], taps: 0 });
    expect(s.getState().profile).toMatchObject({ unitMs: expect.any(Number), calibrated: true });
    expect(s.getState().profile.unitMs).toBeGreaterThan(150);
    expect(text('[data-slot="transcript"] .empty-state__title')).toBe('No messages yet');
  });

  it('can also forget the calibration, and the decoder starts fresh from the default', async () => {
    const { s, r, inputBus } = await resetFlow(false);
    click('[data-action="reset"]');
    click('[data-action="reset-yes"]');
    expect(s.getState().profile).toMatchObject({ unitMs: 150, calibrated: false });
    expect(text('[data-t="unit"]')).toBe('150 ms');
    tap(inputBus, r.clock, 'YES', 150, 500_000);
    await settle();
    expect(s.getState().draft.words.map((w) => w.text)).toEqual(['YES']);
  });

  it('stops a reply that is playing, and is mirrored to the other tab', async () => {
    const a: Array<(x: unknown) => void> = [];
    const b: Array<(x: unknown) => void> = [];
    const mk = (mine: typeof a, theirs: typeof b): SessionSync => ({
      post: (act) => theirs.forEach((l) => l(JSON.parse(JSON.stringify(act)))),
      onMessage: (l) => (mine.push(l), () => {}),
      close: () => {},
    });
    const sender = createSessionStore({ storage: null, sync: mk(a, b) });
    const other = createSessionStore({ storage: null, sync: mk(b, a) });
    const o = await open('/?role=sender&demo#/talk', rig(), sender);
    other.dispatch({ type: 'turn/commit', turn: other.makeTurn('partner', 'PLEASE WAIT') });
    expect(q('[data-slot="haptics"] [data-part="status"]').textContent).toContain('Playing');
    click('[data-action="reset"]');
    click('[data-action="reset-yes"]');
    expect(q('[data-slot="haptics"] [data-part="status"]').textContent).toBe('Stopped.');
    expect(other.getState().turns).toEqual([]);
    expect(o.r.vib.at(-1)).toBe(0);
  });
});

describe('demo panel accessibility', () => {
  it('has labelled controls, and the reset question is a named group tied to its button', async () => {
    await open('/?demo#/talk');
    for (const input of document.querySelectorAll<HTMLInputElement>('.demo input')) {
      expect(input.closest('label')?.textContent?.trim().length).toBeGreaterThan(3);
    }
    const btn = q('[data-action="reset"]');
    expect(btn.getAttribute('aria-controls')).toBe('demo-reset-panel');
    expect(document.getElementById('demo-reset-panel')?.getAttribute('aria-labelledby')).toBe(
      'demo-reset-title',
    );
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    click('[data-action="reset"]');
    expect(btn.getAttribute('aria-expanded')).toBe('true');
  });

  it('hides the telemetry rows on request without removing the controls', async () => {
    await open('/?demo#/talk');
    const box = q<HTMLInputElement>('[data-part="show-telemetry"]');
    box.checked = false;
    box.dispatchEvent(new Event('change'));
    expect(q<HTMLElement>('[data-part="telemetry"]').hidden).toBe(true);
    expect(q('[data-action="reset"]')).not.toBeNull();
  });
});

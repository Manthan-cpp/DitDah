// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import indexHtml from '../../index.html?raw';
import { createVibrationPlayer } from '../adapters/haptics/player';
import { createToneOut } from '../adapters/haptics/tone';
import { createByokStore } from '../adapters/llm/byok';
import type { Predictor, PredictorState } from '../adapters/llm/predictor';
import { createSessionStore, type SessionSync } from '../adapters/storage/session-store';
import type { SpeechQueue } from '../adapters/tts/speech-queue';
import { createEventBus, type InputEvent } from '../core/input';
import { PRESETS, simulate } from '../core/sim';
import type { AppServices } from './services';
import { mountShell } from './shell/shell';

const body = /<body>([\s\S]*)<\/body>/.exec(indexHtml)?.[1] ?? '';
const settle = (ms = 150): Promise<void> => new Promise((r) => setTimeout(r, ms));
const text = (sel: string): string =>
  document.querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

function fakes() {
  const spoken: Array<{ text: string; low: boolean }> = [];
  const speech: SpeechQueue = {
    speakWord: (t, o) => void spoken.push({ text: t, low: o?.lowConfidence === true }),
    flush: () => {},
    cancel: () => {},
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
    now: () => 0,
    raf: () => 1,
    cancelRaf: () => {},
    setTimer: () => 1,
    clearTimer: () => {},
  });
  const schedules: string[] = [];
  player.subscribe((e) => e.type === 'start' && schedules.push(e.schedule.morse));
  let pstate: PredictorState = { kind: 'idle' };
  const pls = new Set<(s: PredictorState) => void>();
  const requests: unknown[] = [];
  const predictor: Predictor = {
    request: vi.fn((i) => void requests.push(i)),
    get state() {
      return pstate;
    },
    subscribe: (l) => (pls.add(l), () => pls.delete(l)),
    dispose: () => {},
  };
  const clock = { t: 0 };
  const services: Partial<AppServices> = {
    now: () => clock.t,
    createSpeech: () => speech,
    createPlayer: () => ({ player, tone: createToneOut(() => null) }),
    createPredictor: () => predictor,
    byok: createByokStore(null),
  };
  return {
    clock,
    spoken,
    vib,
    schedules,
    requests,
    predictor,
    services,
    setPredictor: (s: PredictorState) => ((pstate = s), pls.forEach((l) => l(s))),
  };
}

let unmount = (): void => {};
afterEach(() => unmount());

async function open(url: string, f = fakes(), session = createSessionStore({ storage: null })) {
  window.history.replaceState(null, '', url);
  document.body.innerHTML = body;
  const inputBus = createEventBus<InputEvent>();
  unmount = mountShell(document, { inputBus, session, services: f.services });
  await settle(60);
  return { f, session, inputBus };
}

/**
 * Publish a simulated phrase as taps on the app bus, then let the silence run: the injected clock
 * jumps well past the last tap so the letter and word deadlines pass, as they would in real use.
 */
function tapPhrase(
  bus: ReturnType<typeof createEventBus<InputEvent>>,
  phrase: string,
  clock: { t: number },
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

describe('Transmit, Receive, and History tabs', () => {
  const go = async (hash: string): Promise<void> => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await settle(60);
  };
  const type = (value: string): HTMLInputElement => {
    const input = document.querySelector('.view--receive #reply-input') as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    return input;
  };
  const send = (): void =>
    (document.querySelector('.view--receive .reply') as HTMLFormElement).requestSubmit();

  it('Transmit waits 3 seconds after tapping stops before speaking the decoded captions', async () => {
    const { f, session, inputBus } = await open('/#/transmit');
    expect(document.querySelectorAll('.view--transmit .morse-key')).toHaveLength(2);
    expect(
      document.querySelector('.view--transmit [data-slot="readout"] .input-readout'),
    ).not.toBeNull();
    expect(document.querySelectorAll('.view--transmit .pace-btn')).toHaveLength(5);
    (document.querySelector('.view--transmit [data-pace-ms="400"]') as HTMLButtonElement).click();
    expect(session.getState().profile.unitMs).toBe(400);
    (document.querySelector('.view--transmit [data-pace-ms="150"]') as HTMLButtonElement).click();
    expect(session.getState().profile.unitMs).toBe(150);
    expect(document.querySelector('.view--transmit [data-slot="banner"]')).toBeNull();
    expect(document.querySelector('.view--transmit [data-slot="transcript"]')).toBeNull();
    tapPhrase(inputBus, 'I NEED WATER', f.clock);
    await settle();
    expect(session.getState().draft.words.map((w) => w.text)).toEqual(['I', 'NEED', 'WATER']);
    expect(f.spoken).toEqual([]);
    await new Promise((r) => setTimeout(r, 3100));
    expect(f.spoken.map((s) => s.text)).toEqual(['I NEED WATER']);
    // After speaking, the caption text vanishes and the spoken turn is saved for context.
    expect(session.getState().draft.words).toEqual([]);
    expect(session.getState().turns.map((t) => [t.role, t.text])).toEqual([
      ['sender', 'I NEED WATER'],
    ]);
    // A new response starts cleanly without mixing with the previous sentence.
    tapPhrase(inputBus, 'YES', f.clock);
    await settle();
    expect(session.getState().draft.words.map((w) => w.text)).toEqual(['YES']);
  }, 10000);

  it('Transmit has no reply box and does not vibrate; Receive has no keys and does not speak', async () => {
    const { f, session } = await open('/#/transmit');
    expect(document.querySelector('.view--transmit #reply-input')).toBeNull();
    session.dispatch({ type: 'turn/commit', turn: session.makeTurn('partner', 'E') });
    expect(f.vib).toEqual([]);
    await go('#/receive');
    expect(document.querySelector('.view--receive .morse-key')).toBeNull();
    session.dispatch({
      type: 'draft/words',
      words: [{ text: 'HI', confidence: 1, lowConfidence: false }],
    });
    expect(f.spoken).toEqual([]);
  });

  it('Receive shows the exact Morse of the reply as it is typed', async () => {
    await open('/#/receive');
    expect(text('.view--receive .morse-preview__empty')).toContain('Type a reply');
    type('Hi mom');
    expect(text('.view--receive .morse-preview__code')).toBe('···· ·· / −− −−− −−');
    expect(text('.view--receive .morse-preview .visually-hidden')).toBe(
      'In Morse: H, dot dot dot dot. I, dot dot. Next word. M, dash dash. O, dash dash dash. M, dash dash.',
    );
    expect(
      document.querySelector('.view--receive .morse-preview__code')?.getAttribute('aria-hidden'),
    ).toBe('true');
  });

  it('Receive warns about long replies and splits very long ones', async () => {
    await open('/#/receive');
    type('PLEASE WAIT HERE A MOMENT');
    expect(
      document.querySelector('.view--receive [data-part="count"]')?.getAttribute('data-state'),
    ).toBe('long');
    type('PLEASE WAIT HERE AND I WILL BRING YOUR MEDICINE AND SOME WATER NOW');
    expect(text('.view--receive [data-part="count"]')).toContain('sent in about');
  });

  it('sending on Receive vibrates the reply at the output unit and clears the preview', async () => {
    const s = createSessionStore({ storage: null });
    s.dispatch({ type: 'profile/set', patch: { unitMs: 120, outputUnitMs: 300 } });
    const { f } = await open('/#/receive', fakes(), s);
    type('E');
    send();
    expect(f.vib[0]).toEqual([300]);
    expect(f.schedules).toEqual(['.']);
    expect(s.getState().turns.map((t) => [t.role, t.text])).toEqual([['partner', 'E']]);
    expect(document.querySelector('.view--receive [data-slot="transcript"]')).toBeNull();
    expect(
      document.querySelector('.view--receive .morse-preview__code')?.hasAttribute('hidden'),
    ).toBe(true);
    (document.querySelector('.view--receive [data-action="replay"]') as HTMLButtonElement).click();
    expect(f.schedules).toEqual(['.', '.']);
  });

  it('switching tabs keeps one conversation in both directions', async () => {
    const { f, session, inputBus } = await open('/#/transmit');
    tapPhrase(inputBus, 'YES PLEASE', f.clock);
    (document.querySelector('.view--transmit [data-action="finish"]') as HTMLButtonElement).click();
    await go('#/receive');
    expect(document.querySelector('.view--receive [data-slot="transcript"]')).toBeNull();
    expect(session.getState().turns.map((t) => [t.role, t.text])).toEqual([
      ['sender', 'YES PLEASE'],
    ]);
    type('OK');
    send();
    await go('#/transmit');
    expect(document.querySelector('.view--transmit [data-slot="transcript"]')).toBeNull();
    expect(session.getState().turns.map((t) => [t.role, t.text])).toEqual([
      ['sender', 'YES PLEASE'],
      ['partner', 'OK'],
    ]);
  });

  it('a Transmit tab and a Receive tab stay in step through the sync channel', async () => {
    const a: Array<(r: unknown) => void> = [];
    const b: Array<(r: unknown) => void> = [];
    const mk = (mine: typeof a, theirs: typeof b): SessionSync => ({
      post: (action) => theirs.forEach((l) => l(JSON.parse(JSON.stringify(action)))),
      onMessage: (l) => (mine.push(l), () => {}),
      close: () => {},
    });
    const here = createSessionStore({ storage: null, sync: mk(a, b) });
    const there = createSessionStore({ storage: null, sync: mk(b, a) });
    const { f, inputBus } = await open('/#/transmit', fakes(), here);
    tapPhrase(inputBus, 'I NEED WATER', f.clock);
    await settle();
    expect(there.getState().draft.words.map((w) => w.text)).toEqual(['I', 'NEED', 'WATER']);
    there.dispatch({ type: 'turn/commit', turn: there.makeTurn('partner', 'COMING') });
    expect(here.getState().turns.map((t) => [t.role, t.text])).toEqual([['partner', 'COMING']]);
  });

  it('Transmit carries the demo tools with ?demo and the raw event panel with ?debug', async () => {
    await open('/?demo&debug#/transmit');
    expect(
      document.querySelector('.view--transmit [data-slot="demo"]')?.children.length,
    ).toBeGreaterThan(0);
    expect(
      document.querySelector('.view--transmit [data-slot="debug"]')?.children.length,
    ).toBeGreaterThan(0);
  });

  it('History shows messages from both Transmit and Receive, and Clear history empties them', async () => {
    const s = createSessionStore({ storage: null });
    s.dispatch({ type: 'turn/commit', turn: s.makeTurn('sender', 'I NEED WATER') });
    s.dispatch({ type: 'turn/commit', turn: s.makeTurn('partner', 'BRINGING IT NOW') });
    await open('/#/history', fakes(), s);
    expect(text('.view--history [data-part="count"]')).toBe('2 messages in context');
    const messages = [
      ...document.querySelectorAll('.view--history [data-slot="transcript"] .message__text'),
    ].map((el) => el.textContent);
    expect(messages).toEqual(['I NEED WATER', 'BRINGING IT NOW']);
    (document.querySelector('[data-action="clear-history"]') as HTMLButtonElement).click();
    expect(s.getState().turns).toEqual([]);
    expect(text('.view--history [data-part="count"]')).toBe('No messages in context');
    expect(text('.view--history [data-slot="transcript"] .empty-state__title')).toBe(
      'No conversation history yet',
    );
  });

  it('Configure modal on Transmit binds Alt and Control to Dit and Dah keys', async () => {
    const { inputBus } = await open('/#/transmit');
    const events: InputEvent[] = [];
    const off = inputBus.subscribe((e) => events.push(e));
    (document.querySelector('[data-action="configure-keys"]') as HTMLButtonElement).click();
    const modal = document.querySelector('[data-slot="key-modal"]') as HTMLElement;
    expect(modal.hidden).toBe(false);
    (modal.querySelector('[data-bind="dot"]') as HTMLButtonElement).click();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Alt', bubbles: true }));
    expect(text('[data-part="dot-value"]')).toBe('Alt');
    (modal.querySelector('[data-bind="dash"]') as HTMLButtonElement).click();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Control', bubbles: true }));
    expect(text('[data-part="dash-value"]')).toBe('Control');
    (
      modal.querySelector('.key-modal__foot [data-action="close-modal"]') as HTMLButtonElement
    ).click();
    expect(modal.hidden).toBe(true);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Alt', bubbles: true }));
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Alt', bubbles: true }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Control', bubbles: true }));
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Control', bubbles: true }));
    expect(events.map((e) => e.inputId)).toEqual(['key-dot', 'key-dash']);
    off();
  });

  it('Auto sentences toggle defaults to off (no API calls) and waits until input finishes when enabled', async () => {
    const { f, session, inputBus } = await open('/#/transmit');
    const toggle = document.querySelector(
      '[data-action="toggle-auto-sentences"]',
    ) as HTMLButtonElement;
    expect(toggle).not.toBeNull();
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(session.getState().prefs.predictionEnabled).toBe(false);

    tapPhrase(inputBus, 'HI', f.clock);
    await settle();
    expect(f.predictor.request).not.toHaveBeenCalledWith(
      expect.objectContaining({ utterance: expect.any(String) }),
    );

    toggle.click();
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(session.getState().prefs.predictionEnabled).toBe(true);

    tapPhrase(inputBus, 'HELP', f.clock);
    await settle();
    // Does not call the API mid-typing; waits for the 3-second input-complete pause.
    expect(f.predictor.request).not.toHaveBeenCalledWith(
      expect.objectContaining({ utterance: expect.stringContaining('HELP') }),
    );

    await new Promise((r) => setTimeout(r, 3100));
    expect(f.predictor.request).toHaveBeenCalledWith(
      expect.objectContaining({ utterance: expect.stringContaining('HELP') }),
    );
    f.setPredictor({ kind: 'ready', suggestions: ['Please help me.'] });
    await settle();
    expect(f.spoken.map((s) => s.text)).toEqual(['Please help me.']);
  }, 10000);

  it('Auto sentences sends the full multi-phrase turn once tapping finishes', async () => {
    const { f, inputBus } = await open('/#/transmit');
    (document.querySelector('[data-action="toggle-auto-sentences"]') as HTMLButtonElement).click();

    tapPhrase(inputBus, 'I NEED WATER', f.clock);
    await settle();
    tapPhrase(inputBus, 'THANK YOU', f.clock);
    await settle();
    expect(f.predictor.request).not.toHaveBeenCalledWith(
      expect.objectContaining({ utterance: expect.any(String) }),
    );

    await new Promise((r) => setTimeout(r, 3100));
    expect(f.predictor.request).toHaveBeenLastCalledWith(
      expect.objectContaining({ utterance: 'I NEED WATER THANK YOU' }),
    );
    f.setPredictor({ kind: 'ready', suggestions: ['I need water, thank you.'] });
    await settle();
    expect(f.spoken.map((s) => s.text)).toEqual(['I need water, thank you.']);
  }, 10000);
});

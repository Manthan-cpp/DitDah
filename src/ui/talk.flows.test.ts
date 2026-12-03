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
import { morseTapCount } from '../core/predict';
import { PRESETS, simulate } from '../core/sim';
import type { AppServices } from './services';
import { mountShell } from './shell/shell';
import { bindSpeechEffects } from './views/talk-effects';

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

describe('decoding to speech and the draft', () => {
  it('decodes taps into words, speaks each as it is decoded, and shows them', async () => {
    const { f, session, inputBus } = await open('/#/talk');
    const taps = tapPhrase(inputBus, 'I NEED WATER', f.clock);
    await settle(); // silence after the last tap flushes the final word
    expect(session.getState().draft.words.map((w) => w.text)).toEqual(['I', 'NEED', 'WATER']);
    expect(session.getState().draft.taps).toBe(taps);
    expect(f.spoken.map((s) => s.text)).toEqual(['I', 'NEED', 'WATER']);
    expect(text('.view--talk [data-slot="draft"] .draft__words')).toBe('I NEED WATER');
    expect(text('.view--talk [data-slot="p-banner"] .spoken__text')).toBe('I NEED WATER');
  });

  it('learns the user speed and keeps it for next time', async () => {
    const { f, session, inputBus } = await open('/#/talk');
    expect(session.getState().profile.unitMs).toBe(150);
    tapPhrase(inputBus, 'PLEASE CALL MY DAUGHTER', f.clock, 230);
    await settle();
    expect(session.getState().profile.unitMs).toBeGreaterThan(190);
  });

  it('Finish sends the message, empties the draft, and does not speak it twice', async () => {
    const { f, session, inputBus } = await open('/#/talk');
    tapPhrase(inputBus, 'YES PLEASE', f.clock);
    (document.querySelector('[data-action="finish"]') as HTMLButtonElement).click();
    const { turns, draft } = session.getState();
    expect(turns.map((t) => [t.role, t.text])).toEqual([['sender', 'YES PLEASE']]);
    expect(draft).toEqual({ words: [], taps: 0 });
    expect(f.spoken.map((s) => s.text)).toEqual(['YES', 'PLEASE']);
    expect(text('.view--talk [data-slot="transcript"] .message__text')).toBe('YES PLEASE');
  });

  it('with incremental speech off, the finished message is spoken once, whole', async () => {
    const s = createSessionStore({ storage: null });
    s.dispatch({ type: 'prefs/set', patch: { speakIncrementally: false } });
    const { f, inputBus } = await open('/#/talk', fakes(), s);
    tapPhrase(inputBus, 'YES PLEASE', f.clock);
    expect(f.spoken).toEqual([]);
    (document.querySelector('[data-action="finish"]') as HTMLButtonElement).click();
    expect(f.spoken.map((x) => x.text)).toEqual(['YES PLEASE']);
  });

  it('Clear throws the draft away without sending or speaking anything more', async () => {
    const { f, session, inputBus } = await open('/#/talk');
    tapPhrase(inputBus, 'OOPS', f.clock);
    const spokenBefore = f.spoken.length;
    (document.querySelector('[data-action="clear"]') as HTMLButtonElement).click();
    expect(session.getState().draft).toEqual({ words: [], taps: 0 });
    expect(session.getState().turns).toEqual([]);
    expect(f.spoken).toHaveLength(spokenBefore);
  });

  it('a new message after Finish decodes cleanly (no leftover state)', async () => {
    const { f, session, inputBus } = await open('/#/talk');
    tapPhrase(inputBus, 'HELLO', f.clock);
    (document.querySelector('[data-action="finish"]') as HTMLButtonElement).click();
    tapPhrase(inputBus, 'THANK YOU', f.clock, 150, 60_000);
    (document.querySelector('[data-action="finish"]') as HTMLButtonElement).click();
    expect(session.getState().turns.map((t) => t.text)).toEqual(['HELLO', 'THANK YOU']);
  });
});

describe('partner reply as vibration', () => {
  it('vibrates at the output unit, never the input unit, and shows it in the transcript', async () => {
    const s = createSessionStore({ storage: null });
    s.dispatch({ type: 'profile/set', patch: { unitMs: 120, outputUnitMs: 300 } });
    const { f } = await open('/#/talk', fakes(), s);
    const input = document.querySelector('#reply-input') as HTMLInputElement;
    input.value = 'E';
    (document.querySelector('.reply') as HTMLFormElement).requestSubmit();
    expect(f.vib[0]).toEqual([300]);
    expect(f.vib[0]).not.toEqual([120]);
    expect(f.schedules).toEqual(['.']);
    expect(text('.view--talk [data-slot="transcript"] .message--partner .message__text')).toBe('E');
  });

  it('sends a long reply in parts with a rest between', async () => {
    const { f } = await open('/#/talk');
    const input = document.querySelector('#reply-input') as HTMLInputElement;
    input.value = 'PLEASE WAIT HERE AND I WILL BRING YOUR MEDICINE AND SOME WATER NOW';
    input.dispatchEvent(new Event('input'));
    expect(text('[data-part="count"]')).toContain('sent in about');
    (document.querySelector('.reply') as HTMLFormElement).requestSubmit();
    expect(f.schedules[0]?.split(' // ')).toHaveLength(2);
  });

  it('replays the last reply on request', async () => {
    const { f } = await open('/#/talk');
    const input = document.querySelector('#reply-input') as HTMLInputElement;
    input.value = 'OK';
    (document.querySelector('.reply') as HTMLFormElement).requestSubmit();
    (document.querySelector('[data-action="replay"]') as HTMLButtonElement).click();
    expect(f.schedules).toEqual(['--- -.-', '--- -.-']);
  });
});

describe('phrase suggestions (Law 1 and Law 7)', () => {
  const enable = (s: ReturnType<typeof createSessionStore>) =>
    s.dispatch({ type: 'prefs/set', patch: { predictionEnabled: true } });

  it('asks only with decoded text and recent turns, and only after a pause', async () => {
    const s = createSessionStore({ storage: null });
    enable(s);
    s.dispatch({
      type: 'turn/commit',
      turn: s.makeTurn('partner', 'DO YOU NEED ANYTHING', { confidence: 0.2, tapsSaved: 4 }),
    });
    const { f, inputBus } = await open('/#/talk', fakes(), s);
    tapPhrase(inputBus, 'HELP ME', f.clock);
    await settle();
    expect(f.requests.length).toBeGreaterThan(0);
    for (const r of f.requests as Array<{ utterance: string; turns: unknown[] }>) {
      expect(Object.keys(r).sort()).toEqual(['turns', 'utterance']);
      expect(r.turns).toEqual([{ role: 'partner', text: 'DO YOU NEED ANYTHING' }]);
      expect(JSON.stringify(r)).not.toMatch(
        /timestamp|duration|unitMs|confidence|tapsSaved|\d{4,}/,
      );
    }
    expect((f.requests.at(-1) as { utterance: string }).utterance).toBe('HELP ME');
  });

  it('never asks while suggestions are off', async () => {
    const { f, inputBus } = await open('/#/talk');
    tapPhrase(inputBus, 'HELP ME', f.clock);
    await settle();
    expect(f.requests.filter((r) => r !== null)).toEqual([]);
  });

  it('nothing is spoken or sent until a suggestion is tapped; tapping it commits and speaks it, with taps saved', async () => {
    const s = createSessionStore({ storage: null });
    enable(s);
    s.dispatch({ type: 'prefs/set', patch: { speakIncrementally: false } });
    const { f, inputBus } = await open('/#/talk', fakes(), s);
    tapPhrase(inputBus, 'I N W', f.clock);
    f.setPredictor({ kind: 'ready', suggestions: ['I NEED WATER', 'I NEED WALKING HELP'] });
    const spent = s.getState().draft.taps;
    expect(f.spoken).toEqual([]);
    expect(s.getState().turns).toEqual([]);
    (document.querySelectorAll('.suggestion')[0] as HTMLButtonElement).click();
    const turn = s.getState().turns[0];
    expect(turn).toMatchObject({
      role: 'sender',
      text: 'I NEED WATER',
      tapsSaved: morseTapCount('I NEED WATER') - spent,
    });
    expect(turn?.tapsSaved).toBeGreaterThan(0);
    expect(f.spoken.map((x) => x.text)).toEqual(['I NEED WATER']);
    expect(s.getState().draft).toEqual({ words: [], taps: 0 });
    expect(text('.view--talk [data-slot="transcript"] .message__meta')).toContain(
      `Saved ${turn?.tapsSaved} taps`,
    );
    expect(text('.suggestions__saved')).toBe(`Taps saved this session: ${turn?.tapsSaved}`);
  });

  it('without internet or a key, decoding and speech carry on and the strip says so', async () => {
    const s = createSessionStore({ storage: null });
    enable(s);
    const { f, inputBus } = await open('/#/talk', fakes(), s);
    f.setPredictor({ kind: 'unavailable', reason: 'not-configured' });
    expect(text('.suggestions__status')).toContain('Offline — Manual Morse Active');
    tapPhrase(inputBus, 'HELLO', f.clock);
    await settle();
    expect(s.getState().draft.words.map((w) => w.text)).toEqual(['HELLO']);
    expect(f.spoken.map((x) => x.text)).toEqual(['HELLO']);
    expect(s.getState().connectivity.llmAvailable).toBe(false);
  });
});

describe('who sees what', () => {
  const panes = () => ({
    sender: !!document.querySelector('.morse-key'),
    partner: !!document.querySelector('#reply-input'),
    role: document.querySelector<HTMLElement>('.talk')?.dataset.role,
  });

  it('default: both sides are built (split screen at 900 px and wider)', async () => {
    await open('/#/talk');
    expect(panes()).toEqual({ sender: true, partner: true, role: undefined });
  });

  it('?role=partner builds only the partner side', async () => {
    await open('/?role=partner#/talk');
    expect(panes()).toEqual({ sender: false, partner: true, role: 'partner' });
  });

  it('?role=sender builds only the sender side', async () => {
    await open('/?role=sender#/talk');
    expect(panes()).toEqual({ sender: true, partner: false, role: 'sender' });
  });

  it('the page heading is always visible and focusable, whichever side is shown', async () => {
    await open('/?role=partner#/talk');
    const h1 = document.querySelector('.view--talk h1') as HTMLElement;
    expect(h1.closest('.talk__pane')).toBeNull();
  });
});

describe('two devices on one machine', () => {
  function link() {
    const a: Array<(r: unknown) => void> = [];
    const b: Array<(r: unknown) => void> = [];
    const mk = (mine: typeof a, theirs: typeof b): SessionSync => ({
      post: (action) => theirs.forEach((l) => l(JSON.parse(JSON.stringify(action)))),
      onMessage: (l) => (mine.push(l), () => {}),
      close: () => {},
    });
    return { sa: mk(a, b), sb: mk(b, a) };
  }

  it('words tapped on the sender tab are spoken on the partner tab, and the reply is felt on the sender', async () => {
    const { sa, sb } = link();
    const senderSession = createSessionStore({ storage: null, sync: sa });
    const partnerSession = createSessionStore({ storage: null, sync: sb });
    const partnerSpeech = fakes();
    bindSpeechEffects(partnerSession, partnerSpeech.services.createSpeech?.() as SpeechQueue);

    const { f, inputBus } = await open('/?role=sender#/talk', fakes(), senderSession);
    tapPhrase(inputBus, 'I NEED WATER', f.clock);
    await settle();
    expect(partnerSession.getState().draft.words.map((w) => w.text)).toEqual([
      'I',
      'NEED',
      'WATER',
    ]);
    expect(partnerSpeech.spoken.map((s) => s.text)).toEqual(['I', 'NEED', 'WATER']);
    expect(f.spoken).toEqual([]); // the sender tab does not speak

    partnerSession.dispatch({ type: 'turn/commit', turn: partnerSession.makeTurn('partner', 'E') });
    expect(f.vib[0]).toEqual([275]); // felt on the sender's device
    expect(text('.view--talk [data-slot="transcript"] .message--partner .message__text')).toBe('E');
  });
});

describe('settings', () => {
  const open2 = async (s = createSessionStore({ storage: null }), byok = createByokStore(null)) => {
    const f = fakes();
    f.services.byok = byok;
    window.history.replaceState(null, '', '/#/settings');
    document.body.innerHTML = body;
    unmount = mountShell(document, {
      inputBus: createEventBus<InputEvent>(),
      session: s,
      services: f.services,
    });
    await settle(60);
    return { s, byok };
  };
  const change = (sel: string, value: string) => {
    const el = document.querySelector(sel) as HTMLSelectElement;
    el.value = value;
    el.dispatchEvent(new Event('change'));
  };
  const click = (sel: string) => (document.querySelector(sel) as HTMLElement).click();

  it('shows the saved values, and the reply vibration speed is separate from the tapping rhythm', async () => {
    const s = createSessionStore({ storage: null });
    s.dispatch({
      type: 'profile/set',
      patch: { unitMs: 210, calibrated: true, outputUnitMs: 350 },
    });
    await open2(s);
    expect(text('[data-setting="rhythm"]')).toBe('Calibrated: about 210 ms per dot');
    expect((document.querySelector('#set-output-unit') as HTMLSelectElement).value).toBe('350');
    change('#set-output-unit', '400');
    expect(s.getState().profile).toMatchObject({ outputUnitMs: 400, unitMs: 210 });
  });

  it('saves speech settings', async () => {
    const { s } = await open2();
    change('#set-rate', '0.9');
    const box = document.querySelector('[data-setting="incremental"]') as HTMLInputElement;
    box.checked = false;
    box.dispatchEvent(new Event('change'));
    expect(s.getState().prefs).toMatchObject({ speechRate: 0.9, speakIncrementally: false });
  });

  it('phrase suggestions stay off until the notice is read and confirmed; Cancel leaves them off', async () => {
    const { s } = await open2();
    const notice = () => document.querySelector('[data-part="consent"]') as HTMLElement;
    expect(notice().hasAttribute('data-shown')).toBe(false);
    click('[data-action="predict-toggle"]');
    expect(notice().hasAttribute('data-shown')).toBe(true);
    expect(text('[data-part="consent"]')).toContain(
      'Google may use what you send to improve its products',
    );
    expect(text('[data-part="consent"]')).toContain(
      'tap timing, rhythm, and settings never leave this device',
    );
    expect(s.getState().prefs.predictionEnabled).toBe(false);
    click('[data-action="consent-no"]');
    expect(s.getState().prefs.predictionEnabled).toBe(false);
    expect(notice().hasAttribute('data-shown')).toBe(false);
    click('[data-action="predict-toggle"]');
    click('[data-action="consent-yes"]');
    expect(s.getState().prefs.predictionEnabled).toBe(true);
    expect(text('[data-setting="predict-state"]')).toBe('On');
    click('[data-action="predict-toggle"]');
    expect(s.getState().prefs.predictionEnabled).toBe(false);
  });

  it('keeps an optional own key on this device only, validates it, and can remove it', async () => {
    const { s, byok } = await open2();
    const input = document.querySelector('#set-byok') as HTMLInputElement;
    expect(input.type).toBe('password');
    input.value = 'nope';
    click('[data-action="byok-save"]');
    expect(text('[data-setting="byok-state"]')).toContain('does not look like an API key');
    input.value = 'FakeKeyForTests_0123456789_abcdef';
    click('[data-action="byok-save"]');
    expect(byok.get()).toBe('FakeKeyForTests_0123456789_abcdef');
    expect(text('[data-setting="byok-state"]')).toContain('ends in cdef');
    expect(input.value).toBe('');
    expect(JSON.stringify(s.getState())).not.toContain('FakeKey'); // not in the session, so never synced
    click('[data-action="byok-clear"]');
    expect(byok.get()).toBeNull();
  });
});

describe('Transmit and Receive tabs', () => {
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

  it('Transmit decodes taps into words, speaks them, and shows them in the captions', async () => {
    const { f, session, inputBus } = await open('/#/transmit');
    expect(document.querySelectorAll('.view--transmit .morse-key')).toHaveLength(2);
    expect(document.querySelector('.view--transmit [data-slot="readout"]')?.children.length).toBe(
      1,
    );
    expect(document.querySelector('.view--transmit [data-slot="banner"]')).toBeNull();
    expect(document.querySelector('.view--transmit [data-slot="transcript"]')).toBeNull();
    tapPhrase(inputBus, 'I NEED WATER', f.clock);
    await settle();
    expect(session.getState().draft.words.map((w) => w.text)).toEqual(['I', 'NEED', 'WATER']);
    expect(f.spoken.map((s) => s.text)).toEqual(['I', 'NEED', 'WATER']);
    expect(text('.view--transmit [data-slot="draft"] .draft__words')).toBe('I NEED WATER');
  });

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
    expect(text('.view--receive [data-slot="transcript"] .message--partner .message__text')).toBe(
      'E',
    );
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
    expect(text('.view--receive [data-slot="transcript"] .message--sender .message__text')).toBe(
      'YES PLEASE',
    );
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
});

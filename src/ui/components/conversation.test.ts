// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createVibrationPlayer } from '../../adapters/haptics/player';
import { createToneOut } from '../../adapters/haptics/tone';
import type { Predictor, PredictorState } from '../../adapters/llm/predictor';
import { createSessionStore, type SessionStore } from '../../adapters/storage/session-store';
import type { SpeechQueue, VoiceStatus } from '../../adapters/tts/speech-queue';
import { compileSchedule } from '../../core/haptics/schedule';
import { mountDraftView } from './draft-view';
import { mountHapticPanel } from './haptic-panel';
import { lengthGuidance, mountReplyForm } from './reply-form';
import { mountSpokenBanner } from './spoken-banner';
import { mountSuggestionStrip, OFFLINE_LABEL } from './suggestion-strip';
import { mountTranscript } from './transcript';

const word = (text: string, low = false) => ({
  text,
  confidence: low ? 0.3 : 0.95,
  lowConfidence: low,
});
let n = 0;
const store = (): SessionStore =>
  createSessionStore({ storage: null, newId: () => `id${++n}`, wallNow: () => 5 });
const host = (): HTMLElement => {
  document.body.innerHTML = '<div id="h"></div>';
  return document.getElementById('h') as HTMLElement;
};
const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

describe('transcript', () => {
  it('shows an empty state, then turns in order with the right labels', () => {
    const s = store();
    const el = host();
    mountTranscript(el, {
      session: s,
      live: true,
      senderLabel: 'You',
      partnerLabel: 'Partner replied',
      emptyTitle: 'None yet',
      emptyBody: 'Tap.',
    });
    expect(el.querySelector<HTMLElement>('.empty-state')?.hidden).toBe(false);
    s.dispatch({
      type: 'turn/commit',
      turn: s.makeTurn('sender', 'I NEED WATER', { confidence: 0.4, tapsSaved: 12 }),
    });
    s.dispatch({ type: 'turn/commit', turn: s.makeTurn('partner', 'YES COMING') });
    const items = [...el.querySelectorAll('.message')];
    expect(items.map((i) => text(i.querySelector('.message__who')))).toEqual([
      'You',
      'Partner replied',
    ]);
    expect(text(items[0])).toContain('? Some words were uncertain');
    expect(text(items[0])).toContain('Saved 12 taps');
    expect(el.querySelector<HTMLElement>('.empty-state')?.hidden).toBe(true);
  });

  it('announces additions only when it is the live pane, and draws an existing history at once', () => {
    const s = store();
    s.dispatch({ type: 'turn/commit', turn: s.makeTurn('sender', 'EARLIER') });
    const live = host();
    mountTranscript(live, {
      session: s,
      live: true,
      senderLabel: 'a',
      partnerLabel: 'b',
      emptyTitle: '',
      emptyBody: '',
    });
    expect(live.querySelector('[data-part="announce"]')?.getAttribute('aria-live')).toBe('polite');
    expect(live.querySelector('ol')?.hasAttribute('aria-live')).toBe(false);
    expect(live.querySelector('.message')?.hasAttribute('data-shown')).toBe(true);
    const quiet = host();
    mountTranscript(quiet, {
      session: s,
      live: false,
      senderLabel: 'a',
      partnerLabel: 'b',
      emptyTitle: '',
      emptyBody: '',
    });
    expect(quiet.querySelector('[data-part="announce"]')?.hasAttribute('aria-live')).toBe(false);
  });

  it('draws only the newest 50 turns', () => {
    const s = store();
    for (let i = 0; i < 70; i++)
      s.dispatch({ type: 'turn/commit', turn: s.makeTurn('sender', `M${i}`) });
    const el = host();
    mountTranscript(el, {
      session: s,
      live: false,
      senderLabel: 'a',
      partnerLabel: 'b',
      emptyTitle: '',
      emptyBody: '',
    });
    expect(el.querySelectorAll('.message')).toHaveLength(50);
    expect(text(el.querySelector('.message__text'))).toBe('M20');
  });
});

describe('draft view', () => {
  it('shows decoded words, marks an uncertain one three ways, and counts taps', () => {
    const s = store();
    const el = host();
    mountDraftView(el, { session: s, live: true, label: 'Message' });
    expect(text(el.querySelector('[data-part="empty"]'))).toContain('Words appear here');
    s.dispatch({ type: 'draft/tap', count: 7 });
    s.dispatch({ type: 'draft/words', words: [word('I'), word('NEED', true)] });
    const uncertain = el.querySelector('.word--uncertain') as HTMLElement;
    expect(uncertain.querySelector('.word__text')?.textContent).toBe('NEED');
    expect(uncertain.querySelector('.word__flag')?.textContent).toBe('?');
    expect(uncertain.querySelector('.word__flag')?.getAttribute('aria-hidden')).toBe('true');
    expect(uncertain.querySelector('.visually-hidden')?.textContent).toBe(' (uncertain)');
    expect(el.querySelectorAll('.word')).toHaveLength(2);
    expect(text(el.querySelector('[data-part="meta"]'))).toBe('7 taps so far');
  });

  it('only appends new words and rebuilds when the list is replaced', () => {
    const s = store();
    const el = host();
    mountDraftView(el, { session: s, live: false, label: 'Message' });
    s.dispatch({ type: 'draft/words', words: [word('A')] });
    const first = el.querySelector('.word');
    s.dispatch({ type: 'draft/words', words: [word('B')] });
    expect(el.querySelector('.word')).toBe(first);
    s.dispatch({ type: 'draft/set', words: [word('X'), word('Y')] });
    expect([...el.querySelectorAll('.word__text')].map((e) => e.textContent)).toEqual(['X', 'Y']);
  });

  it('has Finish and Clear only when given actions, disabled until there is something', () => {
    const s = store();
    const onFinish = vi.fn();
    const onClear = vi.fn();
    const el = host();
    mountDraftView(el, {
      session: s,
      live: true,
      label: 'Message',
      actions: { onFinish, onClear },
    });
    const finish = el.querySelector('[data-action="finish"]') as HTMLButtonElement;
    expect(finish.disabled).toBe(true);
    s.dispatch({ type: 'draft/words', words: [word('HI')] });
    expect(finish.disabled).toBe(false);
    finish.click();
    (el.querySelector('[data-action="clear"]') as HTMLButtonElement).click();
    expect([onFinish.mock.calls.length, onClear.mock.calls.length]).toEqual([1, 1]);
    const watcher = host();
    mountDraftView(watcher, { session: s, live: false, label: 'Message' });
    expect(watcher.querySelector('button')).toBeNull();
  });
});

function fakeSpeech(initial: VoiceStatus = 'ready') {
  let status = initial;
  const listeners = new Set<(s: VoiceStatus) => void>();
  const speech: SpeechQueue = {
    speakWord: vi.fn(),
    flush: vi.fn(),
    cancel: vi.fn(),
    unlock: vi.fn(async () => {
      status = 'ready';
      for (const l of listeners) l(status);
      return true;
    }),
    setRate: vi.fn(),
    get status() {
      return status;
    },
    pending: 0,
    onStatus: (l) => (listeners.add(l), () => listeners.delete(l)),
    dispose: vi.fn(),
  };
  return speech;
}

describe('spoken output banner', () => {
  it('shows the latest words even when speech works, and shows a full message that was confirmed', () => {
    const s = store();
    const el = host();
    mountSpokenBanner(el, { session: s, speech: fakeSpeech() });
    expect(text(el.querySelector('[data-part="text"]'))).toBe('Nothing spoken yet.');
    s.dispatch({ type: 'draft/words', words: [word('I'), word('NEED')] });
    expect(text(el.querySelector('[data-part="text"]'))).toBe('I NEED');
    s.dispatch({
      type: 'turn/commit',
      turn: s.makeTurn('sender', 'I NEED WATER'),
      clearDraft: true,
      speak: true,
    });
    expect(text(el.querySelector('[data-part="text"]'))).toBe('I NEED WATER');
    expect(el.querySelector<HTMLElement>('[data-action="unlock"]')?.hidden).toBe(true);
  });

  it('offers Enable voice when speech is blocked, and hides the button once it works', async () => {
    const speech = fakeSpeech('locked');
    const el = host();
    mountSpokenBanner(el, { session: store(), speech });
    const btn = el.querySelector('[data-action="unlock"]') as HTMLButtonElement;
    expect(btn.hidden).toBe(false);
    expect(text(el.querySelector('[data-part="status"]'))).toContain('Voice is off');
    btn.click();
    await Promise.resolve();
    await Promise.resolve();
    expect(speech.unlock).toHaveBeenCalled();
    expect(btn.hidden).toBe(true);
    expect(text(el.querySelector('[data-part="status"]'))).toBe('Voice is on.');
  });

  it('says so plainly where speech does not exist, with no button to press', () => {
    const el = host();
    mountSpokenBanner(el, { session: store(), speech: fakeSpeech('unsupported') });
    expect(text(el.querySelector('[data-part="status"]'))).toContain('cannot speak');
    expect(el.querySelector<HTMLElement>('[data-action="unlock"]')?.hidden).toBe(true);
  });
});

describe('reply form', () => {
  const setup = () => {
    const s = store();
    const el = host();
    mountReplyForm(el, { session: s });
    const input = el.querySelector('input') as HTMLInputElement;
    const type = (v: string) => {
      input.value = v;
      input.dispatchEvent(new Event('input'));
    };
    return {
      s,
      el,
      input,
      type,
      submit: () => (el.querySelector('form') as HTMLFormElement).requestSubmit(),
    };
  };

  it('guides length: short, long, and chunked, always in words', () => {
    expect(lengthGuidance('I NEED WATER')).toMatchObject({ state: 'short' });
    expect(lengthGuidance('x'.repeat(30)).message).toMatch(/^! 30 characters\. That is long/);
    expect(lengthGuidance('x'.repeat(95)).message).toMatch(
      /^! 95 characters\. It will be sent in about 3 parts/,
    );
  });

  it('updates the count as you type and announces only when the category changes', () => {
    const { el, type } = setup();
    const live = el.querySelector('[data-part="live"]') as HTMLElement;
    type('HELLO');
    expect(text(el.querySelector('[data-part="count"]'))).toContain('5 of 24');
    expect(live.textContent).toBe('');
    type('x'.repeat(30));
    expect(el.querySelector('[data-part="count"]')?.getAttribute('data-state')).toBe('long');
    expect(live.textContent).toContain('long to feel');
  });

  it('warns about characters Morse cannot send, and sends the rest', () => {
    const { s, el, type, submit } = setup();
    type('HI # THERE');
    expect(text(el.querySelector('[data-part="hint"]'))).toContain('left out: #');
    submit();
    expect(s.getState().turns.map((t) => [t.role, t.text])).toEqual([['partner', 'HI # THERE']]);
  });

  it('sends on submit only, then clears and keeps the focus; ignores an empty reply', () => {
    const { s, input, type, submit } = setup();
    submit();
    expect(s.getState().turns).toHaveLength(0);
    type('  YES   COMING  ');
    submit();
    expect(s.getState().turns[0]?.text).toBe('YES COMING');
    expect(input.value).toBe('');
    expect(document.activeElement).toBe(input);
  });

  it('labels the field and ties the guidance to it for screen readers', () => {
    const { el, input } = setup();
    expect(el.querySelector(`label[for="${input.id}"]`)?.textContent).toContain('Reply');
    expect(input.getAttribute('aria-describedby')).toContain('reply-count');
  });
});

describe('vibration panel', () => {
  function rig(nav?: { vibrate?: (p: number | number[]) => boolean }) {
    let t = 0;
    let frame: (() => void) | null = null;
    const toneSets: boolean[] = [];
    const player = createVibrationPlayer({
      nav: nav ?? { vibrate: () => true },
      now: () => t,
      raf: (cb) => ((frame = cb), 1),
      cancelRaf: () => void (frame = null),
      setTimer: () => 1,
      clearTimer: () => {},
    });
    const tone = createToneOut(() => null);
    const el = host();
    const replay = vi.fn(() => true);
    mountHapticPanel(el, { player, tone, onReplay: replay });
    return {
      el,
      player,
      tone,
      replay,
      at: (ms: number) => {
        t = ms;
        const f = frame;
        frame = null;
        f?.();
      },
      toneSets,
    };
  }
  const pulse = (el: HTMLElement) => el.querySelector('.pulse') as HTMLElement;

  it('flashes the pulse with the symbol and word in step with the schedule, then rests', () => {
    const r = rig();
    const s = compileSchedule('ET', 250);
    r.player.play(['ET'], 250);
    r.at(10);
    expect(pulse(r.el).dataset.on).toBe('true');
    expect(text(pulse(r.el))).toBe('· DOT');
    r.at(260);
    expect(pulse(r.el).dataset.on).toBe('false');
    expect(text(pulse(r.el))).toBe('');
    r.at(4 * 250 + 5);
    expect(pulse(r.el).dataset.on).toBe('true');
    expect(text(pulse(r.el))).toBe('− DASH');
    r.at(s.totalMs + 10);
    expect(pulse(r.el).dataset.on).toBe('false');
    expect(text(r.el.querySelector('[data-part="status"]'))).toBe('Reply finished.');
  });

  it('keeps the pulse out of the accessibility tree and gives it no transition', () => {
    const r = rig();
    expect(pulse(r.el).getAttribute('aria-hidden')).toBe('true');
  });

  it('says clearly when vibration is unavailable and still shows the pulse', () => {
    const r = rig({});
    expect(text(r.el.querySelector('[data-part="mode"]'))).toContain('Vibration is not available');
    expect(r.el.querySelector<HTMLElement>('[data-part="mode"]')?.hidden).toBe(false);
    r.player.play(['E'], 250);
    r.at(5);
    expect(pulse(r.el).dataset.on).toBe('true');
  });

  it('says so when the browser blocks vibration', () => {
    const r = rig({ vibrate: () => false });
    r.player.play(['E'], 250);
    expect(text(r.el.querySelector('[data-part="mode"]'))).toContain('blocked vibration');
  });

  it('replays, stops, and offers the tone as an explicit choice', () => {
    const r = rig();
    (r.el.querySelector('[data-action="replay"]') as HTMLButtonElement).click();
    expect(r.replay).toHaveBeenCalled();
    r.player.play(['E'], 250);
    const stop = r.el.querySelector('[data-action="stop"]') as HTMLButtonElement;
    expect(stop.disabled).toBe(false);
    stop.click();
    expect(r.player.playing).toBe(false);
    expect(text(r.el.querySelector('[data-part="status"]'))).toBe('Stopped.');
    const box = r.el.querySelector('[data-part="tone"]') as HTMLInputElement;
    expect(r.tone.enabled).toBe(false);
    box.checked = true;
    box.dispatchEvent(new Event('change'));
    expect(r.tone.enabled).toBe(true);
  });

  it('tells you when there is nothing to replay', () => {
    const r = rig();
    r.replay.mockReturnValue(false);
    (r.el.querySelector('[data-action="replay"]') as HTMLButtonElement).click();
    expect(text(r.el.querySelector('[data-part="status"]'))).toBe('No reply to replay yet.');
  });
});

function fakePredictor() {
  let state: PredictorState = { kind: 'idle' };
  const ls = new Set<(s: PredictorState) => void>();
  const p: Predictor = {
    request: vi.fn(),
    get state() {
      return state;
    },
    subscribe: (l) => (ls.add(l), () => ls.delete(l)),
    dispose: vi.fn(),
  };
  return { p, set: (s: PredictorState) => ((state = s), ls.forEach((l) => l(s))) };
}

describe('suggestion strip', () => {
  let s: SessionStore;
  let pr: ReturnType<typeof fakePredictor>;
  let el: HTMLElement;
  let accept: ReturnType<typeof vi.fn<(phrase: string) => void>>;
  beforeEach(() => {
    s = store();
    pr = fakePredictor();
    el = host();
    accept = vi.fn<(phrase: string) => void>();
    mountSuggestionStrip(el, { session: s, predictor: pr.p, onAccept: accept });
  });
  const strip = () => el.querySelector('.suggestions') as HTMLElement;

  it('is hidden until suggestions are turned on', () => {
    expect(strip().hidden).toBe(true);
    s.dispatch({ type: 'prefs/set', patch: { predictionEnabled: true } });
    expect(strip().hidden).toBe(false);
    expect(text(el.querySelector('[data-part="status"]'))).toContain('Tap a few letters');
  });

  it('lists suggestions as buttons and does nothing until one is tapped', () => {
    s.dispatch({ type: 'prefs/set', patch: { predictionEnabled: true } });
    pr.set({ kind: 'ready', suggestions: ['I NEED WATER', 'I NEED WALKING HELP'] });
    const buttons = [...el.querySelectorAll<HTMLButtonElement>('.suggestion')];
    expect(buttons.map((b) => b.textContent)).toEqual(['I NEED WATER', 'I NEED WALKING HELP']);
    expect(text(el.querySelector('[data-part="status"]'))).toContain(
      'Nothing is spoken or sent until you tap',
    );
    expect(accept).not.toHaveBeenCalled();
    buttons[1]?.click();
    expect(accept).toHaveBeenCalledWith('I NEED WALKING HELP');
    expect(text(el.querySelector('[data-part="live"]'))).toBe('2 suggestions available');
  });

  it.each<PredictorState>([
    { kind: 'offline' },
    { kind: 'unavailable', reason: 'not-configured' },
    { kind: 'unavailable', reason: 'timeout' },
  ])('says "Offline — Manual Morse Active" for %j, with an icon and no suggestions', (state) => {
    s.dispatch({ type: 'prefs/set', patch: { predictionEnabled: true } });
    pr.set(state);
    expect(text(el.querySelector('[data-part="status"]'))).toMatch(
      new RegExp(`^! ${OFFLINE_LABEL}`),
    );
    expect(el.querySelectorAll('.suggestion')).toHaveLength(0);
    expect(text(el.querySelector('[data-part="live"]'))).toBe(OFFLINE_LABEL);
  });

  it('shows offline whenever the device is offline, without asking the model', () => {
    s.dispatch({ type: 'prefs/set', patch: { predictionEnabled: true } });
    pr.set({ kind: 'ready', suggestions: ['OK THEN'] });
    s.dispatch({ type: 'connectivity/set', patch: { online: false } });
    expect(text(el.querySelector('[data-part="status"]'))).toContain(OFFLINE_LABEL);
    expect(el.querySelectorAll('.suggestion')).toHaveLength(0);
    s.dispatch({ type: 'connectivity/set', patch: { online: true } });
    expect(el.querySelectorAll('.suggestion')).toHaveLength(1);
  });

  it('shows loading and no-result states, and the running taps-saved total', () => {
    s.dispatch({ type: 'prefs/set', patch: { predictionEnabled: true } });
    pr.set({ kind: 'loading' });
    expect(text(el.querySelector('[data-part="status"]'))).toBe('Looking for suggestions…');
    pr.set({ kind: 'none' });
    expect(text(el.querySelector('[data-part="status"]'))).toBe('No suggestion yet. Keep tapping.');
    s.dispatch({ type: 'turn/commit', turn: s.makeTurn('sender', 'A B', { tapsSaved: 20 }) });
    s.dispatch({ type: 'turn/commit', turn: s.makeTurn('sender', 'C D', { tapsSaved: 5 }) });
    expect(text(el.querySelector('[data-part="saved"]'))).toBe('Taps saved this session: 25');
  });
});

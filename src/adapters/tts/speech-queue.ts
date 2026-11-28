import { pickVoice, type VoiceInfo } from './voice';

/**
 * Ordered speech output over the Web Speech API.
 *
 * - One utterance at a time. Words that pile up while one is speaking are spoken together, so
 *   speech keeps natural phrasing instead of a run of isolated words.
 * - A low-confidence word is spoken alone, a little lower and slower: a subtle cue to the
 *   listener that it may be wrong, without an alarm.
 * - Browsers may refuse speech until the user has interacted with the page, and some have no
 *   speech at all. The queue reports that as a status so the UI can show the words visually and
 *   offer an "Enable voice" button.
 * - flush() drops words that have not started; the current one finishes. cancel() stops now.
 */

export type VoiceStatus = 'ready' | 'locked' | 'unsupported';

export interface UtteranceLike {
  text: string;
  rate: number;
  pitch: number;
  volume: number;
  lang: string;
  voice: unknown;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
}

export interface SynthLike {
  speak(utterance: UtteranceLike): void;
  cancel(): void;
  getVoices(): readonly VoiceInfo[];
  addEventListener(type: 'voiceschanged', listener: () => void): void;
  removeEventListener(type: 'voiceschanged', listener: () => void): void;
}

export interface SpeechQueueOptions {
  synth: SynthLike | null;
  createUtterance: (text: string) => UtteranceLike;
  locale?: string;
  rate?: number;
  /** False means the user has not touched the page yet, so speech will probably be refused. */
  userHasActivated?: () => boolean;
  setTimer?: (cb: () => void, ms: number) => number;
  clearTimer?: (id: number) => void;
}

export interface SpeechQueue {
  speakWord(text: string, options?: { lowConfidence?: boolean }): void;
  flush(): void;
  cancel(): void;
  /** Call from a click or tap. Speaks a short "Voice on" and resolves whether speech works. */
  unlock(): Promise<boolean>;
  setRate(rate: number): void;
  readonly status: VoiceStatus;
  readonly pending: number;
  onStatus(listener: (status: VoiceStatus) => void): () => void;
  dispose(): void;
}

interface Item {
  readonly text: string;
  readonly low: boolean;
}

const LOW_RATE_FACTOR = 0.9;
const LOW_PITCH = 0.85;

export function createSpeechQueue(options: SpeechQueueOptions): SpeechQueue {
  const { synth, createUtterance, locale = 'en-US', userHasActivated } = options;
  const setTimer =
    options.setTimer ?? ((cb, ms) => globalThis.setTimeout(cb, ms) as unknown as number);
  const clearTimer = options.clearTimer ?? ((id) => globalThis.clearTimeout(id));

  let rate = options.rate ?? 1;
  let status: VoiceStatus = !synth
    ? 'unsupported'
    : userHasActivated?.() === false
      ? 'locked'
      : 'ready';
  let pending: Item[] = [];
  let speaking = false;
  let token = 0; // bumps on cancel so late events from a cancelled utterance are ignored
  let watchdog: number | null = null;
  let voice: VoiceInfo | null = null;
  const statusListeners = new Set<(s: VoiceStatus) => void>();

  const setStatus = (s: VoiceStatus): void => {
    if (s === status) return;
    status = s;
    for (const l of [...statusListeners]) l(s);
  };

  const refreshVoice = (): void => {
    voice = synth ? pickVoice(synth.getVoices(), locale) : null;
  };
  const onVoices = (): void => refreshVoice();
  if (synth) {
    refreshVoice(); // may be empty on a cold start; voiceschanged fills it in
    synth.addEventListener('voiceschanged', onVoices);
  }

  const clearWatchdog = (): void => {
    if (watchdog !== null) clearTimer(watchdog);
    watchdog = null;
  };

  const speakText = (
    text: string,
    low: boolean,
    onDone: (ok: boolean, error?: string) => void,
  ): void => {
    if (!synth) {
      onDone(false);
      return;
    }
    if (!voice) refreshVoice();
    const u = createUtterance(text);
    u.rate = low ? rate * LOW_RATE_FACTOR : rate;
    u.pitch = low ? LOW_PITCH : 1;
    u.volume = 1;
    u.lang = voice?.lang ?? locale;
    if (voice) u.voice = voice;
    const myToken = token;
    let finished = false;
    const done = (ok: boolean, error?: string): void => {
      if (finished || myToken !== token) return;
      finished = true;
      clearWatchdog();
      onDone(ok, error);
    };
    u.onend = () => done(true);
    u.onerror = (e) => done(false, e?.error);
    // Some browsers never fire "end" (a stalled engine). Assume done after a generous time.
    watchdog = setTimer(() => done(true), 4000 + 450 * text.length);
    try {
      synth.speak(u);
    } catch {
      done(false, 'speak-failed');
    }
  };

  const pump = (): void => {
    if (speaking || !pending.length || status !== 'ready') return;
    const first = pending[0] as Item;
    let take = 1;
    if (!first.low) {
      while (take < pending.length && !(pending[take] as Item).low) take += 1;
    }
    const batch = pending.slice(0, take);
    pending = pending.slice(take);
    speaking = true;
    speakText(batch.map((i) => i.text).join(' '), first.low, (_ok, error) => {
      speaking = false;
      if (error === 'not-allowed') {
        pending = [];
        setStatus('locked');
        return;
      }
      pump();
    });
  };

  return {
    speakWord(text, opts = {}) {
      const clean = text.trim();
      if (!clean) return;
      if (status === 'locked' && userHasActivated?.() === true) setStatus('ready');
      if (status !== 'ready') return; // the banner shows the words instead
      pending.push({ text: clean, low: opts.lowConfidence === true });
      pump();
    },
    flush() {
      pending = [];
    },
    cancel() {
      pending = [];
      token += 1;
      speaking = false;
      clearWatchdog();
      try {
        synth?.cancel();
      } catch {
        // Nothing to cancel.
      }
    },
    unlock() {
      if (!synth) return Promise.resolve(false);
      return new Promise<boolean>((resolve) => {
        let settled = false;
        const settle = (ok: boolean): void => {
          if (settled) return;
          settled = true;
          clearTimer(guard);
          if (ok) setStatus('ready');
          resolve(ok);
        };
        const guard = setTimer(() => settle(false), 3000);
        speakText('Voice on', false, (ok) => settle(ok));
      });
    },
    setRate(r) {
      if (Number.isFinite(r) && r > 0) rate = r;
    },
    get status() {
      return status;
    },
    get pending() {
      return pending.length;
    },
    onStatus(listener) {
      statusListeners.add(listener);
      return () => statusListeners.delete(listener);
    },
    dispose() {
      this.cancel();
      synth?.removeEventListener('voiceschanged', onVoices);
      statusListeners.clear();
    },
  };
}

/** The browser's speech engine, or null queue pieces where it is missing. */
export function createBrowserSpeech(win: Window, rate = 1): SpeechQueue {
  const synth = (win as Window & { speechSynthesis?: SpeechSynthesis }).speechSynthesis;
  const Utterance = (win as Window & { SpeechSynthesisUtterance?: typeof SpeechSynthesisUtterance })
    .SpeechSynthesisUtterance;
  const supported = !!synth && typeof Utterance === 'function';
  const activation = (win.navigator as Navigator & { userActivation?: { hasBeenActive: boolean } })
    .userActivation;
  return createSpeechQueue({
    synth: supported ? (synth as unknown as SynthLike) : null,
    createUtterance: (text) =>
      new (Utterance as typeof SpeechSynthesisUtterance)(text) as unknown as UtteranceLike,
    locale: win.navigator.language || 'en-US',
    rate,
    ...(activation ? { userHasActivated: () => activation.hasBeenActive } : {}),
    setTimer: (cb, ms) => win.setTimeout(cb, ms),
    clearTimer: (id) => win.clearTimeout(id),
  });
}

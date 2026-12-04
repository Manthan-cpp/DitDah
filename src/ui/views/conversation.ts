import type { VibrationPlayer } from '../../adapters/haptics';
import type { ToneOut } from '../../adapters/haptics/tone';
import type { Predictor } from '../../adapters/llm/predictor';
import type { SessionStore } from '../../adapters/storage/session-store';
import { createStreamingDecoder, DEFAULT_LM, type DecodedWord } from '../../core/decoder';
import { buildPredictionInput, tapsSaved } from '../../core/predict';
import { isDebugMode, mountDebugPanel } from '../components/debug-panel';
import { isDemoMode, mountDemoPanel } from '../components/demo-panel';
import { mountDraftView } from '../components/draft-view';
import { mountHapticPanel } from '../components/haptic-panel';
import { mountInputReadout } from '../components/input-readout';
import { mountMorseKeys } from '../components/morse-keys';
import { mountMorsePreview } from '../components/morse-preview';
import { mountReplyForm } from '../components/reply-form';
import { mountSpokenBanner } from '../components/spoken-banner';
import { mountSuggestionStrip } from '../components/suggestion-strip';
import { mountTranscript, type TranscriptOptions } from '../components/transcript';
import { type AppServices, createBrowserServices } from '../services';
import { createTelemetry, type Telemetry } from '../telemetry';
import { bindSpeechEffects, bindVibrationEffects, createReplyPlayback } from './talk-effects';
import type { MountContext } from './types';

/**
 * Building blocks shared by the conversation screens: Talk (split screen and the two-device
 * roles), Transmit (Morse to English), and Receive (English to Morse). Each part reads and writes
 * the one session store, so whichever screen or tab makes a change, the others see it.
 *
 * A screen creates one kit, mounts the parts it shows into its own slots, and returns
 * `kit.cleanup`. Parts never create a second decoding pipeline.
 */
export interface ConversationKit {
  readonly root: HTMLElement;
  readonly win: Window;
  readonly ctx: MountContext;
  readonly session: SessionStore;
  readonly services: AppServices;
  readonly telemetry: Telemetry;
  slot(name: string): HTMLElement;
  own(fn: () => void): void;
  cleanup(): void;
}

export function createConversationKit(root: HTMLElement, ctx: MountContext): ConversationKit {
  const win = root.ownerDocument.defaultView as Window;
  const services = { ...createBrowserServices(win, ctx.session), ...ctx.services };
  const cleanups: Array<() => void> = [];
  return {
    root,
    win,
    ctx,
    session: ctx.session,
    services,
    telemetry: createTelemetry(),
    slot(name) {
      const el = root.querySelector<HTMLElement>(`[data-slot="${name}"]`);
      if (!el) throw new Error(`Conversation view is missing its "${name}" slot`);
      return el;
    },
    own: (fn) => void cleanups.push(fn),
    cleanup() {
      for (const fn of cleanups.splice(0).reverse()) fn();
    },
  };
}

export function mountConversationTranscript(
  kit: ConversationKit,
  el: HTMLElement,
  options: Omit<TranscriptOptions, 'session'>,
): void {
  kit.own(mountTranscript(el, { session: kit.session, ...options }));
}

/** Read-only view of the message being tapped, for whoever is not tapping. */
export function mountPartnerDraft(kit: ConversationKit, el: HTMLElement): void {
  kit.own(mountDraftView(el, { session: kit.session, live: false, label: 'Message being tapped' }));
}

/** Speech for decoded words, and the banner that shows what was spoken (with "Enable voice"). */
export function mountSpeechPart(
  kit: ConversationKit,
  banner: HTMLElement,
  muted: () => boolean,
): void {
  const speech = kit.services.createSpeech();
  kit.own(() => speech.dispose());
  kit.own(bindSpeechEffects(kit.session, speech, muted));
  kit.own(mountSpokenBanner(banner, { session: kit.session, speech, muted }));
}

export interface VibrationPart {
  readonly player: VibrationPlayer;
  readonly tone: ToneOut;
  stop(): void;
}

/** Replies felt as vibration, with the synchronized pulse and the optional low tone. */
export function mountVibrationPart(kit: ConversationKit, panel: HTMLElement): VibrationPart {
  const { player, tone } = kit.services.createPlayer();
  const playback = createReplyPlayback(kit.session, player);
  kit.own(() => {
    player.dispose();
    tone.dispose();
  });
  kit.own(bindVibrationEffects(kit.session, playback));
  kit.own(
    kit.session.subscribe((_s, action) => {
      if (action.type === 'session/reset') playback.stop();
    }),
  );
  kit.own(
    mountHapticPanel(panel, {
      session: kit.session,
      player,
      tone,
      onReplay: () => playback.replayLast(),
    }),
  );
  return { player, tone, stop: () => playback.stop() };
}

/** The reply box, plus the live Morse preview of what is being typed when a slot is given. */
export function mountReplyPart(
  kit: ConversationKit,
  form: HTMLElement,
  preview: HTMLElement | null = null,
): void {
  const live = preview ? mountMorsePreview(preview) : null;
  if (live) kit.own(live.unmount);
  kit.own(mountReplyForm(form, { session: kit.session, onInput: live?.update }));
}

export interface TappingSlots {
  readonly draft: HTMLElement;
  readonly suggestions: HTMLElement;
  readonly readout: HTMLElement;
  readonly debug: HTMLElement;
  readonly keys: HTMLElement;
  readonly keyLabels?: { dot: string; dash: string };
  readonly autoSentence?: boolean | (() => boolean);
  readonly paceControl?: boolean;
}

const PACE_PRESETS = [
  { label: 'Very slow', unitMs: 600 },
  { label: 'Slow', unitMs: 400 },
  { label: 'Average', unitMs: 250 },
  { label: 'Fast', unitMs: 150 },
  { label: 'Very fast', unitMs: 110 },
] as const;

/**
 * Tapping and decoding: keys -> app input bus -> streaming decoder -> draft, with optional phrase
 * suggestions. Timing stays here; only decoded text and turns reach the predictor (Law 1).
 */
export function mountTappingPart(
  kit: ConversationKit,
  slots: TappingSlots,
): { isResolving: () => boolean; requestAutoSentence: () => boolean } {
  const { session, services, telemetry, ctx, win } = kit;
  const makeStream = () =>
    createStreamingDecoder({
      beam: { lm: DEFAULT_LM },
      normalizer: {
        unitMs: session.getState().profile.unitMs,
        ...(slots.paceControl ? { alpha: 0 } : {}),
      },
    });
  let stream = makeStream();
  /** Time one decode step on the injected monotonic clock, for the demo telemetry. */
  const timed = <T>(step: () => T): T => {
    const t0 = services.now();
    const out = step();
    telemetry.recordDecode(services.now() - t0);
    return out;
  };
  const predictor: Predictor = services.createPredictor();
  const saveUnit = (): void => {
    const u = Math.round(stream.unitMs);
    if (u !== session.getState().profile.unitMs) {
      session.dispatch({ type: 'profile/set', patch: { unitMs: u } });
    }
  };
  kit.own(() => {
    saveUnit();
    predictor.dispose();
  });
  // A reset starts a clean take: forget the message in progress and rebuild the decoder from the
  // (possibly reset) profile.
  let rawWords: DecodedWord[] = [];
  let hasPeekPreview = false;
  kit.own(
    session.subscribe((_state, action) => {
      if (action.type === 'draft/clear') {
        rawWords = [];
        hasPeekPreview = false;
        return;
      }
      if (action.type === 'turn/commit' && action.clearDraft) {
        rawWords = [];
        hasPeekPreview = false;
        predictor.request(null);
        stream.reset();
        return;
      }
      if (action.type !== 'session/reset') return;
      rawWords = [];
      hasPeekPreview = false;
      predictor.request(null);
      stream = makeStream();
      telemetry.reset();
      telemetry.update({ unitMs: stream.unitMs });
    }),
  );

  let applyingAutoSentence = false;
  let awaitingAutoSentence = false;
  const autoSentenceOn = (): boolean =>
    typeof slots.autoSentence === 'function' ? slots.autoSentence() : Boolean(slots.autoSentence);
  const syncPeekPreview = (): void => {
    const peekWords = stream
      .peek()
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((text): DecodedWord => ({ text, confidence: 1, lowConfidence: false }));
    if (!peekWords.length && !hasPeekPreview) return;
    hasPeekPreview = peekWords.length > 0;
    session.dispatch({ type: 'draft/set', words: [...rawWords, ...peekWords] });
  };
  const addWords = (words: DecodedWord[]): void => {
    if (!words.length) return;
    rawWords.push(...words);
    if (hasPeekPreview) {
      hasPeekPreview = false;
      session.dispatch({ type: 'draft/set', words: [...rawWords] });
    } else {
      session.dispatch({ type: 'draft/words', words });
    }
    const last = words[words.length - 1];
    if (last) telemetry.update({ lastWord: last.text, lastConfidence: last.confidence });
    saveUnit();
    // Auto sentences waits until tapping finishes; manual suggestion strip still updates live.
    if (!slots.autoSentence && session.getState().prefs.predictionEnabled) suggest();
  };
  const suggest = (): void => {
    if (!autoSentenceOn() && !session.getState().prefs.predictionEnabled) return;
    const rawText = rawWords
      .map((w) => w.text)
      .join(' ')
      .trim();
    const draftText = session
      .getState()
      .draft.words.map((w) => w.text)
      .join(' ')
      .trim();
    const peekText = stream.peek().trim();
    const utterance = autoSentenceOn() ? rawText || draftText || peekText : peekText;
    if (autoSentenceOn() && utterance.length >= 2) awaitingAutoSentence = true;
    predictor.request(buildPredictionInput(utterance, session.getState().turns));
  };
  const finishMessage = (): void => {
    addWords(timed(() => stream.finish()));
    const { draft, prefs } = session.getState();
    if (draft.words.length) {
      const text = draft.words.map((w) => w.text).join(' ');
      const confidence = Math.min(...draft.words.map((w) => w.confidence));
      session.dispatch({
        type: 'turn/commit',
        turn: session.makeTurn('sender', text, { confidence }),
        clearDraft: true,
        // Words were already spoken as they were decoded, unless that is switched off.
        speak: !prefs.speakIncrementally,
      });
    } else {
      session.dispatch({ type: 'draft/clear' });
    }
    stream.reset();
    predictor.request(null);
  };
  const clearMessage = (): void => {
    stream.reset();
    session.dispatch({ type: 'draft/clear' });
    predictor.request(null);
  };
  const acceptSuggestion = (phrase: string): void => {
    // The tap on the suggestion is the confirmation. The phrase replaces what was decoded.
    const spent = session.getState().draft.taps;
    const saved = tapsSaved(phrase, spent);
    session.dispatch({
      type: 'draft/set',
      words: phrase.split(' ').map((text) => ({ text, confidence: 1, lowConfidence: false })),
    });
    session.dispatch({
      type: 'turn/commit',
      turn: session.makeTurn('sender', phrase, { confidence: 1, tapsSaved: saved }),
      clearDraft: true,
      speak: true,
    });
    stream.reset();
    predictor.request(null);
    if (isDebugMode(win.location.search)) console.debug('[tapsSaved]', { phrase, spent, saved });
  };

  kit.own(
    mountDraftView(slots.draft, {
      session,
      live: true,
      label: 'Message being tapped',
      actions: { onFinish: finishMessage, onClear: clearMessage },
    }),
  );
  kit.own(
    mountSuggestionStrip(slots.suggestions, { session, predictor, onAccept: acceptSuggestion }),
  );
  // Learned availability of the language model, for the connectivity slice, plus auto-sentences.
  kit.own(
    predictor.subscribe((s) => {
      if (s.kind !== 'idle' && s.kind !== 'loading') awaitingAutoSentence = false;
      if (s.kind === 'ready') {
        session.dispatch({ type: 'connectivity/set', patch: { llmAvailable: true } });
        if (autoSentenceOn() && !applyingAutoSentence) {
          const sentence = s.suggestions[0]?.trim();
          const current = session.getState().draft.words;
          if (sentence && current.length > 0) {
            const currentText = current.map((w) => w.text).join(' ');
            if (sentence !== currentText) {
              applyingAutoSentence = true;
              session.dispatch({
                type: 'draft/set',
                words: sentence
                  .split(/\s+/)
                  .map((text) => ({ text, confidence: 1, lowConfidence: false })),
              });
              applyingAutoSentence = false;
            }
          }
        }
      } else if (s.kind === 'unavailable') {
        session.dispatch({ type: 'connectivity/set', patch: { llmAvailable: false } });
      }
    }),
  );

  const readout = mountInputReadout(slots.readout, {
    now: services.now,
    bus: ctx.inputBus,
    unitMs: session.getState().profile.unitMs,
    idleStatus: slots.keyLabels
      ? `Ready. Tap ${slots.keyLabels.dot} or ${slots.keyLabels.dash}.`
      : undefined,
    onSilenceCommit: (c) => {
      addWords(timed(() => stream.silence(c.kind)));
      if (c.kind === 'letter' && slots.autoSentence) syncPeekPreview();
      if (!slots.autoSentence && session.getState().prefs.predictionEnabled) suggest();
    },
  });
  kit.own(() => readout.unmount());
  if (slots.paceControl) {
    const doc = slots.readout.ownerDocument;
    const bar = doc.createElement('div');
    bar.className = 'pace-bar';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Letter and word timing');
    const syncButtons = (activeMs: number): void => {
      for (const btn of bar.querySelectorAll<HTMLButtonElement>('[data-pace-ms]')) {
        const ms = Number(btn.dataset.paceMs);
        btn.setAttribute('aria-pressed', String(ms === activeMs));
      }
    };
    for (const preset of PACE_PRESETS) {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn--ghost pace-btn';
      btn.dataset.paceMs = String(preset.unitMs);
      btn.textContent = preset.label;
      btn.addEventListener('click', () => {
        session.dispatch({ type: 'profile/set', patch: { unitMs: preset.unitMs } });
        readout.setUnitMs(preset.unitMs);
        if (!stream.peek()) stream = makeStream();
        telemetry.update({ unitMs: preset.unitMs });
        syncButtons(preset.unitMs);
      });
      bar.append(btn);
    }
    syncButtons(session.getState().profile.unitMs);
    slots.readout.append(bar);
    kit.own(() => bar.remove());
  }
  kit.own(
    ctx.inputBus.subscribe((event) => {
      session.dispatch({ type: 'draft/tap' });
      addWords(timed(() => stream.push(event)));
      telemetry.update({ unitMs: stream.unitMs });
    }),
  );

  const debug = isDebugMode(win.location.search)
    ? mountDebugPanel(slots.debug, { bus: ctx.inputBus })
    : null;
  if (debug) kit.own(() => debug.unmount());
  kit.own(
    mountMorseKeys(slots.keys, {
      now: services.now,
      publish: (event) => ctx.inputBus.publish(event),
      labels: slots.keyLabels,
      onPressStart: (_id, now) => readout.pressStarted(now),
      onPressEnd: (id, outcome, now) => {
        if (outcome.kind !== 'discarded') return;
        readout.pressCancelled(now);
        debug?.discarded(id, outcome.reason, now);
      },
    }),
  );

  return {
    isResolving: () => awaitingAutoSentence || predictor.state.kind === 'loading',
    requestAutoSentence: (): boolean => {
      addWords(timed(() => stream.finish()));
      if (!autoSentenceOn()) return false;
      const text = rawWords
        .map((w) => w.text)
        .join(' ')
        .trim();
      if (text.length < 2) return false;
      suggest();
      return awaitingAutoSentence;
    },
  };
}

/**
 * Demo tools (`?demo`) and the blindfold marker on `host`. `muted` says whether audio is off on
 * this page; telemetry is shown only where taps are decoded.
 */
export function mountDemoPart(
  kit: ConversationKit,
  host: HTMLElement | null,
  panel: HTMLElement,
  muted: () => boolean,
  showTelemetry: boolean,
): void {
  const sync = (): void => {
    if (host) host.dataset.blindfold = muted() ? 'on' : 'off';
  };
  sync();
  kit.own(kit.session.subscribe(sync));
  if (isDemoMode(kit.win.location.search)) {
    kit.own(
      mountDemoPanel(panel, {
        session: kit.session,
        telemetry: showTelemetry ? kit.telemetry : null,
      }),
    );
  }
}

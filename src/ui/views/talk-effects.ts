import type { VibrationPlayer } from '../../adapters/haptics';
import type { SessionStore } from '../../adapters/storage/session-store';
import type { SpeechQueue } from '../../adapters/tts/speech-queue';
import { chunkReply } from '../../core/haptics/schedule';
import type { DraftWord } from '../../core/session/state';

/**
 * What a conversation change does in the world. Both effects react to the session store, so they
 * behave the same whether the change came from this page or from the other tab.
 */

export interface SpeechEffectOptions {
  /** Wait this many ms after the last tap/word before speaking accumulated draft words. */
  readonly speakDelayMs?: number;
  /** Called right after a delayed sentence is spoken aloud. */
  readonly onSpoken?: (text: string) => void;
  /** Optional hook run once when the delay expires before speaking; return true if async resolution started. */
  readonly onBeforeSpeak?: () => boolean;
  /** Optional check: if true when the 3s timer fires, wait briefly for auto-sentence to finish. */
  readonly isResolving?: () => boolean;
}

/** Speech: decoded words as they arrive (optionally debounced), or a confirmed message. */
export function bindSpeechEffects(
  session: SessionStore,
  speech: SpeechQueue,
  /** True while audio must stay silent (the blindfold test on the tapping device). */
  muted: () => boolean = () => false,
  options: SpeechEffectOptions = {},
): () => void {
  const delayMs = options.speakDelayMs ?? 0;
  let pending: DraftWord[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  let waitWaitedMs = 0;
  let beforeTriggered = false;

  const clearTimer = (): void => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const clearPending = (): void => {
    clearTimer();
    pending = [];
    waitWaitedMs = 0;
    beforeTriggered = false;
  };

  const flushPending = (): void => {
    clearTimer();
    if (!pending.length || muted()) {
      pending = [];
      waitWaitedMs = 0;
      beforeTriggered = false;
      return;
    }
    if (!beforeTriggered) {
      beforeTriggered = true;
      if (options.onBeforeSpeak?.()) {
        clearTimer();
        waitWaitedMs += 200;
        timer = setTimeout(flushPending, 200);
        return;
      }
      pending = [...session.getState().draft.words];
    }
    if (options.isResolving?.() && waitWaitedMs < 15500) {
      clearTimer();
      waitWaitedMs += 200;
      timer = setTimeout(flushPending, 200);
      return;
    }
    waitWaitedMs = 0;
    beforeTriggered = false;
    const text = pending
      .map((w) => w.text)
      .join(' ')
      .trim();
    const lowConfidence = pending.length === 1 ? pending[0]?.lowConfidence : false;
    pending = [];
    if (text) {
      speech.speakWord(text, { lowConfidence });
      options.onSpoken?.(text);
    }
  };

  const scheduleFlush = (): void => {
    clearTimer();
    waitWaitedMs = 0;
    beforeTriggered = false;
    if (!pending.length) return;
    timer = setTimeout(flushPending, delayMs);
  };

  speech.setRate(session.getState().prefs.speechRate);
  const off = session.subscribe((state, action) => {
    speech.setRate(state.prefs.speechRate);
    if (
      action.type === 'session/reset' ||
      action.type === 'draft/clear' ||
      (action.type === 'demo/set' && muted())
    ) {
      clearPending();
      if (action.type !== 'draft/clear') speech.cancel();
      return;
    }
    if (muted()) return;

    if (delayMs > 0) {
      if (action.type === 'draft/tap') {
        if (pending.length) scheduleFlush();
      } else if (action.type === 'draft/words' && state.prefs.speakIncrementally) {
        pending.push(...action.words);
        scheduleFlush();
      } else if (action.type === 'draft/set' && state.prefs.speakIncrementally) {
        // Live letter preview or Auto-sentence updated the draft.
        if (action.words.length || pending.length || timer !== null) {
          pending = [...action.words];
          if (beforeTriggered) {
            clearTimer();
            timer = setTimeout(flushPending, 0);
          } else {
            scheduleFlush();
          }
        }
      } else if (action.type === 'turn/commit' && action.turn.role === 'sender') {
        clearPending();
        if (action.speak) speech.speakWord(action.turn.text);
      }
      return;
    }

    if (action.type === 'draft/words' && state.prefs.speakIncrementally) {
      for (const w of action.words) speech.speakWord(w.text, { lowConfidence: w.lowConfidence });
    } else if (action.type === 'turn/commit' && action.turn.role === 'sender' && action.speak) {
      speech.speakWord(action.turn.text);
    }
  });

  return () => {
    clearPending();
    off();
  };
}

export interface ReplyPlayback {
  /** Vibrate a reply, in parts of at most 40 characters, at the output unit. */
  play(text: string): void;
  /** Play the most recent partner reply again. Returns false if there is none. */
  replayLast(): boolean;
  stop(): void;
}

/**
 * Return channel: a partner reply is felt as vibration at the user's OUTPUT unit (never their
 * input unit), with the same timeline driving the on-screen pulse.
 */
export function createReplyPlayback(session: SessionStore, player: VibrationPlayer): ReplyPlayback {
  const play = (text: string): void => {
    player.play(chunkReply(text), session.getState().profile.outputUnitMs);
  };
  return {
    play,
    replayLast() {
      const last = [...session.getState().turns].reverse().find((t) => t.role === 'partner');
      if (!last) return false;
      play(last.text);
      return true;
    },
    stop: () => player.stop(),
  };
}

export function bindVibrationEffects(session: SessionStore, playback: ReplyPlayback): () => void {
  return session.subscribe((_state, action) => {
    if (action.type === 'turn/commit' && action.turn.role === 'partner')
      playback.play(action.turn.text);
  });
}

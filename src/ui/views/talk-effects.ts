import type { VibrationPlayer } from '../../adapters/haptics';
import type { SessionStore } from '../../adapters/storage/session-store';
import type { SpeechQueue } from '../../adapters/tts/speech-queue';
import { chunkReply } from '../../core/haptics/schedule';

/**
 * What a conversation change does in the world. Both effects react to the session store, so they
 * behave the same whether the change came from this page or from the other tab.
 */

/** Speech: decoded words as they arrive, or a whole message the sender confirmed. */
export function bindSpeechEffects(
  session: SessionStore,
  speech: SpeechQueue,
  /** True while audio must stay silent (the blindfold test on the tapping device). */
  muted: () => boolean = () => false,
): () => void {
  speech.setRate(session.getState().prefs.speechRate);
  return session.subscribe((state, action) => {
    speech.setRate(state.prefs.speechRate);
    if (action.type === 'session/reset' || (action.type === 'demo/set' && muted())) {
      speech.cancel();
      return;
    }
    if (muted()) return;
    if (action.type === 'draft/words' && state.prefs.speakIncrementally) {
      for (const w of action.words) speech.speakWord(w.text, { lowConfidence: w.lowConfidence });
    } else if (action.type === 'turn/commit' && action.turn.role === 'sender' && action.speak) {
      speech.speakWord(action.turn.text);
    }
  });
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

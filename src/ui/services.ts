import { type Clock, monotonicNow } from '../adapters/clock';
import {
  browserAudioContext,
  createToneOut,
  createVibrationPlayer,
  type ToneOut,
  type VibrationPlayer,
} from '../adapters/haptics';
import { type ByokStore, createByokStore } from '../adapters/llm/byok';
import { createPredictor, type Predictor } from '../adapters/llm/predictor';
import { createTransport } from '../adapters/llm/transports';
import { deviceStorage, type SessionStore } from '../adapters/storage/session-store';
import { createBrowserSpeech, type SpeechQueue } from '../adapters/tts/speech-queue';

/** Platform services the screens need. Tests replace any of them. */
export interface AppServices {
  /** Monotonic clock for key presses and silence deadlines (Law 3). */
  now: Clock;
  byok: ByokStore;
  createSpeech(): SpeechQueue;
  createPlayer(): { player: VibrationPlayer; tone: ToneOut };
  createPredictor(): Predictor;
}

export function createBrowserServices(win: Window, session: SessionStore): AppServices {
  const byok = createByokStore(deviceStorage());
  return {
    now: monotonicNow,
    byok,
    createSpeech: () => createBrowserSpeech(win, session.getState().prefs.speechRate),
    createPlayer() {
      const tone = createToneOut(() => browserAudioContext(win));
      const nav = win.navigator as Navigator & { vibrate?: (p: number | number[]) => boolean };
      const player = createVibrationPlayer({
        nav: typeof nav.vibrate === 'function' ? { vibrate: (p) => nav.vibrate?.(p) ?? false } : {},
        raf: (cb) => win.requestAnimationFrame(cb),
        cancelRaf: (id) => win.cancelAnimationFrame(id),
        setTimer: (cb, ms) => win.setTimeout(cb, ms),
        clearTimer: (id) => win.clearTimeout(id),
        tone,
      });
      return { player, tone };
    },
    createPredictor: () =>
      createPredictor({
        transport: createTransport(byok),
        isOnline: () => session.getState().connectivity.online,
        timeoutMs: 16000,
        setTimer: (cb, ms) => win.setTimeout(cb, ms),
        clearTimer: (id) => win.clearTimeout(id),
      }),
  };
}

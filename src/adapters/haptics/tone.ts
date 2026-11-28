/**
 * Optional low tone that follows the vibration timeline, for devices that cannot vibrate (Safari
 * on iPhone) or when testing on a laptop. A phone speaker reproduces low tones poorly, so this is
 * a preview of the rhythm, not a replacement for vibration. Off unless the user turns it on;
 * browsers only allow audio after a tap, so any failure is ignored.
 */
export interface ToneOut {
  /** Whether the tone follows the timeline at all. */
  setEnabled(enabled: boolean): void;
  /** Called every frame: sound while the vibration is "on". */
  setOn(on: boolean): void;
  readonly enabled: boolean;
  dispose(): void;
}

interface GainLike {
  gain: { setTargetAtTime(value: number, at: number, timeConstant: number): void };
  connect(node: unknown): void;
}
interface OscLike {
  type: string;
  frequency: { value: number };
  connect(node: unknown): void;
  start(): void;
  stop(): void;
}
export interface AudioContextLike {
  currentTime: number;
  state: string;
  destination: unknown;
  createOscillator(): OscLike;
  createGain(): GainLike;
  resume(): Promise<void>;
  close(): Promise<void>;
}

export const TONE_HZ = 90;

export function createToneOut(makeContext: () => AudioContextLike | null): ToneOut {
  let ctx: AudioContextLike | null = null;
  let gain: GainLike | null = null;
  let osc: OscLike | null = null;
  let enabled = false;
  let last = false;
  let failed = false;

  const ensure = (): boolean => {
    if (gain || failed) return !!gain;
    try {
      ctx = makeContext();
      if (!ctx) {
        failed = true;
        return false;
      }
      osc = ctx.createOscillator();
      gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = TONE_HZ;
      gain.gain.setTargetAtTime(0, ctx.currentTime, 0.005);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      return true;
    } catch {
      failed = true;
      return false;
    }
  };

  return {
    setEnabled(e) {
      enabled = e;
      if (e) {
        if (ensure() && ctx?.state === 'suspended') void ctx.resume().catch(() => {});
      } else {
        gain?.gain.setTargetAtTime(0, ctx?.currentTime ?? 0, 0.005);
        last = false;
      }
    },
    setOn(on) {
      if (!enabled || on === last || !gain || !ctx) return;
      last = on;
      // A short ramp avoids clicks at each edge.
      gain.gain.setTargetAtTime(on ? 0.6 : 0, ctx.currentTime, 0.005);
    },
    get enabled() {
      return enabled;
    },
    dispose() {
      try {
        osc?.stop();
        void ctx?.close().catch(() => {});
      } catch {
        // Already stopped.
      }
      gain = null;
      osc = null;
      ctx = null;
    },
  };
}

/** The browser's AudioContext, or null where Web Audio is missing. */
export function browserAudioContext(win: Window): AudioContextLike | null {
  const Ctor =
    (win as unknown as { AudioContext?: new () => AudioContextLike }).AudioContext ??
    (win as unknown as { webkitAudioContext?: new () => AudioContextLike }).webkitAudioContext;
  return Ctor ? new Ctor() : null;
}

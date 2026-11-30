import type { VibrationPlayer } from '../../adapters/haptics/player';
import type { ToneOut } from '../../adapters/haptics/tone';
import type { SessionStore } from '../../adapters/storage/session-store';

export interface HapticPanelOptions {
  /** When given, the blindfold test locks the tone off. */
  session?: SessionStore;
  player: VibrationPlayer;
  tone: ToneOut;
  onReplay(): boolean;
}

const MODE_TEXT = {
  unsupported:
    'Vibration is not available on this device. Replies are shown as a flashing pulse instead.',
  blocked:
    'The browser blocked vibration. Tap anywhere on the page, then use Replay. The pulse still shows the rhythm.',
} as const;

/**
 * Incoming-reply panel on the sender's device. The pulse is driven by the same timeline as the
 * vibration (the player's frames), so what a sighted observer sees is what is felt.
 *
 * The pulse has no CSS transition on purpose: smoothing would lag behind the vibration and
 * defeat the point of the preview. It is filled with a symbol and a word when on, outlined when
 * off, so it never relies on colour alone.
 */
export function mountHapticPanel(container: HTMLElement, options: HapticPanelOptions): () => void {
  const { player, tone, onReplay, session } = options;
  container.innerHTML = `
    <section class="haptic" aria-label="Reply vibration">
      <div class="pulse" data-part="pulse" data-on="false" aria-hidden="true">
        <span class="pulse__glyph" data-part="glyph"></span>
        <span class="pulse__label" data-part="label"></span>
      </div>
      <div class="haptic__body">
        <p class="haptic__status" data-part="status">No reply yet.</p>
        <p class="haptic__mode" data-part="mode" hidden></p>
        <div class="haptic__actions">
          <button type="button" class="btn btn--ghost" data-action="replay">Replay reply</button>
          <button type="button" class="btn btn--ghost" data-action="stop" disabled>Stop</button>
        </div>
        <label class="check">
          <input type="checkbox" data-part="tone" />
          <span>Also play a low tone with the pulse</span>
        </label>
        <p class="haptic__note" data-part="tone-note" hidden>Sound is off during the blindfold test. Vibration and the pulse still play.</p>
      </div>
    </section>`;
  const part = (n: string): HTMLElement =>
    container.querySelector(`[data-part="${n}"]`) as HTMLElement;
  const pulse = part('pulse');
  const glyph = part('glyph');
  const label = part('label');
  const status = part('status');
  const modeEl = part('mode');
  const replay = container.querySelector('[data-action="replay"]') as HTMLButtonElement;
  const stop = container.querySelector('[data-action="stop"]') as HTMLButtonElement;
  const toneBox = part('tone') as HTMLInputElement;

  const showMode = (): void => {
    if (player.mode === 'visual-only' && player.reason) {
      modeEl.textContent = MODE_TEXT[player.reason];
      modeEl.hidden = false;
    } else {
      modeEl.hidden = true;
    }
    container.dataset.mode = player.mode;
  };
  showMode();

  let lastOn = false;
  let lastSymbol: string | null = null;
  const off = player.subscribe((e) => {
    if (e.type === 'start') {
      status.textContent = e.schedule.segments.length
        ? `Playing reply (${Math.round(e.schedule.totalMs / 1000)} s).`
        : 'Nothing in that reply can be sent as Morse.';
      stop.disabled = !e.schedule.segments.length;
    } else if (e.type === 'frame') {
      const on = e.frame.segment?.on === true;
      const symbol = e.frame.segment?.symbol ?? null;
      if (on !== lastOn || symbol !== lastSymbol) {
        pulse.dataset.on = String(on);
        glyph.textContent = on ? (symbol === '-' ? '−' : '·') : '';
        label.textContent = on ? (symbol === '-' ? 'DASH' : 'DOT') : '';
        lastOn = on;
        lastSymbol = symbol;
      }
    } else if (e.type === 'end') {
      pulse.dataset.on = 'false';
      glyph.textContent = '';
      label.textContent = '';
      lastOn = false;
      lastSymbol = null;
      stop.disabled = true;
      status.textContent = e.completed ? 'Reply finished.' : 'Stopped.';
    } else if (e.type === 'mode') {
      showMode();
    }
  });

  replay.addEventListener('click', () => {
    if (!onReplay()) status.textContent = 'No reply to replay yet.';
    showMode();
  });
  stop.addEventListener('click', () => player.stop());
  toneBox.addEventListener('change', () => tone.setEnabled(toneBox.checked));

  // Blindfold test: audio is locked off so only vibration and the pulse remain.
  const toneNote = part('tone-note');
  const applyBlindfold = (): void => {
    const locked = session?.getState().demo.blindfold === true;
    toneBox.disabled = locked;
    toneNote.hidden = !locked;
    container.dataset.blindfold = locked ? 'on' : 'off';
    if (locked) {
      toneBox.checked = false;
      tone.setEnabled(false);
    }
  };
  applyBlindfold();
  const offSession = session?.subscribe(applyBlindfold);

  return () => {
    off();
    offSession?.();
    container.innerHTML = '';
  };
}

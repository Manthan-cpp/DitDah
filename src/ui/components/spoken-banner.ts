import type { SessionStore } from '../../adapters/storage/session-store';
import type { SpeechQueue, VoiceStatus } from '../../adapters/tts/speech-queue';

const SHOWN_WORDS = 12;

const STATUS_TEXT: Readonly<Record<VoiceStatus, string>> = {
  ready: 'Voice is on.',
  locked: 'Voice is off until you tap the button below (the browser needs a tap first).',
  unsupported: 'This device cannot speak. The words are shown here instead.',
};

/**
 * Spoken Output Banner: the latest words in large, high-contrast text, always. Speech is a
 * convenience, so the same words are on screen whether or not the voice works, and a button
 * unlocks speech when the browser has blocked it.
 */
export function mountSpokenBanner(
  container: HTMLElement,
  options: {
    session: SessionStore;
    speech: SpeechQueue;
    /** True while audio is switched off for the blindfold test. */
    muted?: () => boolean;
  },
): () => void {
  const { session, speech, muted = () => false } = options;
  container.innerHTML = `
    <section class="spoken" aria-label="Spoken output">
      <p class="spoken__label">Spoken output</p>
      <p class="spoken__text" data-part="text"></p>
      <p class="spoken__status" data-part="status"></p>
      <button type="button" class="btn btn--primary" data-action="unlock" hidden>Enable voice</button>
    </section>`;
  const part = (n: string): HTMLElement =>
    container.querySelector(`[data-part="${n}"]`) as HTMLElement;
  const textEl = part('text');
  const statusEl = part('status');
  const unlock = container.querySelector<HTMLButtonElement>(
    '[data-action="unlock"]',
  ) as HTMLButtonElement;

  let words: string[] = [];
  const renderText = (): void => {
    textEl.textContent = words.length ? words.join(' ') : 'Nothing spoken yet.';
  };
  const renderStatus = (): void => {
    const s = speech.status;
    const silent = muted();
    statusEl.textContent = silent
      ? 'Sound is off for the blindfold test. The words are shown here instead.'
      : STATUS_TEXT[s];
    unlock.hidden = silent || s !== 'locked';
  };
  renderText();
  renderStatus();

  unlock.addEventListener('click', () => {
    void speech.unlock().then(renderStatus);
  });
  const offStatus = speech.onStatus(renderStatus);
  const offSession = session.subscribe((_state, action) => {
    if (action.type === 'draft/words') {
      words = [...words, ...action.words.map((w) => w.text)].slice(-SHOWN_WORDS);
      renderText();
    } else if (action.type === 'turn/commit' && action.turn.role === 'sender' && action.speak) {
      words = action.turn.text.split(' ').slice(-SHOWN_WORDS);
      renderText();
    }
    renderStatus();
  });
  return () => {
    offStatus();
    offSession();
    container.innerHTML = '';
  };
}

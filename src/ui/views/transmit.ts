import { MORSE_TABLE } from '../../core/codec/char-table';
import { mountGalaxyBackdrop } from '../components/galaxy-backdrop';
import { mountKeyConfig } from '../components/key-config';
import '../styles/transmit.css';
import { createConversationKit, mountDemoPart, mountTappingPart } from './conversation';
import { bindSpeechEffects } from './talk-effects';
import type { MountContext } from './types';

const VOCAB_ROWS: readonly (readonly string[])[] = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
  ['Z', 'X', 'C', 'V', 'B', 'N', 'M'],
];

const toGlyphs = (code: string): string => code.replaceAll('.', '·').replaceAll('-', '−');

const toSpoken = (code: string): string =>
  [...code].map((s) => (s === '.' ? 'dit' : 'dah')).join(' ');

const renderVocabRows = (): string =>
  VOCAB_ROWS.map(
    (row) => `
      <ol class="vocab-row">
        ${row
          .map((ch) => {
            const code = MORSE_TABLE[ch] ?? '';
            return `
          <li class="vocab-item" aria-label="${ch}: ${toSpoken(code)}">
            <span class="vocab-item__char">${ch}</span>
            <span class="vocab-item__code" aria-hidden="true">${toGlyphs(code)}</span>
          </li>`;
          })
          .join('')}
      </ol>`,
  ).join('');

export const transmitView = (): string => `
  <div class="convo convo--transmit">
    <h1 class="visually-hidden" id="transmit-title" tabindex="-1">Transmit</h1>

    <section class="transmit__stage" aria-labelledby="transmit-stage-title">
      <div class="transmit__stage-head">
        <h2 class="visually-hidden" id="transmit-stage-title">Live captions</h2>
        <button
          type="button"
          class="btn btn--ghost transmit__auto-toggle"
          data-action="toggle-auto-sentences"
          aria-pressed="false"
        >
          Auto sentences: Off
        </button>
        <button type="button" class="btn btn--ghost transmit__configure" data-action="configure-keys">
          Configure
        </button>
      </div>
      <div class="talk__demo" data-slot="demo"></div>
      <div class="transmit__captions" data-slot="draft"></div>
      <div class="transmit__meta">
        <div data-slot="readout"></div>
      </div>
      <div class="transmit__extras">
        <div data-slot="suggestions"></div>
        <div data-slot="debug"></div>
      </div>
    </section>

    <section class="transmit__vocab" aria-labelledby="transmit-vocab-title">
      <h2 class="transmit__vocab-title" id="transmit-vocab-title">Vocabulary (A–Z, 0–9)</h2>
      <div class="vocab-keyboard">
        ${renderVocabRows()}
      </div>
    </section>

    <div class="keys-dock" role="group" aria-label="Morse keys" data-slot="keys"></div>
    <div class="key-modal" data-slot="key-modal" hidden></div>
  </div>
`;

/**
 * Transmit (Morse to English): glassmorphism caption stage at top, A–Z / 1–9 vocabulary below,
 * and sticky Dit / Dah glass keys at the bottom.
 */
export function mountTransmit(root: HTMLElement, ctx: MountContext): () => void {
  const kit = createConversationKit(root, ctx);
  kit.own(mountGalaxyBackdrop(root));
  const host = root.querySelector<HTMLElement>('.convo');
  // The blindfold test silences the tapping device; this screen is the tapping device.
  const muted = (): boolean => kit.session.getState().demo.blindfold;
  const speech = kit.services.createSpeech();
  kit.own(() => speech.dispose());
  const tapping = mountTappingPart(kit, {
    draft: kit.slot('draft'),
    suggestions: kit.slot('suggestions'),
    readout: kit.slot('readout'),
    debug: kit.slot('debug'),
    keys: kit.slot('keys'),
    keyLabels: { dot: 'Dit', dash: 'Dah' },
    autoSentence: () => kit.session.getState().prefs.predictionEnabled,
    paceControl: true,
  });
  kit.own(
    bindSpeechEffects(kit.session, speech, muted, {
      speakDelayMs: 3000,
      onBeforeSpeak: tapping.requestAutoSentence,
      isResolving: tapping.isResolving,
      onSpoken: (text) => {
        kit.session.dispatch({
          type: 'turn/commit',
          turn: kit.session.makeTurn('sender', text),
          clearDraft: true,
          speak: false,
        });
      },
    }),
  );
  mountDemoPart(kit, host, kit.slot('demo'), muted, true);
  const autoToggleBtn = root.querySelector<HTMLButtonElement>(
    '[data-action="toggle-auto-sentences"]',
  );
  if (autoToggleBtn) {
    const syncAutoToggle = (): void => {
      const enabled = kit.session.getState().prefs.predictionEnabled;
      autoToggleBtn.setAttribute('aria-pressed', String(enabled));
      autoToggleBtn.classList.toggle('is-active', enabled);
      autoToggleBtn.textContent = enabled ? 'Auto sentences: On' : 'Auto sentences: Off';
    };
    const onAutoToggle = (): void => {
      const enabled = !kit.session.getState().prefs.predictionEnabled;
      kit.session.dispatch({ type: 'prefs/set', patch: { predictionEnabled: enabled } });
    };
    autoToggleBtn.addEventListener('click', onAutoToggle);
    syncAutoToggle();
    kit.own(kit.session.subscribe(syncAutoToggle));
    kit.own(() => autoToggleBtn.removeEventListener('click', onAutoToggle));
  }
  const configureBtn = root.querySelector<HTMLElement>('[data-action="configure-keys"]');
  const modalHost = root.querySelector<HTMLElement>('[data-slot="key-modal"]');
  if (configureBtn && modalHost) {
    kit.own(
      mountKeyConfig({
        trigger: configureBtn,
        modalHost,
        keysContainer: kit.slot('keys'),
        publish: (event) => ctx.inputBus.publish(event),
      }),
    );
  }
  return () => kit.cleanup();
}

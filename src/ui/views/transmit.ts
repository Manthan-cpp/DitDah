import {
  createConversationKit,
  mountConversationTranscript,
  mountDemoPart,
  mountSpeechPart,
  mountTappingPart,
} from './conversation';
import type { MountContext } from './types';

export const transmitView = (): string => `
  <div class="convo convo--transmit">
    <h1 class="convo__title" id="transmit-title" tabindex="-1">Transmit</h1>
    <p class="convo__lede">Morse to English. Tap below; each word is decoded and spoken aloud.</p>
    <div class="talk__demo" data-slot="demo"></div>
    <div data-slot="banner"></div>
    <section class="convo__section" aria-labelledby="transmit-history-title">
      <h2 class="convo__subtitle" id="transmit-history-title">Conversation</h2>
      <div data-slot="transcript"></div>
    </section>
    <div data-slot="draft"></div>
    <div data-slot="suggestions"></div>
    <div data-slot="readout"></div>
    <div data-slot="debug"></div>
    <div class="keys-dock" role="group" aria-label="Morse keys" data-slot="keys"></div>
  </div>
`;

/**
 * Transmit (Morse to English): keys, live decoding, phrase suggestions, and speech on this
 * device. Partner replies appear in the conversation; they are felt on the Receive screen.
 */
export function mountTransmit(root: HTMLElement, ctx: MountContext): () => void {
  const kit = createConversationKit(root, ctx);
  const host = root.querySelector<HTMLElement>('.convo');
  // The blindfold test silences the tapping device; this screen is the tapping device.
  const muted = (): boolean => kit.session.getState().demo.blindfold;
  mountSpeechPart(kit, kit.slot('banner'), muted);
  mountConversationTranscript(kit, kit.slot('transcript'), {
    live: true,
    senderLabel: 'You',
    partnerLabel: 'Partner replied',
    emptyTitle: 'No messages yet',
    emptyBody: 'Tap Morse below. Decoded words appear here and are spoken aloud.',
  });
  mountTappingPart(kit, {
    draft: kit.slot('draft'),
    suggestions: kit.slot('suggestions'),
    readout: kit.slot('readout'),
    debug: kit.slot('debug'),
    keys: kit.slot('keys'),
  });
  mountDemoPart(kit, host, kit.slot('demo'), muted, true);
  return () => kit.cleanup();
}

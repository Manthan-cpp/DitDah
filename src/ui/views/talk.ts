import { talkRoleFromSearch } from '../../adapters/sync/broadcast-sync';
import {
  createConversationKit,
  mountConversationTranscript,
  mountDemoPart,
  mountPartnerDraft,
  mountReplyPart,
  mountSpeechPart,
  mountTappingPart,
  mountVibrationPart,
} from './conversation';
import type { MountContext } from './types';

export const talkView = (): string => `
  <div class="talk">
    <h1 class="talk__title" id="talk-title" tabindex="-1">Conversation</h1>
    <div class="talk__demo" data-slot="demo"></div>

    <section class="talk__pane talk__pane--sender" aria-labelledby="sender-title">
      <h2 class="talk__subtitle" id="sender-title">Your messages</h2>
      <div data-slot="transcript"></div>
      <div data-slot="draft"></div>
      <div data-slot="suggestions"></div>
      <div data-slot="haptics"></div>
      <div data-slot="readout"></div>
      <div data-slot="debug"></div>
      <div class="keys-dock" role="group" aria-label="Morse keys" data-slot="keys"></div>
    </section>

    <section class="talk__pane talk__pane--partner" aria-labelledby="partner-title">
      <h2 class="talk__subtitle" id="partner-title">Partner view</h2>
      <div data-slot="p-banner"></div>
      <div data-slot="p-transcript"></div>
      <div data-slot="p-draft"></div>
      <div data-slot="p-reply"></div>
    </section>
  </div>
`;

/**
 * Talk: both sides of the conversation on one screen (split from 900 px), or one side per tab
 * with `?role=sender` / `?role=partner` for the two-device demo. Transmit and Receive are the
 * same parts arranged one direction per screen.
 */
export function mountTalk(root: HTMLElement, ctx: MountContext): () => void {
  const kit = createConversationKit(root, ctx);
  const { session } = kit;
  const role = talkRoleFromSearch(kit.win.location.search);
  const talk = root.querySelector<HTMLElement>('.talk');
  if (role && talk) talk.dataset.role = role;
  /** Blindfold test: the tapping device keeps only vibration and the pulse. */
  const audioMuted = (): boolean => session.getState().demo.blindfold && role !== 'partner';

  // ----- Partner side: what is spoken and shown, and the reply box.
  if (role !== 'sender') {
    mountSpeechPart(kit, kit.slot('p-banner'), audioMuted);
    mountConversationTranscript(kit, kit.slot('p-transcript'), {
      live: false,
      senderLabel: 'Tapped',
      partnerLabel: 'You replied',
      emptyTitle: 'Waiting for the first message',
      emptyBody: 'Decoded words show here and are spoken. Replies you send are felt as vibration.',
    });
    mountPartnerDraft(kit, kit.slot('p-draft'));
    mountReplyPart(kit, kit.slot('p-reply'));
  }

  // ----- Sender side: tapping, decoding, vibration, suggestions.
  if (role !== 'partner') {
    mountVibrationPart(kit, kit.slot('haptics'));
    mountConversationTranscript(kit, kit.slot('transcript'), {
      live: true,
      senderLabel: 'You',
      partnerLabel: 'Partner replied',
      emptyTitle: 'No messages yet',
      emptyBody: 'Tap Morse below. Decoded words appear here and are spoken for your partner.',
    });
    mountTappingPart(kit, {
      draft: kit.slot('draft'),
      suggestions: kit.slot('suggestions'),
      readout: kit.slot('readout'),
      debug: kit.slot('debug'),
      keys: kit.slot('keys'),
    });
  }

  mountDemoPart(kit, talk, kit.slot('demo'), audioMuted, role !== 'partner');
  return () => kit.cleanup();
}

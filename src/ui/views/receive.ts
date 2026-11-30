import {
  createConversationKit,
  mountConversationTranscript,
  mountPartnerDraft,
  mountReplyPart,
  mountVibrationPart,
} from './conversation';
import type { MountContext } from './types';

export const receiveView = (): string => `
  <div class="convo convo--receive">
    <h1 class="convo__title" id="receive-title" tabindex="-1">Receive</h1>
    <p class="convo__lede">English to Morse. Type a reply; it is felt as vibration, with a pulse
    you can watch and an optional low tone.</p>
    <section class="convo__section" aria-labelledby="receive-reply-title">
      <h2 class="convo__subtitle" id="receive-reply-title">Your reply</h2>
      <div data-slot="reply"></div>
      <div data-slot="preview"></div>
    </section>
    <section class="convo__section" aria-labelledby="receive-play-title">
      <h2 class="convo__subtitle" id="receive-play-title">Vibration</h2>
      <div data-slot="haptics"></div>
    </section>
    <section class="convo__section" aria-labelledby="receive-history-title">
      <h2 class="convo__subtitle" id="receive-history-title">Conversation</h2>
      <div data-slot="draft"></div>
      <div data-slot="transcript"></div>
    </section>
  </div>
`;

/**
 * Receive (English to Morse): type a reply, see its exact Morse as you type, and feel it played
 * as vibration with the synchronized pulse. The conversation is the same session as Transmit.
 */
export function mountReceive(root: HTMLElement, ctx: MountContext): () => void {
  const kit = createConversationKit(root, ctx);
  mountReplyPart(kit, kit.slot('reply'), kit.slot('preview'));
  mountVibrationPart(kit, kit.slot('haptics'));
  mountPartnerDraft(kit, kit.slot('draft'));
  mountConversationTranscript(kit, kit.slot('transcript'), {
    live: true,
    senderLabel: 'Tapped',
    partnerLabel: 'Reply',
    emptyTitle: 'No messages yet',
    emptyBody: 'Tapped messages from Transmit and replies sent here appear in one conversation.',
  });
  return () => kit.cleanup();
}

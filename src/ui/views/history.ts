import { mountGalaxyBackdrop } from '../components/galaxy-backdrop';
import '../styles/history.css';
import { createConversationKit, mountConversationTranscript } from './conversation';
import type { MountContext } from './types';

export const historyView = (): string => `
  <div class="convo convo--history">
    <header class="history__head">
      <div class="history__titles">
        <h1 class="convo__title" id="history-title" tabindex="-1">History</h1>
        <p class="convo__lede">All messages from Transmit and Receive.</p>
      </div>
      <div class="history__actions">
        <span class="history__count" data-part="count"></span>
        <button type="button" class="btn btn--ghost" data-action="clear-history">Clear history</button>
      </div>
    </header>
    <section class="convo__section" aria-labelledby="history-list-title">
      <h2 class="visually-hidden" id="history-list-title">Conversation messages</h2>
      <div data-slot="transcript"></div>
    </section>
  </div>
`;

/**
 * History: unified conversation log from Transmit and Receive, with a Clear history action.
 * The stored turns are also sent to Gemini as context for auto-sentence reconstruction.
 */
export function mountHistory(root: HTMLElement, ctx: MountContext): () => void {
  const kit = createConversationKit(root, ctx);
  kit.own(mountGalaxyBackdrop(root));
  const countEl = root.querySelector<HTMLElement>('[data-part="count"]');
  const clearBtn = root.querySelector<HTMLButtonElement>('[data-action="clear-history"]');

  const syncHeader = (): void => {
    const n = kit.session.getState().turns.length;
    if (countEl) {
      countEl.textContent =
        n === 0 ? 'No messages in context' : `${n} ${n === 1 ? 'message' : 'messages'} in context`;
    }
    if (clearBtn) clearBtn.disabled = n === 0;
  };

  syncHeader();
  kit.own(kit.session.subscribe(syncHeader));

  clearBtn?.addEventListener('click', () => {
    kit.session.dispatch({ type: 'session/reset', keepCalibration: true });
  });

  mountConversationTranscript(kit, kit.slot('transcript'), {
    live: false,
    senderLabel: 'Transmit',
    partnerLabel: 'Receive',
    emptyTitle: 'No conversation history yet',
    emptyBody:
      'Messages spoken on Transmit and replies sent on Receive appear here and provide context for future sentences.',
  });

  return () => kit.cleanup();
}

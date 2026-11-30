import type { SessionStore } from '../../adapters/storage/session-store';
import type { Turn } from '../../core/session';
import { reveal } from './words';

export interface TranscriptOptions {
  session: SessionStore;
  /** Announce new messages to screen readers. Only one pane should, so split view is not read twice. */
  live: boolean;
  senderLabel: string;
  partnerLabel: string;
  emptyTitle: string;
  emptyBody: string;
}

/** Only the newest turns are drawn; the store keeps up to 200. */
export const TRANSCRIPT_RENDER_LIMIT = 50;
const UNCERTAIN_BELOW = 0.6;

/** The conversation so far. New turns fade and rise into place (design.md section 2.5). */
export function mountTranscript(container: HTMLElement, options: TranscriptOptions): () => void {
  const { session, live } = options;
  const doc = container.ownerDocument;
  container.innerHTML = '';
  const empty = doc.createElement('div');
  empty.className = 'empty-state';
  empty.innerHTML = `<p class="empty-state__title"></p><p class="empty-state__body"></p>`;
  (empty.querySelector('.empty-state__title') as HTMLElement).textContent = options.emptyTitle;
  (empty.querySelector('.empty-state__body') as HTMLElement).textContent = options.emptyBody;
  const list = doc.createElement('ol');
  list.className = 'transcript';
  list.setAttribute('aria-label', 'Message history');
  // Announce only what is new, as one short sentence, instead of making a screen reader
  // re-read the list. The list itself is not a live region.
  const announce = doc.createElement('p');
  announce.className = 'visually-hidden';
  announce.dataset.part = 'announce';
  if (live) announce.setAttribute('aria-live', 'polite');
  container.append(empty, list, announce);

  const rendered = new Map<string, HTMLElement>();

  const build = (turn: Turn): HTMLElement => {
    const li = doc.createElement('li');
    li.className = `message message--${turn.role} m-fade-rise`;
    const who = doc.createElement('span');
    who.className = 'message__who';
    who.textContent = turn.role === 'sender' ? options.senderLabel : options.partnerLabel;
    const text = doc.createElement('p');
    text.className = 'message__text';
    text.textContent = turn.text;
    li.append(who, text);
    const notes: string[] = [];
    if (
      turn.role === 'sender' &&
      turn.confidence !== undefined &&
      turn.confidence < UNCERTAIN_BELOW
    ) {
      notes.push('? Some words were uncertain');
    }
    if (turn.tapsSaved !== undefined && turn.tapsSaved > 0) {
      notes.push(`Saved ${turn.tapsSaved} ${turn.tapsSaved === 1 ? 'tap' : 'taps'}`);
    }
    if (notes.length) {
      const meta = doc.createElement('p');
      meta.className = 'message__meta';
      meta.textContent = notes.join(' · ');
      li.append(meta);
    }
    return li;
  };

  const sync = (animate: boolean): void => {
    const turns = session.getState().turns.slice(-TRANSCRIPT_RENDER_LIMIT);
    const ids = new Set(turns.map((t) => t.id));
    for (const [id, el] of rendered) {
      if (!ids.has(id)) {
        el.remove();
        rendered.delete(id);
      }
    }
    for (const turn of turns) {
      if (rendered.has(turn.id)) continue;
      const li = build(turn);
      list.append(li);
      rendered.set(turn.id, li);
      if (animate) {
        reveal(li);
        if (live) {
          announce.textContent =
            turn.role === 'partner'
              ? `${options.partnerLabel}: ${turn.text}`
              : `Message sent: ${turn.text}`;
        }
      } else li.toggleAttribute('data-shown', true);
    }
    empty.hidden = turns.length > 0;
    (list.lastElementChild as HTMLElement | null)?.scrollIntoView?.({ block: 'nearest' });
  };

  sync(false);
  let last = session.getState().turns;
  const off = session.subscribe((state) => {
    if (state.turns === last) return;
    last = state.turns;
    sync(true);
  });
  return () => {
    off();
    container.innerHTML = '';
  };
}

import type { SessionStore } from '../../adapters/storage/session-store';
import { syncWords } from './words';

export interface DraftViewOptions {
  session: SessionStore;
  /** Sender side: shows Finish and Clear. The partner side only watches. */
  actions?: { onFinish(): void; onClear(): void };
  /** Announce new words to screen readers (one pane only). */
  live: boolean;
  label: string;
}

/** The message being tapped: decoded words as they arrive, uncertain ones marked. */
export function mountDraftView(container: HTMLElement, options: DraftViewOptions): () => void {
  const { session, actions, live } = options;
  const doc = container.ownerDocument;
  container.innerHTML = `
    <section class="draft" aria-label="${options.label}">
      <p class="draft__words" data-part="words"${live ? ' aria-live="polite" aria-relevant="additions"' : ''}></p>
      <p class="draft__empty" data-part="empty">Words appear here as they are decoded.</p>
      <p class="draft__meta" data-part="meta"></p>
      ${
        actions
          ? `<div class="draft__actions">
        <button type="button" class="btn btn--primary" data-action="finish">Finish message</button>
        <button type="button" class="btn btn--ghost" data-action="clear">Clear</button>
      </div>`
          : ''
      }
    </section>`;
  const part = (n: string): HTMLElement =>
    container.querySelector(`[data-part="${n}"]`) as HTMLElement;
  const wordsEl = part('words');
  const emptyEl = part('empty');
  const metaEl = part('meta');
  const finish = container.querySelector<HTMLButtonElement>('[data-action="finish"]');
  const clear = container.querySelector<HTMLButtonElement>('[data-action="clear"]');

  const render = (): void => {
    const { words, taps } = session.getState().draft;
    syncWords(wordsEl, words);
    emptyEl.hidden = words.length > 0;
    metaEl.textContent = taps > 0 ? `${taps} ${taps === 1 ? 'tap' : 'taps'} so far` : '';
    if (finish) finish.disabled = words.length === 0 && taps === 0;
    if (clear) clear.disabled = words.length === 0 && taps === 0;
  };
  render();

  finish?.addEventListener('click', () => actions?.onFinish());
  clear?.addEventListener('click', () => actions?.onClear());
  let last = session.getState().draft;
  const off = session.subscribe((state) => {
    if (state.draft === last) return;
    last = state.draft;
    render();
  });
  void doc;
  return () => {
    off();
    container.innerHTML = '';
  };
}

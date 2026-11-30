import type { SessionStore } from '../../adapters/storage/session-store';
import { textToMorse } from '../../core/codec/text-codec';
import { REPLY_CHUNK_LIMIT, REPLY_SOFT_LIMIT, replyLength } from '../../core/haptics/schedule';

const MAX_INPUT = 200;

/** Guidance for a reply of this length. The text always says it; the "!" icon repeats it. */
export function lengthGuidance(text: string): {
  state: 'short' | 'long' | 'chunked';
  message: string;
} {
  const n = text.replace(/\s+/g, ' ').trim().length;
  const state = replyLength(text);
  if (state === 'short') {
    return {
      state,
      message: `${n} of ${REPLY_SOFT_LIMIT} characters. Short replies are easiest to feel.`,
    };
  }
  if (state === 'long') {
    return { state, message: `! ${n} characters. That is long to feel. Consider a shorter reply.` };
  }
  const parts = Math.ceil(n / REPLY_CHUNK_LIMIT);
  return {
    state,
    message: `! ${n} characters. It will be sent in about ${parts} parts, with a rest between.`,
  };
}

/**
 * The partner's reply box. A sent reply becomes a partner turn; the sender's device feels it as
 * vibration. Sending is an explicit action: nothing is sent while typing.
 */
export function mountReplyForm(
  container: HTMLElement,
  options: {
    session: SessionStore;
    /** Called with the current text after every change, including after a send clears it. */
    onInput?: (text: string) => void;
  },
): () => void {
  const { session, onInput } = options;
  container.innerHTML = `
    <form class="reply" data-part="form" novalidate>
      <label class="reply__label" for="reply-input">Reply (felt as vibration)</label>
      <input class="reply__input" id="reply-input" type="text" autocomplete="off" spellcheck="false"
        enterkeyhint="send" maxlength="${MAX_INPUT}" aria-describedby="reply-count reply-hint" />
      <p class="reply__count" id="reply-count" data-part="count" data-state="short"></p>
      <p class="reply__hint" id="reply-hint" data-part="hint"></p>
      <p class="visually-hidden" aria-live="polite" data-part="live"></p>
      <button type="submit" class="btn btn--secondary btn--block">Send as vibration</button>
    </form>`;
  const part = (n: string): HTMLElement =>
    container.querySelector(`[data-part="${n}"]`) as HTMLElement;
  const form = part('form') as HTMLFormElement;
  const input = container.querySelector('input') as HTMLInputElement;
  const count = part('count');
  const hint = part('hint');
  const live = part('live');

  let lastState = 'short';
  const update = (): void => {
    const g = lengthGuidance(input.value);
    count.textContent = g.message;
    count.dataset.state = g.state;
    // Announce only when the guidance changes category, not on every keystroke.
    if (g.state !== lastState) {
      live.textContent = g.message;
      lastState = g.state;
    }
    const skipped = textToMorse(input.value).skipped;
    hint.textContent = skipped.length
      ? `These cannot be sent as Morse and will be left out: ${[...new Set(skipped)].join(' ')}`
      : '';
    onInput?.(input.value);
  };
  update();

  input.addEventListener('input', update);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = input.value.replace(/\s+/g, ' ').trim();
    if (!text) return;
    session.dispatch({ type: 'turn/commit', turn: session.makeTurn('partner', text) });
    input.value = '';
    lastState = 'short';
    live.textContent = 'Reply sent.';
    update();
    input.focus();
  });
  return () => {
    container.innerHTML = '';
  };
}

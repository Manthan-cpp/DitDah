import type { Predictor, PredictorState } from '../../adapters/llm/predictor';
import type { SessionStore } from '../../adapters/storage/session-store';
import { reveal } from './words';

export const OFFLINE_LABEL = 'Offline — Manual Morse Active';

/**
 * Phrase suggestions. Nothing here speaks or sends anything: a suggestion is only text on a
 * button, and tapping it is the explicit confirmation (Law 7). When suggestions cannot be had
 * (offline, no relay or key, slow, rate-limited) the strip says so plainly and everything else
 * carries on, because decoding never waits for it.
 */
export function mountSuggestionStrip(
  container: HTMLElement,
  options: { session: SessionStore; predictor: Predictor; onAccept(phrase: string): void },
): () => void {
  const { session, predictor, onAccept } = options;
  container.innerHTML = `
    <section class="suggestions" aria-label="Phrase suggestions" hidden>
      <h3 class="suggestions__title">Suggestions</h3>
      <p class="suggestions__status" data-part="status"></p>
      <ul class="suggestions__list" data-part="list"></ul>
      <p class="suggestions__saved" data-part="saved"></p>
      <p class="visually-hidden" aria-live="polite" data-part="live"></p>
    </section>`;
  const root = container.querySelector('.suggestions') as HTMLElement;
  const part = (n: string): HTMLElement =>
    container.querySelector(`[data-part="${n}"]`) as HTMLElement;
  const status = part('status');
  const list = part('list');
  const saved = part('saved');
  const live = part('live');
  let shownKey = '';
  let lastSaid = '';

  const say = (text: string): void => {
    if (text !== lastSaid) {
      live.textContent = text;
      lastSaid = text;
    }
  };

  const render = (): void => {
    const state = session.getState();
    root.hidden = !state.prefs.predictionEnabled;
    const total = state.turns.reduce((n, t) => n + (t.tapsSaved ?? 0), 0);
    saved.textContent = total > 0 ? `Taps saved this session: ${total}` : '';
    if (root.hidden) return;

    const p: PredictorState = !state.connectivity.online ? { kind: 'offline' } : predictor.state;
    let key: string = p.kind;
    if (p.kind === 'ready') key = `ready:${p.suggestions.join('|')}`;
    if (key === shownKey) return;
    shownKey = key;
    list.replaceChildren();
    root.dataset.state = p.kind;

    switch (p.kind) {
      case 'idle':
        status.textContent = 'Tap a few letters and phrase suggestions appear here.';
        break;
      case 'loading':
        status.textContent = 'Looking for suggestions…';
        break;
      case 'none':
        status.textContent = 'No suggestion yet. Keep tapping.';
        break;
      case 'offline':
      case 'unavailable':
        status.textContent = `! ${OFFLINE_LABEL}. Suggestions need an internet connection and a Gemini key. Tapping and speech work as usual.`;
        say(OFFLINE_LABEL);
        break;
      case 'ready': {
        status.textContent = 'Tap one to use it. Nothing is spoken or sent until you tap.';
        for (const phrase of p.suggestions) {
          const li = container.ownerDocument.createElement('li');
          li.className = 'm-fade-rise';
          const btn = container.ownerDocument.createElement('button');
          btn.type = 'button';
          btn.className = 'btn btn--secondary suggestion';
          btn.textContent = phrase;
          btn.addEventListener('click', () => onAccept(phrase));
          li.append(btn);
          list.append(li);
          reveal(li);
        }
        say(
          `${p.suggestions.length} ${p.suggestions.length === 1 ? 'suggestion' : 'suggestions'} available`,
        );
        break;
      }
    }
  };
  render();

  const offPredictor = predictor.subscribe(render);
  const offSession = session.subscribe(render);
  return () => {
    offPredictor();
    offSession();
    container.innerHTML = '';
  };
}

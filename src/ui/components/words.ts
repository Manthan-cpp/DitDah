import type { DraftWord } from '../../core/session';

/**
 * One decoded word. An uncertain word is marked three ways at once, never by colour alone: a
 * dashed underline, a "?" icon, and the words "(uncertain)" for screen readers.
 */
export function createWordNode(doc: Document, word: DraftWord): HTMLElement {
  const span = doc.createElement('span');
  span.className = word.lowConfidence ? 'word word--uncertain' : 'word';
  span.dataset.word = word.text;
  span.dataset.low = word.lowConfidence ? '1' : '0';
  const text = doc.createElement('span');
  text.className = 'word__text';
  text.textContent = word.text;
  span.append(text);
  if (word.lowConfidence) {
    const flag = doc.createElement('span');
    flag.className = 'word__flag';
    flag.setAttribute('aria-hidden', 'true');
    flag.textContent = '?';
    const sr = doc.createElement('span');
    sr.className = 'visually-hidden';
    sr.textContent = ' (uncertain)';
    span.append(flag, sr);
  }
  return span;
}

/** Fade an element in on the next frames (the .m-fade-rise primitive). */
export function reveal(el: HTMLElement): void {
  const win = el.ownerDocument.defaultView;
  if (!win) {
    el.toggleAttribute('data-shown', true);
    return;
  }
  win.requestAnimationFrame(() =>
    win.requestAnimationFrame(() => el.toggleAttribute('data-shown', true)),
  );
}

const same = (el: Element, w: DraftWord): boolean =>
  (el as HTMLElement).dataset.word === w.text &&
  (el as HTMLElement).dataset.low === (w.lowConfidence ? '1' : '0');

/**
 * Make `container` show `words`. New words at the end fade in; any other change rebuilds the
 * list without animation, so a long message is never replayed.
 */
export function syncWords(container: HTMLElement, words: readonly DraftWord[]): void {
  const kids = [...container.children];
  const prefixOk =
    kids.length <= words.length && kids.every((k, i) => same(k, words[i] as DraftWord));
  if (!prefixOk) {
    container.replaceChildren();
    for (const w of words) {
      const node = createWordNode(container.ownerDocument, w);
      node.className += ' m-fade-rise';
      node.toggleAttribute('data-shown', true);
      container.append(node, container.ownerDocument.createTextNode(' '));
    }
    return;
  }
  for (const w of words.slice(kids.length)) {
    const node = createWordNode(container.ownerDocument, w);
    node.className += ' m-fade-rise';
    container.append(node, container.ownerDocument.createTextNode(' '));
    reveal(node);
  }
}

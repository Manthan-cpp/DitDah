import { MORSE_TABLE } from '../../core/codec/char-table';
import { normalize, textToMorse } from '../../core/codec/text-codec';

/** `.-` as the on-screen glyphs `·−`. */
export const toGlyphs = (morse: string): string => morse.replaceAll('.', '·').replaceAll('-', '−');

/** Spoken form for screen readers: "H, dot dot dot dot. I, dot dot. Next word." */
export function spellMorse(text: string): string {
  const words = normalize(text).split(' ').filter(Boolean);
  const spoken = words
    .map((word) =>
      [...word]
        .map((c) => {
          const code = MORSE_TABLE[c];
          if (!code) return null;
          const symbols = [...code].map((s) => (s === '.' ? 'dot' : 'dash')).join(' ');
          return `${c}, ${symbols}.`;
        })
        .filter(Boolean)
        .join(' '),
    )
    .filter(Boolean);
  return spoken.join(' Next word. ');
}

/**
 * Live Morse preview of the reply being typed: exactly what will be vibrated, using the codec's
 * `textToMorse` (letters separated by a space, words by ` / `). Not a live region, so typing is
 * never interrupted by announcements; a screen reader can read the spelled-out form on demand.
 */
export function mountMorsePreview(container: HTMLElement): {
  update(text: string): void;
  unmount(): void;
} {
  container.innerHTML = `
    <section class="morse-preview" aria-labelledby="morse-preview-title">
      <h3 class="morse-preview__title" id="morse-preview-title">Morse preview</h3>
      <p class="morse-preview__code" data-part="code" aria-hidden="true"></p>
      <p class="visually-hidden" data-part="spoken"></p>
      <p class="morse-preview__empty" data-part="empty">Type a reply to see it as dots and dashes.</p>
    </section>`;
  const part = (n: string): HTMLElement =>
    container.querySelector(`[data-part="${n}"]`) as HTMLElement;
  const code = part('code');
  const spoken = part('spoken');
  const empty = part('empty');
  const update = (text: string): void => {
    const morse = textToMorse(text).morse;
    code.textContent = toGlyphs(morse);
    spoken.textContent = morse ? `In Morse: ${spellMorse(text)}` : '';
    empty.hidden = morse.length > 0;
    code.hidden = morse.length === 0;
  };
  update('');
  return {
    update,
    unmount: () => {
      container.innerHTML = '';
    },
  };
}

import { type Clock, monotonicNow } from '../../adapters/clock';
import { hapticTick } from '../../adapters/haptics';
import { attachPressKey, type PressOutcome } from '../../adapters/input/pointer-key';
import type { InputEvent, InputId } from '../../core/input';

export interface MorseKeysOptions {
  publish: (event: InputEvent) => void;
  onPressStart?: (inputId: InputId, now: number) => void;
  onPressEnd?: (inputId: InputId, outcome: PressOutcome, now: number) => void;
  now?: Clock;
  /** Haptic tick on press start. Its result never affects the visual acknowledgment. */
  haptic?: () => boolean;
  /** Optional custom button labels; defaults to DOT and DASH. */
  labels?: { dot: string; dash: string };
}

const KEYS = [
  { inputId: 'key-dot', modifier: 'dot', glyph: '·', label: 'DOT' },
  { inputId: 'key-dash', modifier: 'dash', glyph: '−', label: 'DASH' },
] as const;

/**
 * Renders the Dot and Dash keys into `container` and binds each to the press-key adapter.
 * No pointer handling of its own and no Morse tables: it only adds the press acknowledgment.
 */
export function mountMorseKeys(container: HTMLElement, options: MorseKeysOptions): () => void {
  const {
    publish,
    onPressStart,
    onPressEnd,
    now = monotonicNow,
    haptic = () => hapticTick(),
    labels,
  } = options;
  const doc = container.ownerDocument;

  const detachers = KEYS.map(({ inputId, modifier, glyph, label }) => {
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = `morse-key morse-key--${modifier}`;
    button.dataset.inputId = inputId;
    const g = doc.createElement('span');
    g.className = 'morse-key__glyph';
    g.setAttribute('aria-hidden', 'true');
    g.textContent = glyph;
    const l = doc.createElement('span');
    l.className = 'morse-key__label';
    l.textContent = labels ? labels[modifier] : label;
    button.append(g, l);
    container.append(button);

    const detach = attachPressKey(button, {
      inputId,
      publish,
      now,
      onPressStart: (t) => {
        button.toggleAttribute('data-pressed', true); // visual ack first, synchronously
        haptic();
        onPressStart?.(inputId, t);
      },
      onPressEnd: (outcome, t) => {
        button.removeAttribute('data-pressed');
        onPressEnd?.(inputId, outcome, t);
      },
    });
    return () => {
      detach();
      button.remove();
    };
  });

  return () => {
    for (const d of detachers) d();
  };
}

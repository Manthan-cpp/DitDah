// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { InputEvent } from '../../core/input';
import { mountMorseKeys } from './morse-keys';

const down = (el: Element, pointerId = 1): void => {
  el.dispatchEvent(
    new PointerEvent('pointerdown', {
      pointerId,
      pointerType: 'touch',
      bubbles: true,
      cancelable: true,
    }),
  );
};
const up = (el: Element, type = 'pointerup', pointerId = 1): void => {
  el.dispatchEvent(new PointerEvent(type, { pointerId, pointerType: 'touch', bubbles: true }));
};

describe('morse keys', () => {
  let container: HTMLElement;
  beforeEach(() => {
    document.body.innerHTML = '<div id="c"></div>';
    container = document.getElementById('c') as HTMLElement;
  });

  const keys = (): [HTMLButtonElement, HTMLButtonElement] => {
    const b = [...container.querySelectorAll<HTMLButtonElement>('button.morse-key')];
    return [b[0] as HTMLButtonElement, b[1] as HTMLButtonElement];
  };

  it('renders two real buttons with glyph and word, never colour alone', () => {
    mountMorseKeys(container, { publish: () => {} });
    const [dot, dash] = keys();
    expect(dot.type).toBe('button');
    expect(dot.textContent).toContain('·');
    expect(dot.textContent).toContain('DOT');
    expect(dash.textContent).toContain('−');
    expect(dash.textContent).toContain('DASH');
    expect(dot.querySelector('.morse-key__glyph')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('acknowledges synchronously on press, before the press-start callback, and clears on release', () => {
    let pressedDuringCallback = false;
    const haptic = vi.fn(() => true);
    mountMorseKeys(container, {
      publish: () => {},
      haptic,
      onPressStart: () => {
        pressedDuringCallback = keys()[0].hasAttribute('data-pressed');
      },
    });
    const [dot] = keys();
    down(dot);
    expect(pressedDuringCallback).toBe(true);
    expect(haptic).toHaveBeenCalledTimes(1);
    up(dot);
    expect(dot.hasAttribute('data-pressed')).toBe(false);
  });

  it('still shows the visual press when haptics are unavailable', () => {
    mountMorseKeys(container, { publish: () => {}, haptic: () => false });
    const [dot] = keys();
    down(dot);
    expect(dot.hasAttribute('data-pressed')).toBe(true);
  });

  it('clears the press state on a discard and reports it', () => {
    const ends: string[] = [];
    mountMorseKeys(container, {
      publish: () => {},
      haptic: () => true,
      onPressEnd: (id, o) => ends.push(`${id}:${o.kind}`),
    });
    const [, dash] = keys();
    down(dash);
    up(dash, 'pointercancel');
    expect(dash.hasAttribute('data-pressed')).toBe(false);
    expect(ends).toEqual(['key-dash:discarded']);
  });

  it('publishes key-dot and key-dash events, and detach stops them', () => {
    const events: InputEvent[] = [];
    let t = 0;
    const detach = mountMorseKeys(container, {
      publish: (e) => events.push(e),
      haptic: () => true,
      now: () => (t += 10),
    });
    const [dot, dash] = keys();
    down(dot);
    up(dot);
    down(dash);
    up(dash);
    expect(events.map((e) => e.inputId)).toEqual(['key-dot', 'key-dash']);
    detach();
    expect(container.querySelectorAll('button')).toHaveLength(0);
    down(dot);
    up(dot);
    expect(events).toHaveLength(2);
  });
});

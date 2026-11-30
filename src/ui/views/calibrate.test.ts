// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { createSessionStore } from '../../adapters/storage/session-store';
import { createEventBus, type InputEvent } from '../../core/input';
import { calibrateView, mountCalibrate } from './calibrate';

function setup() {
  document.body.innerHTML = `<section id="v">${calibrateView()}</section>`;
  const root = document.getElementById('v') as HTMLElement;
  const session = createSessionStore({ storage: null });
  let t = 0;
  let frames = new Map<number, () => void>();
  let id = 1;
  const cleanup = mountCalibrate(
    root,
    { inputBus: createEventBus<InputEvent>(), session },
    {
      now: () => t,
      raf: (cb) => {
        frames.set(id, cb);
        return id++;
      },
      cancelRaf: (n) => frames.delete(n),
      setTimer: () => 0,
      clearTimer: () => {},
      haptic: () => true,
    },
  );
  const flush = (): void => {
    for (let i = 0; i < 4; i++) {
      const f = frames;
      frames = new Map();
      for (const cb of f.values()) cb();
    }
  };
  const key = (k: 'dot' | 'dash') =>
    root.querySelector(`button[data-input-id="key-${k}"]`) as HTMLButtonElement;
  /** Press a key for `hold` ms, then wait `gap` ms. */
  const tap = (k: 'dot' | 'dash', hold: number, gap: number): void => {
    key(k).dispatchEvent(
      new PointerEvent('pointerdown', {
        pointerId: 1,
        pointerType: 'touch',
        bubbles: true,
        cancelable: true,
      }),
    );
    t += hold;
    key(k).dispatchEvent(
      new PointerEvent('pointerup', { pointerId: 1, pointerType: 'touch', bubbles: true }),
    );
    t += gap;
    flush();
  };
  /** Tap a letter's code, then pause long enough to end the attempt. */
  const letter = (code: string, unit: number): void => {
    for (const [i, s] of [...code].entries()) {
      tap(s === '.' ? 'dot' : 'dash', s === '.' ? unit : 3 * unit, i < code.length - 1 ? unit : 0);
    }
    t += 1300;
    flush();
  };
  const text = (sel: string) =>
    root.querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  flush();
  return { root, session, letter, text, cleanup, flush };
}

describe('calibration flow', () => {
  let h: ReturnType<typeof setup>;
  beforeEach(() => {
    h = setup();
  });

  it('starts at step 1 of 6 with one instruction and announces it', () => {
    expect(h.text('[data-part="eyebrow"]')).toBe('Step 1 of 6');
    expect(h.root.querySelectorAll('.calibrate__card[data-shown]')).toHaveLength(1);
    expect(h.text('.calibrate__card[data-shown] .card__title')).toBe('Tap the letter E: one dot');
    expect(h.text('[data-part="live"]')).toContain('Step 1 of 6');
  });

  it('learns a slow rhythm (230 ms) from E I S T M O using the median', () => {
    for (const code of ['.', '..', '...', '-', '--', '---']) h.letter(code, 230);
    const p = h.session.getState().profile;
    expect(p.calibrated).toBe(true);
    expect(p.unitMs).toBeGreaterThanOrEqual(220);
    expect(p.unitMs).toBeLessThanOrEqual(240);
    expect(h.text('[data-part="result-title"]')).toBe('Your rhythm is learned');
    expect(h.text('[data-part="result"]')).toContain(`About ${p.unitMs} ms per dot`);
  });

  it('retries a wrong letter gently, then offers to skip it', () => {
    h.letter('-', 200); // expected E (dot)
    expect(h.text('[data-part="eyebrow"]')).toBe('Step 1 of 6');
    expect(h.text('[data-part="feedback"]')).toContain('That was dash. The letter E is dot.');
    expect(h.root.querySelector('.calibrate__skip-step')).toBeNull();
    h.letter('-', 200);
    const skip = h.root.querySelector('.calibrate__skip-step') as HTMLButtonElement;
    expect(skip.textContent).toBe('Skip this letter');
    skip.click();
    expect(h.text('[data-part="eyebrow"]')).toBe('Step 2 of 6');
  });

  it('skip calibration saves the default and marks the profile uncalibrated', () => {
    (h.root.querySelector('[data-action="skip"]') as HTMLButtonElement).click();
    expect(h.session.getState().profile).toMatchObject({ unitMs: 150, calibrated: false });
    expect(h.text('[data-part="result-title"]')).toBe('Using the standard rhythm');
    expect(h.root.querySelector('a[href="#/transmit"]')).not.toBeNull();
  });

  it('can calibrate again after finishing', () => {
    (h.root.querySelector('[data-action="skip"]') as HTMLButtonElement).click();
    (h.root.querySelector('[data-action="restart"]') as HTMLButtonElement).click();
    expect(h.text('[data-part="eyebrow"]')).toBe('Step 1 of 6');
    h.letter('.', 180);
    expect(h.text('[data-part="eyebrow"]')).toBe('Step 2 of 6');
  });

  it('cleanup detaches the keys', () => {
    h.cleanup();
    expect(h.root.querySelectorAll('button.morse-key')).toHaveLength(0);
  });
});

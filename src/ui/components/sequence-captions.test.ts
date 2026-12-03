// @vitest-environment happy-dom
import fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { gsap } from '../motion/gsap';
import { CAPTIONS, captionFor, mountSequenceCaptions } from './sequence-captions';
import css from './sequence-captions.css?raw';

const SEED = 20261202;

let cleanup = (): void => {};
afterEach(() => {
  cleanup();
  cleanup = () => {};
  delete document.documentElement.dataset.motion;
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

const setup = () => {
  const stage = document.createElement('div');
  document.body.append(stage);
  const captions = mountSequenceCaptions(stage);
  cleanup = () => captions.destroy();
  const groups = [1, 2, 3].map((id) => stage.querySelector(`.seq-caption--${id}`) as HTMLElement);
  /** Runs every caption tween to its end, firing onComplete. */
  const finish = (): void => {
    for (const t of gsap.getTweensOf(groups)) t.progress(1);
  };
  const visible = (): number[] =>
    groups.flatMap((g, i) => (Number(g.style.opacity) === 1 ? [i + 1] : []));
  return { stage, captions, groups, finish, visible };
};

const caption = (stage: HTMLElement, id: number): string[] =>
  [...stage.querySelectorAll(`.seq-caption--${id} .seq-caption__text`)].map(
    (e) => e.getAttribute('aria-label') ?? '',
  );

describe('captionFor', () => {
  it('maps the window edges', () => {
    expect(captionFor(100, false)).toBe(0);
    expect(captionFor(1, true)).toBe(1);
    expect(captionFor(100, true)).toBe(1);
    expect(captionFor(101, true)).toBe(2);
    expect(captionFor(200, true)).toBe(2);
    expect(captionFor(201, true)).toBe(3);
    expect(captionFor(300, true)).toBe(3);
  });

  // Feature: sequence-captions, Property 1: Caption mapping
  // **Validates: Requirements 3.1, 3.2**
  it(`Property 1: 0 when not expanded, else one caption per 100-frame window (seed ${SEED})`, () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 300 }), fc.boolean(), (wanted, expanded) => {
        const id = captionFor(wanted, expanded);
        if (!expanded) return id === 0;
        return id === Math.ceil(wanted / 100);
      }),
      { seed: SEED, numRuns: 100 },
    );
  });
});

describe('mountSequenceCaptions', () => {
  it('renders the exact copy, caption 2 split into left and right', () => {
    const { stage } = setup();
    expect(caption(stage, 1)).toEqual([
      'For someone with ALS or locked-in syndrome, every tap is decoded and spoken aloud to the person beside them.',
    ]);
    expect(caption(stage, 2)).toEqual([
      'Their partner types a reply.',
      'A deafblind hand feels it in Morse.',
    ]);
    expect(
      stage
        .querySelector('.seq-caption--2 .seq-caption__part--left .seq-caption__text')
        ?.getAttribute('aria-label'),
    ).toBe('Their partner types a reply.');
    expect(caption(stage, 3)).toEqual([
      'One finger, one switch, even one blink. A single reliable movement is all DitDah needs.',
    ]);
    expect(CAPTIONS.map((c) => c.id)).toEqual([1, 2, 3]);
  });

  it('uses no colons or semicolons in any caption', () => {
    for (const c of CAPTIONS) for (const [, text] of c.parts) expect(text).not.toMatch(/[:;]/);
  });

  it('renders each part as aria-hidden word spans that keep the spaces', () => {
    const { stage } = setup();
    const p = stage.querySelector('.seq-caption--2 .seq-caption__part--right p') as HTMLElement;
    const words = [...p.querySelectorAll('.seq-caption__word')];
    expect(words.map((w) => w.textContent)).toEqual([
      'A',
      'deafblind',
      'hand',
      'feels',
      'it',
      'in',
      'Morse.',
    ]);
    for (const w of words) expect(w.getAttribute('aria-hidden')).toBe('true');
    expect(p.textContent).toBe('A deafblind hand feels it in Morse.');
  });

  it('starts with every caption hidden', () => {
    const { groups } = setup();
    for (const g of groups) {
      expect(g.style.opacity).toBe('0');
      expect(g.style.visibility).toBe('hidden');
    }
  });

  it('fades the caption in, reveals its words one by one, and drifts the old one out', () => {
    const fromTo = vi.spyOn(gsap, 'fromTo');
    const to = vi.spyOn(gsap, 'to');
    const { captions, groups } = setup();
    captions.update(50, true);
    const enter = fromTo.mock.calls.find((c) => c[0] === groups[0]);
    expect(enter?.[2]).toMatchObject({ autoAlpha: 1, duration: 0.2, overwrite: true });
    const words = fromTo.mock.calls.find((c) => Array.isArray(c[0]));
    expect(words?.[1]).toEqual({ opacity: 0.1, filter: 'blur(4px)', y: 8 });
    expect(words?.[2]).toMatchObject({
      opacity: 1,
      filter: 'blur(0px)',
      y: 0,
      duration: 0.35,
      stagger: 0.035,
      overwrite: true,
    });
    captions.update(150, true);
    const leave = to.mock.calls.find((c) => c[0] === groups[0]);
    expect(leave?.[1]).toMatchObject({ autoAlpha: 0, y: -12, duration: 0.35, overwrite: true });
  });

  it('shows no caption until expanded, and hides it again when not expanded', () => {
    const { captions, finish, visible } = setup();
    captions.update(1, false);
    finish();
    expect(visible()).toEqual([]);
    captions.update(1, true);
    finish();
    expect(visible()).toEqual([1]);
    captions.update(1, false);
    finish();
    expect(visible()).toEqual([]);
  });

  it('under reduced motion switches with opacity only and no tweens', () => {
    document.documentElement.dataset.motion = 'reduce';
    const { captions, groups, visible } = setup();
    captions.update(250, true);
    expect(gsap.getTweensOf(groups)).toHaveLength(0);
    expect(visible()).toEqual([3]);
    const words = [...(groups[2]?.querySelectorAll<HTMLElement>('.seq-caption__word') ?? [])];
    expect(gsap.getTweensOf(words)).toHaveLength(0);
    for (const w of words) expect(w.style.filter).not.toMatch(/blur/);
  });

  it('destroy removes the captions', () => {
    const { stage, captions } = setup();
    captions.destroy();
    expect(stage.querySelector('.seq-captions')).toBeNull();
  });

  // Feature: sequence-captions, Property 2: Only the active caption ends visible
  // **Validates: Requirements 3.6, 3.7, 3.8, 3.9**
  it(`Property 2: after any update sequence only the active caption is visible (seed ${SEED})`, () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.integer({ min: 1, max: 300 }), fc.boolean()), {
          minLength: 1,
          maxLength: 12,
        }),
        fc.boolean(),
        fc.boolean(),
        (steps, reduce, finishBetween) => {
          if (reduce) document.documentElement.dataset.motion = 'reduce';
          else delete document.documentElement.dataset.motion;
          const { captions, finish, visible, groups } = setup();
          try {
            for (const [wanted, expanded] of steps) {
              captions.update(wanted, expanded);
              if (finishBetween) finish();
            }
            finish();
            const [wanted, expanded] = steps[steps.length - 1] as [number, boolean];
            const id = captionFor(wanted, expanded);
            expect(visible()).toEqual(id === 0 ? [] : [id]);
            for (const g of groups) expect(['0', '1']).toContain(g.style.opacity);
          } finally {
            captions.destroy();
            document.body.replaceChildren();
            cleanup = () => {};
          }
        },
      ),
      { seed: SEED, numRuns: 100 },
    );
  }, 60_000);
});

describe('sequence-captions.css', () => {
  it('lets the pointer through the overlay', () => {
    expect(css).toMatch(/\.seq-captions\s*\{[^}]*pointer-events:\s*none/);
  });

  it('uses the body sans, not monospace', () => {
    expect(css).toMatch(/\.seq-caption__part\s*\{[^}]*font-family:\s*var\(--font-body\)/);
    expect(css).not.toMatch(/--font-display/);
  });
});

// @vitest-environment happy-dom
import fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { gsap, ScrollTrigger } from '../motion/gsap';
import {
  mountScrollReveal,
  paintPiece,
  pieceProgress,
  type RevealEffect,
  type RevealLook,
  type RevealSplit,
  SCRUB_SPAN,
  splitPieces,
} from './scroll-reveal';

const TEXT = 'In 1844  What hath God wrought';

let stop = (): void => {};
afterEach(() => {
  stop();
  stop = () => {};
  delete document.documentElement.dataset.motion;
  vi.restoreAllMocks();
});

const host = (): HTMLElement => {
  document.body.innerHTML = '<div id="host"></div>';
  return document.getElementById('host') as HTMLElement;
};

const pieces = (root: ParentNode): HTMLElement[] =>
  Array.from(root.querySelectorAll<HTMLElement>('.scroll-reveal-piece'));

/** Makes the reduced-motion media query match; returns its listener spies. */
const mockReducedQuery = (matches: boolean) => {
  const query = {
    matches,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  vi.spyOn(window, 'matchMedia').mockReturnValue(query as unknown as MediaQueryList);
  return query;
};

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('ScrollReveal markup', () => {
  it('splits words into pieces, keeps whitespace as text nodes, and sets aria', () => {
    const el = host();
    stop = mountScrollReveal(el, { text: TEXT, textClassName: 'extra' });
    const h2 = el.querySelector('h2.scroll-reveal') as HTMLElement;
    expect(h2.getAttribute('aria-label')).toBe(TEXT);
    const span = h2.querySelector('.scroll-reveal-text.extra') as HTMLElement;
    expect(span.getAttribute('aria-hidden')).toBe('true');
    expect(pieces(h2).map((p) => p.textContent)).toEqual([
      'In',
      '1844',
      'What',
      'hath',
      'God',
      'wrought',
    ]);
    expect(pieces(h2).every((p) => p.getAttribute('aria-hidden') === 'true')).toBe(true);
    expect(span.textContent).toBe(TEXT);
    const spaces = Array.from(span.childNodes).filter((n) => n.nodeType === 3);
    expect(spaces.map((n) => n.textContent)).toContain('  ');
  });

  it('splits characters within each word for splitBy chars', () => {
    const el = host();
    stop = mountScrollReveal(el, { text: 'Hi yo', splitBy: 'chars' });
    expect(el.querySelectorAll('.scroll-reveal-word')).toHaveLength(2);
    expect(pieces(el).map((p) => p.textContent)).toEqual(['H', 'i', 'y', 'o']);
  });

  it('paints progress 0 at baseOpacity with blur, and progress 1 cleared', () => {
    const piece = document.createElement('span');
    const look: RevealLook = {
      effect: 'fade',
      masked: false,
      baseOpacity: 0.1,
      blur: 4,
      offset: 0,
      highlightColor: '',
    };
    paintPiece(piece, 0, look);
    expect(Number(piece.style.opacity)).toBeCloseTo(0.1, 3);
    expect(piece.style.filter).toBe('blur(4.00px)');
    paintPiece(piece, 1, look);
    expect(piece.style.opacity).toBe('');
    expect(piece.style.filter).toBe('');
    expect(piece.style.transform).toBe('');
  });
});

describe('ScrollReveal motion', () => {
  it('creates a scrub trigger and paints pieces at base opacity when motion is allowed', () => {
    mockReducedQuery(false);
    const to = vi.spyOn(gsap, 'to');
    const fromTo = vi.spyOn(gsap, 'fromTo');
    const el = host();
    stop = mountScrollReveal(el, { text: TEXT });
    expect(to).toHaveBeenCalledTimes(1);
    expect(fromTo).toHaveBeenCalledTimes(1); // rotation from baseRotation 3
    // happy-dom has no layout, so the trigger's progress is not asserted; the motion branch
    // marks each piece for opacity animation.
    expect((pieces(el)[0] as HTMLElement).style.willChange).toBe('opacity');
  });

  it('uses the given trigger, start, and end, and keeps upstream values without them', () => {
    mockReducedQuery(false);
    const to = vi.spyOn(gsap, 'to');
    const fromTo = vi.spyOn(gsap, 'fromTo');
    const el = host();
    const section = document.createElement('section');
    document.body.append(section);
    stop = mountScrollReveal(el, {
      text: TEXT,
      trigger: section,
      start: 'top top',
      end: 'bottom bottom',
    });
    const reveal = to.mock.calls[0]?.[1] as { scrollTrigger: Record<string, unknown> };
    expect(reveal.scrollTrigger).toMatchObject({
      trigger: section,
      start: 'top top',
      end: 'clamp(bottom bottom)',
    });
    const turn = fromTo.mock.calls[0]?.[2] as { scrollTrigger: Record<string, unknown> };
    expect(turn.scrollTrigger.trigger).toBe(section);
    stop();

    to.mockClear();
    stop = mountScrollReveal(host(), { text: TEXT });
    const plain = to.mock.calls[0]?.[1] as { scrollTrigger: Record<string, unknown> };
    const h2 = document.querySelector('#host h2');
    expect(plain.scrollTrigger.trigger).toBe(h2);
    expect(typeof plain.scrollTrigger.start).toBe('function');
    expect(plain.scrollTrigger.end).toBe('clamp(bottom bottom)');
  });

  it.each([
    ['the media query', () => mockReducedQuery(true)],
    [
      'html data-motion',
      () => {
        mockReducedQuery(false);
        document.documentElement.dataset.motion = 'reduce';
      },
    ],
  ])(
    'under reduced motion via %s: no triggers or tweens, all revealed, no rotation',
    (_, arrange) => {
      arrange();
      const create = vi.spyOn(ScrollTrigger, 'create');
      const to = vi.spyOn(gsap, 'to');
      const fromTo = vi.spyOn(gsap, 'fromTo');
      const set = vi.spyOn(gsap, 'set');
      const el = host();
      stop = mountScrollReveal(el, { text: TEXT, enableBlur: true, mode: 'scrub' });
      expect(create).not.toHaveBeenCalled();
      expect(to).not.toHaveBeenCalled();
      expect(fromTo).not.toHaveBeenCalled();
      expect(set).not.toHaveBeenCalled();
      for (const p of pieces(el)) {
        expect(p.style.opacity).toBe('');
        expect(p.style.transform).toBe('');
        expect(p.style.filter).toBe('');
      }
      expect((el.querySelector('h2') as HTMLElement).style.transform).toBe('');
    },
  );

  it('also stays still in enter mode under reduced motion', () => {
    mockReducedQuery(true);
    const create = vi.spyOn(ScrollTrigger, 'create');
    const el = host();
    stop = mountScrollReveal(el, { text: TEXT, mode: 'enter' });
    expect(create).not.toHaveBeenCalled();
  });

  it('tears down on a change to reduced motion and rebuilds when it is allowed again', async () => {
    mockReducedQuery(false);
    const el = host();
    const before = ScrollTrigger.getAll().length;
    stop = mountScrollReveal(el, { text: TEXT });
    expect(ScrollTrigger.getAll().length).toBe(before + 2);

    document.documentElement.dataset.motion = 'reduce';
    await tick();
    expect(ScrollTrigger.getAll().length).toBe(before);
    const h2 = el.querySelector('h2') as HTMLElement;
    expect(h2.style.transform).toBe('');
    for (const p of pieces(el)) {
      expect(p.style.opacity).toBe('');
      expect(p.style.filter).toBe('');
    }

    delete document.documentElement.dataset.motion;
    await tick();
    expect(ScrollTrigger.getAll().length).toBe(before + 2);
    expect((pieces(el)[0] as HTMLElement).style.willChange).toBe('opacity');
  });

  it('cleanup kills triggers, reverts styles, removes listeners and the heading, and is idempotent', async () => {
    const query = mockReducedQuery(false);
    const el = host();
    const before = ScrollTrigger.getAll().length;
    const off = mountScrollReveal(el, { text: TEXT, effect: 'rise' });
    const h2 = el.querySelector('h2') as HTMLElement;
    const ps = pieces(el);
    const words = Array.from(el.querySelectorAll<HTMLElement>('.scroll-reveal-word'));
    expect((words[0] as HTMLElement).style.clipPath).not.toBe('');

    off();
    expect(ScrollTrigger.getAll().length).toBe(before);
    expect(el.querySelector('h2')).toBeNull();
    expect(h2.style.transform).toBe('');
    for (const p of ps) {
      expect(p.style.opacity).toBe('');
      expect(p.style.transform).toBe('');
      expect(p.style.filter).toBe('');
      expect(p.style.willChange).toBe('');
    }
    for (const w of words) expect(w.style.clipPath).toBe('');
    expect(query.removeEventListener).toHaveBeenCalledWith('change', expect.any(Function));

    const to = vi.spyOn(gsap, 'to');
    document.documentElement.dataset.motion = 'reduce';
    await tick();
    delete document.documentElement.dataset.motion;
    await tick();
    expect(to).not.toHaveBeenCalled();

    expect(() => off()).not.toThrow();
    expect(ScrollTrigger.getAll().length).toBe(before);
  });
});

const SEED = 20261202;
const EFFECTS: RevealEffect[] = ['fade', 'rise', 'flip', 'scale'];
const SPLITS: RevealSplit[] = ['words', 'chars', 'lines'];

const lookArb: fc.Arbitrary<RevealLook> = fc.record({
  effect: fc.constantFrom(...EFFECTS),
  masked: fc.boolean(),
  baseOpacity: fc.double({ min: 0, max: 1, noNaN: true }),
  blur: fc.double({ min: 0, max: 20, noNaN: true }),
  offset: fc.double({ min: -100, max: 100, noNaN: true }),
  highlightColor: fc.constantFrom('', '#b69cd0'),
});

describe('ScrollReveal properties', () => {
  // Feature: morse-history-reveal, Property 1: Split round-trip
  // **Validates: Requirements 1.2, 1.3**
  it(`Property 1: pieces plus kept whitespace equal the input text (seed ${SEED})`, () => {
    mockReducedQuery(true); // static, so each run mounts quickly
    const textArb = fc.oneof(
      fc.string({ unit: 'binary' }),
      fc
        .array(
          fc.oneof(
            fc.string({ unit: 'grapheme', minLength: 1 }),
            fc.constantFrom(' ', '  ', '\n', '\t ', '\u00a0'),
          ),
        )
        .map((parts) => parts.join('')),
    );
    fc.assert(
      fc.property(textArb, fc.constantFrom(...SPLITS), (text, splitBy) => {
        const joined = splitPieces(text, splitBy)
          .map((c) => (c.kind === 'space' ? c.text : c.pieces.join('')))
          .join('');
        expect(joined).toBe(text);
        const el = host();
        const off = mountScrollReveal(el, { text, splitBy });
        expect((el.querySelector('.scroll-reveal-text') as HTMLElement).textContent).toBe(text);
        for (const p of pieces(el)) expect(p.textContent?.trim()).not.toBe('');
        off();
      }),
      { seed: SEED, numRuns: 100 },
    );
  });

  // Feature: morse-history-reveal, Property 2: Fully revealed Pieces are cleared
  // **Validates: Requirements 1.8, 1.10, 3.1**
  it(`Property 2: progress at or above 1 clears opacity, transform, and filter (seed ${SEED})`, () => {
    fc.assert(
      fc.property(lookArb, fc.double({ min: 1, max: 2, noNaN: true }), (look, t) => {
        const piece = document.createElement('span');
        paintPiece(piece, 0, look);
        paintPiece(piece, t, look);
        expect(piece.style.opacity).toBe('');
        expect(piece.style.transform).toBe('');
        expect(piece.style.filter).toBe('');
      }),
      { seed: SEED, numRuns: 100 },
    );
  });

  // Feature: morse-history-reveal, Property 3: Opacity stays within [baseOpacity, 1]
  // **Validates: Requirements 1.10**
  it(`Property 3: fade opacity is within [baseOpacity, 1] with exact endpoints (seed ${SEED})`, () => {
    fc.assert(
      fc.property(
        lookArb.map((look) => ({ ...look, effect: 'fade' as const })),
        fc.double({ min: 0, max: 0.999999, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (look0, baseOpacity, t) => {
          const look = { ...look0, baseOpacity };
          const piece = document.createElement('span');
          const opacityAt = (at: number): number => {
            paintPiece(piece, at, look);
            return piece.style.opacity === '' ? 1 : Number(piece.style.opacity);
          };
          const o = opacityAt(t);
          expect(o).toBeGreaterThanOrEqual(baseOpacity - 0.0005);
          expect(o).toBeLessThanOrEqual(1);
          expect(opacityAt(0)).toBeCloseTo(baseOpacity, 3);
          paintPiece(piece, 1, look);
          expect(piece.style.opacity).toBe('');
        },
      ),
      { seed: SEED, numRuns: 100 },
    );
  });

  // Feature: morse-history-reveal, Property 4: Stagger orders the reveal
  // **Validates: Requirements 1.4**
  it(`Property 4: per-piece progress is non-increasing in piece index (seed ${SEED})`, () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 200 }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (n, stagger, p) => {
          const gap = Math.max(0, stagger);
          const at = p * (SCRUB_SPAN + Math.max(0, n - 1) * gap);
          let prev = Number.POSITIVE_INFINITY;
          for (let i = 0; i < n; i += 1) {
            const t = pieceProgress(at, i, gap, SCRUB_SPAN);
            expect(t).toBeGreaterThanOrEqual(0);
            expect(t).toBeLessThanOrEqual(1);
            expect(t).toBeLessThanOrEqual(prev);
            prev = t;
          }
        },
      ),
      { seed: SEED, numRuns: 100 },
    );
  });
});

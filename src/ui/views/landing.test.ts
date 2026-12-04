// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import indexHtml from '../../../index.html?raw';
import { createSessionStore } from '../../adapters/storage/session-store';
import { createEventBus, type InputEvent } from '../../core/input';
import { gsap, ScrollTrigger } from '../motion/gsap';
import { mountShell } from '../shell/shell';
import shellCss from '../styles/shell.css?raw';

// The real ColorBends needs a working WebGL context, which happy-dom lacks. The backdrop's own
// tests cover the effect; here only the Home wiring (layer, trigger, fade tween) is checked.
vi.mock('../components/color-bends', () => ({ mountColorBends: () => () => {} }));

const body = /<body>([\s\S]*)<\/body>/.exec(indexHtml)?.[1] ?? '';
const settle = (ms = 60): Promise<void> => new Promise((r) => setTimeout(r, ms));
const text = (sel: string): string =>
  document.querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
let unmount = (): void => {};
afterEach(() => {
  unmount();
  vi.restoreAllMocks();
});

async function openHome(): Promise<void> {
  window.history.replaceState(null, '', '/#/');
  document.body.innerHTML = body;
  unmount = mountShell(document, {
    inputBus: createEventBus<InputEvent>(),
    session: createSessionStore({ storage: null }),
  });
  await settle();
}

describe('Home hero', () => {
  it('shows only the title, the subtitle, and two one-word buttons', async () => {
    await openHome();
    const content = document.querySelector('.view--landing .hero__content') as HTMLElement;
    expect([...content.children].map((e) => `${e.tagName.toLowerCase()}.${e.className}`)).toEqual([
      'h1.hero__title',
      'p.lede',
      'div.cta-row',
    ]);
    expect(text('.hero__content h1')).toBe('Speak in dots and dashes.');
    expect(text('.hero__content .lede')).toBe(
      'Tap or hold Morse code with a finger, key, or switch and DitDah reads it aloud. When someone replies by voice or text, you get it back as sound, light, or vibration.',
    );
    const buttons = [...content.querySelectorAll('.cta-row a')].map((a) => [
      a.textContent?.trim(),
      a.getAttribute('href'),
      a.className,
    ]);
    expect(buttons).toEqual([
      ['Transmit', '#/transmit', 'btn btn--primary btn--lg'],
      ['Receive', '#/receive', 'btn btn--secondary btn--lg'],
    ]);
    expect(content.querySelector('.eyebrow, .honesty-note')).toBeNull();
    // The chevron on Transmit is decoration: hidden, so the name stays "Transmit".
    expect(content.querySelector('.btn--primary svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('without WebGL2 shows the static backdrop and never adds a canvas', async () => {
    vi.stubGlobal('WebGL2RenderingContext', undefined);
    try {
      await openHome();
      const hero = document.querySelector('.view--landing .hero') as HTMLElement;
      expect(hero.dataset.backdrop).toBe('static');
      expect(document.querySelector('canvas, .ghost-fibers-container')).toBeNull();
      expect(document.querySelector('.hero__markers')).not.toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('hides every decorative layer from assistive tech', async () => {
    await openHome();
    for (const sel of ['.hero__backdrop', '.hero__stage']) {
      expect(document.querySelector(sel)?.getAttribute('aria-hidden'), sel).toBe('true');
    }
  });

  it('marks the route on .app so only Home floats the header', async () => {
    await openHome();
    const app = document.querySelector('.app') as HTMLElement;
    expect(app.dataset.route).toBe('landing');
    window.location.hash = '#/history';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await settle();
    expect(app.dataset.route).toBe('history');
  });

  it('mounts the scroll section below the hero with only its title', async () => {
    await openHome();
    const section = document.querySelector('.view--landing .landing__scroll') as HTMLElement;
    expect(section).not.toBeNull();
    expect(document.querySelector('.hero .landing__scroll')).toBeNull();
    expect(section.querySelector('.scroll-expand')).not.toBeNull();
    expect(text('.landing__scroll .scroll-expand__title')).toBe(
      'DitDah resurrects Morse to bridge a gap in communication.',
    );
    // The captions sit inside the stage, all hidden until the media fills the screen.
    const captions = section.querySelector('.scroll-expand__stage > .seq-captions') as HTMLElement;
    expect(captions).not.toBeNull();
    const copy = (id: number): string[] =>
      [...captions.querySelectorAll(`.seq-caption--${id} .seq-caption__text`)].map(
        (e) => e.getAttribute('aria-label') ?? '',
      );
    expect(copy(1)).toEqual([
      'For someone with ALS or locked-in syndrome, every tap is decoded and spoken aloud to the person beside them.',
    ]);
    expect(copy(2)).toEqual([
      'Their partner types a reply.',
      'A deafblind hand feels it in Morse.',
    ]);
    expect(copy(3)).toEqual([
      'One finger, one switch, even one blink. A single reliable movement is all DitDah needs.',
    ]);
    const title = text('.landing__scroll .scroll-expand__title') ?? '';
    for (const t of [title, ...copy(1), ...copy(2), ...copy(3)]) expect(t).not.toMatch(/[:;]/);
    for (const g of captions.querySelectorAll<HTMLElement>('.seq-caption')) {
      expect(g.style.visibility).toBe('hidden');
    }
    expect(section.textContent ?? '').not.toMatch(/real-time|conversation-speed|wpm|%/i);
    expect(section.querySelector('.scroll-expand__hint, .scroll-expand__overlay')).toBeNull();
    const img = section.querySelector('img.scroll-expand__media') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/sequence/ezgif-frame-001.jpg');
    expect(img.getAttribute('alt')).toBe('');
  });

  it('places the history section between the hero and the scroll section', async () => {
    await openHome();
    const view = document.querySelector('.view--landing') as HTMLElement;
    const order = [
      ...view.querySelectorAll('h1.hero__title, section.history, div.landing__scroll'),
    ].map((e) => `${e.tagName.toLowerCase()}.${e.classList[0]}`);
    expect(order).toEqual([
      'h1.hero__title',
      'section.history',
      'section.history',
      'section.history',
      'div.landing__scroll',
    ]);
    const ids = [...view.querySelectorAll('section.history')].map((s) =>
      s.getAttribute('aria-labelledby'),
    );
    expect(ids).toEqual(['history-title', 'invention-title', 'legacy-title']);
    expect(document.querySelector('.hero section.history')).toBeNull();
    expect(document.querySelector('section.history')?.classList.contains('history--reverse')).toBe(
      false,
    );
  });

  it('shows the invention passage mirrored: image left, text right', async () => {
    await openHome();
    const section = document.querySelector('section.history--reverse') as HTMLElement;
    expect(section.getAttribute('aria-labelledby')).toBe('invention-title');
    const heading = section.querySelector('h2.scroll-reveal') as HTMLElement;
    expect(heading.id).toBe('invention-title');
    const passage =
      'Sailing home from Europe aboard the Sully in 1832, Morse heard talk of electromagnetism and sketched an electric telegraph in his notebook. By 1838, working with Alfred Vail, he had turned the alphabet into short and long pulses: dots and dashes that a single wire could carry across any distance.';
    expect(heading.getAttribute('aria-label')).toBe(passage);
    expect(heading.textContent).toBe(passage);
    expect(section.querySelector('.history__eyebrow')?.textContent).toBe('Invention');
    expect(section.textContent ?? '').not.toMatch(/real-time|conversation-speed|wpm|%/i);
    const img = section.querySelector('figure.history__portrait img') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/media/telegraph-1837.jpg');
    expect(img.getAttribute('alt')).toBe(
      'Illustration of Samuel Morse and Alfred Vail at an early telegraph, titled Messages Across Distance 1837',
    );
    expect(img.getAttribute('loading')).toBe('lazy');
    expect(img.getAttribute('width')).toBe('554');
    expect(img.getAttribute('height')).toBe('554');
  });

  it('shows the legacy passage like the first section: text left, image right', async () => {
    await openHome();
    const section = document.querySelector(
      'section.history[aria-labelledby="legacy-title"]',
    ) as HTMLElement;
    expect(section.classList.contains('history--reverse')).toBe(false);
    const heading = section.querySelector('h2.scroll-reveal') as HTMLElement;
    expect(heading.id).toBe('legacy-title');
    const passage =
      "On 24 May 1844, 'What hath God wrought' crossed the wire from Washington to Baltimore, and news began to travel at the speed of electricity. Morse died in New York on 2 April 1872. Since 1 February 1999 no ship has had to listen for his code.";
    expect(heading.getAttribute('aria-label')).toBe(passage);
    expect(heading.textContent).toBe(passage);
    expect(section.querySelector('.history__eyebrow')?.textContent).toBe('Legacy');
    expect(section.textContent ?? '').not.toMatch(/real-time|conversation-speed|wpm|%/i);
    const stage = section.querySelector(':scope > .history__stage') as HTMLElement;
    expect([...stage.children].map((e) => e.className)).toEqual([
      'history__copy',
      'history__portrait',
    ]);
    const img = section.querySelector('figure.history__portrait img') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/media/telegraph-1844.jpg');
    expect(img.getAttribute('alt')).toBe(
      'Collage about the first telegraph message on 24 May 1844, with portraits of Samuel Morse, his telegraph key and receiver, and the line from Washington to Baltimore',
    );
    expect(img.getAttribute('loading')).toBe('lazy');
    expect(img.getAttribute('width')).toBe('480');
    expect(img.getAttribute('height')).toBe('640');
  });

  it('gives the legacy section the same scrubbed slide, rise, and reveal', async () => {
    const fromTo = vi.spyOn(gsap, 'fromTo');
    const to = vi.spyOn(gsap, 'to');
    await openHome();
    const section = document.querySelector(
      'section.history[aria-labelledby="legacy-title"]',
    ) as HTMLElement;
    const slide = fromTo.mock.calls.find(
      (c) => c[0] === section.querySelector('.history__portrait'),
    );
    expect(slide?.[1]).toEqual({ yPercent: 50 });
    expect(slide?.[2]).toMatchObject({
      yPercent: 0,
      scrollTrigger: { trigger: section, start: 'top bottom', end: 'top top', scrub: true },
    });
    const rise = fromTo.mock.calls.find((c) => c[0] === section.querySelector('.history__copy'));
    expect(rise?.[2]).toMatchObject({
      y: 0,
      autoAlpha: 1,
      scrollTrigger: { trigger: section, start: 'top top', scrub: true },
    });
    const reveal = to.mock.calls.find(
      (c) =>
        (c[1] as { scrollTrigger?: { trigger?: unknown } })?.scrollTrigger?.trigger === section,
    );
    expect(reveal?.[1]).toMatchObject({
      scrollTrigger: { start: 'top top', end: 'clamp(bottom bottom)' },
    });
  });

  it('gives the invention section the same scrubbed slide, rise, and reveal', async () => {
    const fromTo = vi.spyOn(gsap, 'fromTo');
    const to = vi.spyOn(gsap, 'to');
    await openHome();
    const section = document.querySelector('section.history--reverse') as HTMLElement;
    const slide = fromTo.mock.calls.find(
      (c) => c[0] === section.querySelector('.history__portrait'),
    );
    expect(slide?.[1]).toEqual({ yPercent: 50 });
    expect(slide?.[2]).toMatchObject({
      yPercent: 0,
      scrollTrigger: { trigger: section, start: 'top bottom', end: 'top top', scrub: true },
    });
    const rise = fromTo.mock.calls.find((c) => c[0] === section.querySelector('.history__copy'));
    expect(rise?.[2]).toMatchObject({
      y: 0,
      autoAlpha: 1,
      scrollTrigger: { trigger: section, start: 'top top', scrub: true },
    });
    const reveal = to.mock.calls.find(
      (c) =>
        (c[1] as { scrollTrigger?: { trigger?: unknown } })?.scrollTrigger?.trigger === section,
    );
    expect(reveal?.[1]).toMatchObject({
      scrollTrigger: { start: 'top top', end: 'clamp(bottom bottom)' },
    });
  });

  it('shows the history passage as one labelled heading beside the portrait', async () => {
    await openHome();
    const section = document.querySelector('.view--landing section.history') as HTMLElement;
    const heading = section.querySelector('h2.scroll-reveal') as HTMLElement;
    expect(heading.id).toBe('history-title');
    expect(section.getAttribute('aria-labelledby')).toBe('history-title');
    const passage =
      'Samuel Morse was a painter first. In 1825, while he was in Washington painting a portrait of Lafayette, his wife Lucretia died suddenly at their home in New Haven. The letter carrying the news took days to reach him, and by the time he got home she had already been buried. That delay is often told as the spark that led him to the telegraph.';
    expect(section.querySelector('.history__eyebrow')?.textContent).toBe('History');
    // One sticky stage holds the text (left) and the portrait (right).
    const stage = section.querySelector(':scope > .history__stage') as HTMLElement;
    expect([...stage.children].map((e) => e.className)).toEqual([
      'history__copy',
      'history__portrait',
    ]);
    expect(heading.getAttribute('aria-label')).toBe(passage);
    expect(heading.textContent).toBe(passage);
    expect(heading.querySelector('.history__reveal')).not.toBeNull();
    // Honest framing: no speed or accuracy claims in this section.
    expect(section.textContent ?? '').not.toMatch(/real-time|conversation-speed|wpm|%/i);
    expect(section.querySelector('a, button, input, [tabindex]')).toBeNull();
    const img = section.querySelector('figure.history__portrait img') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/media/samuel-morse.jpg');
    expect(img.getAttribute('alt')).toBe('Portrait of Samuel Morse beside his telegraph key');
    expect(img.getAttribute('loading')).toBe('lazy');
    expect(img.getAttribute('decoding')).toBe('async');
    expect(img.getAttribute('width')).toBe('539');
    expect(img.getAttribute('height')).toBe('800');
  });

  it('slides the portrait in with a scrubbed tween over the section arrival', async () => {
    const fromTo = vi.spyOn(gsap, 'fromTo');
    await openHome();
    const figure = document.querySelector('.history__portrait');
    const call = fromTo.mock.calls.find((c) => c[0] === figure);
    expect(call?.[1]).toEqual({ yPercent: 50 });
    expect(call?.[2]).toMatchObject({
      yPercent: 0,
      ease: 'none',
      scrollTrigger: {
        trigger: document.querySelector('section.history'),
        start: 'top bottom',
        end: 'top top',
        scrub: true,
      },
    });
  });

  it('raises and fades the text in once the portrait is in place', async () => {
    const fromTo = vi.spyOn(gsap, 'fromTo');
    await openHome();
    const copy = document.querySelector('.history__copy');
    const call = fromTo.mock.calls.find((c) => c[0] === copy);
    expect(call).toBeDefined();
    const from = call?.[1] as unknown as { y: () => number; autoAlpha: number };
    expect(from.y()).toBe(window.innerHeight * 0.5);
    expect(from.autoAlpha).toBe(0);
    const vars = call?.[2] as unknown as {
      scrollTrigger: { trigger: unknown; start: unknown; end: () => string; scrub: unknown };
    };
    expect(vars).toMatchObject({ y: 0, autoAlpha: 1, ease: 'none', immediateRender: true });
    expect(vars.scrollTrigger).toMatchObject({
      trigger: document.querySelector('section.history'),
      start: 'top top',
      scrub: true,
      invalidateOnRefresh: true,
    });
    expect(vars.scrollTrigger.end()).toBe(`top+=${Math.round(window.innerHeight * 0.5)} top`);
  });

  it('starts the text reveal when the portrait is in place, while the text rises', async () => {
    const to = vi.spyOn(gsap, 'to');
    await openHome();
    const section = document.querySelector('section.history');
    const call = to.mock.calls.find(
      (c) =>
        (c[1] as { scrollTrigger?: { trigger?: unknown } })?.scrollTrigger?.trigger === section,
    );
    expect(call).toBeDefined();
    const st = (call?.[1] as { scrollTrigger: { start: unknown; end: unknown } } | undefined)
      ?.scrollTrigger ?? { start: undefined, end: undefined };
    expect(st.start).toBe('top top');
    expect(st.end).toBe('clamp(bottom bottom)');
  });

  it('under reduced motion: no tweens, images in place, text fully revealed', async () => {
    document.documentElement.dataset.motion = 'reduce';
    const fromTo = vi.spyOn(gsap, 'fromTo');
    const to = vi.spyOn(gsap, 'to');
    const create = vi.spyOn(ScrollTrigger, 'create');
    try {
      await openHome();
      const sections = [...document.querySelectorAll<HTMLElement>('section.history')];
      expect(sections).toHaveLength(3);
      for (const section of sections) {
        const figure = section.querySelector('.history__portrait') as HTMLElement;
        const inSection = (c: unknown[]): boolean => c[0] instanceof Node && section.contains(c[0]);
        expect(fromTo.mock.calls.some(inSection)).toBe(false);
        expect(to.mock.calls.some(inSection)).toBe(false);
        expect(create.mock.calls.some((c) => c[0]?.trigger === section)).toBe(false);
        expect(figure.style.transform).toBe('');
        const copy = section.querySelector('.history__copy') as HTMLElement;
        expect(copy.style.transform).toBe('');
        expect(copy.style.opacity).toBe('');
        expect(copy.style.visibility).toBe('');
        for (const p of section.querySelectorAll<HTMLElement>('.scroll-reveal-piece')) {
          expect(p.style.opacity).toBe('');
          expect(p.style.filter).toBe('');
        }
      }
    } finally {
      delete document.documentElement.dataset.motion;
    }
  });

  it('has a vignette overlay on each history image', () => {
    expect(shellCss).toMatch(/\.history__portrait::after\s*\{[^}]*radial-gradient/);
  });

  describe('mouse parallax', () => {
    const pointer = (fine: boolean): void => {
      const real = window.matchMedia.bind(window);
      vi.spyOn(window, 'matchMedia').mockImplementation((q: string) =>
        q === '(hover: hover) and (pointer: fine)'
          ? ({ ...real(q), matches: fine } as MediaQueryList)
          : real(q),
      );
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
        DOMRect.fromRect({ x: 0, y: 0, width: 1000, height: 500 }),
      );
    };
    /** Wraps gsap.quickTo so each setter call is recorded as [property, value]. */
    const spyQuickTo = (): Array<[string, number]> => {
      const moves: Array<[string, number]> = [];
      const real = gsap.quickTo.bind(gsap);
      vi.spyOn(gsap, 'quickTo').mockImplementation((target, prop, vars) => {
        const fn = real(target, prop, vars);
        const wrapped = ((v: number) => {
          moves.push([prop, v]);
          return fn(v);
        }) as typeof fn;
        wrapped.tween = fn.tween;
        return wrapped;
      });
      return moves;
    };
    const move = (section: Element, x: number, y: number): void => {
      section.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y }));
    };

    it('with a fine pointer moves the image against the pointer, at most 12px', async () => {
      pointer(true);
      const moves = spyQuickTo();
      await openHome();
      const section = document.querySelector('section.history') as HTMLElement;
      move(section, 1000, 0);
      expect(moves).toEqual([
        ['x', -12],
        ['y', 12],
      ]);
      section.dispatchEvent(new PointerEvent('pointerleave'));
      expect(moves.slice(2)).toEqual([
        ['x', 0],
        ['y', 0],
      ]);
    });

    it('is off with a coarse pointer or under reduced motion', async () => {
      pointer(false);
      const quickTo = vi.spyOn(gsap, 'quickTo');
      await openHome();
      expect(quickTo).not.toHaveBeenCalled();
      unmount();
      unmount = () => {};
      vi.restoreAllMocks();
      pointer(true);
      const again = vi.spyOn(gsap, 'quickTo');
      document.documentElement.dataset.motion = 'reduce';
      try {
        await openHome();
        expect(again).not.toHaveBeenCalled();
        const img = document.querySelector('.history__img') as HTMLElement;
        expect(img.style.transform).toBe('');
      } finally {
        delete document.documentElement.dataset.motion;
      }
    });

    it('removes the listeners on cleanup', async () => {
      pointer(true);
      const moves = spyQuickTo();
      await openHome();
      const section = document.querySelector('section.history') as HTMLElement;
      unmount();
      unmount = () => {};
      move(section, 500, 250);
      expect(moves).toEqual([]);
      expect((section.querySelector('.history__img') as HTMLElement).style.transform).toBe('');
    });
  });

  describe('page backdrop', () => {
    it('adds one fixed, hidden layer on Home and removes it on unmount', async () => {
      await openHome();
      const layers = document.querySelectorAll<HTMLElement>('.page-backdrop');
      expect(layers).toHaveLength(1);
      const layer = layers[0] as HTMLElement;
      expect(layer.style.position).toBe('fixed');
      expect(layer.getAttribute('aria-hidden')).toBe('true');
      expect(layer.style.pointerEvents).toBe('none');
      expect(document.querySelector('.hero .page-backdrop')).toBeNull();
      window.location.hash = '#/history';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      await new Promise((r) => setTimeout(r, 700));
      expect(document.querySelector('.page-backdrop')).toBeNull();
    });

    it('fades the layer in, opacity only, while the first history section rises', async () => {
      const real = HTMLCanvasElement.prototype.getContext;
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
        this: HTMLCanvasElement,
        id: string,
        ...rest: unknown[]
      ) {
        return id === 'webgl2' || id === 'webgl'
          ? ({} as RenderingContext)
          : (real as (...a: unknown[]) => RenderingContext | null).call(this, id, ...rest);
      } as typeof real);
      const fromTo = vi.spyOn(gsap, 'fromTo');
      await openHome();
      const layer = document.querySelector('.page-backdrop') as HTMLElement;
      expect(layer.dataset.backdrop).toBe('live');
      const call = fromTo.mock.calls.find((c) => c[0] === layer);
      expect(call?.[1]).toEqual({ opacity: 0 });
      const vars = call?.[2] as Record<string, unknown>;
      // GSAP adds its own bookkeeping keys to vars; no transform or layout property is animated.
      for (const key of ['x', 'y', 'xPercent', 'yPercent', 'scale', 'rotation', 'autoAlpha']) {
        expect(vars, key).not.toHaveProperty(key);
      }
      expect(vars).toMatchObject({
        opacity: 1,
        ease: 'none',
        scrollTrigger: {
          trigger: document.querySelector('section.history'),
          start: 'top bottom',
          end: 'top top',
          scrub: true,
        },
      });
    });

    it('stays static under reduced motion', async () => {
      document.documentElement.dataset.motion = 'reduce';
      const fromTo = vi.spyOn(gsap, 'fromTo');
      try {
        await openHome();
        const layer = document.querySelector('.page-backdrop') as HTMLElement;
        expect(layer.dataset.backdrop).toBe('static');
        expect(layer.style.opacity).toBe('0');
        expect(fromTo.mock.calls.some((c) => c[0] === layer)).toBe(false);
      } finally {
        delete document.documentElement.dataset.motion;
      }
    });
  });

  it('tears the scroll section down with the page', async () => {
    await openHome();
    window.location.hash = '#/history';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await new Promise((r) => setTimeout(r, 700));
    expect(document.querySelector('.scroll-expand')).toBeNull();
    expect(document.querySelector('.scroll-reveal')).toBeNull();
    expect(document.querySelector('.seq-captions')).toBeNull();
  });

  it('kills all three history sections’ triggers on cleanup', async () => {
    await openHome();
    const sections = [...document.querySelectorAll('section.history')];
    expect(sections).toHaveLength(3);
    const live = (): number =>
      ScrollTrigger.getAll().filter((t) => sections.includes(t.trigger as Element)).length;
    for (const s of sections) {
      expect(ScrollTrigger.getAll().filter((t) => t.trigger === s).length).toBeGreaterThanOrEqual(
        3,
      );
    }
    expect(live()).toBeGreaterThanOrEqual(9);
    unmount();
    unmount = () => {};
    expect(live()).toBe(0);
  });
});

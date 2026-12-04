import { mountHeroBackdrop } from '../components/hero-backdrop';
import { hasWebGL, mountPageBackdrop } from '../components/page-backdrop';
import { mountScrollExpand } from '../components/scroll-expand';
import { mountScrollReveal } from '../components/scroll-reveal';
import { mountSequenceCaptions, type SequenceCaptions } from '../components/sequence-captions';
import { gsap } from '../motion/gsap';
import { motionReduced, watchReducedMotion } from '../motion/reduced';
import type { MountContext } from './types';

/** Faint survey-style `+` markers for the static backdrop (decoration only). */
const markers = `
  <svg class="hero__markers" aria-hidden="true" focusable="false">
    <defs>
      <pattern id="hero-plus" width="56" height="56" patternUnits="userSpaceOnUse">
        <path d="M28 23v10M23 28h10" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" />
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill="url(#hero-plus)" />
  </svg>`;

/** Portrait of Samuel Morse (user-supplied; lazy, runtime-cached, never precached). */
export const HISTORY_PORTRAIT_SRC = '/media/samuel-morse.jpg';

/** Illustration of Morse and Vail at an early telegraph (user-supplied; lazy, runtime-cached). */
export const INVENTION_IMAGE_SRC = '/media/telegraph-1837.jpg';

/** Collage about the first telegraph message, 1844 (user-supplied; lazy, runtime-cached). */
export const LEGACY_IMAGE_SRC = '/media/telegraph-1844.jpg';

/** The history passage, revealed word by word as Home scrolls. */
export const HISTORY_TEXT =
  'Samuel Morse was a painter first. In 1825, while he was in Washington painting a portrait of ' +
  'Lafayette, his wife Lucretia died suddenly at their home in New Haven. The letter carrying the ' +
  'news took days to reach him, and by the time he got home she had already been buried. That ' +
  'delay is often told as the spark that led him to the telegraph.';

/** The second passage, on the invention itself. */
export const INVENTION_TEXT =
  'Sailing home from Europe aboard the Sully in 1832, Morse heard talk of electromagnetism and ' +
  'sketched an electric telegraph in his notebook. By 1838, working with Alfred Vail, he had ' +
  'turned the alphabet into short and long pulses: dots and dashes that a single wire could ' +
  'carry across any distance.';

/** The third passage, on the first message and what followed. */
export const LEGACY_TEXT =
  "On 24 May 1844, 'What hath God wrought' crossed the wire from Washington to Baltimore, and " +
  'news began to travel at the speed of electricity. Morse died in New York on 2 April 1872. ' +
  'Since 1 February 1999 no ship has had to listen for his code.';

/** One Home history section: a pinned stage with a scroll-revealed passage and an image. */
interface HistorySection {
  readonly headingId: string;
  readonly eyebrow: string;
  readonly text: string;
  readonly src: string;
  readonly alt: string;
  readonly width: number;
  readonly height: number;
  /** Image on the left and text on the right from 900px. */
  readonly reverse: boolean;
}

const HISTORY_SECTIONS: readonly HistorySection[] = [
  {
    headingId: 'history-title',
    eyebrow: 'History',
    text: HISTORY_TEXT,
    src: HISTORY_PORTRAIT_SRC,
    alt: 'Portrait of Samuel Morse beside his telegraph key',
    width: 539,
    height: 800,
    reverse: false,
  },
  {
    headingId: 'invention-title',
    eyebrow: 'Invention',
    text: INVENTION_TEXT,
    src: INVENTION_IMAGE_SRC,
    alt: 'Illustration of Samuel Morse and Alfred Vail at an early telegraph, titled Messages Across Distance 1837',
    width: 554,
    height: 554,
    reverse: true,
  },
  {
    headingId: 'legacy-title',
    eyebrow: 'Legacy',
    text: LEGACY_TEXT,
    src: LEGACY_IMAGE_SRC,
    alt: 'Collage about the first telegraph message on 24 May 1844, with portraits of Samuel Morse, his telegraph key and receiver, and the line from Washington to Baltimore',
    width: 480,
    height: 640,
    reverse: false,
  },
];

const historySection = (s: HistorySection): string => `
  <section class="history${s.reverse ? ' history--reverse' : ''}" aria-labelledby="${s.headingId}">
    <div class="history__stage">
      <div class="history__copy">
        <p class="history__eyebrow">${s.eyebrow}</p>
        <div class="history__text" data-slot="scroll-reveal"></div>
      </div>
      <figure class="history__portrait">
        <img
          class="history__img"
          src="${s.src}"
          alt="${s.alt}"
          width="${s.width}"
          height="${s.height}"
          loading="lazy"
          decoding="async" />
      </figure>
    </div>
  </section>
`;

export const landingView = (): string => `
  <div class="hero" data-backdrop="static">
    <div class="hero__backdrop" aria-hidden="true">${markers}</div>
    <div class="hero__stage" data-slot="hero-stage" aria-hidden="true"></div>
    <div class="hero__content">
      <h1 class="hero__title" id="landing-title" tabindex="-1">Speak in dots and dashes.</h1>
      <p class="lede">
        Tap or hold Morse code with a finger, key, or switch and DitDah reads it aloud. When someone
        replies by voice or text, you get it back as sound, light, or vibration.
      </p>
      <div class="cta-row">
        <a class="btn btn--primary btn--lg" href="#/transmit">Transmit<svg class="btn__chevron" aria-hidden="true" focusable="false" viewBox="0 0 16 16" width="16" height="16"><path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg></a>
        <a class="btn btn--secondary btn--lg" href="#/receive">Receive</a>
      </div>
    </div>
  </div>

${HISTORY_SECTIONS.map(historySection).join('')}
  <div class="landing__scroll" data-slot="scroll-expand"></div>
`;

/**
 * First frame of the scroll-scrubbed image sequence (`public/sequence/`, 300 frames). It shows
 * at rest and under reduced motion; ScrollExpand swaps in later frames as the section scrolls.
 */
export const SCROLL_FRAME_SRC = '/sequence/ezgif-frame-001.jpg';

const SCROLL_FRAME_COUNT = 300;

/** URL of sequence frame `index` (1-based, zero-padded to three digits). */
const scrollFrameUrl = (index: number): string =>
  `/sequence/ezgif-frame-${String(index).padStart(3, '0')}.jpg`;

/** Home: the hero's backdrop (static, or WebGPU shards when allowed) and the scroll section. */
export function mountLanding(root: HTMLElement, _ctx: MountContext): () => void {
  const cleanups: Array<() => void> = [];
  const hero = root.querySelector<HTMLElement>('.hero');
  const stage = root.querySelector<HTMLElement>('[data-slot="hero-stage"]');
  if (hero && stage) cleanups.push(mountHeroBackdrop(hero, stage));
  // The hero copy rises in, one line after another. Skipped under reduced motion, and cleared
  // afterwards so the buttons' own hover and press transforms take over.
  const copy = [...root.querySelectorAll<HTMLElement>('.hero__content > *')];
  if (copy.length && !motionReduced(root.ownerDocument)) {
    const entrance = gsap.from(copy, {
      opacity: 0,
      y: 24,
      duration: 0.9,
      ease: 'power3.out',
      stagger: 0.08,
      delay: 0.15,
      clearProps: 'opacity,transform',
    });
    cleanups.push(() => {
      entrance.kill();
      gsap.set(copy, { clearProps: 'opacity,transform' });
    });
  }
  // Each history section: mounted before the scroll section so its triggers are created first.
  const sections = root.querySelectorAll<HTMLElement>('section.history');
  HISTORY_SECTIONS.forEach((s, i) => {
    const el = sections[i];
    if (el) cleanups.push(mountHistorySection(el, s));
  });
  // Fixed ColorBends layer behind everything below the hero; it fades in as the first history
  // section rises. Appended to the view so it leaves with Home (see page-backdrop.ts).
  const firstHistory = sections[0];
  if (firstHistory) cleanups.push(mountPageBackdrop(root, firstHistory));
  const scroll = root.querySelector<HTMLElement>('[data-slot="scroll-expand"]');
  if (scroll) {
    // ScrollExpand reports its first frame while mounting, before the stage exists to hold the
    // captions, so the last report is kept and replayed once the captions are mounted.
    let captions: SequenceCaptions | null = null;
    let last: [number, boolean] = [1, false];
    let tail = 0;
    const onFrame = (wanted: number, expanded: boolean): void => {
      last = [wanted, expanded];
      captions?.update(wanted, expanded);
    };
    let footer: HTMLElement | null = null;
    const applyTail = (progress: number): void => {
      tail = Math.max(0, Math.min(1, progress));
      const media = scroll.querySelector<HTMLElement>('.scroll-expand__media');
      if (media) media.style.filter = tail > 0 ? `brightness(${1 - 0.34 * tail})` : '';
      const captionsEl = scroll.querySelector<HTMLElement>('.seq-captions');
      if (captionsEl) captionsEl.style.opacity = tail > 0 ? `${1 - tail}` : '';
      if (footer) {
        footer.style.transform = `translate3d(0, ${(1 - tail) * 100}%, 0)`;
        footer.style.opacity = tail > 0 ? '1' : '0';
      }
    };
    cleanups.push(
      mountScrollExpand(scroll, {
        src: SCROLL_FRAME_SRC,
        alt: '',
        title: 'DitDah resurrects Morse to bridge a gap in communication.',
        useWindowScroll: true,
        // After the media fills the screen: half a screen height on frame 1, then about 6
        // screen heights of scrubbing, then 0.9 screen heights for the footer to emerge.
        holdDistance: 6.5,
        tailDistance: 0.9,
        onTail: applyTail,
        frames: { count: SCROLL_FRAME_COUNT, url: scrollFrameUrl, delay: 0.5, onFrame },
      }),
    );
    const seqStage = scroll.querySelector<HTMLElement>('.scroll-expand__stage');
    if (seqStage) {
      const mounted = mountSequenceCaptions(seqStage);
      captions = mounted;
      mounted.update(...last);
      footer = root.ownerDocument.createElement('footer');
      footer.className = 'landing__footer';
      footer.setAttribute('aria-label', 'DitDah');
      footer.innerHTML =
        '<span class="landing__footer-wordmark"><span class="landing__footer-dit">Dit</span><span class="landing__footer-dah">Dah</span></span>';
      seqStage.append(footer);
      applyTail(tail);

      const doc = root.ownerDocument;
      let footerDisposed = false;
      let footerLoading = false;
      let unmountHyperspeed: (() => void) | null = null;
      const syncFooterEffect = (): void => {
        if (footerDisposed || !footer) return;
        if (motionReduced(doc) || !hasWebGL(doc)) {
          unmountHyperspeed?.();
          unmountHyperspeed = null;
          return;
        }
        if (unmountHyperspeed || footerLoading) return;
        footerLoading = true;
        const target = footer;
        void import('../components/hyperspeed')
          .then(({ mountHyperspeed }) => {
            footerLoading = false;
            if (footerDisposed || motionReduced(doc)) return;
            unmountHyperspeed = mountHyperspeed(target, {
              curve: 'winding',
              curvature: 1,
              speed: 1,
              boost: 3,
              fov: 90,
              boostFov: 130,
              lanes: 3,
              roadWidth: 10,
              medianWidth: 2,
              density: 40,
              trailLength: 1,
              lightSize: 1,
              poles: 20,
              dust: 100,
              glow: 0.6,
              reflections: 0.5,
              roadOpacity: 0.1,
              steer: 0.35,
              tailColors: ['#d856bf', '#6750a2', '#c247ac'],
              headColors: ['#03b3c3', '#0e5ea5', '#324555'],
              poleColors: ['#03b3c3'],
              background: '#000000',
              interactive: true,
            });
          })
          .catch(() => {
            footerLoading = false;
          });
      };
      syncFooterEffect();
      const offFooterWatch = watchReducedMotion(doc, syncFooterEffect);

      // Runs before ScrollExpand's cleanup (cleanups run in reverse), while the stage exists.
      cleanups.push(() => {
        footerDisposed = true;
        offFooterWatch();
        unmountHyperspeed?.();
        unmountHyperspeed = null;
        captions = null;
        mounted.destroy();
        footer?.remove();
        footer = null;
      });
    }
  }
  return () => {
    for (const fn of cleanups.splice(0).reverse()) fn();
  };
}

/** Largest parallax offset in px. The image is zoomed 8% in CSS, about 4% spare per side. */
const PARALLAX_PX = 12;

/**
 * Slight mouse parallax on a history image: fine pointers with hover only, never under reduced
 * motion. Moves the image (GSAP x/y, transform only) against the pointer, and eases back on leave.
 */
function mountParallax(section: HTMLElement): { rebuild: () => void; stop: () => void } {
  const doc = section.ownerDocument;
  const img = section.querySelector<HTMLElement>('.history__img');
  const stage = section.querySelector<HTMLElement>('.history__stage') ?? section;
  let teardown: () => void = () => {};
  const stop = (): void => {
    teardown();
    teardown = () => {};
  };
  const rebuild = (): void => {
    stop();
    if (!img || motionReduced(doc)) return;
    const fine = doc.defaultView?.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
    if (!fine) return;
    const toX = gsap.quickTo(img, 'x', { duration: 0.8, ease: 'power3.out' });
    const toY = gsap.quickTo(img, 'y', { duration: 0.8, ease: 'power3.out' });
    const onMove = (e: PointerEvent): void => {
      const r = stage.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      const clamp = (v: number): number => Math.max(-1, Math.min(1, v));
      const nx = clamp(((e.clientX - r.left) / r.width) * 2 - 1);
      const ny = clamp(((e.clientY - r.top) / r.height) * 2 - 1);
      // Never more than the zoom's spare margin, even on a narrow image.
      const box = img.getBoundingClientRect();
      const maxX = box.width > 0 ? Math.min(PARALLAX_PX, box.width * 0.035) : PARALLAX_PX;
      const maxY = box.height > 0 ? Math.min(PARALLAX_PX, box.height * 0.035) : PARALLAX_PX;
      toX(-nx * maxX);
      toY(-ny * maxY);
    };
    const onLeave = (): void => {
      toX(0);
      toY(0);
    };
    section.addEventListener('pointermove', onMove, { passive: true });
    section.addEventListener('pointerleave', onLeave, { passive: true });
    teardown = () => {
      section.removeEventListener('pointermove', onMove);
      section.removeEventListener('pointerleave', onLeave);
      toX.tween.kill();
      toY.tween.kill();
      gsap.set(img, { clearProps: 'x,y,transform' });
    };
  };
  rebuild();
  return { rebuild, stop };
}

/**
 * One history section is a tall track with a sticky stage. The image slides up into place as the
 * section arrives (scrubbed); the text column stays blank meanwhile. Once the stage is pinned the
 * copy rises from half a screen below and fades in (scrubbed) while the words reveal. Under
 * reduced motion there are no tweens: the image is in place and the text fully revealed.
 */
function mountHistorySection(section: HTMLElement, s: HistorySection): () => void {
  const cleanups: Array<() => void> = [];
  const figure = section.querySelector<HTMLElement>('.history__portrait');
  const copy = section.querySelector<HTMLElement>('.history__copy');
  if (figure) {
    const doc = section.ownerDocument;
    let slide: ReturnType<typeof gsap.fromTo> | null = null;
    let rise: ReturnType<typeof gsap.fromTo> | null = null;
    const stop = (): void => {
      for (const t of [slide, rise]) {
        t?.scrollTrigger?.kill();
        t?.kill();
      }
      slide = null;
      rise = null;
      gsap.set(figure, { clearProps: 'transform' });
      if (copy) gsap.set(copy, { clearProps: 'transform,opacity,visibility' });
    };
    const start = (): void => {
      stop();
      if (motionReduced(doc)) return;
      slide = gsap.fromTo(
        figure,
        { yPercent: 50 },
        {
          yPercent: 0,
          ease: 'none',
          scrollTrigger: { trigger: section, start: 'top bottom', end: 'top top', scrub: true },
        },
      );
      if (copy) {
        rise = gsap.fromTo(
          copy,
          { y: () => window.innerHeight * 0.5, autoAlpha: 0 },
          {
            y: 0,
            autoAlpha: 1,
            ease: 'none',
            immediateRender: true,
            scrollTrigger: {
              trigger: section,
              start: 'top top',
              end: () => `top+=${Math.round(window.innerHeight * 0.5)} top`,
              scrub: true,
              invalidateOnRefresh: true,
            },
          },
        );
      }
    };
    start();
    const parallax = mountParallax(section);
    const unwatch = watchReducedMotion(doc, () => {
      start();
      parallax.rebuild();
    });
    cleanups.push(() => {
      unwatch();
      stop();
      parallax.stop();
    });
  }
  const holder = section.querySelector<HTMLElement>('[data-slot="scroll-reveal"]');
  if (holder) {
    const cleanup = mountScrollReveal(holder, {
      text: s.text,
      // The reveal starts once the image is in place, while the copy rises in.
      trigger: section,
      start: 'top top',
      end: 'bottom bottom',
      mode: 'scrub',
      splitBy: 'words',
      effect: 'fade',
      stagger: 0.05,
      duration: 0.8,
      smoothing: 0,
      baseOpacity: 0.1,
      baseRotation: 3,
      baseOffset: 0,
      enableBlur: true,
      blurStrength: 4,
      textClassName: 'history__reveal',
    });
    const heading = holder.querySelector('h2');
    if (heading) heading.id = s.headingId;
    cleanups.push(cleanup);
  }
  return () => {
    for (const fn of cleanups.splice(0).reverse()) fn();
  };
}

import { mountHeroBackdrop } from '../components/hero-backdrop';
import { mountScrollExpand } from '../components/scroll-expand';
import { gsap } from '../motion/gsap';
import { motionReduced } from '../motion/reduced';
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

export const landingView = (): string => `
  <div class="hero" data-backdrop="static">
    <div class="hero__backdrop" aria-hidden="true">${markers}</div>
    <div class="hero__stage" data-slot="hero-stage" aria-hidden="true"></div>
    <div class="hero__content">
      <h1 class="hero__title" id="landing-title" tabindex="-1">One Bit, Full Voice</h1>
      <p class="lede">
        Tap Morse code with one finger, one switch, or one blink. DitDah speaks it aloud for the
        person you are talking to, and turns their reply into vibration you can feel.
      </p>
      <div class="cta-row">
        <a class="btn btn--primary btn--lg" href="#/transmit">Transmit<svg class="btn__chevron" aria-hidden="true" focusable="false" viewBox="0 0 16 16" width="16" height="16"><path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg></a>
        <a class="btn btn--secondary btn--lg" href="#/receive">Receive</a>
      </div>
    </div>
  </div>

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
  const scroll = root.querySelector<HTMLElement>('[data-slot="scroll-expand"]');
  if (scroll) {
    cleanups.push(
      mountScrollExpand(scroll, {
        src: SCROLL_FRAME_SRC,
        alt: '',
        title: 'Build to scale',
        useWindowScroll: true,
        // After the media fills the screen: half a screen height on frame 1, then about 6
        // screen heights of scrubbing.
        holdDistance: 6.5,
        frames: { count: SCROLL_FRAME_COUNT, url: scrollFrameUrl, delay: 0.5 },
      }),
    );
  }
  return () => {
    for (const fn of cleanups.splice(0).reverse()) fn();
  };
}

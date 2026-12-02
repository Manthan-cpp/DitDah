import { mountHeroBackdrop } from '../components/hero-backdrop';
import { mountScrollExpand } from '../components/scroll-expand';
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
 * Placeholder for the first frame of the upcoming scroll-driven video sequence. Only the frame
 * opens up for now; frame-by-frame scrubbing comes later.
 */
export const SCROLL_FRAME_SRC = '/media/scroll-expand-frame.svg';

/** Home: the hero's backdrop (static, or WebGPU shards when allowed) and the scroll section. */
export function mountLanding(root: HTMLElement, _ctx: MountContext): () => void {
  const cleanups: Array<() => void> = [];
  const hero = root.querySelector<HTMLElement>('.hero');
  const stage = root.querySelector<HTMLElement>('[data-slot="hero-stage"]');
  if (hero && stage) cleanups.push(mountHeroBackdrop(hero, stage));
  const scroll = root.querySelector<HTMLElement>('[data-slot="scroll-expand"]');
  if (scroll) {
    cleanups.push(
      mountScrollExpand(scroll, {
        src: SCROLL_FRAME_SRC,
        alt: '',
        title: 'Build to scale',
        useWindowScroll: true,
      }),
    );
  }
  return () => {
    for (const fn of cleanups.splice(0).reverse()) fn();
  };
}

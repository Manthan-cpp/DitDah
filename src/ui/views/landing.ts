import { mountHeroBackdrop } from '../components/hero-backdrop';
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
    <div class="hero__scrim" aria-hidden="true"></div>
    <div class="hero__content">
    <p class="eyebrow"><span aria-hidden="true">·−·· </span>Morse code, brought back</p>
    <h1 class="hero__title" id="landing-title" tabindex="-1">One Bit, Full Voice</h1>
    <p class="lede">
      Tap Morse code with one finger, one switch, or one blink. DitDah speaks it aloud for the
      person you are talking to, and turns their reply into vibration you can feel.
    </p>
    <div class="cta-row">
      <a class="btn btn--primary btn--lg" href="#/transmit">Transmit: tap Morse, hear English</a>
      <a class="btn btn--secondary btn--lg" href="#/receive">Receive: type English, feel Morse</a>
    </div>
    <p class="honesty-note">
      <span class="honesty-note__icon" aria-hidden="true">i</span>
      AI-assisted texting rate, not real-time. Expect the pace of careful texting, not a phone call.
    </p>
    </div>
  </div>

  <div class="landing__body">

  <section class="section" aria-labelledby="how-title">
    <h2 id="how-title">How it works</h2>
    <ol class="steps">
      <li class="card step">
        <h3 class="card__title">1. You tap</h3>
        <p class="card__body">Short press for a dot, the second key for a dash. DitDah learns your own
        rhythm instead of expecting perfect timing.</p>
      </li>
      <li class="card step">
        <h3 class="card__title">2. DitDah decodes</h3>
        <p class="card__body">Timing is turned into letters on your device, with error correction
        for slips. Optional phrase suggestions can finish a sentence from a few letters, only when
        you accept them.</p>
      </li>
      <li class="card step">
        <h3 class="card__title">3. Two-way conversation</h3>
        <p class="card__body">Your partner hears each word as it is decoded. Their short reply comes
        back to you as Morse vibration.</p>
      </li>
    </ol>
  </section>

  <section class="section" aria-labelledby="who-title">
    <h2 id="who-title">Who it is for</h2>
    <p>
      People who are deafblind, and people with severe motor impairment such as ALS or locked-in
      syndrome, who can reliably control a single input. It runs in an ordinary phone browser with
      no extra hardware, and the core works offline.
    </p>
  </section>

  <section class="section" aria-labelledby="more-title">
    <h2 id="more-title">More</h2>
    <div class="cta-row">
      <a class="btn btn--ghost" href="#/calibrate">Calibrate my rhythm first</a>
      <a class="btn btn--ghost" href="#/talk">Both directions on one screen</a>
      <a class="btn btn--ghost" href="#/about">About DitDah and accessibility</a>
    </div>
  </section>
  </div>
`;

/** Home: the hero's backdrop (static, or WebGPU shards when allowed). */
export function mountLanding(root: HTMLElement, _ctx: MountContext): () => void {
  const hero = root.querySelector<HTMLElement>('.hero');
  const stage = root.querySelector<HTMLElement>('[data-slot="hero-stage"]');
  if (!hero || !stage) return () => {};
  return mountHeroBackdrop(hero, stage);
}

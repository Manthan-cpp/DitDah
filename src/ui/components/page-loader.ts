import { gsap } from '../motion/gsap';
import { motionReduced } from '../motion/reduced';
import { mountShuffle } from './shuffle';
import './page-loader.css';

export interface PageLoaderOptions {
  /** Minimum display time (ms) before fading away once loaded. Default: 4000. */
  minDurationMs?: number;
  /** Maximum time (ms) to wait for window load before fading out anyway. Default: 4500. */
  maxWaitMs?: number;
  /** Fade-out duration (ms). Default: 420. */
  fadeMs?: number;
}

/**
 * Full-screen initial webpage loader using the ported React Bits Shuffle animation.
 * Stays visible until the page has loaded and `minDurationMs` has elapsed, then fades away cleanly.
 */
export function mountPageLoader(doc: Document, options: PageLoaderOptions = {}): () => void {
  const win = doc.defaultView;
  if (!win || !doc.body) return () => {};

  const reduced = motionReduced(doc);
  const minDurationMs = reduced ? 0 : (options.minDurationMs ?? 4000);
  const maxWaitMs = reduced ? 0 : (options.maxWaitMs ?? 4500);
  const fadeMs = reduced ? 0 : (options.fadeMs ?? 420);

  const overlay = doc.createElement('div');
  overlay.className = 'site-loader';
  overlay.style.backgroundColor = '#000000';
  overlay.setAttribute('aria-hidden', 'true');

  const inner = doc.createElement('div');
  inner.className = 'site-loader__inner';
  overlay.append(inner);

  const unmountShuffle = mountShuffle(inner, {
    text: 'DitDah',
    tag: 'p',
    effect: 'blur',
    shuffleDirection: 'right',
    duration: 0.45,
    animationMode: 'evenodd',
    shuffleTimes: 2,
    ease: 'power3.out',
    stagger: 0.04,
    scrambleCharset: '·−',
    accentColor: 'var(--color-accent-primary-text)',
    loop: true,
    loopDelay: 0.7,
    triggerOnHover: false,
    respectReducedMotion: true,
  });

  const sub = doc.createElement('p');
  sub.className = 'site-loader__sub';
  sub.textContent = 'One Bit, Full Voice';
  inner.append(sub);

  doc.body.append(overlay);

  let disposed = false;
  let loaded = doc.readyState === 'complete';
  let minDone = minDurationMs <= 0;
  let fading = false;

  const cleanup = (): void => {
    if (disposed) return;
    disposed = true;
    win.clearTimeout(minTimer);
    win.clearTimeout(maxTimer);
    win.removeEventListener('load', onLoad);
    unmountShuffle();
    overlay.remove();
  };

  const maybeDismiss = (): void => {
    if (disposed || fading || !loaded || !minDone) return;
    fading = true;
    if (fadeMs <= 0) {
      cleanup();
      return;
    }
    gsap.to(overlay, {
      opacity: 0,
      duration: fadeMs / 1000,
      ease: 'power2.out',
      onComplete: cleanup,
    });
  };

  const onLoad = (): void => {
    loaded = true;
    maybeDismiss();
  };

  if (!loaded) win.addEventListener('load', onLoad, { once: true });
  const minTimer = win.setTimeout(() => {
    minDone = true;
    maybeDismiss();
  }, minDurationMs);
  const maxTimer = win.setTimeout(() => {
    loaded = true;
    minDone = true;
    maybeDismiss();
  }, maxWaitMs);

  maybeDismiss();
  return cleanup;
}

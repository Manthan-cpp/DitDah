/*
 * ScrollExpand: a framed image or video that opens up to full bleed as you scroll, ported from
 * the React Bits component of the same name (TypeScript + CSS variant) to a plain DOM module.
 *
 * Third-party code. Copyright (c) 2026 David Haz. Used under the React Bits licence, "MIT +
 * Commons Clause License Condition v1.0" (https://github.com/DavidHDev/react-bits): it may be
 * used, modified, and distributed as part of an application, but the component itself may not
 * be sold, sublicensed, or redistributed on its own. That licence, not this repository's MIT
 * licence, covers this file. See THIRD_PARTY_NOTICES.md.
 *
 * Changes from the original:
 * - React replaced by `mountScrollExpand(container, options) => cleanup`. Options are read once.
 * - Children become an optional `overlay` element; text is set with textContent, never as HTML.
 * - Reduced motion (the system setting or the app's `<html data-motion="reduce">`) is checked on
 *   every scroll: there is no requestAnimationFrame smoothing, the frame snaps to the scroll
 *   position, and the media zoom and the title's lift and scale are dropped (opacity only).
 * - With window scroll, progress comes from a GSAP ScrollTrigger on the track, so it follows the
 *   Lenis-smoothed page position (see src/ui/motion/smooth-scroll.ts) and needs no smoothing of
 *   its own. `scrollEngine: 'native'` keeps the original scroll listener and rAF smoothing.
 */
import { ScrollTrigger } from '../motion/gsap';
import './scroll-expand.css';

export interface ScrollExpandOptions {
  src: string;
  mediaType?: 'image' | 'video';
  poster?: string;
  alt?: string;
  title?: string;
  scrollHint?: string;
  /** Content shown over the media once it reaches full bleed. */
  overlay?: HTMLElement;
  startWidth?: number;
  startHeight?: number;
  startRadius?: number;
  endRadius?: number;
  mediaZoom?: number;
  scrollDistance?: number;
  holdDistance?: number;
  smoothing?: number;
  overlayScrim?: number;
  useWindowScroll?: boolean;
  enabled?: boolean;
  /** Where window-scroll progress comes from. Default 'scrolltrigger'. */
  scrollEngine?: 'scrolltrigger' | 'native';
  /** Overrides the reduced-motion check (tests). */
  reducedMotion?: () => boolean;
}

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));

const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
};

const div = (doc: Document, className: string): HTMLDivElement => {
  const el = doc.createElement('div');
  el.className = className;
  return el;
};

export function mountScrollExpand(
  container: HTMLElement,
  options: ScrollExpandOptions,
): () => void {
  const doc = container.ownerDocument;
  const win = doc.defaultView as Window;
  const c = {
    startWidth: options.startWidth ?? 42,
    startHeight: options.startHeight ?? 58,
    startRadius: options.startRadius ?? 24,
    endRadius: options.endRadius ?? 0,
    mediaZoom: options.mediaZoom ?? 1.35,
    scrollDistance: options.scrollDistance ?? 1.2,
    holdDistance: options.holdDistance ?? 0.35,
    smoothing: options.smoothing ?? 0.1,
    overlayScrim: options.overlayScrim ?? 0.45,
    useWindowScroll: options.useWindowScroll ?? false,
    enabled: options.enabled ?? true,
  };
  const reducedQuery = win.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null;
  const reduced = (): boolean =>
    options.reducedMotion?.() ??
    ((reducedQuery?.matches ?? false) || doc.documentElement.dataset.motion === 'reduce');

  const root = div(doc, `scroll-expand${c.useWindowScroll ? '' : ' scroll-expand--scroller'}`);
  const track = div(doc, 'scroll-expand__track');
  const stage = div(doc, 'scroll-expand__stage');
  const frame = div(doc, 'scroll-expand__frame');
  let media: HTMLImageElement | HTMLVideoElement;
  if (options.mediaType === 'video') {
    const video = doc.createElement('video');
    video.src = options.src;
    if (options.poster) video.poster = options.poster;
    video.autoplay = true;
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    media = video;
  } else {
    const img = doc.createElement('img');
    img.src = options.src;
    img.alt = options.alt ?? '';
    img.draggable = false;
    img.decoding = 'async';
    media = img;
  }
  media.className = 'scroll-expand__media';
  const scrim = div(doc, 'scroll-expand__scrim');
  frame.append(media, scrim);
  let overlay: HTMLDivElement | null = null;
  if (options.overlay) {
    overlay = div(doc, 'scroll-expand__overlay');
    overlay.append(options.overlay);
    frame.append(overlay);
  }
  stage.append(frame);
  let title: HTMLDivElement | null = null;
  if (options.title) {
    title = div(doc, 'scroll-expand__title');
    title.textContent = options.title;
    stage.append(title);
  }
  let hint: HTMLDivElement | null = null;
  if (options.scrollHint) {
    hint = div(doc, 'scroll-expand__hint');
    hint.textContent = options.scrollHint;
    stage.append(hint);
  }
  track.append(stage);
  root.append(track);
  container.append(root);

  const apply = (p: number): void => {
    const still = reduced();
    const e = smoothstep(0, 1, p);
    const w = c.startWidth + (100 - c.startWidth) * e;
    const h = c.startHeight + (100 - c.startHeight) * e;
    const ix = Math.max(0, (100 - w) / 2);
    const iy = Math.max(0, (100 - h) / 2);
    const r = c.startRadius + (c.endRadius - c.startRadius) * e;
    frame.style.clipPath = `inset(${iy}% ${ix}% ${iy}% ${ix}% round ${r}px)`;
    media.style.transform = still ? 'none' : `scale(${c.mediaZoom + (1 - c.mediaZoom) * e})`;
    scrim.style.opacity = `${c.overlayScrim * e}`;
    if (title) {
      const out = smoothstep(0.4, 0.88, p);
      title.style.opacity = `${1 - out}`;
      title.style.transform = still
        ? 'none'
        : `translate3d(0, ${-28 * out}px, 0) scale(${1 + 0.06 * out})`;
    }
    if (hint) {
      const gone = smoothstep(0, 0.12, p);
      hint.style.opacity = `${1 - gone}`;
      hint.style.transform = still ? 'none' : `translate3d(0, ${8 * gone}px, 0)`;
    }
    if (overlay) {
      const inn = smoothstep(0.68, 1, p);
      overlay.style.opacity = `${inn}`;
      overlay.style.transform = still ? 'none' : `translate3d(0, ${18 * (1 - inn)}px, 0)`;
    }
  };

  let raf = 0;
  let current = 0;
  let target = 0;
  let stageH = 0;
  let running = false;

  const measure = (): void => {
    stageH = c.useWindowScroll ? win.innerHeight : root.clientHeight;
    if (stageH <= 0) return;
    stage.style.height = `${stageH}px`;
    track.style.height = `${stageH * (1 + Math.max(0, c.scrollDistance) + Math.max(0, c.holdDistance))}px`;
    const width = root.clientWidth || stageH;
    stage.style.setProperty('--se-title-size', `${clamp(width * 0.075, 20, 84)}px`);
  };

  const readProgress = (): number => {
    if (!c.enabled) return 1;
    const span = stageH * Math.max(0.01, c.scrollDistance);
    if (span <= 0) return 0;
    if (c.useWindowScroll) return clamp(-track.getBoundingClientRect().top / span, 0, 1);
    return clamp(root.scrollTop / span, 0, 1);
  };

  const tick = (): void => {
    const k = c.smoothing <= 0 ? 1 : 1 - Math.exp(-1 / (60 * c.smoothing));
    current += (target - current) * k;
    if (Math.abs(target - current) < 0.0004) {
      current = target;
      running = false;
    }
    apply(current);
    raf = running ? win.requestAnimationFrame(tick) : 0;
  };

  const snap = (): void => {
    if (raf) win.cancelAnimationFrame(raf);
    raf = 0;
    running = false;
    current = target;
    apply(current);
  };

  const onScroll = (): void => {
    target = readProgress();
    if (c.smoothing <= 0 || reduced()) {
      snap();
      return;
    }
    if (running) return;
    running = true;
    if (!raf) raf = win.requestAnimationFrame(tick);
  };

  const onResize = (): void => {
    measure();
    target = readProgress();
    snap();
  };

  measure();
  target = readProgress();
  snap();

  // ScrollTrigger path: progress is the trigger's own, already following the (smoothed) scroll.
  const trigger =
    c.useWindowScroll && options.scrollEngine !== 'native'
      ? ScrollTrigger.create({
          trigger: track,
          start: 'top top',
          end: () => `+=${Math.max(1, stageH * Math.max(0.01, c.scrollDistance))}`,
          invalidateOnRefresh: true,
          onRefresh: (self) => {
            target = c.enabled ? self.progress : 1;
            snap();
          },
          onUpdate: (self) => {
            target = c.enabled ? self.progress : 1;
            snap();
          },
        })
      : null;
  const scroller: Window | HTMLElement = c.useWindowScroll ? win : root;
  if (!trigger) scroller.addEventListener('scroll', onScroll, { passive: true });
  const onResizeAll = (): void => {
    onResize();
    trigger?.refresh();
  };
  win.addEventListener('resize', onResizeAll);
  const sizes = typeof ResizeObserver === 'function' ? new ResizeObserver(onResizeAll) : null;
  sizes?.observe(root);
  // Turning reduced motion on mid-animation stops the smoothing at once.
  const onMotionChange = (): void => {
    target = readProgress();
    snap();
  };
  reducedQuery?.addEventListener?.('change', onMotionChange);
  const motionObserver = new MutationObserver(onMotionChange);
  motionObserver.observe(doc.documentElement, {
    attributes: true,
    attributeFilter: ['data-motion'],
  });

  return () => {
    if (raf) win.cancelAnimationFrame(raf);
    trigger?.kill();
    scroller.removeEventListener('scroll', onScroll);
    win.removeEventListener('resize', onResizeAll);
    sizes?.disconnect();
    reducedQuery?.removeEventListener?.('change', onMotionChange);
    motionObserver.disconnect();
    root.remove();
  };
}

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
 * - Optional image sequence (`frames`): frame 1 shows at rest, and every frame is preloaded in
 *   the background, `concurrency` at a time (default 6), starting at mount so frames load during
 *   expansion. Frame 1 stays on screen while the media expands and for a further `delay` screen
 *   heights of the hold (default 0, clamped to the hold); the sequence then scrubs over the
 *   rest of the hold, where progress q (0 to 1 over `holdDistance − delay` screen heights)
 *   picks frame `1 + round(q × (count − 1))`, stopping on the last one with no loop. The image
 *   shows the nearest loaded frame at or below that one, so it
 *   never flickers to blank. Under reduced motion frame 1 stays and nothing is preloaded;
 *   preloading starts once motion is allowed again. Cleanup stops the preload and clears the
 *   handlers and sources of images still loading.
 * - Optional `frames.onFrame(wanted, expanded)`: reports the wanted frame and whether the media
 *   is fully expanded, only when one of them changes (used by Home's sequence captions).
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
  /** Extra sticky scroll distance (in stage heights) after the main hold/sequence completes. */
  tailDistance?: number;
  /** Progress (0 to 1) through `tailDistance` after the sequence finishes. */
  onTail?: (progress: number) => void;
  /**
   * An image sequence scrubbed by scroll, frame `index` from 1 to `count`. Replaces `src` for
   * images; `src` is still used when this is absent.
   */
  frames?: {
    count: number;
    url: (index: number) => string;
    /** How many frames to fetch at once while preloading. Default 6. */
    concurrency?: number;
    /** Loads one frame (tests replace it). Default: an in-memory Image, decoded. */
    load?: (url: string) => Promise<unknown>;
    /**
     * Screen heights of scroll that keep frame 1 on screen after full expansion, before the
     * sequence starts. Clamped to 0..holdDistance; negative or non-finite values count as 0.
     * Default 0.
     */
    delay?: number;
    /**
     * Called with the wanted frame (1 to `count`) and whether the media is fully expanded
     * (expansion progress p >= 1), only when either value changes.
     */
    onFrame?: (wanted: number, expanded: boolean) => void;
  };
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
    img.src = options.frames ? options.frames.url(1) : options.src;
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

  const scrollSpan = Math.max(0.01, c.scrollDistance);
  const holdSpan = Math.max(0, c.holdDistance);
  const tailSpan = Math.max(0, options.tailDistance ?? 0);
  const pinSpan = scrollSpan + holdSpan;
  // Pause on frame 1 after full expansion, then scrub over the rest of the hold.
  const rawDelay = options.frames?.delay;
  const delay = clamp(
    typeof rawDelay === 'number' && Number.isFinite(rawDelay) ? rawDelay : 0,
    0,
    holdSpan,
  );
  const scrubSpan = holdSpan - delay;

  // ----- Image sequence: which frames are ready, and which one is on screen.
  const seq = options.frames && media instanceof HTMLImageElement ? options.frames : null;
  const frameCount = seq ? Math.max(1, Math.floor(seq.count)) : 0;
  const ready = new Set<number>(seq ? [1] : []);
  const held: HTMLImageElement[] = [];
  let shown = 1;
  let preloading = false;
  let stopped = false;
  const loadFrame =
    seq?.load ??
    ((url: string): Promise<unknown> =>
      new Promise((resolve, reject) => {
        const im = new Image();
        im.decoding = 'async';
        held.push(im); // keep a reference so the decoded frame stays in memory
        im.onload = () => {
          (im.decode?.() ?? Promise.resolve()).then(resolve, resolve);
        };
        im.onerror = reject;
        im.src = url;
      }));
  const preload = (): void => {
    if (!seq || preloading || stopped) return;
    preloading = true;
    let next = 2;
    const worker = async (): Promise<void> => {
      while (!stopped && next <= frameCount) {
        const index = next++;
        try {
          await loadFrame(seq.url(index));
          if (stopped) return;
          ready.add(index);
          // If the scroll is already waiting for this frame, show it now.
          showFrame(wantedFrame);
        } catch {
          // A missing frame is skipped; its neighbours still play.
        }
      }
    };
    for (let i = 0; i < Math.max(1, seq.concurrency ?? 6); i++) void worker();
  };
  let wantedFrame = 1;
  // Last values passed to `frames.onFrame`; 0 / null so the first apply always reports.
  let reportedFrame = 0;
  let reportedExpanded: boolean | null = null;
  const showFrame = (index: number): void => {
    if (!seq) return;
    wantedFrame = index;
    // Nearest ready frame at or below the one wanted, so the image never goes blank.
    let pick = index;
    while (pick > 1 && !ready.has(pick)) pick--;
    if (pick === shown) return;
    shown = pick;
    (media as HTMLImageElement).src = seq.url(pick);
  };

  const apply = (pAll: number): void => {
    const still = reduced();
    const p = clamp((pAll * pinSpan) / scrollSpan, 0, 1);
    if (seq) {
      // Frames scrub only in the hold, after the media fills the screen and the delay passes.
      const s = pAll * pinSpan;
      const q =
        scrubSpan > 0
          ? clamp((s - scrollSpan - delay) / scrubSpan, 0, 1)
          : s >= scrollSpan + delay
            ? 1
            : 0;
      const wanted = still ? 1 : Math.min(frameCount, 1 + Math.round(q * (frameCount - 1)));
      showFrame(wanted);
      const expanded = p >= 1;
      if (seq.onFrame && (wanted !== reportedFrame || expanded !== reportedExpanded)) {
        reportedFrame = wanted;
        reportedExpanded = expanded;
        seq.onFrame(wanted, expanded);
      }
    }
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
    track.style.height = `${stageH * (1 + Math.max(0, c.scrollDistance) + Math.max(0, c.holdDistance) + tailSpan)}px`;
    const width = root.clientWidth || stageH;
    stage.style.setProperty('--se-title-size', `${clamp(width * 0.075, 20, 84)}px`);
  };

  const readProgress = (): number => {
    if (!c.enabled) return 1;
    const span = stageH * pinSpan;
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
          end: () => `+=${Math.max(1, stageH * pinSpan)}`,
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
  const tailTrigger =
    c.useWindowScroll && options.scrollEngine !== 'native' && tailSpan > 0 && options.onTail
      ? ScrollTrigger.create({
          trigger: track,
          start: () => `bottom-=${Math.max(1, Math.round(stageH * tailSpan))} bottom`,
          end: 'bottom bottom',
          invalidateOnRefresh: true,
          onRefresh: (self) => options.onTail?.(self.progress),
          onUpdate: (self) => options.onTail?.(self.progress),
        })
      : null;
  const scroller: Window | HTMLElement = c.useWindowScroll ? win : root;
  if (!trigger) scroller.addEventListener('scroll', onScroll, { passive: true });
  const onResizeAll = (): void => {
    onResize();
    trigger?.refresh();
    tailTrigger?.refresh();
  };
  win.addEventListener('resize', onResizeAll);
  const sizes = typeof ResizeObserver === 'function' ? new ResizeObserver(onResizeAll) : null;
  sizes?.observe(root);
  // Turning reduced motion on mid-animation stops the smoothing at once.
  const onMotionChange = (): void => {
    if (!reduced()) preload();
    target = readProgress();
    snap();
  };
  if (!reduced()) preload();
  reducedQuery?.addEventListener?.('change', onMotionChange);
  const motionObserver = new MutationObserver(onMotionChange);
  motionObserver.observe(doc.documentElement, {
    attributes: true,
    attributeFilter: ['data-motion'],
  });

  return () => {
    if (raf) win.cancelAnimationFrame(raf);
    stopped = true;
    for (const im of held) {
      im.onload = null;
      im.onerror = null;
      im.removeAttribute('src');
    }
    held.length = 0;
    ready.clear();
    trigger?.kill();
    tailTrigger?.kill();
    scroller.removeEventListener('scroll', onScroll);
    win.removeEventListener('resize', onResizeAll);
    sizes?.disconnect();
    reducedQuery?.removeEventListener?.('change', onMotionChange);
    motionObserver.disconnect();
    root.remove();
  };
}

/*
 * ScrollReveal: text that reveals piece by piece (words, characters, or lines) as you scroll,
 * ported from the React Bits component of the same name (TypeScript + CSS variant, GSAP +
 * ScrollTrigger) to a plain DOM module.
 *
 * Third-party code. Copyright (c) 2026 David Haz. Used under the React Bits licence, "MIT +
 * Commons Clause License Condition v1.0" (https://github.com/DavidHDev/react-bits): it may be
 * used, modified, and distributed as part of an application, but the component itself may not
 * be sold, sublicensed, or redistributed on its own. That licence, not this repository's MIT
 * licence, covers this file. See THIRD_PARTY_NOTICES.md.
 *
 * Changes from the original:
 * - React replaced by `mountScrollReveal(container, options) => cleanup`. Options are read once.
 * - `children` becomes a plain `text` string, set with textContent, never as HTML. Whitespace
 *   between words is kept as text nodes. `scrollContainerRef` becomes an optional `scroller`
 *   element; the default is the window, which follows the Lenis-smoothed page position.
 * - Every split piece also carries `aria-hidden="true"`; the heading's `aria-label` holds the
 *   full text.
 * - `gsap.matchMedia` is replaced by the shared reduced-motion check (src/ui/motion/reduced.ts),
 *   so the app's `<html data-motion="reduce">` counts as well as the system setting. Under
 *   reduced motion no trigger or tween is created and every piece is shown fully revealed with
 *   no rotation. A change in either setting tears the reveal down and rebuilds it.
 * - Cleanup also clears the heading's rotation (upstream relied on `mm.revert()` for that) and
 *   removes the rendered heading.
 * - GSAP and ScrollTrigger come from src/ui/motion/gsap.ts (registered once there).
 * - Optional `trigger`, `start`, and `end` override the scrub-mode trigger element and reveal
 *   range; without them the upstream values apply.
 * The easing, painting, scrub span, rise mask, trigger start/end, rotation, and enter-mode logic
 * are unchanged.
 */
import { gsap, ScrollTrigger } from '../motion/gsap';
import { motionReduced, watchReducedMotion } from '../motion/reduced';
import './scroll-reveal.css';

export type RevealSplit = 'words' | 'chars' | 'lines';
export type RevealEffect = 'fade' | 'rise' | 'flip' | 'scale';
export type RevealMode = 'scrub' | 'enter';

export interface ScrollRevealOptions {
  /** The full passage. Set with textContent, never as HTML. Replaces upstream `children`. */
  text: string;
  /** ScrollTrigger scroller. Default: the window (follows the Lenis-smoothed page). */
  scroller?: HTMLElement;
  enableBlur?: boolean;
  baseOpacity?: number;
  baseRotation?: number;
  blurStrength?: number;
  baseOffset?: number;
  stagger?: number;
  smoothing?: number;
  splitBy?: RevealSplit;
  effect?: RevealEffect;
  mode?: RevealMode;
  duration?: number;
  highlightColor?: string;
  containerClassName?: string;
  textClassName?: string;
  rotationEnd?: string;
  wordAnimationEnd?: string;
  /** Scrub mode: element that drives the rotation and the reveal. Default: the heading. */
  trigger?: Element;
  /** Scrub mode: reveal start. Default (upstream): `top bottom-={20% of the heading}`. */
  start?: string | (() => string);
  /** Scrub mode: reveal end. Default: `wordAnimationEnd`. */
  end?: string;
}

export interface RevealLook {
  effect: RevealEffect;
  masked: boolean;
  baseOpacity: number;
  blur: number;
  offset: number;
  highlightColor: string;
}

export const SCRUB_SPAN = 0.5;
export const RISE_MASK = 'inset(-1em -1em -0.15em -1em)';

const clampToScroll = (position: string): string =>
  typeof position === 'string' && !position.startsWith('clamp(') ? `clamp(${position})` : position;

const clamp01 = (value: number): number => Math.min(Math.max(value, 0), 1);
const smooth = (value: number): number => value * value * (3 - 2 * value);
const easeOut = (value: number): number => 1 - (1 - value) ** 3;
const easeBack = (value: number, overshoot: number): number => {
  const shifted = value - 1;
  return 1 + (overshoot + 1) * shifted * shifted * shifted + overshoot * shifted * shifted;
};
const glowAt = (t: number): number =>
  t <= 0 || t >= 1 ? 0 : t < 0.35 ? smooth(t / 0.35) : 1 - smooth((t - 0.35) / 0.65);

/** Progress of the piece in reveal slot `slot`, given the scaled overall position `at`. */
export const pieceProgress = (at: number, slot: number, gap: number, span: number): number =>
  clamp01((at - slot * gap) / span);

export function paintPiece(piece: HTMLElement, t: number, look: RevealLook): void {
  let reveal = t;
  let fadeIn = t;
  let motion = '';
  if (look.effect === 'rise') {
    reveal = easeOut(t);
    fadeIn = clamp01(reveal * 1.25);
    if (reveal < 1) {
      motion = look.masked
        ? `translateY(${((1 - reveal) * 100).toFixed(2)}%) translateY(${((1 - reveal) * 0.2).toFixed(3)}em)`
        : `translateY(${((1 - reveal) * 0.8).toFixed(3)}em)`;
    }
  } else if (look.effect === 'flip') {
    reveal = easeBack(t, 1.2);
    fadeIn = clamp01(t * 2);
    if (t < 1) motion = `perspective(6em) rotateX(${((1 - reveal) * 90).toFixed(2)}deg)`;
  } else if (look.effect === 'scale') {
    reveal = easeBack(t, 1.6);
    fadeIn = clamp01(t * 1.6);
    if (t < 1) motion = `scale(${(0.35 + 0.65 * reveal).toFixed(4)})`;
  }
  if (look.highlightColor) fadeIn = Math.max(fadeIn, clamp01(t / 0.35));
  const settle = clamp01(reveal);
  const lift = look.offset * (1 - settle);
  piece.style.opacity =
    t >= 1 ? '' : (look.baseOpacity + (1 - look.baseOpacity) * fadeIn).toFixed(3);
  piece.style.transform = [lift ? `translateY(${lift.toFixed(2)}px)` : '', motion]
    .filter(Boolean)
    .join(' ');
  piece.style.filter =
    look.blur && settle < 1 ? `blur(${(look.blur * (1 - settle)).toFixed(2)}px)` : '';
  if (look.highlightColor) {
    const glow = glowAt(t);
    piece.style.color =
      glow > 0.002
        ? `color-mix(in srgb, ${look.highlightColor} ${(glow * 100).toFixed(1)}%, currentColor)`
        : '';
  }
}

export type SplitChunk = { kind: 'space'; text: string } | { kind: 'word'; pieces: string[] };

/** Splits `text` as upstream does: on runs of whitespace, kept; chars via Array.from. */
export function splitPieces(text: string, splitBy: RevealSplit): SplitChunk[] {
  return text
    .split(/(\s+)/)
    .filter((chunk) => chunk !== '')
    .map((chunk) =>
      chunk.trim() === ''
        ? { kind: 'space', text: chunk }
        : { kind: 'word', pieces: splitBy === 'chars' ? Array.from(chunk) : [chunk] },
    );
}

interface Killable {
  kill(): void;
}

export function mountScrollReveal(
  container: HTMLElement,
  options: ScrollRevealOptions,
): () => void {
  const doc = container.ownerDocument;
  const win = doc.defaultView as Window;
  const {
    text,
    enableBlur = true,
    baseOpacity = 0.1,
    baseRotation = 3,
    blurStrength = 4,
    baseOffset = 0,
    stagger = 0.05,
    smoothing = 0,
    splitBy = 'words',
    effect = 'fade',
    mode = 'scrub',
    duration = 0.8,
    highlightColor = '',
    containerClassName = '',
    textClassName = '',
    rotationEnd = 'bottom bottom',
    wordAnimationEnd = 'bottom bottom',
  } = options;

  const el = doc.createElement('h2');
  el.className = `scroll-reveal ${containerClassName}`.trim();
  el.setAttribute('aria-label', text);
  const textEl = doc.createElement('span');
  textEl.className = `scroll-reveal-text ${textClassName}`.trim();
  textEl.setAttribute('aria-hidden', 'true');
  for (const chunk of splitPieces(text, splitBy)) {
    if (chunk.kind === 'space') {
      textEl.append(doc.createTextNode(chunk.text));
      continue;
    }
    const word = doc.createElement('span');
    word.className = 'scroll-reveal-word';
    for (const part of chunk.pieces) {
      const piece = doc.createElement('span');
      piece.className = 'scroll-reveal-piece';
      piece.setAttribute('aria-hidden', 'true');
      piece.textContent = part;
      word.append(piece);
    }
    textEl.append(word);
  }
  el.append(textEl);
  container.append(el);

  const scroller: HTMLElement | Window = options.scroller ?? win;
  const wrappers = Array.from(el.querySelectorAll<HTMLElement>('.scroll-reveal-word'));
  const pieces = wrappers.length
    ? Array.from(el.querySelectorAll<HTMLElement>('.scroll-reveal-piece'))
    : [textEl];
  const viewportHeight = (): number =>
    scroller instanceof HTMLElement ? scroller.clientHeight : win.innerHeight;
  const scrub = smoothing > 0 ? smoothing : true;
  const span = mode === 'enter' ? Math.max(0.05, duration) : SCRUB_SPAN;
  const gap = Math.max(0, stagger);
  const look: RevealLook = {
    effect,
    masked: effect === 'rise' && wrappers.length > 0,
    baseOpacity,
    blur: enableBlur ? blurStrength : 0,
    offset: baseOffset,
    highlightColor,
  };

  const resetPieces = (): void => {
    for (const piece of pieces) {
      piece.style.opacity = '';
      piece.style.transform = '';
      piece.style.transformOrigin = '';
      piece.style.filter = '';
      piece.style.color = '';
      piece.style.willChange = '';
    }
    for (const wrapper of wrappers) wrapper.style.clipPath = '';
  };

  /** Builds the moving reveal; returns what undoes it. */
  const animate = (): (() => void) => {
    const owned: Killable[] = [];
    const own = <T extends Killable>(item: T): T => {
      owned.push(item);
      const st = (item as { scrollTrigger?: Killable }).scrollTrigger;
      if (st) owned.push(st);
      return item;
    };
    const order = pieces.map((_, index) => index);
    const last = pieces.map(() => -1);
    const state = { p: 0 };
    let count = pieces.length;

    const measure = (): void => {
      if (splitBy !== 'lines' || !wrappers.length) return;
      let line = -1;
      let top = Number.NEGATIVE_INFINITY;
      wrappers.forEach((wrapper, index) => {
        const next = wrapper.offsetTop;
        if (Math.abs(next - top) > 2) {
          line += 1;
          top = next;
        }
        order[index] = line;
      });
      count = line + 1;
    };

    const total = (): number => span + Math.max(0, count - 1) * gap;

    const render = (): void => {
      const at = state.p * total();
      pieces.forEach((piece, index) => {
        const t = pieceProgress(at, order[index] ?? index, gap, span);
        if (t === last[index]) return;
        last[index] = t;
        paintPiece(piece, t, look);
      });
    };

    measure();
    for (const piece of pieces) {
      piece.style.willChange =
        pieces.length > 80
          ? ''
          : effect === 'fade' && !baseOffset
            ? 'opacity'
            : 'opacity, transform';
      piece.style.transformOrigin = effect === 'flip' ? '50% 100%' : '';
    }
    if (look.masked) {
      for (const wrapper of wrappers) wrapper.style.clipPath = RISE_MASK;
    }
    render();

    if (mode === 'enter') {
      let played = false;
      const play = (): void => {
        if (played) return;
        played = true;
        own(gsap.to(state, { p: 1, duration: total(), ease: 'none', onUpdate: render }));
        if (baseRotation) {
          own(gsap.to(el, { rotate: 0, duration: Math.min(total(), 1.4), ease: 'power3.out' }));
        }
      };
      const startAt = (): number => {
        const view = viewportHeight();
        const top =
          el.getBoundingClientRect().top -
          (scroller instanceof HTMLElement
            ? scroller.getBoundingClientRect().top + scroller.clientTop - scroller.scrollTop
            : -win.scrollY);
        const raw = top - view + 0.2 * Math.min(el.offsetHeight, view);
        return Math.min(raw, ScrollTrigger.maxScroll(scroller) - 1);
      };
      if (baseRotation) own(gsap.set(el, { transformOrigin: '0% 50%', rotate: baseRotation }));
      own(
        ScrollTrigger.create({
          trigger: el,
          scroller,
          start: startAt,
          onEnter: play,
          onLeave: play,
          onRefresh: (self: ScrollTrigger) => {
            if (self.progress > 0) play();
          },
        }),
      );
    } else {
      if (baseRotation) {
        own(
          gsap.fromTo(
            el,
            { transformOrigin: '0% 50%', rotate: baseRotation },
            {
              ease: 'none',
              rotate: 0,
              scrollTrigger: {
                trigger: options.trigger ?? el,
                scroller,
                start: 'top bottom',
                end: clampToScroll(rotationEnd),
                scrub,
              },
            },
          ),
        );
      }
      own(
        gsap.to(state, {
          p: 1,
          ease: 'none',
          onUpdate: render,
          scrollTrigger: {
            trigger: options.trigger ?? el,
            scroller,
            start:
              options.start ??
              (() => `top bottom-=${0.2 * Math.min(el.offsetHeight, viewportHeight())}`),
            end: clampToScroll(options.end ?? wordAnimationEnd),
            scrub,
          },
        }),
      );
    }

    const resizeObserver =
      splitBy === 'lines' && typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            measure();
            last.fill(-1);
            render();
          })
        : null;
    resizeObserver?.observe(textEl);

    return () => {
      resizeObserver?.disconnect();
      for (const item of owned.splice(0)) item.kill();
      resetPieces();
      gsap.set(el, { clearProps: 'transform,rotate,transformOrigin' });
    };
  };

  /** Reduced motion: every piece fully revealed, no rotation, no triggers or tweens. */
  const showStill = (): (() => void) => {
    for (const piece of pieces) paintPiece(piece, 1, look);
    el.style.transform = '';
    el.style.removeProperty('rotate');
    return resetPieces;
  };

  let teardownActive: () => void = () => {};
  const apply = (): void => {
    teardownActive = motionReduced(doc) ? showStill() : animate();
  };
  apply();
  const unwatch = watchReducedMotion(doc, () => {
    teardownActive();
    apply();
  });

  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    unwatch();
    teardownActive();
    teardownActive = () => {};
    el.remove();
  };
}

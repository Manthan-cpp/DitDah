/*
 * Shuffle: an animated character-reel text component, ported from the React Bits component of the
 * same name (TypeScript + CSS variant) to a plain DOM module.
 *
 * Third-party code. Copyright (c) 2026 David Haz. Used under the React Bits licence, "MIT +
 * Commons Clause License Condition v1.0" (https://github.com/DavidHDev/react-bits).
 */
import { gsap, ScrollTrigger } from '../motion/gsap';
import { motionReduced } from '../motion/reduced';
import './shuffle.css';

export interface ShuffleOptions {
  text: string;
  className?: string;
  shuffleDirection?: 'left' | 'right' | 'up' | 'down';
  duration?: number;
  maxDelay?: number;
  ease?: string | ((t: number) => number);
  threshold?: number;
  rootMargin?: string;
  tag?: 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'p' | 'span';
  textAlign?: 'left' | 'center' | 'right';
  onShuffleComplete?: () => void;
  shuffleTimes?: number;
  animationMode?: 'evenodd' | 'sequence' | 'center' | 'random';
  loop?: boolean;
  loopDelay?: number;
  stagger?: number;
  scrambleCharset?: string;
  colorFrom?: string;
  colorTo?: string;
  triggerOnce?: boolean;
  triggerOnScroll?: boolean;
  respectReducedMotion?: boolean;
  triggerOnHover?: boolean;
  effect?: 'slide' | 'flip' | 'blur';
  hoverRadius?: number;
  motionBlur?: boolean;
  color?: string;
  accentColor?: string;
}

interface ShuffleCell {
  wrap: HTMLSpanElement;
  inner: HTMLSpanElement;
  orig: HTMLElement;
  text: string;
  w: number;
  h: number;
  size: number;
  mids: HTMLElement[];
  seq: string[];
  shown: number;
  from: number;
  to: number;
  speed: number;
  lastValue: number;
  lastTime: number;
  blurLevel: number;
  busy: boolean;
  near: boolean;
  travel: number;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const BLUR_STEPS = 12;

function toScrollStart(threshold: number, rootMargin: string): string {
  const startPct = (1 - threshold) * 100;
  const mm = /^(-?\d+(?:\.\d+)?)(px|em|rem|%)?$/.exec(rootMargin || '');
  const mv = mm ? Number.parseFloat(mm[1] ?? '0') : 0;
  const mu = mm ? mm[2] || 'px' : 'px';
  const sign = mv === 0 ? '' : mv < 0 ? `-=${Math.abs(mv)}${mu}` : `+=${mv}${mu}`;
  return `top ${startPct}%${sign}`;
}

export function mountShuffle(container: HTMLElement, options: ShuffleOptions): () => void {
  const doc = container.ownerDocument;
  const win = doc.defaultView;
  if (!win) return () => {};

  const {
    text,
    className = '',
    shuffleDirection = 'right',
    duration = 0.35,
    maxDelay = 0,
    ease = 'power3.out',
    threshold = 0.1,
    rootMargin = '-100px',
    tag = 'p',
    textAlign = 'center',
    onShuffleComplete,
    shuffleTimes = 1,
    animationMode = 'evenodd',
    loop = false,
    loopDelay = 0,
    stagger = 0.03,
    scrambleCharset = '',
    colorFrom,
    colorTo,
    triggerOnce = true,
    triggerOnScroll = false,
    respectReducedMotion = true,
    triggerOnHover = true,
    effect = 'slide',
    hoverRadius = 0,
    motionBlur = false,
    color,
    accentColor,
  } = options;

  const el = doc.createElement(tag);
  el.className = `shuffle-parent ${className}`.trim();
  el.style.textAlign = textAlign;
  if (color) el.style.color = color;
  el.textContent = text;
  container.append(el);

  if (!text) {
    el.classList.add('is-ready');
    return () => el.remove();
  }

  let disposed = false;
  let st: ScrollTrigger | null = null;
  let tlRef: gsap.core.Timeline | null = null;
  let playing = false;
  const running = new Set<gsap.core.Timeline>();
  const pointer = { x: 0, y: 0, lastX: 0, lastY: 0, seen: false };
  let cells: ShuffleCell[] = [];
  let baseColor = '';
  let svg: SVGSVGElement | null = null;
  let blurMax = 0;
  let moveFrame = 0;
  let unhover: (() => void) | null = null;

  const mode = effect === 'flip' || effect === 'blur' ? effect : 'slide';
  const isVertical = shuffleDirection === 'up' || shuffleDirection === 'down';
  const axis = isVertical ? 'y' : 'x';
  const forward = shuffleDirection === 'right' || shuffleDirection === 'down';
  const rolls = Math.max(1, Math.floor(shuffleTimes));
  const blurred = mode === 'blur' || (mode === 'slide' && motionBlur);
  const local = triggerOnHover && hoverRadius > 0;
  const uid = Math.random().toString(36).slice(2, 9);

  const pick = (fallback: string): string =>
    scrambleCharset
      ? scrambleCharset.charAt(Math.floor(Math.random() * scrambleCharset.length))
      : fallback;

  const ensureFilters = (unit: number): void => {
    if (svg || !blurred) return;
    blurMax = Math.max(2, unit * (mode === 'blur' ? 0.1 : 0.16));
    svg = doc.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    Object.assign(svg.style, {
      position: 'absolute',
      width: '0',
      height: '0',
      overflow: 'hidden',
    });
    for (let k = 1; k <= BLUR_STEPS; k++) {
      const filter = doc.createElementNS(SVG_NS, 'filter');
      filter.setAttribute('id', `shuffle-${uid}-${k}`);
      filter.setAttribute('x', isVertical ? '-10%' : '-100%');
      filter.setAttribute('y', isVertical ? '-100%' : '-10%');
      filter.setAttribute('width', isVertical ? '120%' : '300%');
      filter.setAttribute('height', isVertical ? '300%' : '120%');
      filter.setAttribute('color-interpolation-filters', 'sRGB');
      const blur = doc.createElementNS(SVG_NS, 'feGaussianBlur');
      const amount = (blurMax * (k / BLUR_STEPS) ** 1.5).toFixed(2);
      blur.setAttribute('stdDeviation', isVertical ? `0 ${amount}` : `${amount} 0`);
      filter.append(blur);
      svg.append(filter);
    }
    doc.body.append(svg);
  };

  const setBlur = (cell: ShuffleCell, amount: number): void => {
    if (!svg) return;
    const level = Math.round(BLUR_STEPS * Math.min(1, Math.max(0, amount) / blurMax) ** (1 / 1.5));
    if (level === cell.blurLevel) return;
    cell.blurLevel = level;
    const node = mode === 'slide' ? cell.inner : cell.orig;
    node.style.filter = level ? `url(#shuffle-${uid}-${level})` : '';
  };

  const trackSpeed = (cell: ShuffleCell, value: number): number => {
    const now = gsap.ticker.time;
    const dt = now - cell.lastTime;
    if (dt > 0) cell.speed = cell.speed * 0.35 + (Math.abs(value - cell.lastValue) / dt) * 0.65;
    cell.lastValue = value;
    cell.lastTime = now;
    return cell.speed;
  };

  const teardown = (): void => {
    if (tlRef) {
      tlRef.kill();
      tlRef = null;
    }
    for (const tl of running) tl.kill();
    running.clear();
    cells = [];
    el.textContent = text;
    playing = false;
  };

  const build = (): void => {
    teardown();
    el.textContent = '';
    const chars: HTMLElement[] = [];
    for (const ch of [...text]) {
      const span = doc.createElement('span');
      span.className = 'shuffle-char';
      span.textContent = ch === ' ' ? '\u00A0' : ch;
      el.append(span);
      chars.push(span);
    }

    const strip = mode === 'slide';
    baseColor = win.getComputedStyle(el).color;

    for (const ch of chars) {
      const parent = ch.parentElement;
      if (!parent) continue;
      const rect = ch.getBoundingClientRect();
      const w = Math.max(Math.ceil(rect.width), ch.scrollWidth) || 24;
      const h = Math.max(Math.ceil(rect.height), ch.scrollHeight) || 40;

      const wrap = doc.createElement('span');
      Object.assign(wrap.style, {
        display: 'inline-block',
        overflow: strip ? 'hidden' : 'visible',
        width: `${w}px`,
        height: strip && isVertical ? `${h}px` : 'auto',
        verticalAlign: 'bottom',
        perspective: mode === 'flip' ? `${Math.round(h * 3.2)}px` : '',
      });

      const inner = doc.createElement('span');
      Object.assign(inner.style, {
        display: strip && !isVertical ? 'inline-flex' : 'inline-block',
        alignItems: 'center',
        whiteSpace: isVertical ? 'normal' : 'nowrap',
        willChange: mode === 'slide' ? 'transform' : 'transform, opacity',
      });

      parent.insertBefore(wrap, ch);
      wrap.append(inner);
      Object.assign(ch.style, {
        display: isVertical && strip ? 'flex' : 'inline-block',
        alignItems: isVertical && strip ? 'center' : '',
        justifyContent: isVertical && strip ? 'center' : '',
        flexShrink: '0',
        width: `${w}px`,
        height: isVertical && strip ? `${h}px` : '',
        lineHeight: isVertical && strip ? `${h}px` : '',
        textAlign: 'center',
      });
      inner.append(ch);

      if (colorFrom) wrap.style.color = colorFrom;
      cells.push({
        wrap,
        inner,
        orig: ch,
        text: ch.textContent || '',
        w,
        h,
        size: isVertical ? h : w,
        mids: [],
        seq: [],
        shown: -1,
        from: 0,
        to: 0,
        speed: 0,
        lastValue: 0,
        lastTime: 0,
        blurLevel: 0,
        busy: false,
        near: false,
        travel: 0,
      });
    }

    const firstCell = cells[0];
    if (firstCell) ensureFilters(isVertical ? firstCell.size : firstCell.h);
  };

  const fillStrip = (cell: ShuffleCell, count: number): void => {
    const head = cell.orig.cloneNode(true) as HTMLElement;
    const mids: HTMLElement[] = [];
    for (let k = 0; k < count; k++) {
      const node = cell.orig.cloneNode(true) as HTMLElement;
      node.textContent = pick(cell.text);
      if (accentColor) node.style.color = accentColor;
      mids.push(node);
    }
    cell.mids = mids;
    cell.inner.replaceChildren(
      ...(forward ? [cell.orig, ...mids, head] : [head, ...mids, cell.orig]),
    );
    const span = (count + 1) * cell.size;
    cell.from = forward ? -span : 0;
    cell.to = forward ? 0 : -span;
    gsap.set(cell.inner, { x: 0, y: 0, [axis]: cell.from, force3D: true });
  };

  const fillSequence = (cell: ShuffleCell, count: number): void => {
    cell.seq = [cell.text];
    for (let k = 0; k < count; k++) cell.seq.push(pick(cell.text));
    cell.seq.push(cell.text);
    cell.shown = -1;
  };

  const reroll = (cell: ShuffleCell): void => {
    if (mode === 'slide') {
      for (const node of cell.mids) node.textContent = pick(cell.text);
    } else {
      for (let k = 1; k < cell.seq.length - 1; k++) cell.seq[k] = pick(cell.text);
    }
  };

  const showGlyph = (cell: ShuffleCell, index: number): void => {
    if (cell.shown === index) return;
    cell.shown = index;
    cell.orig.textContent = cell.seq[index] ?? cell.text;
    cell.orig.style.color =
      accentColor && index > 0 && index < cell.seq.length - 1 ? accentColor : '';
  };

  const renderFlip = (cell: ShuffleCell, t: number): void => {
    const last = cell.seq.length - 1;
    const nearest = Math.round(t);
    showGlyph(cell, Math.max(0, Math.min(last, nearest)));
    const angle = (t - nearest) * 180;
    const facing = Math.abs(Math.cos((angle * Math.PI) / 180));
    const turn = isVertical ? (forward ? -angle : angle) : forward ? angle : -angle;
    gsap.set(cell.inner, {
      [isVertical ? 'rotationX' : 'rotationY']: turn,
      z: Math.sin(Math.PI * Math.min(1, Math.max(0, t / last))) * cell.h * 0.22,
      opacity: 0.22 + 0.78 * facing ** 1.5,
    });
  };

  const renderBlur = (cell: ShuffleCell, t: number): void => {
    const last = cell.seq.length - 1;
    const nearest = Math.round(t);
    const phase = Math.max(-0.5, Math.min(0.5, t - nearest));
    showGlyph(cell, Math.max(0, Math.min(last, nearest)));
    const speed = trackSpeed(cell, t);
    gsap.set(cell.inner, {
      [axis]: (forward ? 1 : -1) * phase * cell.size * 0.14,
      opacity: 0.5 + 0.5 * Math.cos(phase * Math.PI) ** 0.7,
    });
    setBlur(cell, speed * cell.size * 0.012);
  };

  const animateCell = (cell: ShuffleCell, count: number, dur: number): gsap.core.Timeline => {
    const tl = gsap.timeline();
    if (mode === 'slide') {
      fillStrip(cell, count);
      tl.fromTo(
        cell.inner,
        { [axis]: cell.from },
        {
          [axis]: cell.to,
          duration: dur,
          ease,
          force3D: true,
          immediateRender: false,
          onStart: () => {
            cell.speed = 0;
            cell.lastValue = cell.from;
            cell.lastTime = gsap.ticker.time;
          },
          onUpdate: blurred
            ? () =>
                setBlur(cell, trackSpeed(cell, Number(gsap.getProperty(cell.inner, axis))) * 0.0065)
            : undefined,
          onComplete: () => setBlur(cell, 0),
        },
        0,
      );
    } else {
      fillSequence(cell, count);
      const proxy = { t: 0 };
      const render = mode === 'flip' ? renderFlip : renderBlur;
      tl.fromTo(
        proxy,
        { t: 0 },
        {
          t: count + 1,
          duration: dur,
          ease,
          immediateRender: false,
          onStart: () => {
            cell.speed = 0;
            cell.lastValue = 0;
            cell.lastTime = gsap.ticker.time;
          },
          onUpdate: () => render(cell, proxy.t),
          onComplete: () => setBlur(cell, 0),
        },
        0,
      );
    }
    if (colorFrom || colorTo) {
      tl.fromTo(
        cell.wrap,
        { color: colorFrom || baseColor },
        { color: colorTo || baseColor, duration: dur, ease, immediateRender: false },
        0,
      );
    }
    return tl;
  };

  const settle = (cell: ShuffleCell): void => {
    if (mode === 'slide') {
      cell.inner.replaceChildren(cell.orig);
      cell.mids = [];
    } else {
      cell.orig.textContent = cell.text;
      cell.orig.style.color = '';
      cell.shown = -1;
    }
    gsap.set(cell.inner, { clearProps: 'transform,opacity' });
    setBlur(cell, 0);
    cell.wrap.style.color = colorTo || '';
  };

  const startOffsets = (): number[] => {
    if (animationMode === 'evenodd') {
      const oddCount = Math.floor(cells.length / 2);
      const evenStart = oddCount ? (duration + Math.max(0, oddCount - 1) * stagger) * 0.7 : 0;
      return cells.map((_, i) =>
        i % 2 === 1 ? Math.floor(i / 2) * stagger : evenStart + (i / 2) * stagger,
      );
    }
    if (animationMode === 'center') {
      const spread = gsap.utils.distribute({ each: stagger, from: 'center' });
      return cells.map((cell, i) => spread(i, cell, cells));
    }
    if (animationMode === 'sequence') return cells.map((_, i) => i * stagger);
    return cells.map(() => Math.random() * maxDelay);
  };

  const removeHover = (): void => {
    unhover?.();
    unhover = null;
  };

  const shuffleNear = (cell: ShuffleCell, strength: number): void => {
    cell.busy = true;
    const tl = animateCell(
      cell,
      Math.max(1, Math.round(rolls * (0.35 + 0.65 * strength))),
      duration * (0.5 + 0.5 * strength),
    );
    tl.delay((1 - strength) * 0.08);
    tl.eventCallback('onComplete', () => {
      running.delete(tl);
      cell.busy = false;
      settle(cell);
    });
    running.add(tl);
  };

  const scan = (): void => {
    moveFrame = 0;
    if (playing || !cells.length) return;
    const moved = pointer.seen
      ? Math.hypot(pointer.x - pointer.lastX, pointer.y - pointer.lastY)
      : 0;
    pointer.lastX = pointer.x;
    pointer.lastY = pointer.y;
    pointer.seen = true;
    const box = el.getBoundingClientRect();
    const outside =
      pointer.x < box.left - hoverRadius ||
      pointer.x > box.right + hoverRadius ||
      pointer.y < box.top - hoverRadius ||
      pointer.y > box.bottom + hoverRadius;

    for (const cell of cells) {
      let distance = Number.POSITIVE_INFINITY;
      if (!outside) {
        const rect = cell.wrap.getBoundingClientRect();
        distance = Math.hypot(
          pointer.x - (rect.left + rect.width / 2),
          pointer.y - (rect.top + rect.height / 2),
        );
      }
      if (distance >= hoverRadius) {
        cell.near = false;
        cell.travel = 0;
        continue;
      }
      const reach = 1 - distance / hoverRadius;
      const strength = reach * reach * (3 - 2 * reach);
      const entered = !cell.near;
      cell.near = true;
      cell.travel += moved * (0.35 + strength);
      if (cell.busy || (!entered && cell.travel < cell.w * 1.4)) continue;
      cell.travel = 0;
      shuffleNear(cell, strength);
    }
  };

  const handlePointerMove = (event: PointerEvent): void => {
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    if (!moveFrame) moveFrame = win.requestAnimationFrame(scan);
  };

  const armHover = (): void => {
    if (!triggerOnHover) return;
    removeHover();
    if (local) {
      win.addEventListener('pointermove', handlePointerMove, { passive: true });
      unhover = () => {
        win.removeEventListener('pointermove', handlePointerMove);
        win.cancelAnimationFrame(moveFrame);
        moveFrame = 0;
      };
      return;
    }
    const handleEnter = (): void => {
      if (playing) return;
      build();
      play();
    };
    el.addEventListener('mouseenter', handleEnter);
    unhover = () => el.removeEventListener('mouseenter', handleEnter);
  };

  const play = (): void => {
    if (!cells.length) return;
    playing = true;
    const offsets = startOffsets();
    const tl = gsap.timeline({
      repeat: loop ? -1 : 0,
      repeatDelay: loop ? loopDelay : 0,
      onRepeat: () => {
        for (const c of cells) reroll(c);
        onShuffleComplete?.();
      },
      onComplete: () => {
        playing = false;
        if (loop) return;
        for (const c of cells) settle(c);
        onShuffleComplete?.();
        armHover();
      },
    });
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      if (cell) tl.add(animateCell(cell, rolls, duration), offsets[i]);
    }
    tlRef = tl;
  };

  const start = (): void => {
    if (disposed) return;
    if (respectReducedMotion && motionReduced(doc)) {
      el.classList.add('is-ready');
      onShuffleComplete?.();
      return;
    }
    build();
    play();
    armHover();
    el.classList.add('is-ready');
  };

  const init = (): void => {
    if (disposed) return;
    if (triggerOnScroll) {
      st = ScrollTrigger.create({
        trigger: el,
        start: toScrollStart(threshold, rootMargin),
        once: triggerOnce,
        onEnter: start,
      });
    } else {
      start();
    }
  };

  let lastWidth = win.innerWidth;
  const onResize = (): void => {
    if (disposed || !el.classList.contains('is-ready')) return;
    if (Math.abs(win.innerWidth - lastWidth) < 8) return;
    lastWidth = win.innerWidth;
    if (respectReducedMotion && motionReduced(doc)) return;
    build();
    play();
  };
  win.addEventListener('resize', onResize, { passive: true });

  if ('fonts' in doc && doc.fonts?.status !== 'loaded') {
    void doc.fonts.ready.then(() => {
      if (!disposed) win.requestAnimationFrame(init);
    });
  } else {
    init();
  }

  return () => {
    disposed = true;
    win.removeEventListener('resize', onResize);
    st?.kill();
    st = null;
    removeHover();
    teardown();
    svg?.remove();
    svg = null;
    el.remove();
  };
}

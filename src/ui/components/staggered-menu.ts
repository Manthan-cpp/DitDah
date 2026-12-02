import { gsap } from '../motion/gsap';
import { motionReduced } from '../motion/reduced';
import './staggered-menu.css';

/**
 * Site navigation as a staggered slide-in menu: a "Menu" toggle in the header opens a panel of
 * large links that sweeps in behind two coloured layers. Ported from the React Bits
 * StaggeredMenu (TypeScript + CSS variant); see THIRD_PARTY_NOTICES.md.
 *
 * The animation is the original's GSAP timeline (same eases, durations, and staggers): layers
 * sweep in 0.07 s apart, the panel follows, labels rise from 140% with a 10 degree tilt 0.1 s
 * apart, then the numbers and the More links. Closing slides everything out in 0.32 s.
 *
 * Differences from the original, on purpose:
 * - No React. The markup lives in index.html (.sm-toggle in the header, .sm-root after it); the
 *   shell fills the list and calls `close()` on every route change.
 * - Reduced motion (system or app setting, checked each time): no slides, rises, tilts, or spin;
 *   the panel cross-fades in 0.2 s and the toggle's label swaps at once.
 * - The closed panel is `inert`, not only `aria-hidden`, and hidden (visibility) once it has
 *   slid out, so its links cannot be reached while off-screen. Opening moves focus to the first
 *   link; Escape closes and returns focus to the toggle; choosing a link or pressing outside
 *   closes it.
 * - The toggle's accessible name says what it does ("Open menu" / "Close menu"), with
 *   `aria-expanded` reporting the state.
 */
export interface StaggeredMenu {
  readonly isOpen: boolean;
  open(): void;
  /** `returnFocus` puts keyboard focus back on the toggle (Escape, or closing from inside). */
  close(options?: { returnFocus?: boolean }): void;
  toggle(): void;
  destroy(): void;
}

export interface StaggeredMenuElements {
  /** Gets `data-menu="open"` while open, so header styles can follow the menu. */
  readonly host: HTMLElement;
  readonly toggle: HTMLButtonElement;
  readonly root: HTMLElement;
  readonly panel: HTMLElement;
}

const OFFSCREEN = 100; // xPercent: the panel's right-hand resting place
const LABEL_ROLL = -75; // yPercent of the four-line Menu / Close / Menu / Close column

export function mountStaggeredMenu(
  els: StaggeredMenuElements,
  callbacks: { onOpen?: () => void; onClose?: () => void } = {},
): StaggeredMenu {
  const { host, toggle, root, panel } = els;
  const doc = root.ownerDocument;
  const win = doc.defaultView as Window;
  let isOpen = false;

  const q = <T extends Element>(scope: ParentNode, sel: string): T[] => [
    ...scope.querySelectorAll<T>(sel),
  ];
  const layers = q<HTMLElement>(root, '.sm-prelayer');
  const icon = toggle.querySelector<HTMLElement>('.sm-icon');
  const label = toggle.querySelector<HTMLElement>('.sm-toggle-textInner');
  // Items are added by the shell after mount, so look them up when animating.
  const parts = () => ({
    labels: q<HTMLElement>(panel, '.sm-item-label'),
    numbers: q<HTMLElement>(panel, '.sm-item'),
    moreTitle: panel.querySelector<HTMLElement>('.sm-more-title'),
    moreLinks: q<HTMLElement>(panel, '.sm-more-link'),
  });

  let openTl: gsap.core.Timeline | null = null;
  let closeTween: gsap.core.Tween | null = null;
  let iconTween: gsap.core.Tween | null = null;
  let labelTween: gsap.core.Tween | null = null;

  /** The resting, closed state: everything off to the right and the contents reset. */
  const resetClosed = (): void => {
    const p = parts();
    gsap.set([...layers, panel], { xPercent: OFFSCREEN, opacity: 1 });
    if (p.labels.length) gsap.set(p.labels, { yPercent: 140, rotate: 10 });
    if (p.numbers.length) gsap.set(p.numbers, { '--sm-num-opacity': 0 });
    if (p.moreTitle) gsap.set(p.moreTitle, { opacity: 0 });
    if (p.moreLinks.length) gsap.set(p.moreLinks, { y: 25, opacity: 0 });
    delete root.dataset.visible;
  };

  const playOpen = (): void => {
    openTl?.kill();
    closeTween?.kill();
    closeTween = null;
    root.dataset.visible = '';
    const p = parts();
    if (motionReduced(doc)) {
      gsap.set([...layers, panel], { xPercent: 0 });
      if (p.labels.length) gsap.set(p.labels, { yPercent: 0, rotate: 0 });
      if (p.numbers.length) gsap.set(p.numbers, { '--sm-num-opacity': 1 });
      if (p.moreTitle) gsap.set(p.moreTitle, { opacity: 1 });
      if (p.moreLinks.length) gsap.set(p.moreLinks, { y: 0, opacity: 1 });
      openTl = gsap
        .timeline()
        .fromTo([...layers, panel], { opacity: 0 }, { opacity: 1, duration: 0.2, ease: 'none' });
      return;
    }
    resetClosed();
    root.dataset.visible = '';
    const tl = gsap.timeline();
    layers.forEach((el, i) => {
      tl.fromTo(
        el,
        { xPercent: OFFSCREEN },
        { xPercent: 0, duration: 0.5, ease: 'power4.out' },
        i * 0.07,
      );
    });
    const panelAt = (layers.length ? (layers.length - 1) * 0.07 : 0) + (layers.length ? 0.08 : 0);
    const panelDuration = 0.65;
    tl.fromTo(
      panel,
      { xPercent: OFFSCREEN },
      { xPercent: 0, duration: panelDuration, ease: 'power4.out' },
      panelAt,
    );
    const itemsAt = panelAt + panelDuration * 0.15;
    if (p.labels.length) {
      tl.to(
        p.labels,
        { yPercent: 0, rotate: 0, duration: 1, ease: 'power4.out', stagger: { each: 0.1 } },
        itemsAt,
      );
    }
    if (p.numbers.length) {
      tl.to(
        p.numbers,
        { '--sm-num-opacity': 1, duration: 0.6, ease: 'power2.out', stagger: { each: 0.08 } },
        itemsAt + 0.1,
      );
    }
    const moreAt = panelAt + panelDuration * 0.4;
    if (p.moreTitle) tl.to(p.moreTitle, { opacity: 1, duration: 0.5, ease: 'power2.out' }, moreAt);
    if (p.moreLinks.length) {
      tl.to(
        p.moreLinks,
        { y: 0, opacity: 1, duration: 0.55, ease: 'power3.out', stagger: { each: 0.08 } },
        moreAt + 0.04,
      );
    }
    openTl = tl;
  };

  const playClose = (): void => {
    openTl?.kill();
    openTl = null;
    closeTween?.kill();
    const reduced = motionReduced(doc);
    closeTween = gsap.to(
      [...layers, panel],
      reduced
        ? { opacity: 0, duration: 0.2, ease: 'none', onComplete: resetClosed }
        : {
            xPercent: OFFSCREEN,
            duration: 0.32,
            ease: 'power3.in',
            overwrite: 'auto',
            onComplete: resetClosed,
          },
    );
  };

  const animateToggle = (opening: boolean): void => {
    iconTween?.kill();
    labelTween?.kill();
    const reduced = motionReduced(doc);
    if (icon) {
      iconTween = reduced
        ? gsap.set(icon, { rotate: 0 })
        : gsap.to(icon, {
            rotate: opening ? 225 : 0,
            duration: opening ? 0.8 : 0.35,
            ease: opening ? 'power4.out' : 'power3.inOut',
            overwrite: 'auto',
          });
    }
    if (label) {
      const to = opening ? LABEL_ROLL : 0;
      labelTween = reduced
        ? gsap.set(label, { yPercent: to })
        : gsap.to(label, { yPercent: to, duration: 0.5 + 4 * 0.07, ease: 'power4.out' });
    }
  };

  const reflect = (): void => {
    toggle.setAttribute('aria-expanded', String(isOpen));
    toggle.setAttribute('aria-label', isOpen ? 'Close menu' : 'Open menu');
    root.toggleAttribute('data-open', isOpen);
    if (isOpen) {
      host.dataset.menu = 'open';
      panel.removeAttribute('inert');
    } else {
      delete host.dataset.menu;
      panel.setAttribute('inert', '');
    }
  };

  const firstLink = (): HTMLElement | null => panel.querySelector<HTMLElement>('a[href]');

  const open = (): void => {
    if (isOpen) return;
    isOpen = true;
    reflect();
    playOpen();
    animateToggle(true);
    callbacks.onOpen?.();
    // Next frame: the panel is no longer inert, so the link can take focus.
    win.requestAnimationFrame(() => {
      if (isOpen) firstLink()?.focus({ preventScroll: true });
    });
  };

  const close = (options: { returnFocus?: boolean } = {}): void => {
    if (!isOpen) return;
    const hadFocusInside = panel.contains(doc.activeElement);
    isOpen = false;
    reflect();
    playClose();
    animateToggle(false);
    callbacks.onClose?.();
    if (options.returnFocus || hadFocusInside) {
      // Only move focus if nothing else (for example the next page's heading) has taken it.
      if (!doc.activeElement || doc.activeElement === doc.body || panel.contains(doc.activeElement))
        toggle.focus();
    }
  };

  const onToggle = (): void => (isOpen ? close({ returnFocus: true }) : open());
  const onKey = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && isOpen) {
      event.preventDefault();
      close({ returnFocus: true });
    }
  };
  // A press anywhere outside the panel and the toggle closes the menu (it does not steal focus).
  const onPressOutside = (event: PointerEvent): void => {
    if (!isOpen) return;
    const target = event.target as Node | null;
    if (target && (panel.contains(target) || toggle.contains(target))) return;
    close();
  };
  // Choosing a link closes the menu; the route change then moves focus to the new heading.
  const onPanelClick = (event: MouseEvent): void => {
    if ((event.target as Element | null)?.closest('a[href]')) close();
  };

  toggle.addEventListener('click', onToggle);
  doc.addEventListener('keydown', onKey);
  doc.addEventListener('pointerdown', onPressOutside);
  panel.addEventListener('click', onPanelClick);
  resetClosed();
  reflect();

  return {
    get isOpen() {
      return isOpen;
    },
    open,
    close,
    toggle: onToggle,
    destroy() {
      toggle.removeEventListener('click', onToggle);
      doc.removeEventListener('keydown', onKey);
      doc.removeEventListener('pointerdown', onPressOutside);
      panel.removeEventListener('click', onPanelClick);
      openTl?.kill();
      closeTween?.kill();
      iconTween?.kill();
      labelTween?.kill();
      isOpen = false;
      reflect();
    },
  };
}

import './staggered-menu.css';

/**
 * Site navigation as a staggered slide-in menu: a "Menu" toggle in the header opens a panel of
 * large links that sweeps in behind two coloured layers. Ported from the React Bits
 * StaggeredMenu (TypeScript + CSS variant); see THIRD_PARTY_NOTICES.md.
 *
 * Differences from the original, on purpose:
 * - No React and no GSAP. The animation is CSS transitions on the motion tokens (motion.css),
 *   so it shortens and stops sliding under reduced motion (system or app setting) like the rest
 *   of the app. The original's timings are kept as tokens.
 * - The closed panel is `inert`, not only `aria-hidden`, so its links cannot be tabbed to while
 *   it is off-screen. Opening moves focus to the first link; Escape closes and returns focus to
 *   the toggle; choosing a link closes the menu; a press outside closes it too.
 * - The toggle's accessible name says what it does ("Open menu" / "Close menu"), with the
 *   visible "Menu" in it, and `aria-expanded` reports the state.
 *
 * The markup lives in index.html (.sm-toggle in the header, .sm-root after it); the shell fills
 * the list and calls `close()` on every route change.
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

export function mountStaggeredMenu(
  els: StaggeredMenuElements,
  callbacks: { onOpen?: () => void; onClose?: () => void } = {},
): StaggeredMenu {
  const { host, toggle, root, panel } = els;
  const doc = root.ownerDocument;
  const win = doc.defaultView as Window;
  let isOpen = false;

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
      isOpen = false;
      reflect();
    },
  };
}

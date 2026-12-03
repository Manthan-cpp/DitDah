import { monotonicNow } from '../../adapters/clock';
import { hapticTick } from '../../adapters/haptics';
import { createInputEvent, type InputEvent, type InputId } from '../../core/input';

export interface KeyBindings {
  dot: string | null;
  dash: string | null;
}

const STORAGE_KEY = 'ditdah:key-bindings:v1';

const normalizeKey = (raw: string): string => (raw.length === 1 ? raw.toLowerCase() : raw);

export const formatKeyLabel = (key: string | null): string => {
  if (!key) return 'Not set';
  if (key === ' ') return 'Space';
  if (key.length === 1) return key.toUpperCase();
  return key;
};

const loadBindings = (win: Window): KeyBindings => {
  try {
    const raw = win.localStorage?.getItem(STORAGE_KEY);
    if (!raw) return { dot: null, dash: null };
    const parsed = JSON.parse(raw) as Partial<KeyBindings> | null;
    return {
      dot: typeof parsed?.dot === 'string' && parsed.dot ? normalizeKey(parsed.dot) : null,
      dash: typeof parsed?.dash === 'string' && parsed.dash ? normalizeKey(parsed.dash) : null,
    };
  } catch {
    return { dot: null, dash: null };
  }
};

const saveBindings = (win: Window, bindings: KeyBindings): void => {
  try {
    win.localStorage?.setItem(STORAGE_KEY, JSON.stringify(bindings));
  } catch {
    // Ignore storage errors (private mode / quota).
  }
};

export interface KeyConfigOptions {
  readonly trigger: HTMLElement;
  readonly modalHost: HTMLElement;
  readonly keysContainer: HTMLElement;
  readonly publish: (event: InputEvent) => void;
  readonly now?: () => number;
}

/**
 * Desktop-only keyboard binding modal and global key listener for Dit and Dah on Transmit.
 * Allows binding modifier or character keys (e.g., Alt for Dit, Control for Dah) and tapping
 * them consecutively with accurate press-down/release durations.
 */
export function mountKeyConfig(options: KeyConfigOptions): () => void {
  const { trigger, modalHost, keysContainer, publish, now = monotonicNow } = options;
  const doc = modalHost.ownerDocument;
  const win = doc.defaultView;
  if (!win) return () => {};

  let bindings: KeyBindings = loadBindings(win);
  let listeningFor: 'dot' | 'dash' | null = null;
  let isOpen = false;
  const activePresses = new Map<'dot' | 'dash', number>();

  modalHost.innerHTML = `
    <div class="key-modal__backdrop" data-action="close-modal"></div>
    <div class="key-modal__card" role="dialog" aria-modal="true" aria-labelledby="key-modal-title">
      <div class="key-modal__head">
        <h2 class="key-modal__title" id="key-modal-title">Configure keys</h2>
        <button type="button" class="btn btn--ghost key-modal__close" data-action="close-modal" aria-label="Close">Close</button>
      </div>
      <p class="key-modal__hint">
        Assign keyboard keys to Dit and Dah so you can tap them continuously on desktop (for example, Alt for Dit and Control for Dah).
      </p>
      <div class="key-modal__rows">
        <div class="key-modal__row">
          <div class="key-modal__info">
            <span class="key-modal__label">Dit key</span>
            <span class="key-modal__value" data-part="dot-value"></span>
          </div>
          <button type="button" class="btn btn--secondary" data-bind="dot">Set Dit key</button>
        </div>
        <div class="key-modal__row">
          <div class="key-modal__info">
            <span class="key-modal__label">Dah key</span>
            <span class="key-modal__value" data-part="dash-value"></span>
          </div>
          <button type="button" class="btn btn--secondary" data-bind="dash">Set Dah key</button>
        </div>
      </div>
      <div class="key-modal__foot">
        <button type="button" class="btn btn--ghost" data-action="reset-keys">Reset</button>
        <button type="button" class="btn btn--primary" data-action="close-modal">Done</button>
      </div>
    </div>`;
  modalHost.hidden = true;

  const dotValue = modalHost.querySelector<HTMLElement>('[data-part="dot-value"]');
  const dashValue = modalHost.querySelector<HTMLElement>('[data-part="dash-value"]');
  const dotBtn = modalHost.querySelector<HTMLButtonElement>('[data-bind="dot"]');
  const dashBtn = modalHost.querySelector<HTMLButtonElement>('[data-bind="dash"]');
  const resetBtn = modalHost.querySelector<HTMLButtonElement>('[data-action="reset-keys"]');

  const render = (): void => {
    if (dotValue) {
      dotValue.textContent =
        listeningFor === 'dot' ? 'Press any key…' : formatKeyLabel(bindings.dot);
    }
    if (dashValue) {
      dashValue.textContent =
        listeningFor === 'dash' ? 'Press any key…' : formatKeyLabel(bindings.dash);
    }
    if (dotBtn) dotBtn.textContent = listeningFor === 'dot' ? 'Listening…' : 'Set Dit key';
    if (dashBtn) dashBtn.textContent = listeningFor === 'dash' ? 'Listening…' : 'Set Dah key';
  };
  render();

  const openModal = (): void => {
    isOpen = true;
    listeningFor = null;
    activePresses.clear();
    modalHost.hidden = false;
    render();
    dotBtn?.focus();
  };

  const closeModal = (): void => {
    isOpen = false;
    listeningFor = null;
    modalHost.hidden = true;
    render();
    trigger.focus();
  };

  const setKeyButtonPressed = (side: 'dot' | 'dash', pressed: boolean): void => {
    const el = keysContainer.querySelector<HTMLElement>(`.morse-key--${side}`);
    el?.toggleAttribute('data-pressed', pressed);
  };

  const clearStuckPresses = (): void => {
    for (const side of activePresses.keys()) setKeyButtonPressed(side, false);
    activePresses.clear();
  };

  const isTypingTarget = (target: EventTarget | null): boolean => {
    if (!(target instanceof win.Element)) return false;
    const tag = target.tagName;
    return (
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      (target as HTMLElement).isContentEditable
    );
  };

  const onTriggerClick = (): void => {
    if (isOpen) closeModal();
    else openModal();
  };

  const onModalClick = (e: Event): void => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    if (target.closest('[data-action="close-modal"]')) {
      closeModal();
      return;
    }
    if (target === resetBtn) {
      bindings = { dot: null, dash: null };
      listeningFor = null;
      saveBindings(win, bindings);
      render();
      return;
    }
    const bindBtn = target.closest<HTMLElement>('[data-bind]');
    const side = bindBtn?.dataset.bind;
    if (side === 'dot' || side === 'dash') {
      listeningFor = listeningFor === side ? null : side;
      render();
    }
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (isOpen) {
      if (listeningFor) {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Escape') {
          listeningFor = null;
          render();
          return;
        }
        const key = normalizeKey(e.key);
        const other = listeningFor === 'dot' ? 'dash' : 'dot';
        bindings = {
          ...bindings,
          [listeningFor]: key,
          // Prevent the same key from triggering both Dit and Dah.
          ...(bindings[other] === key ? { [other]: null } : {}),
        };
        saveBindings(win, bindings);
        listeningFor = null;
        render();
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        closeModal();
      }
      return;
    }

    if (isTypingTarget(e.target)) return;
    const key = normalizeKey(e.key);
    const side: 'dot' | 'dash' | null =
      bindings.dot === key ? 'dot' : bindings.dash === key ? 'dash' : null;
    if (!side) return;
    e.preventDefault();
    if (e.repeat || activePresses.has(side)) return;
    activePresses.set(side, now());
    setKeyButtonPressed(side, true);
    hapticTick();
  };

  const onKeyUp = (e: KeyboardEvent): void => {
    if (isOpen) return;
    const key = normalizeKey(e.key);
    const side: 'dot' | 'dash' | null =
      bindings.dot === key ? 'dot' : bindings.dash === key ? 'dash' : null;
    if (!side) return;
    const start = activePresses.get(side);
    if (start === undefined) return;
    e.preventDefault();
    activePresses.delete(side);
    setKeyButtonPressed(side, false);
    const inputId: InputId = side === 'dot' ? 'key-dot' : 'key-dash';
    const duration = Math.max(20, now() - start);
    const event = createInputEvent(start, duration, inputId);
    if (event) publish(event);
  };

  const onVisibility = (): void => {
    if (doc.hidden) clearStuckPresses();
  };

  trigger.addEventListener('click', onTriggerClick);
  modalHost.addEventListener('click', onModalClick);
  win.addEventListener('keydown', onKeyDown);
  win.addEventListener('keyup', onKeyUp);
  win.addEventListener('blur', clearStuckPresses);
  doc.addEventListener('visibilitychange', onVisibility);

  return () => {
    clearStuckPresses();
    trigger.removeEventListener('click', onTriggerClick);
    modalHost.removeEventListener('click', onModalClick);
    win.removeEventListener('keydown', onKeyDown);
    win.removeEventListener('keyup', onKeyUp);
    win.removeEventListener('blur', clearStuckPresses);
    doc.removeEventListener('visibilitychange', onVisibility);
    modalHost.innerHTML = '';
  };
}

import { createInputEvent, type InputEvent, type InputId } from '../../core/input';
import { type Clock, monotonicNow } from '../clock';

export type DiscardReason = 'pointercancel' | 'lostpointercapture' | 'blur' | 'hidden' | 'timeout';

export type PressOutcome =
  | { kind: 'released'; event: InputEvent }
  | { kind: 'discarded'; reason: DiscardReason };

export interface PressKeyOptions {
  inputId: InputId;
  publish: (event: InputEvent) => void;
  now?: Clock;
  /** Called synchronously inside the pointerdown/keydown handler (visual + haptic ack). */
  onPressStart?: (now: number) => void;
  onPressEnd?: (outcome: PressOutcome, now: number) => void;
  /** Watchdog: a press held longer than this is discarded. */
  maxPressMs?: number;
}

type Source = { kind: 'pointer'; pointerId: number } | { kind: 'key'; code: string };

/**
 * Turns presses on one element into canonical input events.
 *
 * - Pointer: primary button only; `setPointerCapture` on down so a finger sliding off the edge
 *   still delivers its `pointerup`. Keyboard/switch: Space or Enter down/up (repeats ignored).
 *   `click` is never used, because it carries no press-down time or duration.
 * - One press per key: while a press is active, other pointers and keys on this element are
 *   ignored, including their later up/cancel events.
 *
 * STUCK-PRESS POLICY: DISCARD. On pointercancel, lostpointercapture before up, window blur,
 * the page becoming hidden, or a press exceeding `maxPressMs`, nothing is published and the
 * press state is cleared. An interrupted press does not show what the user meant, and a
 * synthetic release would inject a symbol indistinguishable from a simulated spasm.
 */
export function attachPressKey(element: HTMLElement, options: PressKeyOptions): () => void {
  const { inputId, publish, now = monotonicNow, onPressStart, onPressEnd } = options;
  const maxPressMs = options.maxPressMs ?? 10_000;
  const doc = element.ownerDocument;
  const win = doc.defaultView;
  if (!win) throw new Error('attachPressKey needs an element in a document with a window');

  let active: { source: Source; start: number; watchdog: number } | null = null;
  let detached = false;

  const begin = (source: Source): void => {
    const start = now();
    active = { source, start, watchdog: win.setTimeout(() => discard('timeout'), maxPressMs) };
    onPressStart?.(start);
  };

  const clear = (): void => {
    if (active) win.clearTimeout(active.watchdog);
    active = null;
  };

  const release = (): void => {
    if (!active) return;
    const { start } = active;
    const end = now();
    clear();
    const event = createInputEvent(start, end, inputId);
    if (!event) {
      onPressEnd?.({ kind: 'discarded', reason: 'timeout' }, end);
      return;
    }
    publish(event);
    onPressEnd?.({ kind: 'released', event }, end);
  };

  const discard = (reason: DiscardReason): void => {
    if (!active) return;
    clear();
    onPressEnd?.({ kind: 'discarded', reason }, now());
  };

  const isActivePointer = (e: PointerEvent): boolean =>
    active?.source.kind === 'pointer' && active.source.pointerId === e.pointerId;

  const onPointerDown = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (!e.isPrimary && e.pointerType === 'mouse') return;
    e.preventDefault();
    if (active) return; // multi-touch guard: one press per key
    begin({ kind: 'pointer', pointerId: e.pointerId });
    try {
      element.setPointerCapture?.(e.pointerId);
    } catch {
      // Capture unsupported or refused; pointerup on the element still works.
    }
  };
  const onPointerUp = (e: PointerEvent): void => {
    if (isActivePointer(e)) release();
  };
  const onPointerCancel = (e: PointerEvent): void => {
    if (isActivePointer(e)) discard('pointercancel');
  };
  const onLostCapture = (e: PointerEvent): void => {
    // Fires after pointerup too; by then the press is already cleared, so this is a no-op.
    if (isActivePointer(e)) discard('lostpointercapture');
  };

  const isPressKey = (e: KeyboardEvent): boolean => e.key === ' ' || e.key === 'Enter';
  const onKeyDown = (e: KeyboardEvent): void => {
    if (!isPressKey(e)) return;
    e.preventDefault();
    if (e.repeat || active) return;
    begin({ kind: 'key', code: e.key });
  };
  const onKeyUp = (e: KeyboardEvent): void => {
    if (!isPressKey(e)) return;
    e.preventDefault();
    if (active?.source.kind === 'key' && active.source.code === e.key) release();
  };

  const onContextMenu = (e: Event): void => e.preventDefault();
  const onBlur = (): void => discard('blur');
  const onVisibility = (): void => {
    if (doc.visibilityState === 'hidden') discard('hidden');
  };

  element.addEventListener('pointerdown', onPointerDown);
  element.addEventListener('pointerup', onPointerUp);
  element.addEventListener('pointercancel', onPointerCancel);
  element.addEventListener('lostpointercapture', onLostCapture);
  element.addEventListener('keydown', onKeyDown);
  element.addEventListener('keyup', onKeyUp);
  element.addEventListener('contextmenu', onContextMenu);
  win.addEventListener('blur', onBlur);
  doc.addEventListener('visibilitychange', onVisibility);

  return () => {
    if (detached) return;
    detached = true;
    clear(); // silent: the owner is tearing down
    element.removeEventListener('pointerdown', onPointerDown);
    element.removeEventListener('pointerup', onPointerUp);
    element.removeEventListener('pointercancel', onPointerCancel);
    element.removeEventListener('lostpointercapture', onLostCapture);
    element.removeEventListener('keydown', onKeyDown);
    element.removeEventListener('keyup', onKeyUp);
    element.removeEventListener('contextmenu', onContextMenu);
    win.removeEventListener('blur', onBlur);
    doc.removeEventListener('visibilitychange', onVisibility);
  };
}

/**
 * Short haptic confirmation tick. A progressive enhancement: returns false, never throws, when
 * vibration is unavailable (Safari on iOS) or refused. Chrome on Android needs sticky user
 * activation, so the very first touch of a session may not vibrate. The visual press state is
 * always the primary acknowledgment.
 */
export function hapticTick(
  nav: Pick<Navigator, 'vibrate'> | undefined = globalThis.navigator,
  ms = 15,
): boolean {
  if (typeof nav?.vibrate !== 'function') return false;
  try {
    return nav.vibrate(ms) !== false;
  } catch {
    return false;
  }
}

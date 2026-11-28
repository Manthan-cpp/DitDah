import { describe, expect, it, vi } from 'vitest';
import { hapticTick } from './haptics';

describe('hapticTick', () => {
  it('vibrates for 15 ms when supported', () => {
    const vibrate = vi.fn(() => true);
    expect(hapticTick({ vibrate })).toBe(true);
    expect(vibrate).toHaveBeenCalledWith(15);
  });

  it('returns false without vibrate (Safari on iOS)', () => {
    expect(hapticTick({} as Pick<Navigator, 'vibrate'>)).toBe(false);
    expect(hapticTick(undefined)).toBe(false);
  });

  it('returns false when vibrate throws or refuses', () => {
    expect(
      hapticTick({
        vibrate: () => {
          throw new Error('blocked');
        },
      }),
    ).toBe(false);
    expect(hapticTick({ vibrate: () => false })).toBe(false);
  });
});

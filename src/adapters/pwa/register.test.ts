import { describe, expect, it, vi } from 'vitest';
import { registerServiceWorker } from './register';

const win = (over: { sw?: unknown; secure?: boolean; ready?: DocumentReadyState } = {}) => {
  const listeners: Record<string, () => void> = {};
  const register = vi.fn(async () => ({ scope: '/' }));
  const w = {
    navigator: { serviceWorker: over.sw === undefined ? { register } : over.sw },
    isSecureContext: over.secure ?? true,
    document: { readyState: over.ready ?? 'complete' },
    addEventListener: (t: string, cb: () => void) => void (listeners[t] = cb),
  } as unknown as Window;
  return { w, register, listeners };
};

describe('service worker registration', () => {
  it('registers /sw.js at the root scope once the page has loaded', async () => {
    const { w, register } = win();
    expect(await registerServiceWorker(w)).toEqual({ scope: '/' });
    expect(register).toHaveBeenCalledWith('/sw.js', { scope: '/' });
  });

  it('waits for the load event so it never competes with the first paint', async () => {
    const { w, register, listeners } = win({ ready: 'loading' });
    const pending = registerServiceWorker(w);
    expect(register).not.toHaveBeenCalled();
    listeners.load?.();
    await pending;
    expect(register).toHaveBeenCalledTimes(1);
  });

  it('quietly does nothing where service workers are missing or the page is not secure', async () => {
    expect(
      await registerServiceWorker(win({ sw: undefined as never, secure: true }).w),
    ).not.toBeNull();
    expect(await registerServiceWorker(win({ sw: null }).w)).toBeNull();
    expect(await registerServiceWorker(win({ secure: false }).w)).toBeNull();
  });

  it('a failed registration is not an error for the user', async () => {
    const { w } = win({
      sw: {
        register: async () => {
          throw new Error('blocked');
        },
      },
    });
    expect(await registerServiceWorker(w)).toBeNull();
  });
});

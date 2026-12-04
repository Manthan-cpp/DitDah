// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mountPageLoader } from './page-loader';
import { mountShuffle } from './shuffle';

describe('Shuffle component and page loader', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-motion');
    vi.useRealTimers();
  });

  it('mounts Shuffle with character cells and removes them on cleanup', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const unmount = mountShuffle(host, {
      text: 'DitDah',
      effect: 'slide',
      duration: 0.2,
      triggerOnHover: false,
    });
    const el = host.querySelector('.shuffle-parent');
    expect(el).not.toBeNull();
    expect(el?.classList.contains('is-ready')).toBe(true);
    expect(el?.children).toHaveLength(6);
    unmount();
    expect(host.querySelector('.shuffle-parent')).toBeNull();
  });

  it('respects reduced motion by showing the text immediately without shuffling', () => {
    document.documentElement.dataset.motion = 'reduce';
    const done = vi.fn();
    const host = document.createElement('div');
    document.body.append(host);
    const unmount = mountShuffle(host, {
      text: 'DitDah',
      respectReducedMotion: true,
      onShuffleComplete: done,
    });
    const el = host.querySelector('.shuffle-parent');
    expect(el?.classList.contains('is-ready')).toBe(true);
    expect(el?.textContent).toBe('DitDah');
    expect(done).toHaveBeenCalledTimes(1);
    unmount();
  });

  it('mountPageLoader stays visible for minDurationMs then fades out and cleans up', () => {
    vi.useFakeTimers();
    const cleanup = mountPageLoader(document, { minDurationMs: 500, fadeMs: 0 });
    expect(document.querySelector('.site-loader')).not.toBeNull();
    expect(document.querySelector('.site-loader .shuffle-parent')).not.toBeNull();
    vi.advanceTimersByTime(400);
    expect(document.querySelector('.site-loader')).not.toBeNull();
    vi.advanceTimersByTime(150);
    expect(document.querySelector('.site-loader')).toBeNull();
    cleanup();
  });
});

// @vitest-environment happy-dom
import fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ScrollTrigger } from '../motion/gsap';
import { mountScrollExpand } from './scroll-expand';

let stop = (): void => {};
afterEach(() => {
  stop();
  delete document.documentElement.dataset.motion;
  vi.restoreAllMocks();
});

function setup(reduced: boolean) {
  document.body.innerHTML = '<div id="host"></div>';
  const host = document.getElementById('host') as HTMLElement;
  Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
  const raf = vi.spyOn(window, 'requestAnimationFrame');
  stop = mountScrollExpand(host, {
    src: '/sequence/ezgif-frame-001.jpg',
    title: 'Build to scale',
    useWindowScroll: true,
    scrollEngine: 'native',
    reducedMotion: () => reduced,
  });
  const track = host.querySelector('.scroll-expand__track') as HTMLElement;
  const scrollTo = (top: number): void => {
    vi.spyOn(track, 'getBoundingClientRect').mockReturnValue({ top } as DOMRect);
    window.dispatchEvent(new Event('scroll'));
  };
  const frame = host.querySelector('.scroll-expand__frame') as HTMLElement;
  const title = host.querySelector('.scroll-expand__title') as HTMLElement;
  const media = host.querySelector('.scroll-expand__media') as HTMLElement;
  return { host, track, frame, title, media, raf, scrollTo };
}

describe('mountScrollExpand', () => {
  it('builds the frame, the title, and a track sized from the viewport', () => {
    const s = setup(false);
    expect(s.title.textContent).toBe('Build to scale');
    expect(s.host.querySelector('.scroll-expand__hint, .scroll-expand__overlay')).toBeNull();
    // 800 px stage x (1 + 1.2 scroll + 0.35 hold)
    expect(s.track.style.height).toBe('2040px');
    expect(s.frame.style.clipPath).toContain('round 24px');
  });

  it('smooths with requestAnimationFrame when motion is allowed', () => {
    const s = setup(false);
    s.raf.mockClear();
    s.scrollTo(-480);
    expect(s.raf).toHaveBeenCalled();
  });

  it('snaps without requestAnimationFrame under reduced motion, with no zoom or lift', () => {
    const s = setup(true);
    s.raf.mockClear();
    s.scrollTo(-960); // the whole expansion span: fully open
    expect(s.raf).not.toHaveBeenCalled();
    expect(s.frame.style.clipPath).toBe('inset(0% 0% 0% 0% round 0px)');
    expect(s.media.style.transform).toBe('none');
    expect(s.title.style.transform).toBe('none');
    expect(s.title.style.opacity).toBe('0');
  });

  it('by default follows a ScrollTrigger on the track, and kills it on cleanup', () => {
    document.body.innerHTML = '<div id="host"></div>';
    const host = document.getElementById('host') as HTMLElement;
    const create = vi.spyOn(ScrollTrigger, 'create');
    const off = mountScrollExpand(host, {
      src: '/x.svg',
      title: 'Build to scale',
      useWindowScroll: true,
    });
    expect(create).toHaveBeenCalledTimes(1);
    const trigger = create.mock.results[0]?.value as ScrollTrigger;
    expect(create.mock.calls[0]?.[0]).toMatchObject({
      trigger: host.querySelector('.scroll-expand__track'),
      start: 'top top',
    });
    const kill = vi.spyOn(trigger, 'kill');
    off();
    expect(kill).toHaveBeenCalled();
  });

  it('cleanup removes the section and stops listening', () => {
    const s = setup(true);
    stop();
    stop = () => {};
    expect(s.host.querySelector('.scroll-expand')).toBeNull();
  });
});

const SEED = 20261201;

const frameUrl = (i: number): string => `/sequence/ezgif-frame-${String(i).padStart(3, '0')}.jpg`;

/** Lets queued promise chains (the preload workers) run to completion. */
const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * Mounts with a 300-frame sequence. innerHeight 800 gives a 2040 px track and a 1240 px pin
 * span: expansion ends at 960 px and the 280 px hold scrubs the frames. Smoothing 0 snaps, so
 * each scroll applies at once.
 */
function setupFrames(load: (url: string) => Promise<unknown>, concurrency?: number) {
  document.body.innerHTML = '<div id="host"></div>';
  const host = document.getElementById('host') as HTMLElement;
  Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
  stop = mountScrollExpand(host, {
    src: frameUrl(1),
    alt: '',
    title: 'Build to scale',
    useWindowScroll: true,
    scrollEngine: 'native',
    smoothing: 0,
    frames: { count: 300, url: frameUrl, load, ...(concurrency ? { concurrency } : {}) },
  });
  const track = host.querySelector('.scroll-expand__track') as HTMLElement;
  const img = host.querySelector('.scroll-expand__media') as HTMLImageElement;
  const scrollTo = (top: number): void => {
    vi.spyOn(track, 'getBoundingClientRect').mockReturnValue({ top } as DOMRect);
    window.dispatchEvent(new Event('scroll'));
  };
  return { track, img, scrollTo, shown: () => img.getAttribute('src') };
}

describe('mountScrollExpand image sequence', () => {
  it('shows frame 1 at rest, even once every frame has loaded', async () => {
    const s = setupFrames(() => Promise.resolve());
    expect(s.track.style.height).toBe('2040px');
    expect(s.shown()).toBe(frameUrl(1));
    await flush();
    s.scrollTo(0);
    expect(s.shown()).toBe(frameUrl(1));
  });

  it('holds frame 1 through the expansion, which ends at 960 px', async () => {
    const load = vi.fn(() => Promise.resolve());
    const s = setupFrames(load);
    await flush();
    expect(load).toHaveBeenCalledTimes(299); // frames 2..300
    for (const top of [0, -480, -959, -960]) {
      s.scrollTo(top);
      expect(s.shown()).toBe(frameUrl(1));
    }
    s.scrollTo(-961); // first step into the hold: 1 + round(299 / 280) = 2
    expect(s.shown()).toBe(frameUrl(2));
  });

  it('maps the hold (960 to 1240 px) to frame 1 + round(((s - 960) / 280) x 299)', async () => {
    const s = setupFrames(() => Promise.resolve());
    await flush();
    s.scrollTo(-1030); // 1 + round(0.25 x 299) = 76
    expect(s.shown()).toBe(frameUrl(76));
    s.scrollTo(-1200); // 1 + round((240 / 280) x 299) = 257
    expect(s.shown()).toBe(frameUrl(257));
  });

  it('shows the highest ready frame at or below the wanted one', async () => {
    // Only frames up to 50 load; the rest fail.
    const s = setupFrames((url) => {
      const n = Number(/(\d{3})\.jpg$/.exec(url)?.[1]);
      return n <= 50 ? Promise.resolve() : Promise.reject(new Error('missing'));
    });
    await flush();
    s.scrollTo(-1030); // wants 76
    expect(s.shown()).toBe(frameUrl(50));
  });

  it('stops on the last frame at the end and stays there', async () => {
    const s = setupFrames(() => Promise.resolve());
    await flush();
    s.scrollTo(-1240);
    expect(s.shown()).toBe(frameUrl(300));
    s.scrollTo(-3000);
    expect(s.shown()).toBe(frameUrl(300));
  });

  it('loads nothing under reduced motion, and starts preloading once it is removed', async () => {
    document.documentElement.dataset.motion = 'reduce';
    const load = vi.fn(() => Promise.resolve());
    const s = setupFrames(load);
    await flush();
    expect(load).not.toHaveBeenCalled();
    s.scrollTo(-1100); // inside the hold, where motion would scrub
    expect(s.shown()).toBe(frameUrl(1));
    delete document.documentElement.dataset.motion;
    await flush(); // the MutationObserver callback
    await flush(); // the preload workers
    expect(load).toHaveBeenCalled();
  });

  it('starts no new loads after cleanup', async () => {
    let release = (): void => {};
    const load = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    setupFrames(load, 1);
    expect(load).toHaveBeenCalledTimes(1);
    stop();
    stop = () => {};
    release();
    await flush();
    expect(load).toHaveBeenCalledTimes(1);
  });

  // Feature: scroll-image-sequence, Property 2: Frame 1 until full expansion
  // Feature: scroll-image-sequence, Property 3: Frames are monotonic and end on the last frame
  // **Validates: Requirements 1.3, 1.4, 5.1, 5.2, 5.3, 5.4**
  it(`Properties 2 and 3: frame 1 before 960 px, then monotonic up to frame 300 (seed ${SEED})`, async () => {
    const frameNo = (url: string | null): number => Number(/(\d{3})\.jpg$/.exec(url ?? '')?.[1]);
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.integer({ min: 0, max: 2000 }), { minLength: 1, maxLength: 30 }),
        async (raw) => {
          const positions = [...raw].sort((a, b) => a - b);
          const s = setupFrames(() => Promise.resolve());
          try {
            await flush();
            let last = 1;
            for (const top of positions) {
              s.scrollTo(-top);
              const n = frameNo(s.shown());
              expect(n).toBeGreaterThanOrEqual(last);
              last = n;
              if (top < 960) {
                expect(n).toBe(1);
              } else if (top >= 1240) {
                expect(n).toBe(300);
              } else {
                const x = ((top - 960) / 280) * 299;
                // At an exact .5 the float rounding may go either way.
                const tie = Math.abs(x - Math.floor(x) - 0.5) < 1e-9;
                const want = 1 + Math.round(x);
                if (tie) expect([want - 1, want]).toContain(n);
                else expect(n).toBe(want);
              }
            }
          } finally {
            stop();
            stop = () => {};
          }
        },
      ),
      { seed: SEED, numRuns: 100 },
    );
  });
});
